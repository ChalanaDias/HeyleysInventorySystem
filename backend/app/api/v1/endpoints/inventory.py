# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/inventory.py
# Purpose: Inventory SKU catalog, stock balances, stock adjustments, and reorder alert helpers.

from datetime import datetime
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.core.security import (
    get_current_user,
    require_permission,
)
from HeyleysInventorySystem.backend.app.models.product import (
    Product,
    ProductCategory,
    UnitOfMeasure,
    Warehouse,
    StorageLocation,
)
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    StockMovement,
    ReorderAlert,
)
from HeyleysInventorySystem.backend.app.models.security import AuditLog

router = APIRouter(prefix="/inventory", tags=["Inventory Management"])


# ---------------------------------------------------------
# PYDANTIC SCHEMAS
# ---------------------------------------------------------

class InventoryCreateRequest(BaseModel):
    sku: str | None = Field(default=None, max_length=60)
    product_name: str = Field(min_length=2, max_length=200)
    category_name: str = Field(default="FMCG & Consumer", min_length=2, max_length=100)
    unit_abbreviation: str = Field(default="UNIT", min_length=1, max_length=20)
    warehouse_id: int | None = Field(default=None, gt=0)
    location_code: str = Field(default="BIN-A1", min_length=1, max_length=50)
    quantity_on_hand: float = Field(default=0.0, ge=0)
    reorder_level: float = Field(default=10.0, ge=0)
    unit_cost: float = Field(default=0.0, ge=0)
    selling_price: float = Field(default=0.0, ge=0)


class StockAdjustmentRequest(BaseModel):
    delta_quantity: float = Field(..., description="Positive to add stock, negative to deduct stock")
    movement_type: str = Field(default="ADJUSTMENT", max_length=30)
    reason: str | None = Field(default=None, max_length=255)


# ---------------------------------------------------------
# SHARED HELPERS (USED BY SALES, RETURNS & DASHBOARD)
# ---------------------------------------------------------

def _log_audit(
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


def ensure_inventory_defaults(
    db: Session,
) -> tuple[Warehouse, StorageLocation, ProductCategory, UnitOfMeasure]:
    """Ensure default warehouse, storage location, category, and unit exist in PostgreSQL."""
    wh = db.query(Warehouse).order_by(Warehouse.warehouse_id).first()
    if not wh:
        wh = Warehouse(
            warehouse_name="Central Distribution Hub A",
            address="Hayleys Advantis Primary Hub, Kelaniya",
            contact_no="+94112627000",
            is_active=True,
        )
        db.add(wh)
        db.flush()

    loc = (
        db.query(StorageLocation)
        .filter(StorageLocation.warehouse_id == wh.warehouse_id)
        .order_by(StorageLocation.location_id)
        .first()
    )
    if not loc:
        loc = StorageLocation(
            warehouse_id=wh.warehouse_id,
            location_code="BAY-A01",
            zone_name="Primary Ambient & Retail Staging",
            is_active=True,
        )
        db.add(loc)
        db.flush()

    cat = db.query(ProductCategory).order_by(ProductCategory.category_id).first()
    if not cat:
        cat = ProductCategory(
            category_name="FMCG & Consumer",
            description="Hayleys Consumer & Advantis distribution SKUs",
        )
        db.add(cat)
        db.flush()

    unit = db.query(UnitOfMeasure).order_by(UnitOfMeasure.unit_id).first()
    if not unit:
        unit = UnitOfMeasure(
            unit_name="Unit",
            abbreviation="UNIT",
        )
        db.add(unit)
        db.flush()

    db.commit()
    db.refresh(wh)
    db.refresh(loc)
    db.refresh(cat)
    db.refresh(unit)
    return wh, loc, cat, unit


def sync_reorder_alert(
    db: Session,
    balance: InventoryBalance,
    user_id: int | None = None,
):
    """Open a reorder alert when quantity_on_hand <= reorder_level; resolve when replenished."""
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
                    product_id=balance.product_id,
                    warehouse_id=balance.warehouse_id,
                    triggered_by_user_id=user_id,
                    alert_status="OPEN",
                )
            )
    else:
        if open_alert:
            open_alert.alert_status = "RESOLVED"


def _serialize_inventory_item(
    db: Session,
    prod: Product,
    cat: ProductCategory,
    unit: UnitOfMeasure,
    balance: InventoryBalance | None,
    default_wh: Warehouse,
    default_loc: StorageLocation,
) -> dict:
    wh = (
        db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first()
        if balance
        else default_wh
    ) or default_wh
    loc = (
        db.query(StorageLocation).filter(StorageLocation.location_id == balance.location_id).first()
        if balance
        else default_loc
    ) or default_loc

    qty = float(balance.quantity_on_hand) if balance else 0.0
    reorder = float(balance.reorder_level) if balance else 0.0
    cost = float(prod.unit_cost or 0.0)
    price = float(prod.selling_price or 0.0)

    if qty <= 0:
        status_label = "Out of Stock"
    elif qty <= reorder:
        status_label = "Low Stock"
    else:
        status_label = "In Stock"

    return {
        "balance_id": balance.balance_id if balance else None,
        "product_id": prod.product_id,
        "sku": prod.sku,
        "product_name": prod.product_name,
        "category_id": cat.category_id,
        "category_name": cat.category_name,
        "unit_id": unit.unit_id,
        "unit_name": unit.unit_name,
        "unit_abbreviation": unit.abbreviation,
        "warehouse_id": wh.warehouse_id,
        "warehouse_name": wh.warehouse_name,
        "location_id": loc.location_id,
        "location_code": loc.location_code,
        "quantity_on_hand": qty,
        "reorder_level": reorder,
        "unit_cost": cost,
        "selling_price": price,
        "stock_status": status_label,
        "is_active": prod.is_active,
    }


# ---------------------------------------------------------
# INVENTORY ENDPOINTS
# ---------------------------------------------------------

@router.get("")
def list_inventory(
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:view")),
):
    """Return active SKUs joined with live inventory balances, warehouse, and bin details."""
    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)

    query = (
        db.query(Product, ProductCategory, UnitOfMeasure)
        .join(ProductCategory, Product.category_id == ProductCategory.category_id)
        .join(UnitOfMeasure, Product.unit_id == UnitOfMeasure.unit_id)
        .filter(Product.is_active.is_(True))
    )

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            Product.product_name.ilike(pattern)
            | Product.sku.ilike(pattern)
            | ProductCategory.category_name.ilike(pattern)
        )

    rows = query.order_by(Product.product_id.desc()).all()
    results = []
    for prod, cat, unit in rows:
        balance = (
            db.query(InventoryBalance)
            .filter(InventoryBalance.product_id == prod.product_id)
            .first()
        )
        results.append(
            _serialize_inventory_item(db, prod, cat, unit, balance, default_wh, default_loc)
        )
    return results


@router.post("", status_code=status.HTTP_201_CREATED)
def create_inventory_sku(
    payload: InventoryCreateRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:create")),
):
    """Create a new SKU product and initialize its warehouse inventory balance."""
    default_wh, default_loc, fallback_cat, fallback_unit = ensure_inventory_defaults(db)

    sku_code = (
        payload.sku.strip().upper()
        if payload.sku and payload.sku.strip()
        else f"SKU-{datetime.now().strftime('%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    )
    if db.query(Product).filter(Product.sku == sku_code).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"SKU '{sku_code}' already exists.",
        )

    cat = (
        db.query(ProductCategory)
        .filter(ProductCategory.category_name.ilike(payload.category_name.strip()))
        .first()
    )
    if not cat:
        cat = ProductCategory(
            category_name=payload.category_name.strip(),
            description="Auto-created during SKU registration",
        )
        db.add(cat)
        db.flush()

    abbr = payload.unit_abbreviation.strip().upper()
    unit = (
        db.query(UnitOfMeasure)
        .filter(UnitOfMeasure.abbreviation.ilike(abbr))
        .first()
    )
    if not unit:
        unit = UnitOfMeasure(
            unit_name=abbr.title(),
            abbreviation=abbr,
        )
        db.add(unit)
        db.flush()

    wh = (
        db.query(Warehouse).filter(Warehouse.warehouse_id == payload.warehouse_id).first()
        if payload.warehouse_id
        else default_wh
    ) or default_wh

    loc = (
        db.query(StorageLocation)
        .filter(
            StorageLocation.warehouse_id == wh.warehouse_id,
            StorageLocation.location_code.ilike(payload.location_code.strip()),
        )
        .first()
    )
    if not loc:
        loc = StorageLocation(
            warehouse_id=wh.warehouse_id,
            location_code=payload.location_code.strip().upper(),
            zone_name="Assigned Storage Bin",
            is_active=True,
        )
        db.add(loc)
        db.flush()

    product = Product(
        sku=sku_code,
        product_name=payload.product_name.strip(),
        category_id=cat.category_id,
        unit_id=unit.unit_id,
        unit_cost=payload.unit_cost,
        selling_price=payload.selling_price,
        is_active=True,
    )
    db.add(product)
    db.flush()

    balance = InventoryBalance(
        product_id=product.product_id,
        warehouse_id=wh.warehouse_id,
        location_id=loc.location_id,
        quantity_on_hand=payload.quantity_on_hand,
        reorder_level=payload.reorder_level,
    )
    db.add(balance)
    db.flush()

    if payload.quantity_on_hand > 0:
        db.add(
            StockMovement(
                product_id=product.product_id,
                warehouse_id=wh.warehouse_id,
                location_id=loc.location_id,
                user_id=current_user["user_id"],
                movement_type="IN",
                quantity=payload.quantity_on_hand,
                reference_type_id=product.product_id,
            )
        )

    sync_reorder_alert(db, balance, current_user["user_id"])
    _log_audit(db, current_user["user_id"], "INVENTORY_SKU_CREATED", "products", product.product_id)

    db.commit()
    db.refresh(product)
    db.refresh(balance)
    return _serialize_inventory_item(db, product, cat, unit, balance, default_wh, default_loc)


@router.patch("/{product_id}/adjust")
def adjust_inventory_stock(
    product_id: int,
    payload: StockAdjustmentRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:adjust")),
):
    """Adjust stock quantity on hand (+ or -) and record a StockMovement entry."""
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
        .filter(InventoryBalance.product_id == product_id)
        .first()
    )
    if not balance:
        balance = InventoryBalance(
            product_id=product_id,
            warehouse_id=default_wh.warehouse_id,
            location_id=default_loc.location_id,
            quantity_on_hand=0.0,
            reorder_level=10.0,
        )
        db.add(balance)
        db.flush()

    delta = float(payload.delta_quantity)
    if delta == 0:
        raise HTTPException(status_code=400, detail="Adjustment quantity cannot be zero.")

    next_qty = round(float(balance.quantity_on_hand or 0) + delta, 3)
    if next_qty < 0:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient stock. Current balance: {float(balance.quantity_on_hand or 0):g}.",
        )

    balance.quantity_on_hand = next_qty
    db.add(
        StockMovement(
            product_id=product_id,
            warehouse_id=balance.warehouse_id,
            location_id=balance.location_id or default_loc.location_id,
            user_id=current_user["user_id"],
            movement_type=payload.movement_type.strip().upper()[:30] or "ADJUSTMENT",
            quantity=delta,
            reference_type_id=product_id,
        )
    )
    sync_reorder_alert(db, balance, current_user["user_id"])
    _log_audit(db, current_user["user_id"], "INVENTORY_STOCK_ADJUSTED", "inventory_balances", balance.balance_id)

    db.commit()
    db.refresh(balance)
    return _serialize_inventory_item(db, prod, cat, unit, balance, default_wh, default_loc)