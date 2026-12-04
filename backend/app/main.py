# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/main.py

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[1]
for path_str in (str(ROOT_DIR), str(BACKEND_DIR)):
    if path_str not in sys.path:
        sys.path.insert(0, path_str)

from fastapi import FastAPI, Depends, Request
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
<<<<<<< HEAD
from HeyleysInventorySystem.backend.app.core.security import get_password_hash
=======
from HeyleysInventorySystem.backend.app.core.security import get_password_hash

ENVIRONMENT = os.getenv("ENVIRONMENT", "development").strip().lower()
IS_PRODUCTION = ENVIRONMENT == "production"
ENABLE_API_DOCS = os.getenv("ENABLE_API_DOCS", "false").strip().lower() == "true"


def seed_initial_rbac_data():
    """Seed all 28 granular system permissions, default roles, and optional initial admin."""
    db = SessionLocal()
    try:
        default_permissions = [
            ("dashboard:view", "View main executive dashboard and KPI analytics"),
            ("inventory:view", "View inventory catalog and stock levels"),
            ("inventory:create", "Add new SKUs to the catalog"),
            ("inventory:edit", "Edit existing SKU details and pricing"),
            ("inventory:adjust", "Batch adjust stock quantities"),
            ("inventory:export", "Export inventory registry reports"),
            ("po:view", "View purchase orders"),
            ("po:create", "Create and edit purchase orders"),
            ("po:approve", "Approve or reject purchase orders"),
            ("po:export", "Export purchase order reports"),
            ("grn:view", "View goods received notes (GRN)"),
            ("grn:receive", "Record and verify inbound GRN stock"),
            ("sales_order:view", "View sales orders and POS dispatches"),
            ("sales_order:create", "Create POS and sales orders"),
            ("sales_order:approve", "Approve sales orders"),
            ("returns:view", "View customer returns and RMA queue"),
            ("returns:create", "Create new RMA return tickets"),
            ("returns:manage", "Approve, quarantine, or restock returns"),
            ("forecast:view", "View AI demand forecasting and trends"),
            ("forecast:run", "Run and configure AI forecast models"),
            ("suppliers:view", "View suppliers directory"),
            ("suppliers:manage", "Create and edit supplier profiles"),
            ("user:view", "View users and security roles page"),
            ("user:manage", "Create, edit, and activate/deactivate users"),
            ("role:manage", "Create custom roles and modify role permissions"),
            ("audit:view", "View and export security audit logs"),
            ("settings:view", "View system and warehouse hub settings"),
            ("settings:manage", "Modify active hub and system configurations"),
        ]

        perm_map = {}
        for key, desc in default_permissions:
            perm = db.query(Permission).filter(Permission.permission_key == key).first()
            if not perm:
                perm = Permission(permission_key=key, description=desc)
                db.add(perm)
                db.flush()
            perm_map[key] = perm.permission_id

        default_roles = {
            "System Admin": (
                "Unrestricted full system access",
                list(perm_map.keys()),
            ),
            "Warehouse Manager": (
                "Full inventory, dispatch, GRN, and order approval access",
                [
                    "dashboard:view",
                    "inventory:view",
                    "inventory:create",
                    "inventory:edit",
                    "inventory:adjust",
                    "inventory:export",
                    "po:view",
                    "po:approve",
                    "grn:view",
                    "grn:receive",
                    "sales_order:view",
                    "sales_order:approve",
                    "returns:view",
                    "returns:manage",
                ],
            ),
            "Inventory Controller": (
                "Inventory adjustments, transfers, and GRN verification",
                [
                    "dashboard:view",
                    "inventory:view",
                    "inventory:adjust",
                    "grn:view",
                    "grn:receive",
                ],
            ),
            "Procurement Specialist": (
                "Purchase order creation and supplier management",
                [
                    "dashboard:view",
                    "inventory:view",
                    "po:view",
                    "po:create",
                    "po:export",
                    "suppliers:view",
                    "suppliers:manage",
                ],
            ),
            "QA Auditor": (
                "Quality inspection, returns review, and audit log viewing",
                [
                    "inventory:view",
                    "returns:view",
                    "returns:manage",
                    "audit:view",
                ],
            ),
            "Logistics Dispatcher": (
                "POS order entry, fulfilment, and dispatch operations",
                [
                    "inventory:view",
                    "sales_order:view",
                    "sales_order:create",
                ],
            ),
        }

        admin_role_id = None
        for role_name, (desc, perm_keys) in default_roles.items():
            role = db.query(Role).filter(Role.role_name == role_name).first()
            if not role:
                role = Role(role_name=role_name, description=desc, is_active=True)
                db.add(role)
                db.flush()
                for pk in perm_keys:
                    if pk in perm_map:
                        db.add(
                            RolePermission(
                                role_id=role.role_id, permission_id=perm_map[pk]
                            )
                        )
            elif role_name == "System Admin":
                existing_pids = {
                    rp.permission_id
                    for rp in db.query(RolePermission)
                    .filter(RolePermission.role_id == role.role_id)
                    .all()
                }
                for pid in perm_map.values():
                    if pid not in existing_pids:
                        db.add(RolePermission(role_id=role.role_id, permission_id=pid))

            if role_name == "System Admin":
                admin_role_id = role.role_id

        admin_email = os.getenv("ADMIN_EMAIL", "admin@hayleys.com").strip().lower()
        admin_password = os.getenv("ADMIN_INITIAL_PASSWORD", "").strip()
        if not admin_password and not IS_PRODUCTION:
            admin_password = "Admin@123"

        admin_user = db.query(User).filter(User.email == admin_email).first()
        if not admin_user and admin_role_id and admin_password:
            db.add(
                User(
                    role_id=admin_role_id,
                    full_name=os.getenv("ADMIN_FULL_NAME", "System Administrator"),
                    email=admin_email,
                    password_hash=get_password_hash(admin_password),
                    phone="+94112627000",
                    is_active=True,
                )
            )

        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"RBAC seeding skipped or failed: {exc}")
    finally:
        db.close()


try:
    Base.metadata.create_all(bind=engine)
    print("Database tables checked successfully.")
    seed_initial_rbac_data()
except Exception as error:
    print("Database table creation failed.")
    print(f"Error: {error}")


show_docs = (not IS_PRODUCTION) or ENABLE_API_DOCS

app = FastAPI(
    title="Hayleys Consumer Inventory Management System",
    description="Backend API for the Hayleys Consumer Inventory Management System",
    version="1.0.0",
    docs_url="/docs" if show_docs else None,
    redoc_url="/redoc" if show_docs else None,
    openapi_url="/openapi.json" if show_docs else None,
)

# Strictly restrict CORS to explicitly trusted origins (no wildcard *.vercel.app)
allowed_origins = ["https://heyleysinventorysystem-frontend.vercel.app"]
if not IS_PRODUCTION:
    allowed_origins.extend([
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
    ])

for env_key in ("FRONTEND_URL", "FRONTEND_URLS"):
    raw_urls = os.getenv(env_key, "")
    for item in raw_urls.split(","):
        clean = item.strip().rstrip("/")
        if clean and clean not in allowed_origins:
            allowed_origins.append(clean)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if IS_PRODUCTION:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


app.include_router(api_router, prefix="/api/v1")


@app.get("/", tags=["Health Check"])
def root():
    return {
        "message": "Hayleys Consumer Inventory Management System API is running",
        "status": "success",
    }


@app.get("/api/health", tags=["Health Check"])
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {
            "status": "success",
            "message": "Database connection is healthy",
        }
    except Exception:
        return {
            "status": "error",
            "message": "Database connection failed",
        }
>>>>>>> main
