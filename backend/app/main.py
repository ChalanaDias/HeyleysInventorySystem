# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/main.py

import os
import sys
from pathlib import Path

# Allow running uvicorn from either parent directory or backend/ directory
ROOT_DIR = Path(__file__).resolve().parents[3]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text

from HeyleysInventorySystem.backend.app.api.v1.api import api_router
from HeyleysInventorySystem.backend.app.db.data_base import engine, get_db, SessionLocal
from HeyleysInventorySystem.backend.app.models.base import Base
import HeyleysInventorySystem.backend.app.models as models
from HeyleysInventorySystem.backend.app.models.security import (
    Role,
    Permission,
    RolePermission,
    User,
)
from HeyleysInventorySystem.backend.app.core.security import get_password_hash