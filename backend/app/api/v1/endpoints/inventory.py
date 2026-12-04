# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/inventory.py
# Purpose: Inventory SKU catalog, stock balances, adjustments, movements, CSV export, and reorder alerts.

import csv
import io
from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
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
from HeyleysInventorySystem.backend.app.models.security import User, AuditLog
from HeyleysInventorySystem.backend.app.schemas.inventory import (
    CategoryOption,
    UnitOption,
    WarehouseOption,
    LocationOption,
    InventoryMetaResponse,
    InventoryItemCreate,
    InventoryItemUpdate,
    StockAdjustRequest,
    InventoryItemResponse,
    StockMovementResponse,
)

router = APIRouter(prefix="/inventory", tags=["Inventory Management"])

VALID_MOVEMENT_TYPES = {"IN", "OUT", "ADJUSTMENT", "TRANSFER", "RETURN"}


class PatchStockAdjustRequest(BaseModel):
    delta: float | None = None
    delta_quantity: float | None = None
    movement_type: str = Field(default="ADJUSTMENT", max_length=20)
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
    dirty = False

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
        dirty = True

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
            description="Primary Ambient & Retail Staging",
            is_active=True,
        )
        db.add(loc)
        db.flush()
        dirty = True

    cat = db.query(ProductCategory).order_by(ProductCategory.category_id).first()
    if not cat:
        cat = ProductCategory(
            category_name="FMCG & Consumer",
            description="Hayleys Consumer & Advantis distribution SKUs",
        )
        db.add(cat)
        db.flush()
        dirty = True

    unit = db.query(UnitOfMeasure).order_by(UnitOfMeasure.unit_id).first()
    if not unit:
        unit = UnitOfMeasure(
            unit_name="Unit",
            abbreviation="UNIT",
            is_active=True,
        )
        db.add(unit)
        db.flush()
        dirty = True

    if dirty:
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
            target_user_id = user_id
            if target_user_id is None:
                first_user = db.query(User.user_id).order_by(User.user_id).first()
                target_user_id = first_user[0] if first_user else None
            if target_user_id is not None:
                db.add(
                    ReorderAlert(
                        balance_id=balance.balance_id,
                        created_for_user_id=target_user_id,
                        alert_status="OPEN",
                        triggered_quantity=qty,
                    )
                )
        else:
            open_alert.triggered_quantity = qty
    else:
        if open_alert:
            open_alert.alert_status = "RESOLVED"
            open_alert.resolved_at = datetime.now(timezone.utc)


def _serialize_inventory_item(
    db: Session,
    prod: Product,
    cat: ProductCategory,
    unit: UnitOfMeasure,
    balance: InventoryBalance | None,
    default_wh: Warehouse,
    default_loc: StorageLocation,
) -> InventoryItemResponse:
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
    valuation = round(qty * cost, 2)
    margin_percent = round(((price - cost) / price) * 100, 1) if price > 0 else 0.0

    if qty <= 0:
        health_status = "Out of Stock"
    elif qty <= reorder:
        health_status = "Critical"
    else:
        health_status = "Healthy"

    return InventoryItemResponse(
        product_id=prod.product_id,
        balance_id=balance.balance_id if balance else None,
        sku=prod.sku,
        product_name=prod.product_name,
        category_id=cat.category_id,
        category_name=cat.category_name,
        unit_id=unit.unit_id,
        unit_abbreviation=unit.abbreviation,
        warehouse_id=wh.warehouse_id,
        warehouse_name=wh.warehouse_name,
        location_id=loc.location_id,
        location_code=loc.location_code,
        quantity_on_hand=qty,
        reorder_level=reorder,
        unit_cost=cost,
        selling_price=price,
        valuation=valuation,
        margin_percent=margin_percent,
        health_status=health_status,
        is_active=prod.is_active,
    )


def _resolve_category(
    db: Session,
    category_id: int | None,
    category_name: str | None,
    fallback_cat: ProductCategory,
) -> ProductCategory:
    if category_id:
        cat = db.query(ProductCategory).filter(ProductCategory.category_id == category_id).first()
        if cat:
            return cat
    if category_name and category_name.strip():
        clean_name = category_name.strip()
        cat = (
            db.query(ProductCategory)
            .filter(ProductCategory.category_name.ilike(clean_name))
            .first()
        )
        if not cat:
            cat = ProductCategory(
                category_name=clean_name,
                description="Auto-created during SKU registration",
            )
            db.add(cat)
            db.flush()
        return cat
    return fallback_cat


def _resolve_location(
    db: Session,
    warehouse_id: int,
    location_id: int | None,
    location_code: str | None,
    fallback_loc: StorageLocation,
) -> StorageLocation:
    if location_id:
        loc = db.query(StorageLocation).filter(StorageLocation.location_id == location_id).first()
        if loc:
            return loc
    if location_code and location_code.strip():
        clean_code = location_code.strip()
        loc = (
            db.query(StorageLocation)
            .filter(
                StorageLocation.warehouse_id == warehouse_id,
                StorageLocation.location_code.ilike(clean_code),
            )
            .first()
        )
        if not loc:
            loc = StorageLocation(
                warehouse_id=warehouse_id,
                location_code=clean_code,
                description="Assigned Storage Bin",
                is_active=True,
            )
            db.add(loc)
            db.flush()
        return loc
    return fallback_loc


# ---------------------------------------------------------
# 1. METADATA, MOVEMENTS & CSV EXPORT
# ---------------------------------------------------------

@router.get("/meta", response_model=InventoryMetaResponse)
def get_inventory_metadata(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """Return active categories, units, warehouses, and bin locations for SKU forms."""
    ensure_inventory_defaults(db)
    categories = db.query(ProductCategory).order_by(ProductCategory.category_name).all()
    units = (
        db.query(UnitOfMeasure)
        .filter(UnitOfMeasure.is_active.is_(True))
        .order_by(UnitOfMeasure.unit_name)
        .all()
    )
    warehouses = (
        db.query(Warehouse)
        .filter(Warehouse.is_active.is_(True))
        .order_by(Warehouse.warehouse_id)
        .all()
    )
    locations = (
        db.query(StorageLocation)
        .filter(StorageLocation.is_active.is_(True))
        .order_by(StorageLocation.location_code)
        .all()
    )

    return InventoryMetaResponse(
        categories=[CategoryOption.model_validate(c) for c in categories],
        units=[UnitOption.model_validate(u) for u in units],
        warehouses=[WarehouseOption.model_validate(w) for w in warehouses],
        locations=[LocationOption.model_validate(l) for l in locations],
    )


@router.get("/movements", response_model=list[StockMovementResponse])
def list_stock_movements(
    product_id: int | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:view")),
):
    """Return recent stock movement ledger entries."""
    query = (
        db.query(StockMovement, Product, Warehouse, StorageLocation, User)
        .join(Product, StockMovement.product_id == Product.product_id)
        .join(Warehouse, StockMovement.warehouse_id == Warehouse.warehouse_id)
        .join(StorageLocation, StockMovement.location_id == StorageLocation.location_id)
        .outerjoin(User, StockMovement.user_id == User.user_id)
    )
    if product_id:
        query = query.filter(StockMovement.product_id == product_id)

    rows = query.order_by(StockMovement.movement_id.desc()).limit(limit).all()
    return [
        StockMovementResponse(
            movement_id=m.movement_id,
            product_id=p.product_id,
            sku=p.sku,
            product_name=p.product_name,
            movement_type=m.movement_type,
            quantity=float(m.quantity),
            warehouse_name=w.warehouse_name,
            location_code=l.location_code,
            performed_by=u.full_name if u else "System",
            created_at=m.created_at,
        )
        for m, p, w, l, u in rows
    ]


@router.get("/export")
def export_inventory_csv(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:export")),
):
    """Export active inventory catalog and stock valuation as CSV."""
    items = list_inventory(search=None, db=db, current_user=current_user)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "SKU",
        "Product Name",
        "Category",
        "Warehouse",
        "Bin Location",
        "Available Qty",
        "Unit",
        "Reorder Level",
        "Unit Cost (Rs.)",
        "Selling Price (Rs.)",
        "Valuation (Rs.)",
        "Health Status",
    ])
    for item in items:
        writer.writerow([
            item.sku,
            item.product_name,
            item.category_name,
            item.warehouse_name,
            item.location_code,
            item.quantity_on_hand,
            item.unit_abbreviation,
            item.reorder_level,
            f"{item.unit_cost:.2f}",
            f"{item.selling_price:.2f}",
            f"{item.valuation:.2f}",
            item.health_status,
        ])

    _log_audit(db, current_user["user_id"], "INVENTORY_EXPORTED", "products", None)
    db.commit()

    output.seek(0)
    filename = f"Hayleys_Inventory_Catalog_{datetime.now().strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------
# 2. INVENTORY CRUD & STOCK ADJUSTMENT ENDPOINTS
# ---------------------------------------------------------

@router.get("", response_model=list[InventoryItemResponse])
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
    results: list[InventoryItemResponse] = []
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


@router.post("", response_model=InventoryItemResponse, status_code=status.HTTP_201_CREATED)
def create_inventory_sku(
    payload: InventoryItemCreate,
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

    cat = _resolve_category(db, payload.category_id, payload.category_name, fallback_cat)
    unit = (
        db.query(UnitOfMeasure).filter(UnitOfMeasure.unit_id == payload.unit_id).first()
        if payload.unit_id
        else fallback_unit
    ) or fallback_unit

    wh = (
        db.query(Warehouse).filter(Warehouse.warehouse_id == payload.warehouse_id).first()
        if payload.warehouse_id
        else default_wh
    ) or default_wh

    loc = _resolve_location(
        db, wh.warehouse_id, payload.location_id, payload.location_code, default_loc
    )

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

    initial_qty = float(payload.initial_quantity or 0.0)
    balance = InventoryBalance(
        product_id=product.product_id,
        warehouse_id=wh.warehouse_id,
        location_id=loc.location_id,
        quantity_on_hand=initial_qty,
        reorder_level=float(payload.reorder_level or 0.0),
    )
    db.add(balance)
    db.flush()

    if initial_qty > 0:
        db.add(
            StockMovement(
                product_id=product.product_id,
                warehouse_id=wh.warehouse_id,
                location_id=loc.location_id,
                user_id=current_user["user_id"],
                movement_type="IN",
                quantity=initial_qty,
                reference_type_id=product.product_id,
            )
        )

    sync_reorder_alert(db, balance, current_user["user_id"])
    _log_audit(db, current_user["user_id"], "INVENTORY_SKU_CREATED", "products", product.product_id)

    db.commit()
    db.refresh(product)
    db.refresh(balance)
    return _serialize_inventory_item(db, product, cat, unit, balance, default_wh, default_loc)


@router.put("/{product_id}", response_model=InventoryItemResponse)
def update_inventory_sku(
    product_id: int,
    payload: InventoryItemUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:edit")),
):
    """Update existing SKU details, pricing, bin location, and reorder threshold."""
    default_wh, default_loc, fallback_cat, fallback_unit = ensure_inventory_defaults(db)

    prod = db.query(Product).filter(Product.product_id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product SKU not found.")

    if payload.sku is not None:
        clean_sku = payload.sku.strip().upper()
        conflict = (
            db.query(Product)
            .filter(Product.sku == clean_sku, Product.product_id != product_id)
            .first()
        )
        if conflict:
            raise HTTPException(status_code=400, detail=f"SKU '{clean_sku}' already exists.")
        prod.sku = clean_sku

    if payload.product_name is not None:
        prod.product_name = payload.product_name.strip()

    if payload.category_id is not None or payload.category_name is not None:
        cat = _resolve_category(db, payload.category_id, payload.category_name, fallback_cat)
        prod.category_id = cat.category_id

    if payload.unit_id is not None:
        unit = db.query(UnitOfMeasure).filter(UnitOfMeasure.unit_id == payload.unit_id).first()
        if unit:
            prod.unit_id = unit.unit_id

    if payload.unit_cost is not None:
        prod.unit_cost = payload.unit_cost

    if payload.selling_price is not None:
        prod.selling_price = payload.selling_price

    if payload.is_active is not None:
        prod.is_active = payload.is_active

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
            reorder_level=float(payload.reorder_level or 10.0),
        )
        db.add(balance)
        db.flush()

    if payload.warehouse_id is not None:
        wh = db.query(Warehouse).filter(Warehouse.warehouse_id == payload.warehouse_id).first()
        if wh:
            balance.warehouse_id = wh.warehouse_id

    if payload.location_id is not None or payload.location_code is not None:
        loc = _resolve_location(
            db, balance.warehouse_id, payload.location_id, payload.location_code, default_loc
        )
        balance.location_id = loc.location_id

    if payload.reorder_level is not None:
        balance.reorder_level = float(payload.reorder_level)

    sync_reorder_alert(db, balance, current_user["user_id"])
    _log_audit(db, current_user["user_id"], "INVENTORY_SKU_UPDATED", "products", prod.product_id)

    db.commit()
    db.refresh(prod)
    db.refresh(balance)

    cat = db.query(ProductCategory).filter(ProductCategory.category_id == prod.category_id).first() or fallback_cat
    unit = db.query(UnitOfMeasure).filter(UnitOfMeasure.unit_id == prod.unit_id).first() or fallback_unit
    return _serialize_inventory_item(db, prod, cat, unit, balance, default_wh, default_loc)


@router.delete("/{product_id}")
def deactivate_inventory_sku(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:edit")),
):
    """Soft-delete (deactivate) a SKU so historical orders and stock movements remain intact."""
    prod = db.query(Product).filter(Product.product_id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product SKU not found.")

    prod.is_active = False
    _log_audit(db, current_user["user_id"], "INVENTORY_SKU_DEACTIVATED", "products", prod.product_id)
    db.commit()
    return {"status": "deactivated", "product_id": product_id}


def _apply_stock_adjustment(
    db: Session,
    product_id: int,
    delta: float,
    movement_type: str,
    user_id: int,
) -> InventoryItemResponse:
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

    if delta == 0:
        raise HTTPException(status_code=400, detail="Adjustment quantity cannot be zero.")

    next_qty = round(float(balance.quantity_on_hand or 0) + delta, 3)
    if next_qty < 0:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient stock. Current balance: {float(balance.quantity_on_hand or 0):g}.",
        )

    clean_type = movement_type.strip().upper()
    if clean_type not in VALID_MOVEMENT_TYPES:
        clean_type = "ADJUSTMENT"

    balance.quantity_on_hand = next_qty
    db.add(
        StockMovement(
            product_id=product_id,
            warehouse_id=balance.warehouse_id,
            location_id=balance.location_id or default_loc.location_id,
            user_id=user_id,
            movement_type=clean_type,
            quantity=delta,
            reference_type_id=product_id,
        )
    )
    sync_reorder_alert(db, balance, user_id)
    _log_audit(db, user_id, "INVENTORY_STOCK_ADJUSTED", "inventory_balances", balance.balance_id)

    db.commit()
    db.refresh(balance)
    return _serialize_inventory_item(db, prod, cat, unit, balance, default_wh, default_loc)


@router.post("/adjust", response_model=InventoryItemResponse)
def batch_adjust_inventory_stock(
    payload: StockAdjustRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:adjust")),
):
    """Adjust stock quantity on hand by product_id or sku (used by BatchAdjustStock modal)."""
    target_product_id = payload.product_id
    if target_product_id is None and payload.sku:
        prod = db.query(Product).filter(Product.sku == payload.sku.strip()).first()
        if prod:
            target_product_id = prod.product_id

    if target_product_id is None:
        raise HTTPException(status_code=404, detail="Target SKU / Product not found.")

    return _apply_stock_adjustment(
        db=db,
        product_id=target_product_id,
        delta=float(payload.delta),
        movement_type="ADJUSTMENT",
        user_id=current_user["user_id"],
    )


@router.patch("/{product_id}/adjust", response_model=InventoryItemResponse)
def adjust_inventory_stock(
    product_id: int,
    payload: PatchStockAdjustRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("inventory:adjust")),
):
    """Adjust stock quantity on hand (+ or -) for a specific product_id."""
    delta = payload.delta if payload.delta is not None else payload.delta_quantity
    if delta is None:
        raise HTTPException(status_code=400, detail="delta or delta_quantity is required.")

    return _apply_stock_adjustment(
        db=db,
        product_id=product_id,
        delta=float(delta),
        movement_type=payload.movement_type,
        user_id=current_user["user_id"],
    )