# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/api/v1/api.py
# Purpose: Main API v1 router combining authentication, RBAC, Purchase Orders, and Warehouse Receiving.

from fastapi import APIRouter
from HeyleysInventorySystem.backend.app.api.v1.endpoints import auth, procurement

api_router = APIRouter()

# Include Authentication, User Management, and RBAC routes
api_router.include_router(auth.router)

# Include Purchase Orders, Suppliers, and Warehouse Receiving (GRN) routes
api_router.include_router(procurement.router)