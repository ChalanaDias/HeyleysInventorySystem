#PRODUCT AND WAREHOUSE MODELS
#File: product.py
#Tables:
#9. product_categories
#10. units_of_measure
#11. products
#12. warehouses
#13. storage_locations

from sqlalchemy import (
    Integer, String, Text, Numeric,
    ForeignKey, CheckConstraint, Index
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from HeyleysInventorySystem.backend.app.models.base import Base, ActiveMixin


#9. PRODUCT CATEGORY MODEL
class ProductCategory(Base):

    __tablename__ = "product_categories"

    category_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    category_name: Mapped[str] = mapped_column(
        String(100), nullable=False, unique=True
    )

    description: Mapped[str | None] = mapped_column(Text)


# 10. UNIT OF MEASURE MODEL
class UnitOfMeasure(Base, ActiveMixin):

    __tablename__ = "units_of_measure"

    unit_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    unit_name: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    abbreviation: Mapped[str] = mapped_column(
        String(20), nullable=False, unique=True
    )


# 11. PRODUCT MODEL
class Product(Base, ActiveMixin):

    __tablename__ = "products"

    product_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    category_id: Mapped[int] = mapped_column(
        ForeignKey("product_categories.category_id"), nullable=False
    )

    unit_id: Mapped[int] = mapped_column(
        ForeignKey("units_of_measure.unit_id"), nullable=False
    )

    sku: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    product_name: Mapped[str] = mapped_column(
        String(200), nullable=False
    )

    unit_cost: Mapped[float] = mapped_column(
        Numeric(12, 2), nullable=False, default=0.00
    )

    selling_price: Mapped[float] = mapped_column(
        Numeric(12, 2), nullable=False, default=0.00
    )

    inventory_balances = relationship("InventoryBalance", backref="product")

    __table_args__ = (
        CheckConstraint("unit_cost >= 0", name="ck_products_unit_cost_nonnegative"),
        CheckConstraint("selling_price >= 0", name="ck_products_selling_price_nonnegative"),
        Index("ix_products_category_id", "category_id"),
        Index("ix_products_unit_id", "unit_id"),
        Index("ix_products_sku", "sku"),
    )


# 12. WAREHOUSE MODEL
class Warehouse(Base, ActiveMixin):

    __tablename__ = "warehouses"

    warehouse_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    warehouse_name: Mapped[str] = mapped_column(
        String(150), nullable=False, unique=True
    )

    address: Mapped[str | None] = mapped_column(Text)

    contact_no: Mapped[str | None] = mapped_column(String(30))


# 13. STORAGE LOCATION MODEL
class StorageLocation(Base, ActiveMixin):

    __tablename__ = "storage_locations"

    location_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    warehouse_id: Mapped[int] = mapped_column(
        ForeignKey("warehouses.warehouse_id", ondelete="CASCADE"),
        nullable=False
    )

    location_code: Mapped[str] = mapped_column(
        String(50), nullable=False
    )

    description: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        Index("ix_storage_locations_warehouse_id", "warehouse_id"),
    )
