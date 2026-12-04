# HAYLEYS CONSUMER - STOCKPULSE IMS
# Main API v1 router.

from fastapi import APIRouter

from HeyleysInventorySystem.backend.app.api.v1.endpoints import (
    auth,
    procurement,
    inventory,
    sales,
    returns,
    dashboard,
    settings,
    forecast,
    ai,
)

api_router = APIRouter()

# Authentication and RBAC
api_router.include_router(auth.router)

# Procurement and warehouse receiving
api_router.include_router(procurement.router)

# Inventory management
api_router.include_router(inventory.router)

# POS Sales Orders & Customers
api_router.include_router(sales.router)

# Customer Returns & RMA Management
api_router.include_router(returns.router)

# Executive Dashboard KPIs & Alerts
api_router.include_router(dashboard.router)

# Facility & System Settings
api_router.include_router(settings.router)


# AI Demand Forecasting
api_router.include_router(forecast.router)

# AI Model Training and Prediction
api_router.include_router(ai.router)