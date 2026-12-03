# HAYLEYS CONSUMER - STOCKPULSE IMS
# Main API v1 router.

from fastapi import APIRouter

from HeyleysInventorySystem.backend.app.api.v1.endpoints import (
    auth,
    procurement,
    inventory,
)

api_router = APIRouter()

# Authentication and RBAC
api_router.include_router(auth.router)

# Procurement and warehouse receiving
api_router.include_router(procurement.router)

# Inventory management
api_router.include_router(inventory.router)