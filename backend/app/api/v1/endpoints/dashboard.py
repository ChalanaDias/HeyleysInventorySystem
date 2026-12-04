# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/api/v1/endpoints/dashboard.py
# Purpose: Executive Dashboard live KPIs, automated reorder alerts, and CSV report export.

import csv
import io
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.core.security import require_permission
from HeyleysInventorySystem.backend.app.models.product import (
    Product,
    ProductCategory,
    UnitOfMeasure,
    Warehouse,
    StorageLocation,
)
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    ReorderAlert,
)
from HeyleysInventorySystem.backend.app.models.purchasing import PurchaseOrder
from HeyleysInventorySystem.backend.app.models.sales import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    SalesReturn,
    SalesReturnItem,
)
from HeyleysInventorySystem.backend.app.models.security import AuditLog
from HeyleysInventorySystem.backend.app.schemas.dashboard_settings import (
    DashboardAlertItem,
    DashboardInventoryRow,
    DashboardSummaryResponse,
)
from HeyleysInventorySystem.backend.app.api.v1.endpoints.inventory import (
    ensure_inventory_defaults,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard & Analytics"])


def _compute_dashboard_data(db: Session, days: int) -> DashboardSummaryResponse:
    default_wh, default_loc, _, _ = ensure_inventory_defaults(db)
    cutoff_date = date.today() - timedelta(days=days)

    # 1. Returned units per product within selected date range
    return_rows = (
        db.query(
            SalesOrderItem.product_id,
            func.coalesce(func.sum(SalesReturnItem.returned_quantity), 0),
        )
        .join(
            SalesReturn,
            SalesReturnItem.return_id == SalesReturn.return_id,
        )
        .join(
            SalesOrderItem,
            SalesReturnItem.sales_order_item_id == SalesOrderItem.sales_order_item_id,
        )
        .filter(
            SalesReturn.return_date >= cutoff_date,
            SalesReturn.status != "REJECTED",
        )
        .group_by(SalesOrderItem.product_id)
        .all()
    )
    returned_by_product = {pid: float(qty or 0) for pid, qty in return_rows}

    # 2. Fetch active products + balances
    products = (
        db.query(Product, ProductCategory, UnitOfMeasure)
        .join(ProductCategory, Product.category_id == ProductCategory.category_id)
        .join(UnitOfMeasure, Product.unit_id == UnitOfMeasure.unit_id)
        .filter(Product.is_active.is_(True))
        .order_by(Product.product_id.desc())
        .all()
    )

    open_alerts_by_balance = {
        a.balance_id: a.alert_id
        for a in db.query(ReorderAlert)
        .filter(ReorderAlert.alert_status == "OPEN")
        .all()
    }

    inventory_rows: list[DashboardInventoryRow] = []
    alerts: list[DashboardAlertItem] = []

    healthy_skus = 0
    low_stock_skus = 0
    out_of_stock_skus = 0
    total_available_units = 0.0
    total_inventory_valuation = 0.0
    at_risk_valuation = 0.0

    for prod, cat, unit in products:
        balance = (
            db.query(InventoryBalance)
            .filter(InventoryBalance.product_id == prod.product_id)
            .first()
        )
        wh = (
            db.query(Warehouse).filter(Warehouse.warehouse_id == balance.warehouse_id).first()
            if balance
            else default_wh
        ) or default_wh
        loc = (
            db.query(StorageLocation)
            .filter(StorageLocation.location_id == balance.location_id)
            .first()
            if balance
            else default_loc
        ) or default_loc

        qty = float(balance.quantity_on_hand) if balance else 0.0
        reorder = float(balance.reorder_level) if balance else 0.0
        cost = float(prod.unit_cost or 0.0)
        price = float(prod.selling_price or 0.0)
        valuation = round(qty * cost, 2)
        returned_qty = returned_by_product.get(prod.product_id, 0.0)

        total_available_units += qty
        total_inventory_valuation += valuation

        if qty <= 0:
            health = "Out of Stock"
            out_of_stock_skus += 1
            at_risk_valuation += round(max(reorder, 1) * cost, 2)
            alerts.append(
                DashboardAlertItem(
                    alert_id=open_alerts_by_balance.get(balance.balance_id) if balance else None,
                    product_id=prod.product_id,
                    sku=prod.sku,
                    product_name=prod.product_name,
                    category_name=cat.category_name,
                    location_code=loc.location_code,
                    quantity_on_hand=qty,
                    reorder_level=reorder,
                    severity="OUT_OF_STOCK",
                    message=f"{prod.product_name} ({prod.sku}) is out of stock (0 available, reorder point: {reorder:g}).",
                )
            )
        elif qty <= reorder:
            health = "Critical"
            low_stock_skus += 1
            at_risk_valuation += valuation
            alerts.append(
                DashboardAlertItem(
                    alert_id=open_alerts_by_balance.get(balance.balance_id) if balance else None,
                    product_id=prod.product_id,
                    sku=prod.sku,
                    product_name=prod.product_name,
                    category_name=cat.category_name,
                    location_code=loc.location_code,
                    quantity_on_hand=qty,
                    reorder_level=reorder,
                    severity="LOW_STOCK",
                    message=f"{prod.product_name} ({prod.sku}) is below reorder point ({qty:g} left vs min {reorder:g}).",
                )
            )
        else:
            health = "Healthy"
            healthy_skus += 1

        inventory_rows.append(
            DashboardInventoryRow(
                product_id=prod.product_id,
                sku=prod.sku,
                product_name=prod.product_name,
                category_name=cat.category_name,
                warehouse_name=wh.warehouse_name,
                location_code=loc.location_code,
                unit_abbreviation=unit.abbreviation,
                quantity_on_hand=qty,
                reorder_level=reorder,
                unit_cost=cost,
                selling_price=price,
                valuation=valuation,
                returned_qty_period=returned_qty,
                health_status=health,
            )
        )

    total_active_skus = len(inventory_rows)
    in_stock_rate = (
        round(((total_active_skus - out_of_stock_skus) / total_active_skus) * 100, 1)
        if total_active_skus > 0
        else 0.0
    )

    # 3. Retailers & Sales Order Fulfillment Metrics
    total_retailers = (
        db.query(func.count(Customer.customer_id))
        .filter(Customer.is_active.is_(True))
        .scalar()
        or 0
    )
    period_orders = (
        db.query(SalesOrder)
        .filter(
            SalesOrder.order_date >= cutoff_date,
            SalesOrder.status != "CANCELLED",
        )
        .all()
    )
    total_orders_period = len(period_orders)
    fulfilled_orders_period = sum(1 for o in period_orders if o.status == "FULFILLED")
    fulfillment_rate = (
        round((fulfilled_orders_period / total_orders_period) * 100, 1)
        if total_orders_period > 0
        else 100.0
    )

    # 4. Pending Inbound Purchase Orders (GRNs awaited)
    pending_inbound_pos = (
        db.query(func.count(PurchaseOrder.purchase_order_id))
        .filter(PurchaseOrder.status.notin_(["RECEIVED", "CANCELLED"]))
        .scalar()
        or 0
    )

    # 5. Returns / RMA Summary in Period
    period_returns = (
        db.query(SalesReturn)
        .filter(SalesReturn.return_date >= cutoff_date)
        .all()
    )
    returns_tickets_period = len(period_returns)
    returned_units_period = round(sum(returned_by_product.values()), 3)

    restocked_returns_period = 0
    quarantined_returns_period = 0
    if period_returns:
        return_ids = [r.return_id for r in period_returns]
        r_items = (
            db.query(SalesReturnItem)
            .filter(SalesReturnItem.return_id.in_(return_ids))
            .all()
        )
        for ri in r_items:
            disp = (ri.disposition or "").lower()
            if "restock" in disp:
                restocked_returns_period += 1
            elif "quarantine" in disp:
                quarantined_returns_period += 1

    return DashboardSummaryResponse(
        days=days,
        total_active_skus=total_active_skus,
        healthy_skus=healthy_skus,
        low_stock_skus=low_stock_skus,
        out_of_stock_skus=out_of_stock_skus,
        in_stock_rate=in_stock_rate,
        total_retailers=total_retailers,
        fulfilled_orders_period=fulfilled_orders_period,
        total_orders_period=total_orders_period,
        fulfillment_rate=fulfillment_rate,
        open_reorder_alerts=len(alerts),
        at_risk_valuation=round(at_risk_valuation, 2),
        pending_inbound_pos=pending_inbound_pos,
        returned_units_period=returned_units_period,
        returns_tickets_period=returns_tickets_period,
        restocked_returns_period=restocked_returns_period,
        quarantined_returns_period=quarantined_returns_period,
        total_available_units=round(total_available_units, 3),
        total_inventory_valuation=round(total_inventory_valuation, 2),
        alerts=alerts,
        inventory_rows=inventory_rows,
    )


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("dashboard:view")),
):
    """Return executive KPIs, active low-stock alerts, and live inventory table rows."""
    return _compute_dashboard_data(db, days)


@router.get("/alerts", response_model=list[DashboardAlertItem])
def get_dashboard_alerts(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("dashboard:view")),
):
    """Return active low-stock and out-of-stock automated alerts."""
    return _compute_dashboard_data(db, days=30).alerts


@router.get("/export")
def export_dashboard_report(
    days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("dashboard:view")),
):
    """Export current dashboard inventory & fulfillment snapshot as CSV."""
    summary = _compute_dashboard_data(db, days)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "SKU",
        "Product Name",
        "Category",
        "Warehouse",
        "Bin Location",
        "Available Qty",
        "Unit",
        "Reorder Point",
        f"Returned Units ({days}d)",
        "Valuation (Rs.)",
        "Health Status",
    ])
    for row in summary.inventory_rows:
        writer.writerow([
            row.sku,
            row.product_name,
            row.category_name,
            row.warehouse_name,
            row.location_code,
            row.quantity_on_hand,
            row.unit_abbreviation,
            row.reorder_level,
            row.returned_qty_period,
            f"{row.valuation:.2f}",
            row.health_status,
        ])

    db.add(
        AuditLog(
            user_id=current_user["user_id"],
            action="DASHBOARD_REPORT_EXPORTED",
            entity_name="dashboard",
            entity_id=None,
        )
    )
    db.commit()

    output.seek(0)
    filename = f"Hayleys_Dashboard_Overview_{datetime.now().strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )