
# ==========================================================
# HAYLEYS CONSUMER - STOCKPULSE IMS
# AI FORECASTING API ENDPOINTS
#
# Routes:
# GET  /api/v1/forecast/products
# GET  /api/v1/forecast/partners
# POST /api/v1/forecast/predict
# ==========================================================

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    status
)

from sqlalchemy import func
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.core.security import (
    require_permission
)

from HeyleysInventorySystem.backend.app.db.data_base import (
    get_db
)

from HeyleysInventorySystem.backend.app.models.product import (
    Product,
    ProductCategory
)

from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance
)

from HeyleysInventorySystem.backend.app.models.sales import (
    Customer
)

from HeyleysInventorySystem.backend.app.schemas.forecast import (
    ForecastRequest
)

from HeyleysInventorySystem.backend.app.services.forecasting_service import (
    ForecastDataError,
    generate_product_forecast
)


router = APIRouter(
    prefix="/forecast",
    tags=["AI Demand Forecasting"]
)


# ==========================================================
# 1. GET PRODUCTS FOR FORECAST SELECTION
# ==========================================================

@router.get("/products")
def get_forecast_products(
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_permission("forecast:view")
    )
):
    """Retrieve active products and current warehouse stock."""

    inventory_totals = (
        db.query(
            InventoryBalance.product_id.label("product_id"),

            func.coalesce(
                func.sum(InventoryBalance.quantity_on_hand),
                0
            ).label("available_qty")
        )
        .group_by(InventoryBalance.product_id)
        .subquery()
    )

    rows = (
        db.query(
            Product,
            ProductCategory.category_name,

            func.coalesce(
                inventory_totals.c.available_qty,
                0
            ).label("available_qty")
        )
        .join(
            ProductCategory,
            ProductCategory.category_id == Product.category_id
        )
        .outerjoin(
            inventory_totals,
            inventory_totals.c.product_id == Product.product_id
        )
        .filter(
            Product.is_active.is_(True)
        )
        .order_by(
            Product.product_name.asc()
        )
        .all()
    )

    return [
        {
            "product_id": product.product_id,
            "sku": product.sku,
            "name": product.product_name,
            "category": category_name,
            "available_qty": float(available_qty or 0),
            "unit_price": float(product.selling_price or 0)
        }

        for product, category_name, available_qty in rows
    ]


# ==========================================================
# 2. GET RETAILERS AND DISTRIBUTORS
# ==========================================================

@router.get("/partners")
def get_forecast_partners(
    db: Session = Depends(get_db),
    current_user: dict = Depends(
        require_permission("forecast:view")
    )
):
    """Retrieve active customers for forecast filtering."""

    customers = (
        db.query(Customer)
        .filter(
            Customer.is_active.is_(True)
        )
        .order_by(
            Customer.customer_name.asc()
        )
        .all()
    )

    partners = [
        {
            "id": "all",
            "name": "All Customers / Partners",
            "type": "Consolidated",
            "account_code": "ALL-CUSTOMERS",
            "channel": "All active customer channels",
            "location": "All locations"
        }
    ]

    for customer in customers:

        partners.append({
            "id": str(customer.customer_id),

            "name": customer.customer_name,

            "type": customer.customer_type,

            "account_code": (
                f"CUS-{customer.customer_id:04d}"
            ),

            "channel": customer.customer_type,

            "location": customer.address or ""
        })

    return partners


# ==========================================================
# 3. GENERATE PRODUCT DEMAND FORECAST
# ==========================================================

@router.post("/predict")
def predict_product_demand(
    request: ForecastRequest,

    db: Session = Depends(get_db),

    current_user: dict = Depends(
        require_permission("forecast:run")
    )
):
    """Generate supervised-learning demand prediction."""

    # Validate product.
    product = (
        db.query(Product)
        .filter(
            Product.product_id == request.product_id,
            Product.is_active.is_(True)
        )
        .first()
    )

    if product is None:

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected product was not found or is inactive."
        )

    # Resolve partner selection.
    partner_id = None

    if request.partner_id.strip().lower() != "all":

        try:
            partner_id = int(request.partner_id)

        except ValueError:

            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="partner_id must be a customer ID or 'all'."
            )

        customer = (
            db.query(Customer)
            .filter(
                Customer.customer_id == partner_id,
                Customer.is_active.is_(True)
            )
            .first()
        )

        if customer is None:

            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected customer/partner was not found or is inactive."
            )

    # Generate forecast using the ML service.
    try:

        result = generate_product_forecast(
            db=db,
            product=product,
            partner_id=partner_id,
            external_factors=request.external_factors,
            requested_target_period=request.target_period
        )

        return result

    except ForecastDataError as error:

        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(error)
        ) from error
