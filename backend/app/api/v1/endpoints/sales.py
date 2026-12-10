
# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/sales.py
# Purpose: Customer directory, POS Sales Orders, Approvals,
# Stock Dispatch, and Sales Invoicing.

from datetime import datetime, date
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.core.security import (
    require_permission,
    require_any_permission,
)
from HeyleysInventorySystem.backend.app.models.sales import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    SalesOrderApproval,
    SalesOrderFulfilment,
    FulfilmentItem,
)
from HeyleysInventorySystem.backend.app.models.invoicing import (
    Invoice,
    InvoiceItem,
)
from HeyleysInventorySystem.backend.app.models.product import (
    Product,
    Warehouse,
    StorageLocation,
)
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    StockMovement,
)
from HeyleysInventorySystem.backend.app.models.security import User, AuditLog
from HeyleysInventorySystem.backend.app.schemas.sales import (
    CustomerCreate,
    CustomerResponse,
    SalesOrderCreate,
    SalesOrderStatusUpdate,
    SalesOrderResponse,
    SalesOrderItemResponse,
)
from HeyleysInventorySystem.backend.app.api.v1.endpoints.inventory import (
    sync_reorder_alert,
)

router = APIRouter(prefix="/sales", tags=["Sales & POS"])


# ---------------------------------------------------------
# INTERNAL HELPERS
# ---------------------------------------------------------

def log_audit(
    db: Session,
    user_id: int | None,
    action: str,
    entity_name: str,
    entity_id: int | None = None,
):
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            entity_name=entity_name,
            entity_id=entity_id,
        )
    )


def ensure_default_customers(db: Session):
    """Seed sample Hayleys retail/distributor customer accounts if table is empty."""

    if db.query(Customer).first():
        return

    defaults = [
        (
            "Supermarket",
            "Apex Supermarket",
            "Roshan Perera",
            "orders@apexsuper.lk",
            "+94112340001",
            "1044 Galle Road, Colombo 03",
        ),
        (
            "Pharmacy",
            "Metro Care Pharmacies",
            "Dr. Nimali Silva",
            "procurement@metrocare.lk",
            "+94112340002",
            "742 Kandy Road, Kelaniya",
        ),
        (
            "Pharmacy",
            "Downtown Rx & Wellness",
            "Kasun Jayawardena",
            "supply@downtownrx.lk",
            "+94112340003",
            "120 Duplication Road, Colombo 04",
        ),
        (
            "Clinic",
            "Central Clinic Pharmacy",
            "A. Fernando",
            "pharmacy@centralclinic.lk",
            "+94112340004",
            "88 Hospital Lane, Panadura",
        ),
        (
            "Retailer",
            "Valley Health Mart",
            "Chaminda Bandara",
            "orders@valleyhealth.lk",
            "+94112340005",
            "55 High Level Road, Maharagama",
        ),
    ]

    for c_type, name, contact, email, phone, addr in defaults:
        db.add(
            Customer(
                customer_type=c_type,
                customer_name=name,
                contact_person=contact,
                email=email,
                phone=phone,
                address=addr,
                is_active=True,
            )
        )

    db.commit()


def generate_doc_number(prefix: str) -> str:
    """Generate a unique document number."""

    stamp = datetime.now().strftime("%Y%m%d")
    suffix = uuid.uuid4().hex[:5].upper()

    return f"{prefix}-{stamp}-{suffix}"


def resolve_warehouse_and_location(
    db: Session,
    requested_warehouse_id: int | None = None,
) -> tuple[Warehouse, StorageLocation]:
    """Resolve a valid existing warehouse and storage location."""

    target_wh = None

    if requested_warehouse_id:
        target_wh = (
            db.query(Warehouse)
            .filter(
                Warehouse.warehouse_id == requested_warehouse_id
            )
            .first()
        )

    if not target_wh:
        target_wh = (
            db.query(Warehouse)
            .order_by(Warehouse.warehouse_id)
            .first()
        )

    if not target_wh:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "No warehouse found in the system. "
                "Please create a warehouse first."
            ),
        )

    fallback_loc = (
        db.query(StorageLocation)
        .filter(
            StorageLocation.warehouse_id == target_wh.warehouse_id
        )
        .order_by(StorageLocation.location_id)
        .first()
    )

    if not fallback_loc:
        fallback_loc = (
            db.query(StorageLocation)
            .order_by(StorageLocation.location_id)
            .first()
        )

    if not fallback_loc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "No storage location found in the system. "
                "Please create a storage location first."
            ),
        )

    return target_wh, fallback_loc


def fulfill_sales_order(
    db: Session,
    order: SalesOrder,
    order_items: list[SalesOrderItem],
    user_id: int,
    target_wh_id: int,
    fallback_loc_id: int,
):
    """
    Deduct inventory, record stock movements,
    create fulfilment records and generate a sales invoice.
    """

    # 1. Validate sufficient stock for every line item.
    balances_to_update: list[
        tuple[SalesOrderItem, InventoryBalance]
    ] = []

    for item in order_items:
        balance = (
            db.query(InventoryBalance)
            .filter(
                InventoryBalance.product_id == item.product_id
            )
            .first()
        )

        available = (
            float(balance.quantity_on_hand)
            if balance
            else 0.0
        )

        needed = float(item.ordered_quantity)

        if not balance or available < needed:
            prod = (
                db.query(Product)
                .filter(Product.product_id == item.product_id)
                .first()
            )

            name = (
                prod.product_name
                if prod
                else f"Product #{item.product_id}"
            )

            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Insufficient stock for {name}. "
                    f"Available: {available:g}, "
                    f"Requested: {needed:g}."
                ),
            )

        balances_to_update.append((item, balance))

    # 2. Create fulfilment header.
    fulfilment = SalesOrderFulfilment(
        sales_order_id=order.sales_order_id,
        warehouse_id=target_wh_id,
        fulfilled_by_user_id=user_id,
        fulfilment_number=generate_doc_number("FUL"),
        fulfilment_date=date.today(),
        status="DISPATCHED",
    )

    db.add(fulfilment)
    db.flush()

    # 3. Create sales invoice header.
    invoice = Invoice(
        sales_order_id=order.sales_order_id,
        purchase_order_id=None,
        processed_by_user_id=user_id,
        invoice_number=generate_doc_number("INV"),
        invoice_type="SALES",
        invoice_date=date.today(),
        status="ISSUED",
    )

    db.add(invoice)
    db.flush()

    # 4. Deduct stock and create related records.
    for item, balance in balances_to_update:
        qty = float(item.ordered_quantity)

        balance.quantity_on_hand = round(
            float(balance.quantity_on_hand) - qty,
            3,
        )

        db.add(
            StockMovement(
                product_id=item.product_id,
                warehouse_id=balance.warehouse_id,
                location_id=(
                    balance.location_id or fallback_loc_id
                ),
                user_id=user_id,
                movement_type="OUT",
                quantity=-qty,
                reference_type_id=order.sales_order_id,
            )
        )

        db.add(
            FulfilmentItem(
                fulfilment_id=fulfilment.fulfilment_id,
                sales_order_item_id=item.sales_order_item_id,
                dispatched_quantity=qty,
            )
        )

        db.add(
            InvoiceItem(
                invoice_id=invoice.invoice_id,
                product_id=item.product_id,
                sales_order_item_id=item.sales_order_item_id,
                po_item_id=None,
                quantity=qty,
                unit_price=float(item.unit_price),
            )
        )

        sync_reorder_alert(db, balance, user_id)

    order.status = "FULFILLED"

    return fulfilment, invoice


def serialize_sales_order(
    db: Session,
    order: SalesOrder,
) -> SalesOrderResponse:
    """Convert a sales order and its related data into an API response."""

    customer = (
        db.query(Customer)
        .filter(Customer.customer_id == order.customer_id)
        .first()
    )

    submitted_by = (
        db.query(User)
        .filter(User.user_id == order.submitted_by_user_id)
        .first()
    )

    sales_person = (
        db.query(User)
        .filter(User.user_id == order.sales_person_user_id)
        .first()
    )

    invoice = (
        db.query(Invoice)
        .filter(Invoice.sales_order_id == order.sales_order_id)
        .first()
    )

    fulfilment = (
        db.query(SalesOrderFulfilment)
        .filter(
            SalesOrderFulfilment.sales_order_id
            == order.sales_order_id
        )
        .first()
    )

    rows = (
        db.query(SalesOrderItem, Product)
        .join(
            Product,
            SalesOrderItem.product_id == Product.product_id,
        )
        .filter(
            SalesOrderItem.sales_order_id == order.sales_order_id
        )
        .all()
    )

    items_resp = []
    total_amount = 0.0

    for oi, prod in rows:
        qty = float(oi.ordered_quantity)
        price = float(oi.unit_price)
        line_total = round(qty * price, 2)

        total_amount += line_total

        items_resp.append(
            SalesOrderItemResponse(
                sales_order_item_id=oi.sales_order_item_id,
                product_id=prod.product_id,
                sku=prod.sku,
                product_name=prod.product_name,
                ordered_quantity=qty,
                unit_price=price,
                line_total=line_total,
            )
        )

    return SalesOrderResponse(
        sales_order_id=order.sales_order_id,
        order_number=order.order_number,
        customer_id=order.customer_id,
        customer_name=(
            customer.customer_name
            if customer
            else f"Customer #{order.customer_id}"
        ),
        customer_type=(
            customer.customer_type
            if customer
            else "Retailer"
        ),
        order_date=order.order_date,
        status=order.status,
        submitted_by_name=(
            submitted_by.full_name
            if submitted_by
            else "System"
        ),
        sales_person_name=(
            sales_person.full_name
            if sales_person
            else "System"
        ),
        invoice_number=(
            invoice.invoice_number if invoice else None
        ),
        fulfilment_number=(
            fulfilment.fulfilment_number
            if fulfilment
            else None
        ),
        total_amount=round(total_amount, 2),
        items=items_resp,
    )


# ---------------------------------------------------------
# 1. CUSTOMERS ENDPOINTS
# ---------------------------------------------------------

@router.get(
    "/customers",
    response_model=list[CustomerResponse],
)
def list_customers(
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_any_permission(
            "sales_order:view",
            "sales_order:create",
            "sales_order:approve",
            "returns:view",
            "returns:create",
            "returns:manage",
        )
    ),
):
    """List all active retail/distributor customer accounts."""

    ensure_default_customers(db)

    return (
        db.query(Customer)
        .filter(Customer.is_active.is_(True))
        .order_by(Customer.customer_name)
        .all()
    )


@router.post(
    "/customers",
    response_model=CustomerResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_customer(
    payload: CustomerCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_permission("sales_order:create")
    ),
):
    """Create a new retail or distributor customer account."""

    customer = Customer(
        customer_type=payload.customer_type.strip(),
        customer_name=payload.customer_name.strip(),
        contact_person=(
            payload.contact_person.strip()
            if payload.contact_person
            else None
        ),
        email=(
            payload.email.strip()
            if payload.email
            else None
        ),
        phone=(
            payload.phone.strip()
            if payload.phone
            else None
        ),
        address=(
            payload.address.strip()
            if payload.address
            else None
        ),
        is_active=True,
    )

    db.add(customer)
    db.flush()

    log_audit(
        db,
        current_user["user_id"],
        "CUSTOMER_CREATED",
        "customers",
        customer.customer_id,
    )

    db.commit()
    db.refresh(customer)

    return customer


# ---------------------------------------------------------
# 2. SALES ORDERS ENDPOINTS
# ---------------------------------------------------------

@router.get(
    "/orders",
    response_model=list[SalesOrderResponse],
)
def list_sales_orders(
    status_filter: str | None = Query(
        default=None,
        alias="status",
    ),
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_any_permission(
            "sales_order:view",
            "sales_order:create",
            "sales_order:approve",
            "returns:view",
            "returns:create",
            "returns:manage",
        )
    ),
):
    """List sales orders with line items and customer information."""

    query = db.query(SalesOrder)

    if status_filter and status_filter.upper() != "ALL":
        query = query.filter(
            SalesOrder.status == status_filter.upper()
        )

    orders = (
        query
        .order_by(SalesOrder.sales_order_id.desc())
        .all()
    )

    return [
        serialize_sales_order(db, order)
        for order in orders
    ]


@router.get(
    "/orders/{order_id}",
    response_model=SalesOrderResponse,
)
def get_sales_order(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_permission("sales_order:view")
    ),
):
    """Fetch full details for a single sales order."""

    order = (
        db.query(SalesOrder)
        .filter(SalesOrder.sales_order_id == order_id)
        .first()
    )

    if not order:
        raise HTTPException(
            status_code=404,
            detail="Sales order not found.",
        )

    return serialize_sales_order(db, order)


@router.post(
    "/orders",
    response_model=SalesOrderResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_sales_order(
    payload: SalesOrderCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_permission("sales_order:create")
    ),
):
    """Create a POS sales order. Optionally dispatch immediately."""

    customer = (
        db.query(Customer)
        .filter(Customer.customer_id == payload.customer_id)
        .first()
    )

    if not customer:
        raise HTTPException(
            status_code=404,
            detail="Selected customer account not found.",
        )

    # Resolve a valid warehouse and storage location.
    target_wh, fallback_loc = resolve_warehouse_and_location(
        db,
        payload.warehouse_id,
    )

    order = SalesOrder(
        customer_id=customer.customer_id,
        submitted_by_user_id=current_user["user_id"],
        sales_person_user_id=current_user["user_id"],
        order_number=generate_doc_number("POS"),
        order_date=date.today(),
        status="SUBMITTED",
    )

    db.add(order)
    db.flush()

    created_items: list[SalesOrderItem] = []

    for line in payload.items:
        prod = (
            db.query(Product)
            .filter(Product.product_id == line.product_id)
            .first()
        )

        if not prod:
            raise HTTPException(
                status_code=404,
                detail=f"Product ID {line.product_id} not found.",
            )

        price = (
            line.unit_price
            if line.unit_price is not None
            else float(prod.selling_price or 0.0)
        )

        order_item = SalesOrderItem(
            sales_order_id=order.sales_order_id,
            product_id=prod.product_id,
            ordered_quantity=line.ordered_quantity,
            unit_price=price,
        )

        db.add(order_item)
        db.flush()

        created_items.append(order_item)

    can_approve = (
        current_user["role_name"] == "System Admin"
        or "sales_order:approve" in current_user["permissions"]
    )

    if payload.dispatch_immediately and can_approve:
        db.add(
            SalesOrderApproval(
                sales_order_id=order.sales_order_id,
                approved_by_user_id=current_user["user_id"],
                decision="APPROVED",
                comments=(
                    "Immediate POS dispatch approved at checkout"
                ),
            )
        )

        fulfill_sales_order(
            db,
            order,
            created_items,
            current_user["user_id"],
            target_wh.warehouse_id,
            fallback_loc.location_id,
        )

        log_audit(
            db,
            current_user["user_id"],
            "SALES_ORDER_CREATED_AND_DISPATCHED",
            "sales_orders",
            order.sales_order_id,
        )

    else:
        log_audit(
            db,
            current_user["user_id"],
            "SALES_ORDER_CREATED",
            "sales_orders",
            order.sales_order_id,
        )

    db.commit()
    db.refresh(order)

    return serialize_sales_order(db, order)


@router.patch(
    "/orders/{order_id}/status",
    response_model=SalesOrderResponse,
)
def update_sales_order_status(
    order_id: int,
    payload: SalesOrderStatusUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_permission("sales_order:approve")
    ),
):
    """Approve, dispatch, reject, or cancel a sales order."""

    order = (
        db.query(SalesOrder)
        .filter(SalesOrder.sales_order_id == order_id)
        .first()
    )

    if not order:
        raise HTTPException(
            status_code=404,
            detail="Sales order not found.",
        )

    next_status = payload.status.strip().upper()

    allowed = {
        "APPROVED",
        "REJECTED",
        "FULFILLED",
        "CANCELLED",
    }

    if next_status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Invalid status. Allowed: "
                f"{', '.join(sorted(allowed))}"
            ),
        )

    if order.status == "FULFILLED":
        raise HTTPException(
            status_code=400,
            detail="Order is already fulfilled and dispatched.",
        )

    # Approve or reject the sales order.
    if next_status in {"APPROVED", "REJECTED"}:
        db.add(
            SalesOrderApproval(
                sales_order_id=order.sales_order_id,
                approved_by_user_id=current_user["user_id"],
                decision=next_status,
                comments=payload.comments,
            )
        )

        order.status = next_status

        log_audit(
            db,
            current_user["user_id"],
            f"SALES_ORDER_{next_status}",
            "sales_orders",
            order.sales_order_id,
        )

    # Dispatch the sales order and deduct inventory.
    elif next_status == "FULFILLED":
        target_wh, fallback_loc = resolve_warehouse_and_location(
            db,
            payload.warehouse_id,
        )

        order_items = (
            db.query(SalesOrderItem)
            .filter(
                SalesOrderItem.sales_order_id
                == order.sales_order_id
            )
            .all()
        )

        if not order_items:
            raise HTTPException(
                status_code=400,
                detail="Order has no line items to fulfil.",
            )

        fulfill_sales_order(
            db,
            order,
            order_items,
            current_user["user_id"],
            target_wh.warehouse_id,
            fallback_loc.location_id,
        )

        log_audit(
            db,
            current_user["user_id"],
            "SALES_ORDER_FULFILLED",
            "sales_orders",
            order.sales_order_id,
        )

    # Cancel the sales order.
    elif next_status == "CANCELLED":
        order.status = "CANCELLED"

        log_audit(
            db,
            current_user["user_id"],
            "SALES_ORDER_CANCELLED",
            "sales_orders",
            order.sales_order_id,
        )

    # Save changes and return the updated order.
    db.commit()
    db.refresh(order)
<<<<<<< HEAD

=======
>>>>>>> main
    return serialize_sales_order(db, order)
