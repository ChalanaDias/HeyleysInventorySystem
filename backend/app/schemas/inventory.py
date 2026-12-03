from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


class InventoryBalanceResponse(BaseModel):
    """Inventory quantity for a product at a warehouse location."""

    model_config = ConfigDict(from_attributes=True)

    balance_id: int
    product_id: int
    warehouse_id: int
    location_id: int
    quantity_on_hand: Decimal
    reorder_level: Decimal


class StockMovementCreate(BaseModel):
    product_id: int = Field(gt=0)
    warehouse_id: int = Field(gt=0)
    location_id: int = Field(gt=0)
    user_id: int = Field(gt=0)
    movement_type: str = Field(pattern="^(IN|OUT|ADJUSTMENT|TRANSFER|RETURN)$")
    quantity: Decimal
    reference_type_id: int | None = None


class StockMovementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    movement_id: int
    product_id: int
    warehouse_id: int
    location_id: int
    user_id: int
    movement_type: str
    quantity: Decimal
    reference_type_id: int | None = None
    created_at: datetime | None = None


class ReorderAlertResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    alert_id: int
    balance_id: int
    created_for_user_id: int
    alert_status: str
    triggered_quantity: Decimal
    resolved_at: datetime | None = None
