# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/returns.py
# Purpose: Customer Returns & RMA Inbound Tickets, QA Dispositions, and Inventory Restocking.

from datetime import datetime, date
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.core.security import require_permission
from HeyleysInventorySystem.backend.app.models.sales import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    SalesReturn,
    SalesReturnItem,
)
from HeyleysInventorySystem.backend.app.models.product import Product
from HeyleysInventorySystem.backend.app.models.inventory import InventoryBalance, StockMovement
from HeyleysInventorySystem.backend.app.models.security import User, AuditLog
from HeyleysInventorySystem.backend.app.schemas.sales import (
    SalesReturnCreate,
    SalesReturnStatusUpdate,
    SalesReturnResponse,
    SalesReturnItemResponse,
)
from HeyleysInventorySystem.backend.app.api.v1.endpoints.inventory import (
    ensure_inventory_defaults,
    sync_reorder_alert,
)

router = APIRouter(prefix="/returns", tags=["Returns & RMA"])


def log_audit(db: Session, user_id: int | None, action: str, entity_name: str, entity_id: int | None = None):
    db.add(AuditLog(user_id=user_id, action=action, entity_name=entity_name, entity_id=entity_id))


def serialize_return(db: Session, sr: SalesReturn) -> SalesReturnResponse:
    order = db.query(SalesOrder).filter(SalesOrder.sales_order_id == sr.sales_order_id).first()
    customer = (
        db.query(Customer).filter(Customer.customer_id == order.customer_id).first()
        if order
        else None
    )
    user = db.query(User).filter(User.user_id == sr.processed_by_user_id).first()

    rows = (
        db.query(SalesReturnItem, SalesOrderItem, Product)
        .join(SalesOrderItem, SalesReturnItem.sales_order_item_id == SalesOrderItem.sales_order_item_id)
        .join(Product, SalesOrderItem.product_id == Product.product_id)
        .filter(SalesReturnItem.return_id == sr.return_id)
        .all()
    )

    items = []
    total_credit = 0.0
    for ri, soi, prod in rows:
        qty = float(ri.returned_quantity)
        unit_price = float(soi.unit_price)
        credit = round(qty * unit_price, 2)
        total_credit += credit
        items.append(
            SalesReturnItemResponse(
                return_item_id=ri.return_item_id,
                sales_order_item_id=ri.sales_order_item_id,
                product_id=prod.product_id,
                sku=prod.sku,
                product_name=prod.product_name,
                returned_quantity=qty,
                unit_price=unit_price,
                credit_impact=-credit,
                condition=ri.condition,
                disposition=ri.disposition,
            )
        )

    return SalesReturnResponse(
        return_id=sr.return_id,
        return_number=sr.return_number,
        sales_order_id=sr.sales_order_id,
        order_number=order.order_number if order else f"SO-{sr.sales_order_id}",
        customer_name=customer.customer_name if customer else "Unknown Customer",
        return_date=sr.return_date,
        reason=sr.reason,
        status=sr.status,
        processed_by_name=user.full_name if user else "System",
        total_credit_impact=-round(total_credit, 2),
        items=items,
    )


# ---------------------------------------------------------
# 1. LIST ALL RMA TICKETS
# ---------------------------------------------------------

@router.get("", response_model=list[SalesReturnResponse])
def list_returns(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("returns:view")),
):
    """List all customer RMA return tickets."""
    returns = db.query(SalesReturn).order_by(SalesReturn.return_id.desc()).all()
    return [serialize_return(db, sr) for sr in returns]


# ---------------------------------------------------------
# 2. CREATE NEW RMA TICKET
# ---------------------------------------------------------

@router.post("", response_model=SalesReturnResponse, status_code=status.HTTP_201_CREATED)
def create_return_ticket(
    payload: SalesReturnCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("returns:create")),
):
    """Create a new inbound RMA ticket linked to an existing Sales Order line item."""
    order = db.query(SalesOrder).filter(SalesOrder.sales_order_id == payload.sales_order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Original sales order not found.")

    order_item = (
        db.query(SalesOrderItem)
        .filter(
            SalesOrderItem.sales_order_item_id == payload.sales_order_item_id,
            SalesOrderItem.sales_order_id == order.sales_order_id,
        )
        .first()
    )
    if not order_item:
        raise HTTPException(status_code=404, detail="Selected item does not belong to that sales order.")

    # Convert negative input convention (e.g. -14) to positive DB quantity (> 0 constraint)
    qty = abs(float(payload.returned_quantity))
    if qty <= 0:
        raise HTTPException(status_code=400, detail="Returned quantity must be non-zero.")
    if qty > float(order_item.ordered_quantity):
        raise HTTPException(
            status_code=400,
            detail=f"Returned quantity ({qty:g}) cannot exceed originally ordered quantity ({float(order_item.ordered_quantity):g}).",
        )

    rma_number = f"RMA-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
    sales_return = SalesReturn(
        sales_order_id=order.sales_order_id,
        processed_by_user_id=current_user["user_id"],
        return_number=rma_number,
        return_date=date.today(),
        reason=payload.reason.strip(),
        status="PENDING",
    )
    db.add(sales_return)
    db.flush()

    db.add(
        SalesReturnItem(
            return_id=sales_return.return_id,
            sales_order_item_id=order_item.sales_order_item_id,
            returned_quantity=qty,
            condition=(payload.condition or "Damaged")[:30],
            disposition=(payload.disposition or "quarantined")[:30],
        )
    )

    log_audit(db, current_user["user_id"], "RMA_CREATED", "sales_returns", sales_return.return_id)
    db.commit()
    db.refresh(sales_return)
    return serialize_return(db, sales_return)


# ---------------------------------------------------------
# 3. APPROVE / RESTOCK / QUARANTINE / REJECT RMA TICKET
# ---------------------------------------------------------

@router.patch("/{return_id}/status", response_model=SalesReturnResponse)
def update_return_status(
    return_id: int,
    payload: SalesReturnStatusUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("returns:manage")),
):
    """Update RMA ticket status and optionally restock returned units back into inventory."""
    sales_return = db.query(SalesReturn).filter(SalesReturn.return_id == return_id).first()
    if not sales_return:
        raise HTTPException(status_code=404, detail="RMA ticket not found.")

    if sales_return.status in {"COMPLETED", "REJECTED"}:
        raise HTTPException(status_code=400, detail=f"RMA ticket is already finalized ({sales_return.status}).")

    next_status = payload.status.strip().upper()
    if next_status not in {"APPROVED", "COMPLETED", "REJECTED"}:
        raise HTTPException(status_code=400, detail="Allowed statuses: APPROVED, COMPLETED, REJECTED.")

    return_items = (
        db.query(SalesReturnItem)
        .filter(SalesReturnItem.return_id == sales_return.return_id)
        .all()
    )

    if payload.disposition:
        clean_disp = payload.disposition.strip()[:30]
        for ri in return_items:
            ri.disposition = clean_disp

    # If completing with restock=True, add units back to warehouse inventory
    if next_status == "COMPLETED" and payload.restock_inventory:
        default_wh, default_loc, _, _ = ensure_inventory_defaults(db)
        for ri in return_items:
            soi = (
                db.query(SalesOrderItem)
                .filter(SalesOrderItem.sales_order_item_id == ri.sales_order_item_id)
                .first()
            )
            if not soi:
                continue
            balance = (
                db.query(InventoryBalance)
                .filter(InventoryBalance.product_id == soi.product_id)
                .first()
            )
            if not balance:
                balance = InventoryBalance(
                    product_id=soi.product_id,
                    warehouse_id=default_wh.warehouse_id,
                    location_id=default_loc.location_id,
                    quantity_on_hand=0,
                    reorder_level=10,
                )
                db.add(balance)
                db.flush()

            qty = float(ri.returned_quantity)
            balance.quantity_on_hand = round(float(balance.quantity_on_hand) + qty, 3)

            db.add(
                StockMovement(
                    product_id=soi.product_id,
                    warehouse_id=balance.warehouse_id,
                    location_id=balance.location_id,
                    user_id=current_user["user_id"],
                    movement_type="RETURN",
                    quantity=qty,
                    reference_type_id=sales_return.return_id,
                )
            )
            sync_reorder_alert(db, balance, current_user["user_id"])

    sales_return.status = next_status
    action_label = f"RMA_{next_status}" + ("_RESTOCKED" if payload.restock_inventory else "")
    log_audit(db, current_user["user_id"], action_label, "sales_returns", sales_return.return_id)

    db.commit()
    db.refresh(sales_return)
    return serialize_return(db, sales_return)