#INVENTORY MANAGEMENT MODELS
#File: inventory.py
#Tables:
#14. inventory_balances
#15. stock_movements
#16. reorder_alerts


from sqlalchemy import (
    Integer, BigInteger, String, Numeric,
    ForeignKey, CheckConstraint, Index
)
from sqlalchemy.orm import Mapped, mapped_column

from HeyleysInventorySystem.backend.app.models.base import Base, TimestampMixin



#14. INVENTORY BALANCE MODEL


class InventoryBalance(Base, TimestampMixin):

    __tablename__ = "inventory_balances"

    balance_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.product_id"), nullable=False
    )

    warehouse_id: Mapped[int] = mapped_column(
        ForeignKey("warehouses.warehouse_id"), nullable=False
    )

    location_id: Mapped[int] = mapped_column(
        ForeignKey("storage_locations.location_id"), nullable=False
    )

    quantity_on_hand: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False, default=0
    )

    reorder_level: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False, default=0
    )

    __table_args__ = (
        CheckConstraint("quantity_on_hand >= 0", name="ck_inventory_quantity_nonnegative"),
        CheckConstraint("reorder_level >= 0", name="ck_inventory_reorder_nonnegative"),
        Index("ix_inventory_balances_product_id", "product_id"),
        Index("ix_inventory_balances_warehouse_id", "warehouse_id"),
        Index("ix_inventory_balances_location_id", "location_id"),
    )



#15. STOCK MOVEMENT MODEL


class StockMovement(Base, TimestampMixin):

    __tablename__ = "stock_movements"

    movement_id: Mapped[int] = mapped_column(
        BigInteger, primary_key=True, autoincrement=True
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.product_id"), nullable=False
    )

    warehouse_id: Mapped[int] = mapped_column(
        ForeignKey("warehouses.warehouse_id"), nullable=False
    )

    location_id: Mapped[int] = mapped_column(
        ForeignKey("storage_locations.location_id"), nullable=False
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    movement_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )

    quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    reference_type_id: Mapped[int | None] = mapped_column(Integer)

    __table_args__ = (
        CheckConstraint(
            "movement_type IN ('IN', 'OUT', 'ADJUSTMENT', 'TRANSFER', 'RETURN')",
            name="ck_stock_movements_type"
        ),
        CheckConstraint("quantity <> 0", name="ck_stock_movements_quantity_nonzero"),
        Index("ix_stock_movements_product_id", "product_id"),
        Index("ix_stock_movements_warehouse_id", "warehouse_id"),
        Index("ix_stock_movements_location_id", "location_id"),
        Index("ix_stock_movements_user_id", "user_id"),
    )



#16. REORDER ALERT MODEL


class ReorderAlert(Base, TimestampMixin):

    __tablename__ = "reorder_alerts"

    alert_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    balance_id: Mapped[int] = mapped_column(
        ForeignKey("inventory_balances.balance_id"), nullable=False
    )

    created_for_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id"), nullable=False
    )

    alert_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="OPEN"
    )

    triggered_quantity: Mapped[float] = mapped_column(
        Numeric(14, 3), nullable=False
    )

    resolved_at: Mapped[object | None] = mapped_column(
        #Timestamp of when the alert was resolved.
        #None means that the alert is not yet resolved.
        __import__("sqlalchemy").DateTime(timezone=True)
    )

    __table_args__ = (
        CheckConstraint(
            "alert_status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')",
            name="ck_reorder_alerts_status"
        ),
        Index("ix_reorder_alerts_balance_id", "balance_id"),
        Index("ix_reorder_alerts_created_for_user", "created_for_user_id"),
    )
