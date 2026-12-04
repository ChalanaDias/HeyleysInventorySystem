# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/schemas/product.py
# Purpose: Validate product and inventory API data.
# Technology: Pydantic v2

from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


# ------------------------------------------
# PRODUCT SCHEMAS
# ------------------------------------------

class ProductBase(BaseModel):
    category_id: int = Field(gt=0)
    unit_id: int = Field(gt=0)

    sku: str = Field(min_length=1, max_length=50)
    product_name: str = Field(min_length=1, max_length=200)

    unit_cost: Decimal = Field(ge=0)
    selling_price: Decimal = Field(ge=0)


class ProductCreate(ProductBase):
    """Data required when creating a product."""
    pass


class ProductUpdate(BaseModel):
    """Fields that can be updated individually."""

    category_id: int | None = Field(default=None, gt=0)
    unit_id: int | None = Field(default=None, gt=0)

    sku: str | None = Field(default=None, min_length=1, max_length=50)
    product_name: str | None = Field(
        default=None, min_length=1, max_length=200
    )

    unit_cost: Decimal | None = Field(default=None, ge=0)
    selling_price: Decimal | None = Field(default=None, ge=0)


class ProductResponse(ProductBase):
    """Product information returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    product_id: int
    is_active: bool


# ------------------------------------------
# INVENTORY RESPONSE SCHEMA
# ------------------------------------------

class InventoryBalanceResponse(BaseModel):
    """Inventory quantity for a product at a warehouse."""

    model_config = ConfigDict(from_attributes=True)

    balance_id: int
    product_id: int
    warehouse_id: int
    location_id: int
    quantity_on_hand: Decimal
    reorder_level: Decimal


# ------------------------------------------
# PRODUCT WITH INVENTORY
# ------------------------------------------

class ProductInventoryResponse(ProductResponse):
    """Product details together with inventory information."""

    inventory_balances: list[InventoryBalanceResponse] = Field(default_factory=list)