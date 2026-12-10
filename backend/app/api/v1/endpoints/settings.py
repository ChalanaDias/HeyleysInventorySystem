# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/settings.py
# Purpose: Facility Hub & System Settings persistence and Warehouse Hub directory.

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.core.security import (
    get_current_user,
    require_permission,
)
from HeyleysInventorySystem.backend.app.models.product import Warehouse
from HeyleysInventorySystem.backend.app.models.settings import SystemSetting
from HeyleysInventorySystem.backend.app.models.security import AuditLog
from HeyleysInventorySystem.backend.app.schemas.dashboard_settings import (
    WarehouseHubResponse,
    SystemSettingsResponse,
    SystemSettingsUpdate,
)

router = APIRouter(tags=["System Settings & Hubs"])


def ensure_default_warehouses(db: Session) -> list[Warehouse]:
    """Ensure standard Hayleys Advantis regional hubs exist without creating duplicates."""
    default_hubs = [
        ("Central Distribution Hub A", "Hayleys Advantis Primary Automated Bulk & Sterile Depot (Kelaniya)", "+94112627000"),
        ("North Distribution Hub", "Regional High-Throughput Clinical Center (Kurunegala)", "+94372221100"),
        ("South Distribution Hub", "Harbor Inbound Gateway & Cold Logistics (Galle)", "+94912234400"),
        ("East Distribution Hub", "Specialized Biologics & FMCG Repository (Batticaloa)", "+94652225500"),
    ]
    existing_names = {
        w.warehouse_name.strip().lower()
        for w in db.query(Warehouse).all()
    }
    added = False
    for name, addr, contact in default_hubs:
        if name.lower() not in existing_names:
            db.add(
                Warehouse(
                    warehouse_name=name,
                    address=addr,
                    contact_no=contact,
                    is_active=True,
                )
            )
            existing_names.add(name.lower())
            added = True
    if added:
        db.commit()

    return (
        db.query(Warehouse)
        .filter(Warehouse.is_active.is_(True))
        .order_by(Warehouse.warehouse_id)
        .all()
    )


def get_or_create_settings_row(db: Session) -> tuple[SystemSetting, list[Warehouse]]:
    warehouses = ensure_default_warehouses(db)
    setting = db.query(SystemSetting).order_by(SystemSetting.setting_id).first()
    if not setting:
        setting = SystemSetting(
            active_warehouse_id=warehouses[0].warehouse_id if warehouses else None,
            sync_interval_seconds=10,
            min_safe_threshold=150,
            dual_auth_enabled=True,
            instant_alert_enabled=True,
        )
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting, warehouses


def serialize_settings(setting: SystemSetting, warehouses: list[Warehouse]) -> SystemSettingsResponse:
    active_wh = next(
        (w for w in warehouses if w.warehouse_id == setting.active_warehouse_id),
        warehouses[0] if warehouses else None,
    )
    return SystemSettingsResponse(
        setting_id=setting.setting_id,
        active_warehouse_id=active_wh.warehouse_id if active_wh else None,
        active_warehouse_name=active_wh.warehouse_name if active_wh else None,
        sync_interval_seconds=setting.sync_interval_seconds,
        min_safe_threshold=setting.min_safe_threshold,
        dual_auth_enabled=setting.dual_auth_enabled,
        instant_alert_enabled=setting.instant_alert_enabled,
        updated_at=setting.updated_at,
        warehouses=[WarehouseHubResponse.model_validate(w) for w in warehouses],
    )


@router.get("/warehouses", response_model=list[WarehouseHubResponse])
def list_warehouses(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """List all active Hayleys warehouse distribution hubs."""
    return ensure_default_warehouses(db)


@router.get("/settings", response_model=SystemSettingsResponse)
def get_system_settings(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("settings:view")),
):
    """Fetch active facility hub and system governance settings."""
    setting, warehouses = get_or_create_settings_row(db)
    return serialize_settings(setting, warehouses)


@router.put("/settings", response_model=SystemSettingsResponse)
@router.post("/settings", response_model=SystemSettingsResponse)
def update_system_settings(
    payload: SystemSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("settings:manage")),
):
    """Persist facility hub, cadence, and QA governance settings."""
    setting, warehouses = get_or_create_settings_row(db)

    if payload.active_warehouse_id is not None:
        target = next(
            (w for w in warehouses if w.warehouse_id == payload.active_warehouse_id),
            None,
        )
        if not target:
            raise HTTPException(status_code=404, detail="Selected warehouse hub not found.")
        setting.active_warehouse_id = target.warehouse_id

    setting.sync_interval_seconds = payload.sync_interval_seconds
    setting.min_safe_threshold = payload.min_safe_threshold
    setting.dual_auth_enabled = payload.dual_auth_enabled
    setting.instant_alert_enabled = payload.instant_alert_enabled
    setting.updated_by_user_id = current_user["user_id"]

    db.add(
        AuditLog(
            user_id=current_user["user_id"],
            action="SYSTEM_SETTINGS_UPDATED",
            entity_name="system_settings",
            entity_id=setting.setting_id,
        )
    )
    db.commit()
    db.refresh(setting)
    return serialize_settings(setting, warehouses)