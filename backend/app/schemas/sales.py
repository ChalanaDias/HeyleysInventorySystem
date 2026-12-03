"""Pydantic v2 response schemas for sales orders."""

from datetime import date

from pydantic import BaseModel, ConfigDict


class SalesOrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sales_order_id: int
    customer_id: int
    submitted_by_user_id: int
    sales_person_user_id: int
    order_number: str
    order_date: date
    status: str
