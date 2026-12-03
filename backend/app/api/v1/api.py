# HAYLEYS CONSUMER - STOCKPULSE IMS
# Main API v1 Router combining all feature route modules.

from fastapi import APIRouter

# Import endpoint routers from v1 endpoints package.
# Keep `procurement` only if backend/app/api/v1/endpoints/procurement.py exists;
# otherwise remove it to avoid an ImportError on startup.
from HeyleysInventorySystem.backend.app.api.v1.endpoints import (
    auth,
    procurement,
    inventory,
    sales,
    forecast,
)

# Create the top-level v1 router instance
api_router = APIRouter()

# 1. Register Authentication and Role-Based Access Control (RBAC) routes
api_router.include_router(auth.router)

# 2. Register Procurement and Warehouse Receiving (GRN) routes
api_router.include_router(procurement.router)

# 3. Register Inventory Management routes
api_router.include_router(inventory.router)

# 4. Register Sales Order routes
api_router.include_router(sales.router)

# 5. Register AI Demand Forecasting routes
api_router.include_router(forecast.router)