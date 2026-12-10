# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/schemas/dashboard_settings.py
# Purpose: Pydantic v2 schemas for Executive Dashboard KPIs, Alerts, and System Settings.

from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


# ---------------------------------------------------------
# 1. DASHBOARD SCHEMAS
# ---------------------------------------------------------

class DashboardAlertItem(BaseModel):
    alert_id: int | None = None
    product_id: int
    sku: str
    product_name: str
    category_name: str
    location_code: str
    quantity_on_hand: float
    reorder_level: float
    severity: str
    message: str


class DashboardInventoryRow(BaseModel):
    product_id: int
    sku: str
    product_name: str
    category_name: str
    warehouse_name: str
    location_code: str
    unit_abbreviation: str
    quantity_on_hand: float
    reorder_level: float
    unit_cost: float
    selling_price: float
    valuation: float
    returned_qty_period: float
    health_status: str


class DashboardSummaryResponse(BaseModel):
    days: int
    # Card 1: Active SKUs & Stock Health
    total_active_skus: int
    healthy_skus: int
    low_stock_skus: int
    out_of_stock_skus: int
    in_stock_rate: float
    # Card 2: Retailers & Fulfillment
    total_retailers: int
    fulfilled_orders_period: int
    total_orders_period: int
    fulfillment_rate: float
    # Card 3: Low Stock / At-Risk Inventory Advisory
    open_reorder_alerts: int
    at_risk_valuation: float
    pending_inbound_pos: int
    # Card 4: Returns / RMA Outflow
    returned_units_period: float
    returns_tickets_period: int
    restocked_returns_period: int
    quarantined_returns_period: int
    # Footer Totals
    total_available_units: float
    total_inventory_valuation: float
    # Live Lists
    alerts: list[DashboardAlertItem] = []
    inventory_rows: list[DashboardInventoryRow] = []


# ---------------------------------------------------------
# 2. FACILITY & SYSTEM SETTINGS SCHEMAS
# ---------------------------------------------------------

class WarehouseHubResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    warehouse_id: int
    warehouse_name: str
    address: str | None = None
    contact_no: str | None = None
    is_active: bool = True


class SystemSettingsResponse(BaseModel):
    setting_id: int
    active_warehouse_id: int | None = None
    active_warehouse_name: str | None = None
    sync_interval_seconds: int
    min_safe_threshold: int
    dual_auth_enabled: bool
    instant_alert_enabled: bool
    updated_at: datetime | None = None
    warehouses: list[WarehouseHubResponse] = []


class SystemSettingsUpdate(BaseModel):
    active_warehouse_id: int | None = Field(default=None, gt=0)
    sync_interval_seconds: int = Field(default=10, ge=5, le=300)
    min_safe_threshold: int = Field(default=150, ge=0, le=100000)
    dual_auth_enabled: bool = True
    instant_alert_enabled: bool = True