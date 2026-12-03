# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/inventory.py
# Purpose: Inventory Catalog CRUD, Batch Stock Adjustments, Reorder Alerts, and CSV Export.

import csv
import io
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.database import get_db
from HeyleysInventorySystem.backend.app.core.security import (
    get_current_user,
    require_permission,
)
from HeyleysInventorySystem.backend.app.models.product import (
    ProductCategory,
    UnitOfMeasure,
    Product,
    Warehouse,
    StorageLocation,
)
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    StockMovement,
    ReorderAlert,
)
from HeyleysInventorySystem.backend.app.models.security import AuditLog, User
from HeyleysInventorySystem.backend.app.schemas.inventory import (
    InventoryMetaResponse,
    InventoryItemCreate,
    InventoryItemUpdate,
    InventoryItemResponse,
    StockAdjustRequest,
    StockMovementResponse,
)

router = APIRouter(prefix="/inventory", tags=["Inventory"])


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


def ensure_inventory_defaults(db: Session) -> tuple[Warehouse, StorageLocation, UnitOfMeasure, ProductCategory]:
    """Ensure default warehouse, storage bin, unit of measure, and category exist."""
    warehouse = db.query(Warehouse).order_by(Warehouse.warehouse_id).first()
    if not warehouse:
        warehouse = Warehouse(
            warehouse_name="Central Distribution Hub A",
            address="Kelaniya Logistics Park, Colombo",
            contact_no="+94112627000",
            is_active=True,
        )
        db.add(warehouse)
        db.flush()

    default_bins = [
        ("Bay A-01", "Bulk Pallet Racks"),
        ("Bay B-01", "Sterile / Pharma Vault"),
        ("Bay F-01", "FMCG Fast-Moving Zone"),
        ("Cold Vault-01", "Temperature Controlled Cold Chain"),
    ]
    first_location = (
        db.query(StorageLocation)
        .filter(StorageLocation.warehouse_id == warehouse.warehouse_id)
        .order_by(StorageLocation.location_id)
        .first()
    )
    if not first_location:
        for code, desc in default_bins:
            loc = StorageLocation(
                warehouse_id=warehouse.warehouse_id,
                location_code=code,
                description=desc,
                is_active=True,
            )
            db.add(loc)
            db.flush()
            if not first_location:
                first_location = loc

    default_units = [
        ("Unit", "UNIT"),
        ("Pack", "PCK"),
        ("Box", "BOX"),
        ("Carton", "CTN"),
    ]
    first_unit = db.query(UnitOfMeasure).order_by(UnitOfMeasure.unit_id).first()
    if not first_unit:
        for u_name, abbr in default_units:
            unit = UnitOfMeasure(unit_name=u_name, abbreviation=abbr, is_active=True)
            db.add(unit)
            db.flush()
            if not first_unit:
                first_unit = unit

    default_categories = [
        ("Gillette", "Shaving & Personal Grooming"),
        ("Healthcare & Pharma", "Medical & OTC Pharmaceuticals"),
        ("Personal Care", "Skin, Hair & Hygiene Products"),
        ("Food & Beverages", "Packaged FMCG Consumables"),
        ("General FMCG", "General Consumer Goods"),
    ]
    first_cat = db.query(ProductCategory).order_by(ProductCategory.category_id).first()
    if not first_cat:
        for c_name, c_desc in default_categories:
            cat = ProductCategory(category_name=c_name, description=c_desc)
            db.add(cat)
            db.flush()
            if not first_cat:
                first_cat = cat

    db.commit()
    return warehouse, first_location, first_unit, first_cat


def sync_reorder_alert(
    db: Session,
    balance: InventoryBalance,
    user_id: int,
):
    """Open or resolve reorder alerts based on current stock vs reorder threshold."""
    qty = float(balance.quantity_on_hand or 0)
    reorder = float(balance.reorder_level or 0)

    open_alert = (
        db.query(ReorderAlert)
        .filter(
            ReorderAlert.balance_id == balance.balance_id,
            ReorderAlert.alert_status == "OPEN",
        )
        .first()
    )

    if qty <= reorder:
        if not open_alert:
            db.add(
                ReorderAlert(
                    balance_id=balance.balance_id,
                    created_for_user_id=user_id,
                    alert_status="OPEN",
                    triggered_quantity=qty,
                )
            )
        else:
            open_alert.triggered_quantity = qty
    elif open_alert:
        open_alert.alert_status = "RESOLVED"
        open_alert.resolved_at = datetime.now(timezone.utc)


def build_inventory_response(
    product: Product,
    category: ProductCategory,
    unit: UnitOfMeasure,
    balance: InventoryBalance | None,
    warehouse: Warehouse,
    location: StorageLocation,
) -> InventoryItemResponse:
    qty = float(balance.quantity_on_hand) if balance else 0.0
    reorder = float(balance.reorder_level) if balance else 0.0
    cost = float(product.unit_cost or 0.0)
    price = float(product.selling_price or 0.0)
    valuation = round(qty * cost, 2)
    margin = round(((price - cost) / cost) * 100, 1) if cost > 0 else 0.0

    if qty <= 0:
        health = "Out of Stock"
    elif qty <= reorder:
        health = "Critical"
    else:
        health = "Healthy"

    return InventoryItemResponse(
        product_id=product.product_id,
        balance_id=balance.balance_id if balance else None,
        sku=product.sku,
        product_name=product.product_name,
        category_id=category.category_id,
        category_name=category.category_name,
        unit_id=unit.unit_id,
        unit_abbreviation=unit.abbreviation,
        warehouse_id=warehouse.warehouse_id,
        warehouse_name=warehouse.warehouse_name,
        location_id=location.location_id,
        location_code=location.location_code,
        quantity_on_hand=qty,
        reorder_level=reorder,
        unit_cost=cost,
        selling_price=price,
        valuation=valuation,
        margin_percent=margin,
        health_status=health,
        is_active=product.is_active,
    )


# ---------------------------------------------------------
# 1. DROPDOWN METADATA ENDPOINT
# ---------------------------------------------------------

@router.get("/meta", response_model=InventoryMetaResponse)
def get_inventory_metadata(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:view")),
):
    """Return categories, units of measure, warehouses, and storage locations."""
    ensure_inventory_defaults(db)
    return InventoryMetaResponse(
        categories=db.query(ProductCategory).order_by(ProductCategory.category_name).all(),
        units=db.query(UnitOfMeasure).filter(UnitOfMeasure.is_active.is_(True)).all(),
        warehouses=db.query(Warehouse).filter(Warehouse.is_active.is_(True)).all(),
        locations=db.query(StorageLocation).filter(StorageLocation.is_active.is_(True)).all(),
    )


# ---------------------------------------------------------
# 2. CSV EXPORT ENDPOINT
# ---------------------------------------------------------

@router.get("/export")
def export_inventory_csv(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:export")),
):
    """Export active inventory catalog and stock levels as a CSV file."""
    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)

    products = (
        db.query(Product, ProductCategory, UnitOfMeasure)
        .join(ProductCategory, Product.category_id == ProductCategory.category_id)
        .join(UnitOfMeasure, Product.unit_id == UnitOfMeasure.unit_id)
        .filter(Product.is_active.is_(True))
        .order_by(Product.product_id.desc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Product ID",
        "SKU",
        "Product Name",
        "Category / Brand",
        "Warehouse",
        "Bin Location",
        "Available Qty",
        "Unit",
        "Reorder Level",
        "Unit Cost (Rs.)",
        "Selling Price (Rs.)",
        "Total Valuation (Rs.)",
        "Health Status",
    ])

    for prod, cat, unit in products:
        balance = (
            db.query(InventoryBalance)
            .filter(InventoryBalance.product_id == prod.product_id)
            .first()
        )
        wh = (
            db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first()
            if balance
            else default_wh
        ) or default_wh
        loc = (
            db.query(StorageLocation)
            .filter(StorageLocation.location_id == balance.location_id)
            .first()
            if balance
            else default_loc
        ) or default_loc

        row = build_inventory_response(prod, cat, unit, balance, wh, loc)
        writer.writerow([
            row.product_id,
            row.sku,
            row.product_name,
            row.category_name,
            row.warehouse_name,
            row.location_code,
            row.quantity_on_hand,
            row.unit_abbreviation,
            row.reorder_level,
            f"{row.unit_cost:.2f}",
            f"{row.selling_price:.2f}",
            f"{row.valuation:.2f}",
            row.health_status,
        ])

    log_audit(db, current_user["user_id"], "INVENTORY_EXPORTED", "products", None)
    db.commit()

    output.seek(0)
    filename = f"Hayleys_Inventory_Registry_{datetime.now().strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------
# 3. RECENT STOCK MOVEMENTS AUDIT LOG
# ---------------------------------------------------------

@router.get("/movements", response_model=list[StockMovementResponse])
def list_stock_movements(
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:view")),
):
    """List recent stock movements (IN, OUT, ADJUSTMENT, RETURN)."""
    rows = (
        db.query(StockMovement, Product, Warehouse, StorageLocation, User)
        .join(Product, StockMovement.product_id == Product.product_id)
        .join(Warehouse, StockMovement.warehouse_id == Warehouse.warehouse_id)
        .join(StorageLocation, StockMovement.location_id == StorageLocation.location_id)
        .join(User, StockMovement.user_id == User.user_id)
        .order_by(StockMovement.movement_id.desc())
        .limit(limit)
        .all()
    )
    return [
        StockMovementResponse(
            movement_id=mv.movement_id,
            product_id=prod.product_id,
            sku=prod.sku,
            product_name=prod.product_name,
            movement_type=mv.movement_type,
            quantity=float(mv.quantity),
            warehouse_name=wh.warehouse_name,
            location_code=loc.location_code,
            performed_by=usr.full_name,
            created_at=mv.created_at,
        )
        for mv, prod, wh, loc, usr in rows
    ]


# ---------------------------------------------------------
# 4. LIST INVENTORY CATALOG & STOCK BALANCES
# ---------------------------------------------------------

@router.get("", response_model=list[InventoryItemResponse])
def list_inventory(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    health: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:view")),
):
    """List all active SKUs with live warehouse balances, valuation, and health status."""
    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)

    query = (
        db.query(Product, ProductCategory, UnitOfMeasure)
        .join(ProductCategory, Product.category_id == ProductCategory.category_id)
        .join(UnitOfMeasure, Product.unit_id == UnitOfMeasure.unit_id)
        .filter(Product.is_active.is_(True))
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Product.sku.ilike(term),
                Product.product_name.ilike(term),
                ProductCategory.category_name.ilike(term),
            )
        )

    if category and category.strip() and category.lower() != "all":
        query = query.filter(ProductCategory.category_name.ilike(category.strip()))

    records = query.order_by(Product.product_id.desc()).all()
    results: list[InventoryItemResponse] = []

    for prod, cat, unit in records:
        balance = (
            db.query(InventoryBalance)
            .filter(InventoryBalance.product_id == prod.product_id)
            .first()
        )
        wh = (
            db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first()
            if balance
            else default_wh
        ) or default_wh
        loc = (
            db.query(StorageLocation)
            .filter(StorageLocation.location_id == balance.location_id)
            .first()
            if balance
            else default_loc
        ) or default_loc

        item = build_inventory_response(prod, cat, unit, balance, wh, loc)
        if health and health.strip() and health.lower() != "all":
            if item.health_status.lower() != health.strip().lower():
                continue
        results.append(item)

    return results


# ---------------------------------------------------------
# 5. CREATE NEW SKU + INITIAL STOCK BALANCE
# ---------------------------------------------------------

@router.post(
    "",
    response_model=InventoryItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_inventory_sku(
    payload: InventoryItemCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:create")),
):
    """Register a new master SKU and initialize its warehouse inventory balance."""
    default_wh, default_loc, default_unit, default_cat = ensure_inventory_defaults(db)

    clean_sku = payload.sku.strip().upper()
    existing_sku = db.query(Product).filter(Product.sku == clean_sku).first()
    if existing_sku:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"SKU '{clean_sku}' already exists in the catalog.",
        )

    # Resolve category by ID or category_name (auto-create if new brand/category name passed)
    category = None
    if payload.category_id:
        category = (
            db.query(ProductCategory)
            .filter(ProductCategory.category_id == payload.category_id)
            .first()
        )
    if not category and payload.category_name and payload.category_name.strip():
        cat_name = payload.category_name.strip()
        category = (
            db.query(ProductCategory)
            .filter(ProductCategory.category_name.ilike(cat_name))
            .first()
        )
        if not category:
            category = ProductCategory(category_name=cat_name)
            db.add(category)
            db.flush()
    if not category:
        category = default_cat

    # Resolve unit of measure
    unit = (
        db.query(UnitOfMeasure).filter(UnitOfMeasure.unit_id == payload.unit_id).first()
        if payload.unit_id
        else default_unit
    ) or default_unit

    # Resolve warehouse and storage location
    warehouse = (
        db.query(Warehouse).filter(Warehouse.warehouse_id == payload.warehouse_id).first()
        if payload.warehouse_id
        else default_wh
    ) or default_wh

    location = None
    if payload.location_id:
        location = (
            db.query(StorageLocation)
            .filter(StorageLocation.location_id == payload.location_id)
            .first()
        )
    if not location and payload.location_code and payload.location_code.strip():
        loc_code = payload.location_code.strip()
        location = (
            db.query(StorageLocation)
            .filter(
                StorageLocation.warehouse_id == warehouse.warehouse_id,
                StorageLocation.location_code.ilike(loc_code),
            )
            .first()
        )
        if not location:
            location = StorageLocation(
                warehouse_id=warehouse.warehouse_id,
                location_code=loc_code,
                description="Custom Staging Bin",
                is_active=True,
            )
            db.add(location)
            db.flush()
    if not location:
        location = default_loc

    new_product = Product(
        category_id=category.category_id,
        unit_id=unit.unit_id,
        sku=clean_sku,
        product_name=payload.product_name.strip(),
        unit_cost=payload.unit_cost,
        selling_price=payload.selling_price,
        is_active=True,
    )
    db.add(new_product)
    db.flush()

    balance = InventoryBalance(
        product_id=new_product.product_id,
        warehouse_id=warehouse.warehouse_id,
        location_id=location.location_id,
        quantity_on_hand=payload.initial_quantity,
        reorder_level=payload.reorder_level,
    )
    db.add(balance)
    db.flush()

    if payload.initial_quantity > 0:
        db.add(
            StockMovement(
                product_id=new_product.product_id,
                warehouse_id=warehouse.warehouse_id,
                location_id=location.location_id,
                user_id=current_user["user_id"],
                movement_type="IN",
                quantity=payload.initial_quantity,
            )
        )

    sync_reorder_alert(db, balance, current_user["user_id"])
    log_audit(db, current_user["user_id"], "SKU_CREATED", "products", new_product.product_id)
    db.commit()
    db.refresh(new_product)
    db.refresh(balance)

    return build_inventory_response(new_product, category, unit, balance, warehouse, location)


# ---------------------------------------------------------
# 6. BATCH STOCK ADJUSTMENT ENDPOINT
# ---------------------------------------------------------

@router.post("/adjust", response_model=InventoryItemResponse)
def batch_adjust_stock(
    payload: StockAdjustRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:adjust")),
):
    """Apply a positive or negative stock adjustment and record an immutable StockMovement."""
    if payload.delta == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Adjustment delta cannot be zero.",
        )

    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)

    product = None
    if payload.product_id:
        product = db.query(Product).filter(Product.product_id == payload.product_id).first()
    elif payload.sku:
        product = db.query(Product).filter(Product.sku == payload.sku.strip().upper()).first()

    if not product:
        raise HTTPException(status_code=404, detail="Target product SKU not found.")

    balance = (
        db.query(InventoryBalance)
        .filter(InventoryBalance.product_id == product.product_id)
        .first()
    )
    if not balance:
        balance = InventoryBalance(
            product_id=product.product_id,
            warehouse_id=payload.warehouse_id or default_wh.warehouse_id,
            location_id=payload.location_id or default_loc.location_id,
            quantity_on_hand=0,
            reorder_level=10,
        )
        db.add(balance)
        db.flush()

    current_qty = float(balance.quantity_on_hand or 0)
    new_qty = round(current_qty + float(payload.delta), 3)

    if new_qty < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient stock. Available: {current_qty}, requested deduction: {abs(payload.delta)}.",
        )

    balance.quantity_on_hand = new_qty

    db.add(
        StockMovement(
            product_id=product.product_id,
            warehouse_id=balance.warehouse_id,
            location_id=balance.location_id,
            user_id=current_user["user_id"],
            movement_type="ADJUSTMENT",
            quantity=payload.delta,
        )
    )

    sync_reorder_alert(db, balance, current_user["user_id"])
    log_audit(
        db,
        current_user["user_id"],
        f"STOCK_ADJUSTED ({payload.delta:+g}): {payload.reason}",
        "inventory_balances",
        balance.balance_id,
    )
    db.commit()
    db.refresh(balance)

    cat = db.query(ProductCategory).filter(ProductCategory.category_id == product.category_id).first()
    unit = db.query(UnitOfMeasure).filter(UnitOfMeasure.unit_id == product.unit_id).first()
    wh = db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first() or default_wh
    loc = db.query(StorageLocation).filter(StorageLocation.location_id == balance.location_id).first() or default_loc

    return build_inventory_response(product, cat, unit, balance, wh, loc)


# ---------------------------------------------------------
# 7. GET & UPDATE SINGLE SKU DETAILS
# ---------------------------------------------------------

@router.get("/{product_id}", response_model=InventoryItemResponse)
def get_inventory_item(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:view")),
):
    """Fetch a single SKU with its stock balance and location details."""
    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)

    row = (
        db.query(Product, ProductCategory, UnitOfMeasure)
        .join(ProductCategory, Product.category_id == ProductCategory.category_id)
        .join(UnitOfMeasure, Product.unit_id == UnitOfMeasure.unit_id)
        .filter(Product.product_id == product_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Product SKU not found.")

    prod, cat, unit = row
    balance = (
        db.query(InventoryBalance)
        .filter(InventoryBalance.product_id == prod.product_id)
        .first()
    )
    wh = (
        db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first()
        if balance
        else default_wh
    ) or default_wh
    loc = (
        db.query(StorageLocation)
        .filter(StorageLocation.location_id == balance.location_id)
        .first()
        if balance
        else default_loc
    ) or default_loc

    return build_inventory_response(prod, cat, unit, balance, wh, loc)


@router.put("/{product_id}", response_model=InventoryItemResponse)
def update_inventory_sku(
    product_id: int,
    payload: InventoryItemUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:edit")),
):
    """Update existing SKU pricing, category, bin location, or reorder threshold."""
    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)

    product = db.query(Product).filter(Product.product_id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product SKU not found.")

    if payload.sku is not None:
        clean_sku = payload.sku.strip().upper()
        conflict = (
            db.query(Product)
            .filter(Product.sku == clean_sku, Product.product_id != product_id)
            .first()
        )
        if conflict:
            raise HTTPException(status_code=400, detail=f"SKU '{clean_sku}' is already in use.")
        product.sku = clean_sku

    if payload.product_name is not None:
        product.product_name = payload.product_name.strip()

    if payload.category_id is not None:
        product.category_id = payload.category_id
    elif payload.category_name and payload.category_name.strip():
        cat_name = payload.category_name.strip()
        cat = (
            db.query(ProductCategory)
            .filter(ProductCategory.category_name.ilike(cat_name))
            .first()
        )
        if not cat:
            cat = ProductCategory(category_name=cat_name)
            db.add(cat)
            db.flush()
        product.category_id = cat.category_id

    if payload.unit_id is not None:
        product.unit_id = payload.unit_id

    if payload.unit_cost is not None:
        product.unit_cost = payload.unit_cost

    if payload.selling_price is not None:
        product.selling_price = payload.selling_price

    if payload.is_active is not None:
        product.is_active = payload.is_active

    balance = (
        db.query(InventoryBalance)
        .filter(InventoryBalance.product_id == product.product_id)
        .first()
    )
    if not balance:
        balance = InventoryBalance(
            product_id=product.product_id,
            warehouse_id=payload.warehouse_id or default_wh.warehouse_id,
            location_id=payload.location_id or default_loc.location_id,
            quantity_on_hand=0,
            reorder_level=payload.reorder_level if payload.reorder_level is not None else 10,
        )
        db.add(balance)
        db.flush()
    else:
        if payload.reorder_level is not None:
            balance.reorder_level = payload.reorder_level
        if payload.warehouse_id is not None:
            balance.warehouse_id = payload.warehouse_id
        if payload.location_id is not None:
            balance.location_id = payload.location_id
        elif payload.location_code and payload.location_code.strip():
            loc_code = payload.location_code.strip()
            loc = (
                db.query(StorageLocation)
                .filter(
                    StorageLocation.warehouse_id == balance.warehouse_id,
                    StorageLocation.location_code.ilike(loc_code),
                )
                .first()
            )
            if not loc:
                loc = StorageLocation(
                    warehouse_id=balance.warehouse_id,
                    location_code=loc_code,
                    is_active=True,
                )
                db.add(loc)
                db.flush()
            balance.location_id = loc.location_id

    sync_reorder_alert(db, balance, current_user["user_id"])
    log_audit(db, current_user["user_id"], "SKU_UPDATED", "products", product.product_id)
    db.commit()
    db.refresh(product)
    db.refresh(balance)

    cat = db.query(ProductCategory).filter(ProductCategory.category_id == product.category_id).first()
    unit = db.query(UnitOfMeasure).filter(UnitOfMeasure.unit_id == product.unit_id).first()
    wh = db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first() or default_wh
    loc = db.query(StorageLocation).filter(StorageLocation.location_id == balance.location_id).first() or default_loc

    return build_inventory_response(product, cat, unit, balance, wh, loc)