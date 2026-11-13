#SALES MANAGEMENT MODELS
#File: sales.py
#Tables:
#22. customers
#23. sales_orders
#24. sales_order_items
#25. sales_order_approvals
#26. sales_order_fulfilments
#27. fulfilment_items
#28. sales_returns
#29. sales_return_items


from sqlalchemy import (
    Integer, String, Text, Date, DateTime, Numeric,
    ForeignKey, CheckConstraint, Index, func
)
from sqlalchemy.orm import Mapped, mapped_column

from HeyleysInventorySystem.backend.app.models.base import Base, ActiveMixin


#22. CUSTOMER MODEL

class Customer(Base, ActiveMixin):

    __tablename__ = "customers"

    customer_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    customer_type: Mapped[str] = mapped_column(
        String(30), nullable=False
    )

    customer_name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    contact_person: Mapped[str | None] = mapped_column(String(150))

    email: Mapped[str | None] = mapped_column(String(255))

    phone: Mapped[str | None] = mapped_column(String(30))

    address: Mapped[str | None] = mapped_column(Text)



#23. SALES ORDER MODEL


class SalesOrder(Base):

    __tablename__ = "sales_orders"

    sales_order_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    customer_id: Mapped[int] = mapped_column(
        ForeignKey("customers.customer_id"), nullable=False
    )

    submitted_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    sales_person_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    order_number: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    order_date: Mapped[Date] = mapped_column(
        Date, nullable=False, server_default=func.current_date()
    )

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="DRAFT"
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', "
            "'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED')",
            name="ck_sales_orders_status"
        ),
        Index("ix_sales_orders_customer_id", "customer_id"),
        Index("ix_sales_orders_submitted_by_user", "submitted_by_user_id"),
        Index("ix_sales_orders_sales_person_user", "sales_person_user_id"),
    )



#24. SALES ORDER ITEM MODEL


class SalesOrderItem(Base):

    __tablename__ = "sales_order_items"

    sales_order_item_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    sales_order_id: Mapped[int] = mapped_column(
        ForeignKey("sales_orders.sales_order_id", ondelete="CASCADE"),
        nullable=False
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.product_id"), nullable=False
    )

    ordered_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    unit_price: Mapped[float] = mapped_column(
        Numeric(12, 2), nullable=False
    )

    __table_args__ = (
        CheckConstraint("ordered_quantity > 0", name="ck_sales_order_items_quantity_positive"),
        CheckConstraint("unit_price >= 0", name="ck_sales_order_items_price_nonnegative"),
        Index("ix_sales_order_items_order_id", "sales_order_id"),
        Index("ix_sales_order_items_product_id", "product_id"),
    )



#25. SALES ORDER APPROVAL MODEL


class SalesOrderApproval(Base):

    __tablename__ = "sales_order_approvals"

    approval_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    sales_order_id: Mapped[int] = mapped_column(
        ForeignKey("sales_orders.sales_order_id"), nullable=False
    )

    approved_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    decision: Mapped[str] = mapped_column(
        String(20), nullable=False
    )

    comments: Mapped[str | None] = mapped_column(Text)

    approved_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "decision IN ('APPROVED', 'REJECTED')",
            name="ck_sales_order_approvals_decision"
        ),
        Index("ix_sales_order_approvals_order_id", "sales_order_id"),
        Index("ix_sales_order_approvals_user", "approved_by_user_id"),
    )



#26. SALES ORDER FULFILMENT MODEL


class SalesOrderFulfilment(Base):

    __tablename__ = "sales_order_fulfilments"

    fulfilment_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    sales_order_id: Mapped[int] = mapped_column(
        ForeignKey("sales_orders.sales_order_id"), nullable=False
    )

    warehouse_id: Mapped[int] = mapped_column(
        ForeignKey("warehouses.warehouse_id"), nullable=False
    )

    fulfilled_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    fulfilment_number: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    fulfilment_date: Mapped[Date] = mapped_column(
        Date, nullable=False, server_default=func.current_date()
    )

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PENDING"
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'DISPATCHED', 'DELIVERED', 'CANCELLED')",
            name="ck_sales_order_fulfilments_status"
        ),
        Index("ix_sales_order_fulfilments_order_id", "sales_order_id"),
        Index("ix_sales_order_fulfilments_wh_id", "warehouse_id"),
        Index("ix_sales_order_fulfilments_user", "fulfilled_by_user_id"),
    )



#27. FULFILMENT ITEM MODEL


class FulfilmentItem(Base):

    __tablename__ = "fulfilment_items"

    fulfilment_item_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    fulfilment_id: Mapped[int] = mapped_column(
        ForeignKey("sales_order_fulfilments.fulfilment_id", ondelete="CASCADE"),
        nullable=False
    )

    sales_order_item_id: Mapped[int] = mapped_column(
        ForeignKey("sales_order_items.sales_order_item_id"), nullable=False
    )

    dispatched_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    __table_args__ = (
        CheckConstraint("dispatched_quantity > 0", name="ck_fulfilment_items_quantity_positive"),
        Index("ix_fulfilment_items_fulfilment_id", "fulfilment_id"),
        Index("ix_fulfilment_items_so_item_id", "sales_order_item_id"),
    )



#28. SALES RETURN MODEL


class SalesReturn(Base):

    __tablename__ = "sales_returns"

    return_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    sales_order_id: Mapped[int] = mapped_column(
        ForeignKey("sales_orders.sales_order_id"), nullable=False
    )

    processed_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    return_number: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    return_date: Mapped[Date] = mapped_column(
        Date, nullable=False, server_default=func.current_date()
    )

    reason: Mapped[str | None] = mapped_column(Text)

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PENDING"
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'COMPLETED', 'REJECTED')",
            name="ck_sales_returns_status"
        ),
        Index("ix_sales_returns_sales_order_id", "sales_order_id"),
        Index("ix_sales_returns_processed_by_user", "processed_by_user_id"),
    )



#29. SALES RETURN ITEM MODEL


class SalesReturnItem(Base):

    __tablename__ = "sales_return_items"

    return_item_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    return_id: Mapped[int] = mapped_column(
        ForeignKey("sales_returns.return_id", ondelete="CASCADE"),
        nullable=False
    )

    sales_order_item_id: Mapped[int] = mapped_column(
        ForeignKey("sales_order_items.sales_order_item_id"), nullable=False
    )

    returned_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    condition: Mapped[str | None] = mapped_column(String(30))

    disposition: Mapped[str | None] = mapped_column(String(30))

    __table_args__ = (
        CheckConstraint("returned_quantity > 0", name="ck_sales_return_items_quantity_positive"),
        Index("ix_sales_return_items_return_id", "return_id"),
        Index("ix_sales_return_items_so_item_id", "sales_order_item_id"),
    )
