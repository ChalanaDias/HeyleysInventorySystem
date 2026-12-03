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

<<<<<<< HEAD
from HeyleysInventorySystem.backend.app.api.v1.api import api_router
from HeyleysInventorySystem.backend.app.db.database import engine, get_db
=======
from HeyleysInventorySystem.backend.app.db.database import get_db, engine, SessionLocal
>>>>>>> main
from HeyleysInventorySystem.backend.app.models.base import Base
import HeyleysInventorySystem.backend.app.models as models
from HeyleysInventorySystem.backend.app.models.security import (
    Role,
    Permission,
    RolePermission,
    User,
)
from HeyleysInventorySystem.backend.app.core.security import get_password_hash
from HeyleysInventorySystem.backend.app.api.v1.api import api_router


def seed_initial_rbac_data():
    """Seed all 28 granular system permissions, default roles, and System Admin user."""
    db = SessionLocal()
    try:
        # Complete list of granular manual permissions across all modules and functions
        default_permissions = [
            # 1. Dashboard
            ("dashboard:view", "View main executive dashboard and KPI analytics"),
            # 2. Inventory & SKU Catalog
            ("inventory:view", "View inventory catalog and stock levels"),
            ("inventory:create", "Add new SKUs to the catalog"),
            ("inventory:edit", "Edit existing SKU details and pricing"),
            ("inventory:adjust", "Batch adjust stock quantities"),
            ("inventory:export", "Export inventory registry reports"),
            # 3. Purchase Orders (PO)
            ("po:view", "View purchase orders"),
            ("po:create", "Create and edit purchase orders"),
            ("po:approve", "Approve or reject purchase orders"),
            ("po:export", "Export purchase order reports"),
            # 4. Goods Received Notes (GRN)
            ("grn:view", "View goods received notes (GRN)"),
            ("grn:receive", "Record and verify inbound GRN stock"),
            # 5. Sales Orders & POS Dispatch
            ("sales_order:view", "View sales orders and POS dispatches"),
            ("sales_order:create", "Create POS and sales orders"),
            ("sales_order:approve", "Approve sales orders"),
            # 6. Returns & RMA
            ("returns:view", "View customer returns and RMA queue"),
            ("returns:create", "Create new RMA return tickets"),
            ("returns:manage", "Approve, quarantine, or restock returns"),
            # 7. AI Demand Forecasting
            ("forecast:view", "View AI demand forecasting and trends"),
            ("forecast:run", "Run and configure AI forecast models"),
            # 8. Suppliers
            ("suppliers:view", "View suppliers directory"),
            ("suppliers:manage", "Create and edit supplier profiles"),
            # 9. Users, Roles & Audit
            ("user:view", "View users and security roles page"),
            ("user:manage", "Create, edit, and activate/deactivate users"),
            ("role:manage", "Create custom roles and modify role permissions"),
            ("audit:view", "View and export security audit logs"),
            # 10. System Settings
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
                # Ensure System Admin always has all newly added permissions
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

        admin_email = "admin@hayleys.com"
        admin_user = db.query(User).filter(User.email == admin_email).first()
        if not admin_user and admin_role_id:
            db.add(
                User(
                    role_id=admin_role_id,
                    full_name="Stephanie Fernando",
                    email=admin_email,
                    password_hash=get_password_hash("Admin@123"),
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


app = FastAPI(
    title="Hayleys Consumer Inventory Management System",
    description="Backend API for the Hayleys Consumer Inventory Management System",
    version="1.0.0",
)

# Allowed frontend origins for local development and Vercel production deployment
allowed_origins = [
    "http://localhost:5173",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "https://heyleysinventorysystem-frontend.vercel.app",
]

# Optionally include a custom production frontend URL from environment variables
frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
if frontend_url and frontend_url not in allowed_origins:
    allowed_origins.append(frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    # Automatically allow all Vercel production and preview deployment URLs
    allow_origin_regex=r"^https://.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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
        result = db.execute(text("SELECT current_database(), current_timestamp"))
        database_info = result.fetchone()
        return {
            "status": "success",
            "message": "Supabase PostgreSQL connection is successful",
            "database": database_info[0],
            "server_time": str(database_info[1]),
        }
    except Exception as error:
        return {
            "status": "error",
            "message": "Database connection failed",
            "details": str(error),
        }