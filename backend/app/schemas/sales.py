# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/schemas/sales.py
# Purpose: Pydantic v2 schemas for Customers, POS Sales Orders, Approvals/Fulfilments, and RMA Returns.

from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator


# ---------------------------------------------------------
# 1. CUSTOMER SCHEMAS
# ---------------------------------------------------------

class CustomerCreate(BaseModel):
    customer_type: str = Field(default="Retailer", min_length=2, max_length=30)
    customer_name: str = Field(min_length=2, max_length=150)
    contact_person: str | None = Field(default=None, max_length=150)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None


class CustomerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    customer_id: int
    customer_type: str
    customer_name: str
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_active: bool = True


# ---------------------------------------------------------
# 2. SALES ORDER & POS SCHEMAS
# ---------------------------------------------------------

class SalesOrderItemCreate(BaseModel):
    product_id: int = Field(gt=0)
    ordered_quantity: float = Field(gt=0)
    unit_price: float | None = Field(default=None, ge=0)


class SalesOrderCreate(BaseModel):
    customer_id: int = Field(gt=0)
    warehouse_id: int | None = Field(default=None, gt=0)
    dispatch_immediately: bool = Field(
        default=False,
        description="If true and user has sales_order:approve, approve, deduct stock, and issue invoice immediately",
    )
    items: list[SalesOrderItemCreate] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_unique_products(self):
        pids = [i.product_id for i in self.items]
        if len(pids) != len(set(pids)):
            raise ValueError("Duplicate product_id in order lines. Combine quantities into one line.")
        return self


class SalesOrderStatusUpdate(BaseModel):
    status: str = Field(
        description="Allowed: APPROVED, REJECTED, FULFILLED, CANCELLED"
    )
    comments: str | None = None
    warehouse_id: int | None = Field(default=None, gt=0)


class SalesOrderItemResponse(BaseModel):
    sales_order_item_id: int
    product_id: int
    sku: str
    product_name: str
    ordered_quantity: float
    unit_price: float
    line_total: float


class SalesOrderResponse(BaseModel):
    sales_order_id: int
    order_number: str
    customer_id: int
    customer_name: str
    customer_type: str
    order_date: date | datetime | None = None
    status: str
    submitted_by_name: str
    sales_person_name: str
    invoice_number: str | None = None
    fulfilment_number: str | None = None
    total_amount: float
    items: list[SalesOrderItemResponse] = []


# ---------------------------------------------------------
# 3. RETURNS / RMA SCHEMAS
# ---------------------------------------------------------

class SalesReturnCreate(BaseModel):
    sales_order_id: int = Field(gt=0)
    sales_order_item_id: int = Field(gt=0)
    returned_quantity: float = Field(
        ...,
        description="Accepts positive or negative number; stored as positive quantity",
    )
    reason: str = Field(min_length=2, max_length=500)
    condition: str = Field(default="Damaged", max_length=30)
    disposition: str = Field(default="quarantined", max_length=30)


class SalesReturnStatusUpdate(BaseModel):
    status: str = Field(
        description="Allowed: APPROVED, COMPLETED, REJECTED"
    )
    disposition: str | None = Field(default=None, max_length=30)
    restock_inventory: bool = Field(
        default=False,
        description="When true with COMPLETED status, adds returned units back to InventoryBalance",
    )


class SalesReturnItemResponse(BaseModel):
    return_item_id: int
    sales_order_item_id: int
    product_id: int
    sku: str
    product_name: str
    returned_quantity: float
    unit_price: float
    credit_impact: float
    condition: str | None = None
    disposition: str | None = None


class SalesReturnResponse(BaseModel):
    return_id: int
    return_number: str
    sales_order_id: int
    order_number: str
    customer_name: str
    return_date: date | datetime | None = None
    reason: str | None = None
    status: str
    processed_by_name: str
    total_credit_impact: float
    items: list[SalesReturnItemResponse] = []
# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/schemas/sales.py
# Purpose: Pydantic v2 schemas for Customers, POS Sales Orders, Approvals/Fulfilments, and RMA Returns.

from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator


# ---------------------------------------------------------
# 1. CUSTOMER SCHEMAS
# ---------------------------------------------------------

class CustomerCreate(BaseModel):
    customer_type: str = Field(default="Retailer", min_length=2, max_length=30)
    customer_name: str = Field(min_length=2, max_length=150)
    contact_person: str | None = Field(default=None, max_length=150)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None


class CustomerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    customer_id: int
    customer_type: str
    customer_name: str
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_active: bool = True


# ---------------------------------------------------------
# 2. SALES ORDER & POS SCHEMAS
# ---------------------------------------------------------

class SalesOrderItemCreate(BaseModel):
    product_id: int = Field(gt=0)
    ordered_quantity: float = Field(gt=0)
    unit_price: float | None = Field(default=None, ge=0)


class SalesOrderCreate(BaseModel):
    customer_id: int = Field(gt=0)
    warehouse_id: int | None = Field(default=None, gt=0)
    dispatch_immediately: bool = Field(
        default=False,
        description="If true and user has sales_order:approve, approve, deduct stock, and issue invoice immediately",
    )
    items: list[SalesOrderItemCreate] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_unique_products(self):
        pids = [i.product_id for i in self.items]
        if len(pids) != len(set(pids)):
            raise ValueError("Duplicate product_id in order lines. Combine quantities into one line.")
        return self


class SalesOrderStatusUpdate(BaseModel):
    status: str = Field(
        description="Allowed: APPROVED, REJECTED, FULFILLED, CANCELLED"
    )
    comments: str | None = None
    warehouse_id: int | None = Field(default=None, gt=0)


class SalesOrderItemResponse(BaseModel):
    sales_order_item_id: int
    product_id: int
    sku: str
    product_name: str
    ordered_quantity: float
    unit_price: float
    line_total: float


class SalesOrderResponse(BaseModel):
    sales_order_id: int
    order_number: str
    customer_id: int
    customer_name: str
    customer_type: str
    order_date: date | datetime | None = None
    status: str
    submitted_by_name: str
    sales_person_name: str
    invoice_number: str | None = None
    fulfilment_number: str | None = None
    total_amount: float
    items: list[SalesOrderItemResponse] = []


# ---------------------------------------------------------
# 3. RETURNS / RMA SCHEMAS
# ---------------------------------------------------------

class SalesReturnCreate(BaseModel):
    sales_order_id: int = Field(gt=0)
    sales_order_item_id: int = Field(gt=0)
    returned_quantity: float = Field(
        ...,
        description="Accepts positive or negative number; stored as positive quantity",
    )
    reason: str = Field(min_length=2, max_length=500)
    condition: str = Field(default="Damaged", max_length=30)
    disposition: str = Field(default="quarantined", max_length=30)


class SalesReturnStatusUpdate(BaseModel):
    status: str = Field(
        description="Allowed: APPROVED, COMPLETED, REJECTED"
    )
    disposition: str | None = Field(default=None, max_length=30)
    restock_inventory: bool = Field(
        default=False,
        description="When true with COMPLETED status, adds returned units back to InventoryBalance",
    )


class SalesReturnItemResponse(BaseModel):
    return_item_id: int
    sales_order_item_id: int
    product_id: int
    sku: str
    product_name: str
    returned_quantity: float
    unit_price: float
    credit_impact: float
    condition: str | None = None
    disposition: str | None = None


class SalesReturnResponse(BaseModel):
    return_id: int
    return_number: str
    sales_order_id: int
    order_number: str
    customer_name: str
    return_date: date | datetime | None = None
    reason: str | None = None
    status: str
    processed_by_name: str
    total_credit_impact: float
    items: list[SalesReturnItemResponse] = []