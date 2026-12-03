# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/schemas/inventory.py
# Purpose: Pydantic v2 schemas for Inventory Catalog, SKU CRUD, Stock Adjustments, and Metadata.

from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class CategoryOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    category_id: int
    category_name: str
    description: str | None = None


class UnitOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    unit_id: int
    unit_name: str
    abbreviation: str


class WarehouseOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    warehouse_id: int
    warehouse_name: str
    address: str | None = None


class LocationOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    location_id: int
    warehouse_id: int
    location_code: str
    description: str | None = None


class InventoryMetaResponse(BaseModel):
    categories: list[CategoryOption] = []
    units: list[UnitOption] = []
    warehouses: list[WarehouseOption] = []
    locations: list[LocationOption] = []


class InventoryItemCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=50)
    product_name: str = Field(min_length=1, max_length=200)
    category_id: int | None = Field(default=None, gt=0)
    category_name: str | None = Field(default=None, max_length=100)
    unit_id: int | None = Field(default=None, gt=0)
    unit_cost: float = Field(default=0.0, ge=0.0)
    selling_price: float = Field(default=0.0, ge=0.0)
    initial_quantity: float = Field(default=0.0, ge=0.0)
    reorder_level: float = Field(default=10.0, ge=0.0)
    warehouse_id: int | None = Field(default=None, gt=0)
    location_id: int | None = Field(default=None, gt=0)
    location_code: str | None = Field(default=None, max_length=50)
    description: str | None = None


class InventoryItemUpdate(BaseModel):
    sku: str | None = Field(default=None, min_length=1, max_length=50)
    product_name: str | None = Field(default=None, min_length=1, max_length=200)
    category_id: int | None = Field(default=None, gt=0)
    category_name: str | None = Field(default=None, max_length=100)
    unit_id: int | None = Field(default=None, gt=0)
    unit_cost: float | None = Field(default=None, ge=0.0)
    selling_price: float | None = Field(default=None, ge=0.0)
    reorder_level: float | None = Field(default=None, ge=0.0)
    warehouse_id: int | None = Field(default=None, gt=0)
    location_id: int | None = Field(default=None, gt=0)
    location_code: str | None = Field(default=None, max_length=50)
    is_active: bool | None = None


class StockAdjustRequest(BaseModel):
    product_id: int | None = Field(default=None, gt=0)
    sku: str | None = Field(default=None, min_length=1, max_length=50)
    delta: float = Field(..., description="Positive to add stock, negative to deduct stock")
    reason: str = Field(min_length=2, max_length=200)
    notes: str | None = None
    warehouse_id: int | None = Field(default=None, gt=0)
    location_id: int | None = Field(default=None, gt=0)


class InventoryItemResponse(BaseModel):
    product_id: int
    balance_id: int | None = None
    sku: str
    product_name: str
    category_id: int
    category_name: str
    unit_id: int
    unit_abbreviation: str
    warehouse_id: int
    warehouse_name: str
    location_id: int
    location_code: str
    quantity_on_hand: float
    reorder_level: float
    unit_cost: float
    selling_price: float
    valuation: float
    margin_percent: float
    health_status: str
    is_active: bool


class StockMovementResponse(BaseModel):
    movement_id: int
    product_id: int
    sku: str
    product_name: str
    movement_type: str
    quantity: float
    warehouse_name: str
    location_code: str
    performed_by: str
    created_at: datetime