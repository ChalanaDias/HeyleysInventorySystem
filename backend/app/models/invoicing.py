#INVOICING MODELS
#File: invoicing.py
#Tables:
#30. invoices
#31. invoice_items


from sqlalchemy import (
    Integer, String, Date, Numeric,
    ForeignKey, CheckConstraint, Index, func
)
from sqlalchemy.orm import Mapped, mapped_column

from HeyleysInventorySystem.backend.app.models.base import Base



#30. INVOICE MODEL


class Invoice(Base):

    __tablename__ = "invoices"

    invoice_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    #A sales invoice references a sales order.
    #A purchase invoice references a purchase order.
    sales_order_id: Mapped[int | None] = mapped_column(
        ForeignKey("sales_orders.sales_order_id"),
        nullable=True
    )

    purchase_order_id: Mapped[int | None] = mapped_column(
        ForeignKey("purchase_orders.purchase_order_id"),
        nullable=True
    )

    processed_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    invoice_number: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    invoice_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )

    invoice_date: Mapped[Date] = mapped_column(
        Date, nullable=False, server_default=func.current_date()
    )

    due_date: Mapped[Date | None] = mapped_column(Date)

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="DRAFT"
    )

    __table_args__ = (
        CheckConstraint(
            "invoice_type IN ('SALES', 'PURCHASE')",
            name="ck_invoices_type"
        ),
        CheckConstraint(
            "(invoice_type = 'SALES' AND sales_order_id IS NOT NULL "
            "AND purchase_order_id IS NULL) OR "
            "(invoice_type = 'PURCHASE' AND purchase_order_id IS NOT NULL "
            "AND sales_order_id IS NULL)",
            name="ck_invoices_order_reference"
        ),
        CheckConstraint(
            "status IN ('DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'CANCELLED')",
            name="ck_invoices_status"
        ),
        CheckConstraint(
            "due_date IS NULL OR due_date >= invoice_date",
            name="ck_invoices_due_date"
        ),
        Index("ix_invoices_sales_order_id", "sales_order_id"),
        Index("ix_invoices_purchase_order_id", "purchase_order_id"),
        Index("ix_invoices_processed_by_user", "processed_by_user_id"),
    )



#31. INVOICE ITEM MODEL


class InvoiceItem(Base):

    __tablename__ = "invoice_items"

    invoice_item_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    invoice_id: Mapped[int] = mapped_column(
        ForeignKey("invoices.invoice_id", ondelete="CASCADE"),
        nullable=False
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.product_id"), nullable=False
    )

    sales_order_item_id: Mapped[int | None] = mapped_column(
        ForeignKey("sales_order_items.sales_order_item_id"),
        nullable=True
    )

    po_item_id: Mapped[int | None] = mapped_column(
        ForeignKey("purchase_order_items.po_item_id"),
        nullable=True
    )

    quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    unit_price: Mapped[float] = mapped_column(
        Numeric(12, 2), nullable=False
    )

    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_invoice_items_quantity_positive"),
        CheckConstraint("unit_price >= 0", name="ck_invoice_items_price_nonnegative"),
        CheckConstraint(
            "(CASE WHEN sales_order_item_id IS NULL THEN 0 ELSE 1 END + "
            "CASE WHEN po_item_id IS NULL THEN 0 ELSE 1 END) = 1",
            name="ck_invoice_items_exactly_one_order_item"
        ),
        Index("ix_invoice_items_invoice_id", "invoice_id"),
        Index("ix_invoice_items_product_id", "product_id"),
        Index("ix_invoice_items_so_item_id", "sales_order_item_id"),
        Index("ix_invoice_items_po_item_id", "po_item_id"),
    )
