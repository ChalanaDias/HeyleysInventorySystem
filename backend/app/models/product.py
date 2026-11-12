
# HAYLEYS CONSUMER
# INVENTORY MANAGEMENT SYSTEM
# Product Model
# Database: Supabase PostgreSQL
# ORM: SQLAlchemy

from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    DateTime,
    Numeric,
    ForeignKey,
    func
)

from sqlalchemy.orm import relationship

# Import the shared SQLAlchemy Base
from HeyleysInventorySystem.backend.app.models.base import Base


class Product(Base):
    """
    Represents products managed by Hayleys Consumer.

    Stores product identification, descriptions,
    categories, pricing and product status.
    """

    __tablename__ = "products"

    # Primary Key
    product_id = Column(Integer, primary_key=True, index=True, autoincrement=True)

    # Product Information
    product_code = Column(String(50), unique=True, nullable=False, index=True)
    product_name = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)

    # Product Classification
    category_id = Column(Integer, ForeignKey("categories.category_id"), nullable=True)

    brand = Column(String(100), nullable=True)
    unit_of_measure = Column(String(30), nullable=False)

    # Pricing Information
    unit_price = Column(Numeric(12, 2), nullable=False, default=0.00)

    # Product Status
    is_active = Column(Boolean, default=True, nullable=False)

    # Record Information
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )
