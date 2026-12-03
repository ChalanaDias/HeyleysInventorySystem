"""Read-only sales order endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.core.security import require_permission
from HeyleysInventorySystem.backend.app.db.database import get_db
from HeyleysInventorySystem.backend.app.models.sales import SalesOrder
from HeyleysInventorySystem.backend.app.schemas.sales import SalesOrderResponse

router = APIRouter(prefix="/sales", tags=["Sales"])


@router.get("/orders", response_model=list[SalesOrderResponse])
def list_sales_orders(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("sales_order:view")),
):
    """List sales orders, newest first."""
    return (
        db.query(SalesOrder)
        .order_by(SalesOrder.order_date.desc(), SalesOrder.sales_order_id.desc())
        .all()
    )


@router.get(
    "/orders/{sales_order_id}",
    response_model=SalesOrderResponse,
)
def get_sales_order(
    sales_order_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("sales_order:view")),
):
    """Retrieve a sales order by its ID."""
    order = (
        db.query(SalesOrder)
        .filter(SalesOrder.sales_order_id == sales_order_id)
        .first()
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sales order not found.",
        )
    return order