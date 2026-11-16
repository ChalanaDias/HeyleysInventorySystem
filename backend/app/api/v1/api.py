# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/api/v1/api.py
# Purpose: Register all v1 API endpoint routers.

from fastapi import APIRouter
from HeyleysInventorySystem.backend.app.api.v1.endpoints import auth

api_router = APIRouter()

# Register authentication, user management, and RBAC routes
api_router.include_router(auth.router)