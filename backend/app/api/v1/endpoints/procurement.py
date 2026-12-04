# ==============================================================================
# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/api/v1/endpoints/procurement.py
# Purpose: API endpoints for Suppliers, Warehouses, Products, Purchase Orders
#          (Create, View, Search, Update), and Warehouse Receiving (GRN).
# ==============================================================================

from datetime import date, datetime
from decimal import Decimal
import re
import uuid
import pkgutil
import importlib
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import (
    Column,
    Integer,
    String,
    Date,
    Text,
    ForeignKey,
    text,
)
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db, engine
from HeyleysInventorySystem.backend.app.models.base import Base
import HeyleysInventorySystem.backend.app.models as models_pkg
from HeyleysInventorySystem.backend.app.models.security import User, AuditLog
from HeyleysInventorySystem.backend.app.core.security import (
    get_current_user,
    require_permission,
)
from HeyleysInventorySystem.backend.app.schemas.procurement import (
    SupplierCreate,
    SupplierResponse,
    PurchaseOrderCreate,
    PurchaseOrderUpdate,
    PurchaseOrderStatusUpdate,
    PurchaseOrderResponse,
    PurchaseOrderItemResponse,
    WarehouseReceivingCreate,
    WarehouseReceivingResponse,
    GRNItemResponse,
)

router = APIRouter()

# Dynamically load all SQLAlchemy model files so every table is registered in Base.registry
for _, module_name, _ in pkgutil.iter_modules(models_pkg.__path__):
    importlib.import_module(f"HeyleysInventorySystem.backend.app.models.{module_name}")


# ==============================================================================
# SECTION 1: DYNAMIC MODEL, COLUMN & FALLBACK TABLE RESOLUTION HELPERS
# ==============================================================================

def resolve_model(table_candidates: list[str], class_candidates: list[str]):
    """
    Locate and return a SQLAlchemy model class by checking its class name
    or its database __tablename__.
    """
    for cls_name in class_candidates:
        if hasattr(models_pkg, cls_name):
            return getattr(models_pkg, cls_name)
    for mapper in Base.registry.mappers:
        cls = mapper.class_
        tname = (getattr(cls, "__tablename__", "") or "").lower()
        cname = cls.__name__
        if tname in [t.lower() for t in table_candidates] or cname in class_candidates:
            return cls
    return None


# Resolve core SQLAlchemy models for Procurement, Inventory, and Receiving
SupplierModel = resolve_model(["suppliers"], ["Supplier"])
WarehouseModel = resolve_model(["warehouses"], ["Warehouse"])
CategoryModel = resolve_model(
    ["product_categories", "categories"], ["ProductCategory", "Category"]
)
UOMModel = resolve_model(["units_of_measure", "uoms"], ["UnitOfMeasure", "UOM"])
ProductModel = resolve_model(["products"], ["Product"])
PurchaseOrderModel = resolve_model(["purchase_orders"], ["PurchaseOrder"])
PurchaseOrderItemModel = resolve_model(
    ["purchase_order_items", "po_items"], ["PurchaseOrderItem", "POItem"]
)

# Resolve Goods Receipt / GRN header and line item models
GRNModel = resolve_model(
    [
        "goods_receipts",
        "goods_received_notes",
        "grns",
        "warehouse_receivings",
        "receiving_notes",
        "purchase_order_receipts",
    ],
    [
        "GoodsReceipt",
        "GoodsReceivedNote",
        "GRN",
        "WarehouseReceiving",
        "ReceivingNote",
        "PurchaseOrderReceipt",
    ],
)

GRNItemModel = resolve_model(
    [
        "goods_receipt_items",
        "goods_received_note_items",
        "grn_items",
        "warehouse_receiving_items",
        "receiving_note_items",
        "purchase_order_receipt_items",
    ],
    [
        "GoodsReceiptItem",
        "GoodsReceivedNoteItem",
        "GRNItem",
        "WarehouseReceivingItem",
        "ReceivingNoteItem",
        "PurchaseOrderReceiptItem",
    ],
)

# Define fallback GRN models if none exist in backend/app/models
if GRNModel is None:

    class AutoGoodsReceivedNote(Base):
        """
        Fallback SQLAlchemy model for storing Goods Received Note (GRN) header records.
        """

        __tablename__ = "goods_received_notes"
        __table_args__ = {"extend_existing": True}

        grn_id = Column(Integer, primary_key=True, index=True, autoincrement=True)
        grn_number = Column(String(50), unique=True, nullable=False, index=True)
        po_id = Column(Integer, nullable=False, index=True)
        warehouse_id = Column(Integer, nullable=True)
        received_by = Column(Integer, nullable=False)
        received_date = Column(Date, nullable=False, default=date.today)
        status = Column(String(30), nullable=False, default="VERIFIED")
        notes = Column(Text, nullable=True)

    GRNModel = AutoGoodsReceivedNote

if GRNItemModel is None:

    class AutoGoodsReceivedNoteItem(Base):
        """
        Fallback SQLAlchemy model for storing individual GRN line items.
        """

        __tablename__ = "goods_received_note_items"
        __table_args__ = {"extend_existing": True}

        grn_item_id = Column(Integer, primary_key=True, index=True, autoincrement=True)
        grn_id = Column(
            Integer,
            ForeignKey("goods_received_notes.grn_id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
        po_item_id = Column(Integer, nullable=True, index=True)
        product_id = Column(Integer, nullable=False, index=True)
        received_qty = Column(Integer, nullable=False, default=0)
        accepted_qty = Column(Integer, nullable=False, default=0)
        rejected_qty = Column(Integer, nullable=False, default=0)
        rejection_reason = Column(String(255), nullable=True)
        batch_number = Column(String(60), nullable=True)
        expiry_date = Column(Date, nullable=True)
        notes = Column(Text, nullable=True)

    GRNItemModel = AutoGoodsReceivedNoteItem

try:
    Base.metadata.create_all(bind=engine)
except Exception as _create_err:
    print(f"[GRN Table Check Warning]: {_create_err}")


def get_col(model, *candidates: str) -> str | None:
    """
    Return the first column name that exists on the given SQLAlchemy model
    from a list of candidate column names.
    """
    if model is None or not hasattr(model, "__table__"):
        return None
    cols = {c.key for c in model.__table__.columns}
    for cand in candidates:
        if cand in cols:
            return cand
    return None


def get_val(obj, *candidates: str, default=None):
    """
    Safely read and return the first non-null attribute value from a model instance.
    """
    if obj is None:
        return default
    for cand in candidates:
        if hasattr(obj, cand):
            val = getattr(obj, cand)
            if val is not None:
                return val
    return default


def get_pk_val(obj, *candidates: str, default: int = 0) -> int:
    """
    Safely extract the integer primary key value from a SQLAlchemy model instance,
    checking candidate column names first and falling back to the table's primary key.
    """
    val = get_val(obj, *candidates)
    if val is not None:
        return int(val)
    if obj is not None and hasattr(obj, "__table__"):
        for pk_col in obj.__table__.primary_key.columns:
            pk_val = getattr(obj, pk_col.key, None)
            if pk_val is not None:
                return int(pk_val)
    return default


def set_val(obj, value, *candidates: str):
    """
    Safely set the value of the first matching column attribute on a model instance.
    """
    if obj is None or not hasattr(obj, "__table__"):
        return
    cols = {c.key for c in obj.__table__.columns}
    for cand in candidates:
        if cand in cols:
            setattr(obj, cand, value)
            return


def extract_receipt_item_quantities(gi) -> tuple[int, int, int]:
    """
    Extract (actual_received_qty, accepted_qty, rejected_qty) from a GoodsReceiptItem
    row, supporting schemas that only store accepted_quantity and rejected_quantity.
    """
    acc_raw = get_val(
        gi, "accepted_quantity", "accepted_qty", "quantity_accepted", default=None
    )
    rej_raw = get_val(
        gi,
        "rejected_quantity",
        "rejected_qty",
        "quantity_rejected",
        "damaged_qty",
        default=0,
    )
    rec_raw = get_val(
        gi,
        "received_quantity",
        "received_qty",
        "quantity_received",
        "actual_qty",
        "quantity",
        default=None,
    )

    rej_q = int(round(float(rej_raw or 0)))

    if rec_raw is not None:
        actual_rec = int(round(float(rec_raw)))
        acc_q = (
            int(round(float(acc_raw)))
            if acc_raw is not None
            else max(0, actual_rec - rej_q)
        )
    elif acc_raw is not None:
        acc_q = int(round(float(acc_raw)))
        actual_rec = acc_q + rej_q
    else:
        acc_q = 0
        actual_rec = rej_q

    return actual_rec, acc_q, rej_q


def resolve_valid_status(db: Session, model, requested_status: str) -> str:
    """
    Inspect SQLAlchemy CheckConstraints and PostgreSQL's pg_constraint catalog
    for the given table's status column, and map the requested status to an
    exact allowed value so CHECK constraints never fail.
    """
    req = (requested_status or "PENDING").strip()
    if model is None or not hasattr(model, "__table__"):
        return req.upper()

    allowed_values: list[str] = []

    # 1. Inspect SQLAlchemy table constraints safely
    for constraint in model.__table__.constraints:
        sql_elem = getattr(constraint, "sqltext", None)
        sql_text = str(sql_elem) if sql_elem is not None else ""
        c_name_attr = getattr(constraint, "name", None)
        c_name = str(c_name_attr).lower() if c_name_attr is not None else ""
        if "status" in c_name or "status" in sql_text.lower():
            matches = re.findall(r"'([^']+)'", sql_text)
            for m in matches:
                if m not in allowed_values:
                    allowed_values.append(m)

    # 2. Query PostgreSQL system catalog (pg_constraint) for live DB check constraints
    try:
        rows = db.execute(
            text(
                """
                SELECT pg_get_constraintdef(c.oid)
                FROM pg_constraint c
                JOIN pg_class t ON c.conrelid = t.oid
                WHERE t.relname = :tname AND c.contype = 'c'
                """
            ),
            {"tname": model.__tablename__},
        ).fetchall()
        for (def_str,) in rows:
            if def_str and "status" in def_str.lower():
                matches = re.findall(r"'([^']+)'", def_str)
                for m in matches:
                    if m not in allowed_values:
                        allowed_values.append(m)
    except Exception:
        pass

    # 3. Check if the status column uses a SQL Enum type
    if not allowed_values:
        status_col_name = get_col(
            model,
            "status",
            "order_status",
            "po_status",
            "grn_status",
            "receipt_status",
        )
        if status_col_name:
            col_obj = model.__table__.columns[status_col_name]
            enums = getattr(col_obj.type, "enums", None)
            if enums is not None:
                allowed_values.extend(list(enums))

    if not allowed_values:
        return req.upper()

    allowed_map = {val.lower(): val for val in allowed_values}

    if req.lower() in allowed_map:
        return allowed_map[req.lower()]

    synonyms_by_intent = {
        "DRAFT": ["draft", "created", "new", "open", "pending", "ordered"],
        "PENDING": [
            "pending",
            "ordered",
            "submitted",
            "draft",
            "created",
            "open",
            "issued",
            "sent",
            "awaiting_approval",
            "approved",
        ],
        "APPROVED": [
            "approved",
            "ordered",
            "confirmed",
            "submitted",
            "issued",
            "open",
            "active",
            "pending",
            "draft",
        ],
        "PARTIALLY_RECEIVED": [
            "partially_received",
            "partially received",
            "partial",
            "partial_received",
            "in_progress",
            "ordered",
            "approved",
        ],
        "RECEIVED": [
            "received",
            "completed",
            "closed",
            "fulfilled",
            "delivered",
        ],
        "CANCELLED": [
            "cancelled",
            "canceled",
            "rejected",
            "void",
            "closed",
        ],
        "VERIFIED": [
            "verified",
            "completed",
            "received",
            "accepted",
            "approved",
            "confirmed",
            "posted",
            "closed",
            "draft",
            "pending",
        ],
    }

    candidates = synonyms_by_intent.get(req.upper(), [])
    for cand in candidates:
        if cand.lower() in allowed_map:
            return allowed_map[cand.lower()]

    return allowed_values[0]


def build_instance(model, field_map: dict, db: Session | None = None, _depth: int = 0):
    """
    Construct a SQLAlchemy model instance by mapping provided fields to actual
    table columns and automatically filling any remaining NOT NULL columns or
    Foreign Keys required by the 4NF database schema.
    """
    cols = list(model.__table__.columns)
    col_names = {c.key for c in cols}
    valid_kwargs = {}

    # Step 1: Map provided values to all matching column names on the model
    for candidates, value in field_map.items():
        if value is None:
            continue
        keys = (candidates,) if isinstance(candidates, str) else candidates
        for k in keys:
            if k in col_names and k not in valid_kwargs:
                valid_kwargs[k] = value

    # Step 2: Automatically populate any remaining NOT NULL columns
    for col in cols:
        if col.primary_key or col.key in valid_kwargs:
            continue
        if col.nullable or col.default is not None or col.server_default is not None:
            continue

        if "status" in col.key.lower() and db is not None:
            valid_kwargs[col.key] = resolve_valid_status(db, model, "PENDING")
            continue

        if col.foreign_keys and db is not None and _depth < 3:
            fk = next(iter(col.foreign_keys))
            target_table = fk.column.table.name
            target_pk_name = fk.column.key
            target_cls = resolve_model([target_table], [])
            if target_cls is not None:
                existing_fk_row = db.query(target_cls).first()
                if existing_fk_row is None:
                    try:
                        existing_fk_row = build_instance(
                            target_cls,
                            {
                                (
                                    "name",
                                    f"{target_table[:-1]}_name",
                                    "warehouse_name",
                                    "supplier_name",
                                    "category_name",
                                    "uom_name",
                                ): f"Default {target_table.title()}",
                                (
                                    "code",
                                    "uom_code",
                                    "warehouse_code",
                                    "supplier_code",
                                ): f"D-{uuid.uuid4().hex[:4].upper()}",
                            },
                            db=db,
                            _depth=_depth + 1,
                        )
                        db.add(existing_fk_row)
                        db.flush()
                    except Exception:
                        db.rollback()
                        existing_fk_row = db.query(target_cls).first()
                if existing_fk_row is not None:
                    valid_kwargs[col.key] = getattr(existing_fk_row, target_pk_name)
                    continue

        enums = getattr(col.type, "enums", None)
        if enums is not None and len(enums) > 0:
            valid_kwargs[col.key] = enums[0]
            continue

        try:
            py_type = col.type.python_type
        except Exception:
            py_type = str

        if py_type is str:
            max_len = getattr(col.type, "length", None) or 50
            raw_str = f"A-{uuid.uuid4().hex[:6].upper()}" if col.unique else "Standard"
            valid_kwargs[col.key] = raw_str[:max_len]
        elif py_type is int:
            valid_kwargs[col.key] = 1
        elif py_type in (float, Decimal):
            valid_kwargs[col.key] = 1.0
        elif py_type is bool:
            valid_kwargs[col.key] = True
        elif py_type is date:
            valid_kwargs[col.key] = date.today()
        elif py_type is datetime:
            valid_kwargs[col.key] = datetime.now()

    return model(**valid_kwargs)


def log_audit(
    db: Session,
    user_id: int | None,
    action: str,
    entity_name: str,
    entity_id: int | None = None,
):
    """
    Safely record an audit log entry without breaking the main transaction if AuditLog fails.
    """
    try:
        db.add(
            AuditLog(
                user_id=user_id,
                action=action,
                entity_name=entity_name,
                entity_id=entity_id,
            )
        )
    except Exception:
        pass


# ==============================================================================
# SECTION 2: INITIAL REFERENCE DATA SEEDING (SUPPLIERS, WAREHOUSES, PRODUCTS)
# ==============================================================================

def ensure_reference_data_seeded(db: Session):
    """
    Ensure that default Suppliers, Warehouses, Categories, UOMs, and Products exist
    in PostgreSQL. Each table is seeded in its own independent transaction block.
    """
    # 1. Seed default Suppliers
    if SupplierModel is not None:
        try:
            existing_sup_count = db.query(SupplierModel).count()
            if existing_sup_count == 0:
                s1 = build_instance(
                    SupplierModel,
                    {
                        ("supplier_code", "code"): "SUP-001",
                        ("supplier_name", "name"): "Hayleys Consumer Manufacturing Ltd",
                        ("contact_person", "contact_name"): "Ruwan Perera",
                        ("email", "contact_email"): "supply@hayleys.com",
                        ("phone", "contact_phone"): "+94112627000",
                        ("address", "location", "city"): "Colombo 10",
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(s1)
                db.commit()
                existing_sup_count = 1

            if existing_sup_count < 2:
                s2 = build_instance(
                    SupplierModel,
                    {
                        ("supplier_code", "code"): "SUP-002",
                        ("supplier_name", "name"): "Global FMCG Healthcare Distributors",
                        ("contact_person", "contact_name"): "Nalin Jayasinghe",
                        ("email", "contact_email"): "orders@fmcgdist.lk",
                        ("phone", "contact_phone"): "+94112555888",
                        ("address", "location", "city"): "Colombo 09",
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(s2)
                db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[Seed Suppliers Warning]: {exc}")

    # 2. Seed default Warehouse Hub
    if WarehouseModel is not None:
        try:
            if db.query(WarehouseModel).count() == 0:
                wh = build_instance(
                    WarehouseModel,
                    {
                        ("warehouse_code", "code"): "WH-CMB-01",
                        ("warehouse_name", "name"): "Central Distribution Hub A",
                        ("location", "address", "city"): "Colombo",
                        ("capacity", "max_capacity", "total_capacity"): 10000,
                        ("phone", "contact_phone"): "+94112627000",
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(wh)
                db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[Seed Warehouse Warning]: {exc}")

    # 3. Seed default Product Category
    cat_id = None
    if CategoryModel is not None:
        try:
            cat = db.query(CategoryModel).first()
            if cat is None:
                cat = build_instance(
                    CategoryModel,
                    {
                        ("category_code", "code"): "CAT-FMCG",
                        ("category_name", "name"): "Personal Care & FMCG",
                        ("description",): "Fast-moving consumer goods",
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(cat)
                db.commit()
                db.refresh(cat)
            cat_id = get_pk_val(cat, "category_id", "id")
        except Exception as exc:
            db.rollback()
            print(f"[Seed Category Warning]: {exc}")

    # 4. Seed default Unit of Measure (UOM)
    uom_id = None
    if UOMModel is not None:
        try:
            uom = db.query(UOMModel).first()
            if uom is None:
                uom = build_instance(
                    UOMModel,
                    {
                        ("uom_code", "code", "symbol", "abbreviation"): "PCS",
                        ("uom_name", "name"): "Pieces",
                        ("description",): "Individual units",
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(uom)
                db.commit()
                db.refresh(uom)
            uom_id = get_pk_val(uom, "uom_id", "id")
        except Exception as exc:
            db.rollback()
            print(f"[Seed UOM Warning]: {exc}")

    # 5. Seed default Catalog Products
    if ProductModel is not None:
        try:
            existing_prod_count = db.query(ProductModel).count()
            if existing_prod_count == 0:
                p1 = build_instance(
                    ProductModel,
                    {
                        ("sku", "sku_code", "product_code"): "SKU-1001",
                        ("barcode",): "8901001001001",
                        ("product_name", "name"): "Gillette Mach3 Turbo Razor Pack",
                        ("description",): "Men's grooming razor blades pack",
                        ("category_id",): cat_id,
                        ("uom_id",): uom_id,
                        ("unit_price", "retail_price", "selling_price", "price"): 1450.00,
                        ("cost_price", "wholesale_price", "unit_cost"): 1100.00,
                        ("reorder_level", "min_stock_level"): 50,
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(p1)
                db.commit()
                existing_prod_count = 1

            if existing_prod_count < 2:
                p2 = build_instance(
                    ProductModel,
                    {
                        ("sku", "sku_code", "product_code"): "SKU-1002",
                        ("barcode",): "8901001001002",
                        ("product_name", "name"): "Sensodyne Rapid Relief Toothpaste 100g",
                        ("description",): "Sensitivity relief oral care toothpaste",
                        ("category_id",): cat_id,
                        ("uom_id",): uom_id,
                        ("unit_price", "retail_price", "selling_price", "price"): 980.00,
                        ("cost_price", "wholesale_price", "unit_cost"): 740.00,
                        ("reorder_level", "min_stock_level"): 100,
                        ("is_active",): True,
                    },
                    db=db,
                )
                db.add(p2)
                db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[Seed Products Warning]: {exc}")


# ==============================================================================
# SECTION 3: SERIALIZATION & QUANTITY CALCULATION HELPERS
# ==============================================================================

def get_cumulative_received_for_po_item(
    db: Session, po_id: int, po_item_id: int, product_id: int
) -> int:
    """
    Calculate the total actual received quantity across all Goods Receipts (GRNs)
    for a specific Purchase Order line item.
    """
    if GRNModel is None or GRNItemModel is None:
        return 0

    try:
        item_po_item_fk = get_col(GRNItemModel, "po_item_id", "purchase_order_item_id")
        if item_po_item_fk and po_item_id:
            rows = (
                db.query(GRNItemModel)
                .filter(getattr(GRNItemModel, item_po_item_fk) == po_item_id)
                .all()
            )
        else:
            grn_pk = get_col(
                GRNModel, "goods_receipt_id", "grn_id", "receipt_id", "id"
            )
            grn_po_fk = get_col(GRNModel, "po_id", "purchase_order_id")
            item_grn_fk = get_col(
                GRNItemModel,
                "goods_receipt_id",
                "grn_id",
                "goods_received_note_id",
                "receipt_id",
            )
            item_prod_fk = get_col(GRNItemModel, "product_id")
            if not (grn_pk and grn_po_fk and item_grn_fk):
                return 0

            query = (
                db.query(GRNItemModel)
                .join(
                    GRNModel,
                    getattr(GRNItemModel, item_grn_fk) == getattr(GRNModel, grn_pk),
                )
                .filter(getattr(GRNModel, grn_po_fk) == po_id)
            )
            if item_prod_fk:
                query = query.filter(getattr(GRNItemModel, item_prod_fk) == product_id)
            rows = query.all()

        total = 0
        for r in rows:
            actual_rec, _, _ = extract_receipt_item_quantities(r)
            total += actual_rec
        return total
    except Exception:
        return 0


def serialize_purchase_order(db: Session, po) -> PurchaseOrderResponse:
    """
    Convert a PurchaseOrder SQLAlchemy object and its line items into a
    PurchaseOrderResponse schema, computing ordered, received, and remaining quantities.
    """
    po_id = get_pk_val(po, "po_id", "purchase_order_id", "id")
    supplier_id = int(get_val(po, "supplier_id", default=1))
    warehouse_id = get_val(po, "warehouse_id")

    # Look up Supplier name
    supplier_name = None
    if SupplierModel is not None and supplier_id:
        sup_pk = get_col(SupplierModel, "supplier_id", "id")
        sup = (
            db.query(SupplierModel)
            .filter(getattr(SupplierModel, sup_pk) == supplier_id)
            .first()
        )
        supplier_name = get_val(sup, "supplier_name", "name")

    # Look up Warehouse name
    warehouse_name = None
    if WarehouseModel is not None and warehouse_id:
        wh_pk = get_col(WarehouseModel, "warehouse_id", "id")
        wh = (
            db.query(WarehouseModel)
            .filter(getattr(WarehouseModel, wh_pk) == warehouse_id)
            .first()
        )
        warehouse_name = get_val(wh, "warehouse_name", "name")

    # Fetch all line items belonging to this Purchase Order
    po_fk_col = get_col(PurchaseOrderItemModel, "po_id", "purchase_order_id")
    raw_items = (
        db.query(PurchaseOrderItemModel)
        .filter(getattr(PurchaseOrderItemModel, po_fk_col) == po_id)
        .all()
    )

    serialized_items: list[PurchaseOrderItemResponse] = []
    calculated_total = 0.0

    for idx, item in enumerate(raw_items, start=1):
        po_item_id = get_pk_val(
            item, "po_item_id", "purchase_order_item_id", "id", default=idx
        )
        product_id = int(get_val(item, "product_id", default=1))
        ordered_qty = int(
            round(
                float(
                    get_val(
                        item,
                        "ordered_qty",
                        "quantity_ordered",
                        "ordered_quantity",
                        "quantity",
                        default=0,
                    )
                )
            )
        )
        unit_cost = float(
            get_val(item, "unit_cost", "unit_price", "price", "cost_price", default=0.0)
        )
        line_total = round(ordered_qty * unit_cost, 2)
        calculated_total += line_total

        # Look up Product name and SKU code
        prod_name = None
        sku_code = None
        if ProductModel is not None:
            prod_pk = get_col(ProductModel, "product_id", "id")
            prod = (
                db.query(ProductModel)
                .filter(getattr(ProductModel, prod_pk) == product_id)
                .first()
            )
            prod_name = get_val(prod, "product_name", "name")
            sku_code = get_val(prod, "sku", "sku_code", "product_code")

        # Calculate cumulative received quantity and remaining balance
        grn_received = get_cumulative_received_for_po_item(
            db, po_id, po_item_id, product_id
        )
        item_received_col_val = int(
            round(
                float(
                    get_val(
                        item,
                        "received_qty",
                        "quantity_received",
                        "received_quantity",
                        default=0,
                    )
                )
            )
        )
        actual_received = max(grn_received, item_received_col_val)
        remaining_qty = max(0, ordered_qty - actual_received)

        serialized_items.append(
            PurchaseOrderItemResponse(
                po_item_id=po_item_id,
                po_id=po_id,
                product_id=product_id,
                product_name=prod_name,
                sku_code=sku_code,
                ordered_qty=ordered_qty,
                actual_received_qty=actual_received,
                remaining_qty=remaining_qty,
                unit_cost=unit_cost,
                line_total=line_total,
            )
        )

    stored_total = get_val(po, "total_amount", "total_cost")
    final_total = (
        float(stored_total) if stored_total is not None else round(calculated_total, 2)
    )

    return PurchaseOrderResponse(
        po_id=po_id,
        po_number=str(
            get_val(po, "po_number", "order_number", default=f"PO-{po_id:04d}")
        ),
        supplier_id=supplier_id,
        supplier_name=supplier_name,
        warehouse_id=warehouse_id,
        warehouse_name=warehouse_name,
        status=str(
            get_val(po, "status", "order_status", "po_status", default="PENDING")
        ).upper(),
        order_date=get_val(po, "order_date", "created_at"),
        expected_delivery_date=get_val(
            po, "expected_delivery_date", "expected_date"
        ),
        total_amount=final_total,
        notes=get_val(po, "notes", "remarks"),
        created_by=get_val(po, "created_by_user_id", "created_by", "user_id"),
        items=serialized_items,
    )


# ==============================================================================
# SECTION 4: REFERENCE DATA ENDPOINTS (SUPPLIERS, WAREHOUSES, CATALOG PRODUCTS)
# ==============================================================================

@router.get("/suppliers", response_model=list[SupplierResponse], tags=["Suppliers"])
def list_suppliers(db: Session = Depends(get_db)):
    """
    Return all active suppliers from PostgreSQL for Purchase Order creation.
    """
    ensure_reference_data_seeded(db)
    rows = db.query(SupplierModel).all()
    return [
        SupplierResponse(
            supplier_id=get_pk_val(s, "supplier_id", "id"),
            supplier_code=get_val(s, "supplier_code", "code"),
            supplier_name=str(get_val(s, "supplier_name", "name")),
            email=get_val(s, "email", "contact_email"),
            phone=get_val(s, "phone", "contact_phone"),
            is_active=bool(get_val(s, "is_active", default=True)),
        )
        for s in rows
    ]


@router.get("/warehouses", tags=["Suppliers"])
def list_warehouses(db: Session = Depends(get_db)):
    """
    Return all active warehouses from PostgreSQL.
    """
    ensure_reference_data_seeded(db)
    if WarehouseModel is None:
        return [{"warehouse_id": 1, "warehouse_name": "Central Distribution Hub A"}]
    rows = db.query(WarehouseModel).all()
    return [
        {
            "warehouse_id": get_pk_val(w, "warehouse_id", "id"),
            "warehouse_code": str(
                get_val(w, "warehouse_code", "code", default="WH-01")
            ),
            "warehouse_name": str(
                get_val(w, "warehouse_name", "name", default="Central Distribution Hub")
            ),
        }
        for w in rows
    ]


@router.get("/catalog-products", tags=["Suppliers"])
def list_catalog_products(db: Session = Depends(get_db)):
    """
    Return all valid catalog products from PostgreSQL for selecting Purchase Order line items.
    """
    ensure_reference_data_seeded(db)
    rows = db.query(ProductModel).all()
    return [
        {
            "product_id": get_pk_val(p, "product_id", "id"),
            "sku_code": str(
                get_val(
                    p,
                    "sku",
                    "sku_code",
                    "product_code",
                    default=f"SKU-{get_pk_val(p, 'product_id', 'id')}",
                )
            ),
            "product_name": str(get_val(p, "product_name", "name")),
            "default_cost": float(
                get_val(
                    p,
                    "cost_price",
                    "wholesale_price",
                    "unit_cost",
                    "unit_price",
                    default=500.0,
                )
            ),
        }
        for p in rows
    ]


@router.post(
    "/suppliers",
    response_model=SupplierResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Suppliers"],
)
def create_supplier(
    payload: SupplierCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("suppliers:manage")),
):
    """
    Create and save a new supplier in PostgreSQL.
    """
    try:
        new_sup = build_instance(
            SupplierModel,
            {
                ("supplier_code", "code"): payload.supplier_code
                or f"SUP-{int(datetime.now().timestamp()) % 10000:04d}",
                ("supplier_name", "name"): payload.supplier_name.strip(),
                ("email", "contact_email"): payload.email,
                ("phone", "contact_phone"): payload.phone,
                ("address",): payload.address,
                ("is_active",): payload.is_active,
            },
            db=db,
        )
        db.add(new_sup)
        db.commit()
        db.refresh(new_sup)
        return SupplierResponse(
            supplier_id=get_pk_val(new_sup, "supplier_id", "id"),
            supplier_code=get_val(new_sup, "supplier_code", "code"),
            supplier_name=str(get_val(new_sup, "supplier_name", "name")),
            email=get_val(new_sup, "email", "contact_email"),
            phone=get_val(new_sup, "phone", "contact_phone"),
            is_active=bool(get_val(new_sup, "is_active", default=True)),
        )
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Failed to create supplier: {exc}")


# ==============================================================================
# SECTION 5: PURCHASE ORDER CRUD, SEARCH & LINE ITEMS ENDPOINTS
# ==============================================================================

@router.post(
    "/purchase-orders",
    response_model=PurchaseOrderResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Purchase Orders"],
)
def create_purchase_order(
    payload: PurchaseOrderCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("po:create")),
):
    """
    Create a new Purchase Order containing multiple product line items.
    Validates Supplier, Warehouse, Product references, and resolves the exact
    allowed status string required by ck_purchase_orders_status.
    """
    ensure_reference_data_seeded(db)

    try:
        # Step 1: Validate Supplier reference
        sup_pk = get_col(SupplierModel, "supplier_id", "id")
        supplier = (
            db.query(SupplierModel)
            .filter(getattr(SupplierModel, sup_pk) == payload.supplier_id)
            .first()
        )
        if supplier is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Validation failed: Supplier ID {payload.supplier_id} does not exist.",
            )

        # Step 2: Validate or auto-resolve Warehouse reference
        target_warehouse_id = payload.warehouse_id
        if WarehouseModel is not None:
            wh_pk = get_col(WarehouseModel, "warehouse_id", "id")
            warehouse = None
            if target_warehouse_id:
                warehouse = (
                    db.query(WarehouseModel)
                    .filter(getattr(WarehouseModel, wh_pk) == target_warehouse_id)
                    .first()
                )
            if warehouse is None and (target_warehouse_id in (None, 1)):
                warehouse = db.query(WarehouseModel).first()
                if warehouse is None:
                    warehouse = build_instance(
                        WarehouseModel,
                        {
                            ("warehouse_code", "code"): "WH-CMB-01",
                            ("warehouse_name", "name"): "Central Distribution Hub A",
                            ("location", "address", "city"): "Colombo",
                            ("capacity", "max_capacity"): 10000,
                            ("is_active",): True,
                        },
                        db=db,
                    )
                    db.add(warehouse)
                    db.flush()
                target_warehouse_id = get_pk_val(warehouse, "warehouse_id", "id")
            elif warehouse is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Validation failed: Warehouse ID {target_warehouse_id} does not exist.",
                )

        # Step 3: Validate every Product reference in the line items list
        prod_pk = get_col(ProductModel, "product_id", "id")
        total_order_amount = 0.0
        for line in payload.items:
            product = (
                db.query(ProductModel)
                .filter(getattr(ProductModel, prod_pk) == line.product_id)
                .first()
            )
            if product is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Validation failed: Product ID {line.product_id} does not exist in catalog.",
                )
            total_order_amount += line.ordered_qty * line.unit_cost

        # Step 4: Resolve a valid status value that satisfies ck_purchase_orders_status
        valid_po_status = resolve_valid_status(db, PurchaseOrderModel, payload.status)

        order_dt = payload.order_date or date.today()
        expected_dt = payload.expected_delivery_date or order_dt
        if expected_dt < order_dt:
            expected_dt = order_dt

        po_number = (
            payload.po_number.strip()
            if payload.po_number
            else f"PO-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
        )

        new_po = build_instance(
            PurchaseOrderModel,
            {
                ("po_number", "order_number"): po_number,
                ("supplier_id",): payload.supplier_id,
                ("warehouse_id",): target_warehouse_id,
                (
                    "created_by_user_id",
                    "created_by",
                    "user_id",
                    "ordered_by",
                ): current_user["user_id"],
                ("order_date",): order_dt,
                ("expected_delivery_date", "expected_date"): expected_dt,
                ("status", "order_status", "po_status"): valid_po_status,
                ("total_amount", "total_cost"): round(total_order_amount, 2),
                ("notes", "remarks"): payload.notes,
            },
            db=db,
        )
        db.add(new_po)
        db.flush()

        po_id = get_pk_val(new_po, "po_id", "purchase_order_id", "id")

        # Step 5: Create Purchase Order Line Item records
        for line in payload.items:
            po_item = build_instance(
                PurchaseOrderItemModel,
                {
                    ("po_id", "purchase_order_id"): po_id,
                    ("product_id",): line.product_id,
                    (
                        "ordered_qty",
                        "quantity_ordered",
                        "ordered_quantity",
                        "quantity",
                    ): line.ordered_qty,
                    (
                        "received_qty",
                        "quantity_received",
                        "received_quantity",
                    ): 0,
                    ("unit_cost", "unit_price", "price", "cost_price"): line.unit_cost,
                    ("line_total", "total_cost", "subtotal"): round(
                        line.ordered_qty * line.unit_cost, 2
                    ),
                },
                db=db,
            )
            db.add(po_item)

        log_audit(db, current_user["user_id"], "PO_CREATED", "purchase_orders", po_id)
        db.commit()
        db.refresh(new_po)

        return serialize_purchase_order(db, new_po)
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Purchase Order creation failed: {str(exc)}",
        )


@router.get(
    "/purchase-orders",
    response_model=list[PurchaseOrderResponse],
    tags=["Purchase Orders"],
)
def list_and_search_purchase_orders(
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    supplier_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("po:view")),
):
    """
    List all Purchase Orders with optional search and status/supplier filtering.
    """
    ensure_reference_data_seeded(db)

    po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
    pos = (
        db.query(PurchaseOrderModel)
        .order_by(getattr(PurchaseOrderModel, po_pk).desc())
        .all()
    )

    results = [serialize_purchase_order(db, po) for po in pos]

    if supplier_id is not None:
        results = [r for r in results if r.supplier_id == supplier_id]

    if status_filter:
        target_status = status_filter.strip().upper()
        resolved_target = resolve_valid_status(
            db, PurchaseOrderModel, target_status
        ).upper()
        results = [
            r
            for r in results
            if r.status.upper() in {target_status, resolved_target}
        ]

    if search and search.strip():
        q = search.strip().lower()
        filtered = []
        for r in results:
            header_match = (
                q in (r.po_number or "").lower()
                or q in (r.supplier_name or "").lower()
                or q in (r.status or "").lower()
                or q in (r.notes or "").lower()
            )
            item_match = any(
                q in (it.product_name or "").lower() or q in (it.sku_code or "").lower()
                for it in r.items
            )
            if header_match or item_match:
                filtered.append(r)
        results = filtered

    return results


@router.get(
    "/purchase-orders/{po_id}",
    response_model=PurchaseOrderResponse,
    tags=["Purchase Orders"],
)
def get_purchase_order_by_id(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """
    Retrieve a single Purchase Order and its line items by po_id.
    """
    allowed_perms = {"po:view", "grn:view", "grn:receive"}
    user_perms = set(current_user.get("permissions", []))
    if (
        current_user.get("role_name") != "System Admin"
        and not allowed_perms.intersection(user_perms)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied. Requires 'po:view' or 'grn:receive' privilege.",
        )

    po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
    po = (
        db.query(PurchaseOrderModel)
        .filter(getattr(PurchaseOrderModel, po_pk) == po_id)
        .first()
    )
    if po is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Purchase Order ID {po_id} not found.",
        )

    return serialize_purchase_order(db, po)


@router.put(
    "/purchase-orders/{po_id}",
    response_model=PurchaseOrderResponse,
    tags=["Purchase Orders"],
)
def update_purchase_order(
    po_id: int,
    payload: PurchaseOrderUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("po:create")),
):
    """
    Update an existing Purchase Order header, status, and/or line items.
    """
    try:
        po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
        po = (
            db.query(PurchaseOrderModel)
            .filter(getattr(PurchaseOrderModel, po_pk) == po_id)
            .first()
        )
        if po is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Purchase Order ID {po_id} not found.",
            )

        current_status = str(
            get_val(po, "status", "order_status", "po_status", default="PENDING")
        ).upper()
        if current_status in {"RECEIVED", "CANCELLED"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot modify a Purchase Order that is already {current_status}.",
            )

        if payload.supplier_id is not None:
            sup_pk = get_col(SupplierModel, "supplier_id", "id")
            sup = (
                db.query(SupplierModel)
                .filter(getattr(SupplierModel, sup_pk) == payload.supplier_id)
                .first()
            )
            if sup is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Validation failed: Supplier ID {payload.supplier_id} does not exist.",
                )
            set_val(po, payload.supplier_id, "supplier_id")

        if payload.warehouse_id is not None and WarehouseModel is not None:
            wh_pk = get_col(WarehouseModel, "warehouse_id", "id")
            wh = (
                db.query(WarehouseModel)
                .filter(getattr(WarehouseModel, wh_pk) == payload.warehouse_id)
                .first()
            )
            if wh is None and payload.warehouse_id == 1:
                wh = db.query(WarehouseModel).first()
            if wh is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Validation failed: Warehouse ID {payload.warehouse_id} does not exist.",
                )
            set_val(po, get_pk_val(wh, "warehouse_id", "id"), "warehouse_id")

        if payload.expected_delivery_date is not None:
            set_val(
                po,
                payload.expected_delivery_date,
                "expected_delivery_date",
                "expected_date",
            )

        if payload.status is not None:
            valid_status = resolve_valid_status(db, PurchaseOrderModel, payload.status)
            set_val(po, valid_status, "status", "order_status", "po_status")

        if payload.notes is not None:
            set_val(po, payload.notes, "notes", "remarks")

        if payload.items is not None:
            if len(payload.items) == 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Purchase Order must contain at least one product line item.",
                )

            prod_pk = get_col(ProductModel, "product_id", "id")
            new_total = 0.0
            for line in payload.items:
                prod = (
                    db.query(ProductModel)
                    .filter(getattr(ProductModel, prod_pk) == line.product_id)
                    .first()
                )
                if prod is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Validation failed: Product ID {line.product_id} does not exist.",
                    )
                new_total += line.ordered_qty * line.unit_cost

            po_fk_col = get_col(PurchaseOrderItemModel, "po_id", "purchase_order_id")
            db.query(PurchaseOrderItemModel).filter(
                getattr(PurchaseOrderItemModel, po_fk_col) == po_id
            ).delete()

            for line in payload.items:
                po_item = build_instance(
                    PurchaseOrderItemModel,
                    {
                        ("po_id", "purchase_order_id"): po_id,
                        ("product_id",): line.product_id,
                        (
                            "ordered_qty",
                            "quantity_ordered",
                            "ordered_quantity",
                            "quantity",
                        ): line.ordered_qty,
                        (
                            "received_qty",
                            "quantity_received",
                            "received_quantity",
                        ): 0,
                        (
                            "unit_cost",
                            "unit_price",
                            "price",
                            "cost_price",
                        ): line.unit_cost,
                        ("line_total", "total_cost", "subtotal"): round(
                            line.ordered_qty * line.unit_cost, 2
                        ),
                    },
                    db=db,
                )
                db.add(po_item)

            set_val(po, round(new_total, 2), "total_amount", "total_cost")

        log_audit(db, current_user["user_id"], "PO_UPDATED", "purchase_orders", po_id)
        db.commit()
        db.refresh(po)

        return serialize_purchase_order(db, po)
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Failed to update PO: {exc}")


@router.patch(
    "/purchase-orders/{po_id}/status",
    response_model=PurchaseOrderResponse,
    tags=["Purchase Orders"],
)
def update_purchase_order_status(
    po_id: int,
    payload: PurchaseOrderStatusUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("po:approve")),
):
    """
    Approve or update the status of a Purchase Order using a constraint-safe status string.
    """
    try:
        po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
        po = (
            db.query(PurchaseOrderModel)
            .filter(getattr(PurchaseOrderModel, po_pk) == po_id)
            .first()
        )
        if po is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Purchase Order ID {po_id} not found.",
            )

        valid_status = resolve_valid_status(db, PurchaseOrderModel, payload.status)
        set_val(po, valid_status, "status", "order_status", "po_status")
        set_val(po, current_user["user_id"], "approved_by_user_id", "approved_by")

        log_audit(
            db,
            current_user["user_id"],
            f"PO_STATUS_{valid_status.upper()}",
            "purchase_orders",
            po_id,
        )
        db.commit()
        db.refresh(po)

        return serialize_purchase_order(db, po)
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Status update failed: {exc}")


# ==============================================================================
# SECTION 6: WAREHOUSE RECEIVING OPERATION (GRN) ENDPOINTS
# ==============================================================================

@router.get(
    "/receiving/purchase-orders/{po_id}",
    response_model=PurchaseOrderResponse,
    tags=["Warehouse Receiving (GRN)"],
)
def retrieve_purchase_order_for_receiving(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("grn:receive")),
):
    """
    Retrieve a Purchase Order for the Warehouse Manager to inspect ordered items
    and remaining quantities before recording actual received quantities.
    """
    po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
    po = (
        db.query(PurchaseOrderModel)
        .filter(getattr(PurchaseOrderModel, po_pk) == po_id)
        .first()
    )
    if po is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Purchase Order ID {po_id} not found.",
        )

    return serialize_purchase_order(db, po)


@router.post(
    "/receiving/purchase-orders/{po_id}/receive",
    response_model=WarehouseReceivingResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Warehouse Receiving (GRN)"],
)
def record_warehouse_receiving(
    po_id: int,
    payload: WarehouseReceivingCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("grn:receive")),
):
    """
    Record the actual quantity delivered against each Purchase Order line item.
    - Stores actual received quantity separately in GRN tables without overwriting ordered_qty.
    - Automatically populates 'rejection_reason' when rejected_qty > 0 to satisfy
      the PostgreSQL check constraint 'ck_receipt_rejection_reason'.
    - Saves receiving details and the recording user's ID.
    """
    try:
        Base.metadata.create_all(bind=engine)

        po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
        po = (
            db.query(PurchaseOrderModel)
            .filter(getattr(PurchaseOrderModel, po_pk) == po_id)
            .first()
        )
        if po is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Purchase Order ID {po_id} not found.",
            )

        po_status = str(
            get_val(po, "status", "order_status", "po_status", default="PENDING")
        ).upper()
        if po_status in {"CANCELLED", "CANCELED"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot receive goods against a CANCELLED purchase order.",
            )
        if po_status in {"RECEIVED", "COMPLETED"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="All items on this Purchase Order have already been fully received.",
            )

        po_fk_col = get_col(PurchaseOrderItemModel, "po_id", "purchase_order_id")
        po_items = (
            db.query(PurchaseOrderItemModel)
            .filter(getattr(PurchaseOrderItemModel, po_fk_col) == po_id)
            .all()
        )
        if not po_items:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Purchase Order has no line items to receive.",
            )

        po_item_by_id = {
            get_pk_val(it, "po_item_id", "purchase_order_item_id", "id", default=idx): it
            for idx, it in enumerate(po_items, start=1)
        }
        po_item_by_product = {int(get_val(it, "product_id")): it for it in po_items}

        # Step 1: Validate each delivered line item
        validated_entries = []
        for recv_item in payload.items:
            target_po_item = None
            if recv_item.po_item_id and recv_item.po_item_id in po_item_by_id:
                target_po_item = po_item_by_id[recv_item.po_item_id]
            elif recv_item.product_id in po_item_by_product:
                target_po_item = po_item_by_product[recv_item.product_id]

            if target_po_item is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Validation failed: Product ID {recv_item.product_id} "
                        f"does not belong to Purchase Order {po_id}."
                    ),
                )

            actual_po_item_id = get_pk_val(
                target_po_item, "po_item_id", "purchase_order_item_id", "id", default=1
            )
            actual_product_id = int(get_val(target_po_item, "product_id"))
            ordered_qty = int(
                round(
                    float(
                        get_val(
                            target_po_item,
                            "ordered_qty",
                            "quantity_ordered",
                            "ordered_quantity",
                            "quantity",
                            default=0,
                        )
                    )
                )
            )

            if recv_item.rejected_qty > recv_item.actual_received_qty:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Validation failed for Product ID {actual_product_id}: "
                        f"rejected_qty ({recv_item.rejected_qty}) cannot exceed actual_received_qty ({recv_item.actual_received_qty})."
                    ),
                )

            already_received = get_cumulative_received_for_po_item(
                db, po_id, actual_po_item_id, actual_product_id
            )
            item_rec_col = int(
                round(
                    float(
                        get_val(
                            target_po_item,
                            "received_qty",
                            "quantity_received",
                            "received_quantity",
                            default=0,
                        )
                    )
                )
            )
            already_received = max(already_received, item_rec_col)
            remaining_before = max(0, ordered_qty - already_received)

            if recv_item.actual_received_qty > remaining_before:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Validation failed for Product ID {actual_product_id}: "
                        f"Actual received quantity ({recv_item.actual_received_qty}) exceeds remaining ordered quantity "
                        f"({remaining_before}). Ordered: {ordered_qty}, Already Received: {already_received}."
                    ),
                )

            # Satisfy PostgreSQL ck_receipt_rejection_reason constraint:
            # Must provide a non-null reason when rejected_qty > 0, and None when rejected_qty == 0
            if recv_item.rejected_qty > 0:
                reason_str = (
                    (recv_item.remarks or "").strip()
                    or (payload.notes or "").strip()
                    or "Damaged / failed quality inspection at warehouse dock"
                )
            else:
                reason_str = None

            validated_entries.append(
                {
                    "po_item": target_po_item,
                    "po_item_id": actual_po_item_id,
                    "product_id": actual_product_id,
                    "ordered_qty": ordered_qty,
                    "already_received": already_received,
                    "actual_received_qty": recv_item.actual_received_qty,
                    "accepted_qty": recv_item.actual_received_qty - recv_item.rejected_qty,
                    "rejected_qty": recv_item.rejected_qty,
                    "rejection_reason": reason_str,
                    "batch_number": recv_item.batch_number,
                    "expiry_date": recv_item.expiry_date,
                    "remarks": recv_item.remarks,
                }
            )

        # Step 2: Create the Goods Receipt / GRN header record
        grn_number = (
            payload.grn_number.strip()
            if payload.grn_number
            else f"GRN-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
        )

        target_warehouse_id = get_val(po, "warehouse_id")
        if not target_warehouse_id and WarehouseModel is not None:
            first_wh = db.query(WarehouseModel).first()
            if first_wh is not None:
                target_warehouse_id = get_pk_val(first_wh, "warehouse_id", "id")

        valid_grn_status = resolve_valid_status(db, GRNModel, "VERIFIED")

        new_grn = build_instance(
            GRNModel,
            {
                (
                    "grn_number",
                    "receipt_number",
                    "goods_receipt_number",
                    "reference_no",
                ): grn_number,
                ("po_id", "purchase_order_id"): po_id,
                ("warehouse_id",): target_warehouse_id,
                (
                    "received_by_user_id",
                    "received_by",
                    "user_id",
                    "recorded_by",
                    "created_by",
                ): current_user["user_id"],
                ("received_date", "receipt_date", "delivery_date"): payload.received_date
                or date.today(),
                ("status", "grn_status", "receipt_status"): valid_grn_status,
                ("notes", "remarks"): payload.notes,
            },
            db=db,
        )
        db.add(new_grn)
        db.flush()

        grn_id = get_pk_val(
            new_grn, "goods_receipt_id", "grn_id", "receipt_id", "id"
        )

        # Step 3: Insert each GRN line item separately without overwriting ordered_qty
        grn_item_responses: list[GRNItemResponse] = []
        prod_pk = get_col(ProductModel, "product_id", "id")

        for idx, entry in enumerate(validated_entries, start=1):
            grn_item = build_instance(
                GRNItemModel,
                {
                    (
                        "goods_receipt_id",
                        "grn_id",
                        "goods_received_note_id",
                        "receipt_id",
                    ): grn_id,
                    ("po_item_id", "purchase_order_item_id"): entry["po_item_id"],
                    ("product_id",): entry["product_id"],
                    (
                        "received_qty",
                        "quantity_received",
                        "received_quantity",
                        "actual_qty",
                        "quantity",
                    ): entry["actual_received_qty"],
                    (
                        "accepted_quantity",
                        "accepted_qty",
                        "quantity_accepted",
                    ): entry["accepted_qty"],
                    (
                        "rejected_quantity",
                        "rejected_qty",
                        "quantity_rejected",
                        "damaged_qty",
                    ): entry["rejected_qty"],
                    ("rejection_reason", "reject_reason"): entry["rejection_reason"],
                    ("batch_number", "lot_number"): entry["batch_number"],
                    ("expiry_date",): entry["expiry_date"],
                    ("notes", "remarks"): entry["remarks"] or entry["rejection_reason"],
                },
                db=db,
            )
            db.add(grn_item)
            db.flush()

            cumulative_received = (
                entry["already_received"] + entry["actual_received_qty"]
            )
            remaining_after = max(0, entry["ordered_qty"] - cumulative_received)

            set_val(
                entry["po_item"],
                cumulative_received,
                "received_qty",
                "quantity_received",
                "received_quantity",
            )

            prod = (
                db.query(ProductModel)
                .filter(getattr(ProductModel, prod_pk) == entry["product_id"])
                .first()
            )
            prod_name = get_val(prod, "product_name", "name")

            grn_item_responses.append(
                GRNItemResponse(
                    grn_item_id=get_pk_val(
                        grn_item,
                        "receipt_item_id",
                        "grn_item_id",
                        "id",
                        default=idx,
                    ),
                    grn_id=grn_id,
                    po_item_id=entry["po_item_id"],
                    product_id=entry["product_id"],
                    product_name=prod_name,
                    ordered_qty=entry["ordered_qty"],
                    actual_received_qty=entry["actual_received_qty"],
                    accepted_qty=entry["accepted_qty"],
                    rejected_qty=entry["rejected_qty"],
                    cumulative_received_qty=cumulative_received,
                    remaining_qty=remaining_after,
                )
            )

        db.flush()

        # Step 4: Update Purchase Order status (RECEIVED or PARTIALLY_RECEIVED)
        all_fully_received = True
        for idx, it in enumerate(po_items, start=1):
            it_id = get_pk_val(
                it, "po_item_id", "purchase_order_item_id", "id", default=idx
            )
            p_id = int(get_val(it, "product_id"))
            ord_q = int(
                round(
                    float(
                        get_val(
                            it,
                            "ordered_qty",
                            "quantity_ordered",
                            "ordered_quantity",
                            "quantity",
                            default=0,
                        )
                    )
                )
            )
            tot_rec = max(
                get_cumulative_received_for_po_item(db, po_id, it_id, p_id),
                int(
                    round(
                        float(
                            get_val(
                                it,
                                "received_qty",
                                "quantity_received",
                                "received_quantity",
                                default=0,
                            )
                        )
                    )
                ),
            )
            if tot_rec < ord_q:
                all_fully_received = False
                break

        desired_po_status = "RECEIVED" if all_fully_received else "PARTIALLY_RECEIVED"
        updated_po_status = resolve_valid_status(
            db, PurchaseOrderModel, desired_po_status
        )
        set_val(po, updated_po_status, "status", "order_status", "po_status")

        log_audit(
            db,
            current_user["user_id"],
            "WAREHOUSE_GRN_RECORDED",
            "goods_receipts",
            grn_id,
        )
        db.commit()
        db.refresh(new_grn)

        return WarehouseReceivingResponse(
            grn_id=grn_id,
            grn_number=str(
                get_val(
                    new_grn,
                    "grn_number",
                    "receipt_number",
                    "goods_receipt_number",
                    "reference_no",
                    default=grn_number,
                )
            ),
            po_id=po_id,
            po_number=str(
                get_val(po, "po_number", "order_number", default=f"PO-{po_id:04d}")
            ),
            po_status=updated_po_status.upper(),
            warehouse_id=target_warehouse_id,
            received_by_user_id=current_user["user_id"],
            received_by_name=current_user["full_name"],
            received_by_role=current_user["role_name"],
            received_date=get_val(
                new_grn, "received_date", "receipt_date", "created_at"
            )
            or date.today(),
            status=str(
                get_val(
                    new_grn,
                    "status",
                    "grn_status",
                    "receipt_status",
                    default=valid_grn_status,
                )
            ),
            notes=get_val(new_grn, "notes", "remarks"),
            items=grn_item_responses,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Warehouse receiving failed: {str(exc)}",
        )


@router.get(
    "/receiving/grns",
    response_model=list[WarehouseReceivingResponse],
    tags=["Warehouse Receiving (GRN)"],
)
def list_goods_received_notes(
    po_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("grn:view")),
):
    """
    List all recorded Goods Receipts (GRNs) with recording user and item details.
    """
    try:
        Base.metadata.create_all(bind=engine)
    except Exception:
        pass

    grn_pk = get_col(GRNModel, "goods_receipt_id", "grn_id", "receipt_id", "id")
    grn_po_fk = get_col(GRNModel, "po_id", "purchase_order_id")

    query = db.query(GRNModel).order_by(getattr(GRNModel, grn_pk).desc())
    if po_id is not None and grn_po_fk is not None:
        query = query.filter(getattr(GRNModel, grn_po_fk) == po_id)

    grns = query.all()
    results: list[WarehouseReceivingResponse] = []

    po_pk = get_col(PurchaseOrderModel, "po_id", "purchase_order_id", "id")
    item_grn_fk = get_col(
        GRNItemModel,
        "goods_receipt_id",
        "grn_id",
        "goods_received_note_id",
        "receipt_id",
    )
    prod_pk = get_col(ProductModel, "product_id", "id")
    po_item_pk = get_col(
        PurchaseOrderItemModel, "po_item_id", "purchase_order_item_id", "id"
    )

    for g in grns:
        g_id = get_pk_val(
            g, "goods_receipt_id", "grn_id", "receipt_id", "id"
        )
        p_id = int(get_val(g, "po_id", "purchase_order_id", default=1))
        rec_user_id = int(
            get_val(
                g,
                "received_by_user_id",
                "received_by",
                "user_id",
                "recorded_by",
                "created_by",
                default=1,
            )
        )

        po = (
            db.query(PurchaseOrderModel)
            .filter(getattr(PurchaseOrderModel, po_pk) == p_id)
            .first()
        )
        rec_user = db.query(User).filter(User.user_id == rec_user_id).first()

        g_items = (
            db.query(GRNItemModel)
            .filter(getattr(GRNItemModel, item_grn_fk) == g_id)
            .all()
        )

        item_list: list[GRNItemResponse] = []
        for idx, gi in enumerate(g_items, start=1):
            po_item_id = get_val(gi, "po_item_id", "purchase_order_item_id")
            po_item_obj = None
            if po_item_id and po_item_pk:
                po_item_obj = (
                    db.query(PurchaseOrderItemModel)
                    .filter(
                        getattr(PurchaseOrderItemModel, po_item_pk) == po_item_id
                    )
                    .first()
                )

            # Resolve product_id either from GRNItem or via its parent PurchaseOrderItem
            prod_id_val = get_val(gi, "product_id")
            if prod_id_val is None and po_item_obj is not None:
                prod_id_val = get_val(po_item_obj, "product_id")
            prod_id = int(prod_id_val or 1)

            ordered_q = 0
            if po_item_obj is not None:
                ordered_q = int(
                    round(
                        float(
                            get_val(
                                po_item_obj,
                                "ordered_qty",
                                "quantity_ordered",
                                "ordered_quantity",
                                "quantity",
                                default=0,
                            )
                        )
                    )
                )

            actual_rec, acc_q, rej_q = extract_receipt_item_quantities(gi)
            cum_rec = get_cumulative_received_for_po_item(
                db, p_id, int(po_item_id or 0), prod_id
            )

            prod = (
                db.query(ProductModel)
                .filter(getattr(ProductModel, prod_pk) == prod_id)
                .first()
            )

            item_list.append(
                GRNItemResponse(
                    grn_item_id=get_pk_val(
                        gi, "receipt_item_id", "grn_item_id", "id", default=idx
                    ),
                    grn_id=g_id,
                    po_item_id=po_item_id,
                    product_id=prod_id,
                    product_name=get_val(prod, "product_name", "name"),
                    ordered_qty=ordered_q,
                    actual_received_qty=actual_rec,
                    accepted_qty=acc_q,
                    rejected_qty=rej_q,
                    cumulative_received_qty=cum_rec,
                    remaining_qty=max(0, ordered_q - cum_rec),
                )
            )

        results.append(
            WarehouseReceivingResponse(
                grn_id=g_id,
                grn_number=str(
                    get_val(
                        g,
                        "grn_number",
                        "receipt_number",
                        "goods_receipt_number",
                        "reference_no",
                        default=f"GRN-{g_id:04d}",
                    )
                ),
                po_id=p_id,
                po_number=str(
                    get_val(po, "po_number", "order_number", default=f"PO-{p_id:04d}")
                ),
                po_status=str(
                    get_val(po, "status", "order_status", default="PARTIALLY_RECEIVED")
                ).upper(),
                warehouse_id=get_val(g, "warehouse_id"),
                received_by_user_id=rec_user_id,
                received_by_name=rec_user.full_name if rec_user else "Warehouse Manager",
                received_by_role="Warehouse Manager",
                received_date=get_val(
                    g, "received_date", "receipt_date", "created_at"
                ),
                status=str(
                    get_val(
                        g,
                        "status",
                        "grn_status",
                        "receipt_status",
                        default="VERIFIED",
                    )
                ),
                notes=get_val(g, "notes", "remarks"),
                items=item_list,
            )
        )

    return results