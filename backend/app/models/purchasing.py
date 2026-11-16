#PURCHASING AND GOODS RECEIPT MODELS
#File: purchasing.py
#Tables:
#17. suppliers
#18. purchase_orders
#19. purchase_order_items
#20. goods_receipts
#21. goods_receipt_items


from sqlalchemy import (
    Integer, String, Text, Date, Numeric,
    ForeignKey, CheckConstraint, Index, func
)
from sqlalchemy.orm import Mapped, mapped_column

from HeyleysInventorySystem.backend.app.models.base import Base, ActiveMixin



#17. SUPPLIER MODEL


class Supplier(Base, ActiveMixin):

    __tablename__ = "suppliers"

    supplier_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    supplier_name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    contact_person: Mapped[str | None] = mapped_column(String(150))

    email: Mapped[str | None] = mapped_column(String(255))

    phone: Mapped[str | None] = mapped_column(String(30))

    address: Mapped[str | None] = mapped_column(Text)



#18. PURCHASE ORDER MODEL


class PurchaseOrder(Base):

    __tablename__ = "purchase_orders"

    purchase_order_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    supplier_id: Mapped[int] = mapped_column(
        ForeignKey("suppliers.supplier_id"), nullable=False
    )

    warehouse_id: Mapped[int] = mapped_column(
        ForeignKey("warehouses.warehouse_id"), nullable=False
    )

    created_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    po_number: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    order_date: Mapped[Date] = mapped_column(
        Date, nullable=False, server_default=func.current_date()
    )

    expected_date: Mapped[Date | None] = mapped_column(Date)

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="DRAFT"
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('DRAFT', 'ISSUED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')",
            name="ck_purchase_orders_status"
        ),
        CheckConstraint(
            "expected_date IS NULL OR expected_date >= order_date",
            name="ck_purchase_orders_expected_date"
        ),
        Index("ix_purchase_orders_supplier_id", "supplier_id"),
        Index("ix_purchase_orders_warehouse_id", "warehouse_id"),
        Index("ix_purchase_orders_created_by_user", "created_by_user_id"),
    )



#19. PURCHASE ORDER ITEM MODEL


class PurchaseOrderItem(Base):

    __tablename__ = "purchase_order_items"

    po_item_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    purchase_order_id: Mapped[int] = mapped_column(
        ForeignKey("purchase_orders.purchase_order_id", ondelete="CASCADE"),
        nullable=False
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.product_id"), nullable=False
    )

    ordered_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    unit_cost: Mapped[float] = mapped_column(
        Numeric(12, 2), nullable=False
    )

    __table_args__ = (
        CheckConstraint("ordered_quantity > 0", name="ck_po_items_quantity_positive"),
        CheckConstraint("unit_cost >= 0", name="ck_po_items_unit_cost_nonnegative"),
        Index("ix_purchase_order_items_po_id", "purchase_order_id"),
        Index("ix_purchase_order_items_product_id", "product_id"),
    )



#20. GOODS RECEIPT MODEL


class GoodsReceipt(Base):

    __tablename__ = "goods_receipts"

    goods_receipt_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    purchase_order_id: Mapped[int] = mapped_column(
        ForeignKey("purchase_orders.purchase_order_id"), nullable=False
    )

    warehouse_id: Mapped[int] = mapped_column(
        ForeignKey("warehouses.warehouse_id"), nullable=False
    )

    received_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    receipt_number: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    received_date: Mapped[Date] = mapped_column(
        Date, nullable=False, server_default=func.current_date()
    )

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PENDING"
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'COMPLETED', 'CANCELLED')",
            name="ck_goods_receipts_status"
        ),
        Index("ix_goods_receipts_po_id", "purchase_order_id"),
        Index("ix_goods_receipts_warehouse_id", "warehouse_id"),
        Index("ix_goods_receipts_received_by_user", "received_by_user_id"),
    )



#21. GOODS RECEIPT ITEM MODEL


class GoodsReceiptItem(Base):

    __tablename__ = "goods_receipt_items"

    receipt_item_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    goods_receipt_id: Mapped[int] = mapped_column(
        ForeignKey("goods_receipts.goods_receipt_id", ondelete="CASCADE"),
        nullable=False
    )

    po_item_id: Mapped[int] = mapped_column(
        ForeignKey("purchase_order_items.po_item_id"), nullable=False
    )

    accepted_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False, default=0
    )

    rejected_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False, default=0
    )

    rejection_reason: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        CheckConstraint("accepted_quantity >= 0", name="ck_receipt_accepted_nonnegative"),
        CheckConstraint("rejected_quantity >= 0", name="ck_receipt_rejected_nonnegative"),
        CheckConstraint(
            "rejected_quantity = 0 OR rejection_reason IS NOT NULL",
            name="ck_receipt_rejection_reason"
        ),
        Index("ix_goods_receipt_items_receipt_id", "goods_receipt_id"),
        Index("ix_goods_receipt_items_po_item_id", "po_item_id"),
    )
