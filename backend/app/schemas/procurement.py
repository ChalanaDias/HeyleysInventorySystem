# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/schemas/procurement.py
# Purpose: Pydantic v2 schemas for Purchase Orders, Line Items, and Warehouse Receiving (GRN).

from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator


# 1. SUPPLIER & PRODUCT REFERENCE SCHEMAS
class SupplierCreate(BaseModel):
    supplier_code: str | None = Field(default=None, max_length=50)
    supplier_name: str = Field(min_length=2, max_length=150)
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_active: bool = True


class SupplierResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    supplier_id: int
    supplier_code: str | None = None
    supplier_name: str
    email: str | None = None
    phone: str | None = None
    is_active: bool = True


# 2. PURCHASE ORDER & LINE ITEM SCHEMAS
class PurchaseOrderItemCreate(BaseModel):
    product_id: int = Field(gt=0, description="Valid Product ID from catalog")
    ordered_qty: int = Field(gt=0, description="Quantity ordered must be greater than 0")
    unit_cost: float = Field(ge=0.0, description="Unit purchase cost")


class PurchaseOrderItemUpdate(BaseModel):
    po_item_id: int | None = None
    product_id: int = Field(gt=0)
    ordered_qty: int = Field(gt=0)
    unit_cost: float = Field(ge=0.0)


class PurchaseOrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    po_item_id: int
    po_id: int
    product_id: int
    product_name: str | None = None
    sku_code: str | None = None
    ordered_qty: int
    actual_received_qty: int = 0
    remaining_qty: int = 0
    unit_cost: float
    line_total: float


class PurchaseOrderCreate(BaseModel):
    supplier_id: int = Field(gt=0, description="Required valid Supplier ID")
    warehouse_id: int | None = Field(default=1, gt=0, description="Target Warehouse ID")
    po_number: str | None = Field(default=None, max_length=50)
    order_date: date | None = None
    expected_delivery_date: date | None = None
    status: str = Field(default="PENDING", max_length=30)
    notes: str | None = None
    items: list[PurchaseOrderItemCreate] = Field(
        min_length=1,
        description="Purchase order must contain at least one product line item",
    )

    @model_validator(mode="after")
    def validate_unique_products(self):
        product_ids = [item.product_id for item in self.items]
        if len(product_ids) != len(set(product_ids)):
            raise ValueError(
                "Duplicate product_id found in line items. Combine quantities into a single line item."
            )
        return self


class PurchaseOrderUpdate(BaseModel):
    supplier_id: int | None = Field(default=None, gt=0)
    warehouse_id: int | None = Field(default=None, gt=0)
    expected_delivery_date: date | None = None
    status: str | None = Field(default=None, max_length=30)
    notes: str | None = None
    items: list[PurchaseOrderItemUpdate] | None = None


class PurchaseOrderStatusUpdate(BaseModel):
    status: str = Field(
        min_length=2,
        max_length=30,
        description="Allowed: DRAFT, PENDING, APPROVED, PARTIALLY_RECEIVED, RECEIVED, CANCELLED",
    )


class PurchaseOrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    po_id: int
    po_number: str
    supplier_id: int
    supplier_name: str | None = None
    warehouse_id: int | None = None
    warehouse_name: str | None = None
    status: str
    order_date: date | datetime | None = None
    expected_delivery_date: date | datetime | None = None
    total_amount: float = 0.0
    notes: str | None = None
    created_by: int | None = None
    items: list[PurchaseOrderItemResponse] = []


# 3. WAREHOUSE RECEIVING (GRN) SCHEMAS
class ReceiveLineItemInput(BaseModel):
    po_item_id: int | None = Field(
        default=None, gt=0, description="Purchase Order Line Item ID"
    )
    product_id: int = Field(gt=0, description="Product ID being delivered")
    actual_received_qty: int = Field(
        gt=0, description="Actual quantity delivered against the PO item (must be > 0)"
    )
    rejected_qty: int = Field(
        default=0, ge=0, description="Damaged or rejected units during inspection"
    )
    batch_number: str | None = Field(default=None, max_length=60)
    expiry_date: date | None = None
    remarks: str | None = None


class WarehouseReceivingCreate(BaseModel):
    warehouse_id: int | None = Field(default=None, gt=0)
    grn_number: str | None = Field(default=None, max_length=50)
    received_date: date | None = None
    notes: str | None = Field(
        default=None, description="Delivery note / lorry number / receiving remarks"
    )
    items: list[ReceiveLineItemInput] = Field(
        min_length=1,
        description="At least one delivered line item must be recorded",
    )


class GRNItemResponse(BaseModel):
    grn_item_id: int
    grn_id: int
    po_item_id: int | None = None
    product_id: int
    product_name: str | None = None
    ordered_qty: int
    actual_received_qty: int
    accepted_qty: int
    rejected_qty: int = 0
    cumulative_received_qty: int
    remaining_qty: int


class WarehouseReceivingResponse(BaseModel):
    grn_id: int
    grn_number: str
    po_id: int
    po_number: str
    po_status: str
    warehouse_id: int | None = None
    received_by_user_id: int
    received_by_name: str
    received_by_role: str
    received_date: date | datetime | None = None
    status: str
    notes: str | None = None
    items: list[GRNItemResponse] = []