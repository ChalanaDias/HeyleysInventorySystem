
# ==========================================================
# HAYLEYS CONSUMER - STOCKPULSE IMS
# Main API v1 Router
# ==========================================================

from fastapi import APIRouter

from HeyleysInventorySystem.backend.app.api.v1.endpoints import (
    auth,
    procurement,
    inventory,
    forecast,
)

api_router = APIRouter()

# 1. Authentication and Role-Based Access Control
api_router.include_router(auth.router)

# 2. Procurement and Warehouse Receiving
api_router.include_router(procurement.router)

# 3. Inventory Management
api_router.include_router(inventory.router)

# 4. AI Demand Forecasting
api_router.include_router(forecast.router)
