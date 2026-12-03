
# ==========================================================
# HAYLEYS CONSUMER - STOCKPULSE IMS
# AI DEMAND FORECASTING SERVICE
#
# Algorithm: Random Forest Regression
# Learning: Supervised Machine Learning
# Framework: Scikit-learn
# Data: Supabase PostgreSQL
# ==========================================================

from __future__ import annotations

import calendar
import math
from datetime import date, datetime
from typing import Any

import numpy as np
import pandas as pd

from sqlalchemy import func
from sqlalchemy.orm import Session

from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error

from HeyleysInventorySystem.backend.app.models.product import Product
from HeyleysInventorySystem.backend.app.models.inventory import InventoryBalance

from HeyleysInventorySystem.backend.app.models.sales import (
    SalesOrder,
    SalesOrderItem,
    SalesOrderFulfilment,
    FulfilmentItem,
)


# ==========================================================
# CONFIGURATION
# ==========================================================

MINIMUM_HISTORY_MONTHS = 24
LAG_MONTHS = 12

FEATURE_COLUMNS = [
    "trend_index",
    "month_number",
    "month_sin",
    "month_cos",
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_6",
    "lag_12",
    "rolling_mean_3",
    "rolling_mean_6",
    "rolling_mean_12",
]


class ForecastDataError(ValueError):
    """Raised when sufficient actual sales history is unavailable."""
    pass


# ==========================================================
# STEP 1: RETRIEVE HISTORICAL SALES FROM DATABASE
# ==========================================================

def load_monthly_sales(
    db: Session,
    product_id: int,
    partner_id: int | None
) -> pd.Series:

    # Aggregate actual dispatched quantities by month.
    month_bucket = func.date_trunc(
        "month",
        SalesOrderFulfilment.fulfilment_date
    )

    query = (
        db.query(
            month_bucket.label("sales_month"),
            func.sum(
                FulfilmentItem.dispatched_quantity
            ).label("units_sold")
        )
        .join(
            FulfilmentItem,
            FulfilmentItem.fulfilment_id
            == SalesOrderFulfilment.fulfilment_id
        )
        .join(
            SalesOrderItem,
            SalesOrderItem.sales_order_item_id
            == FulfilmentItem.sales_order_item_id
        )
        .join(
            SalesOrder,
            SalesOrder.sales_order_id
            == SalesOrderFulfilment.sales_order_id
        )
        .filter(
            SalesOrderItem.product_id == product_id,
            SalesOrderFulfilment.status.in_(
                ["DISPATCHED", "DELIVERED"]
            ),
            SalesOrder.status.in_(
                ["PARTIALLY_FULFILLED", "FULFILLED"]
            )
        )
    )

    # Apply retailer/distributor filtering where selected.
    if partner_id is not None:
        query = query.filter(
            SalesOrder.customer_id == partner_id
        )

    rows = (
        query.group_by(month_bucket)
        .order_by(month_bucket.asc())
        .all()
    )

    if not rows:
        raise ForecastDataError(
            "No dispatched or delivered sales history was found "
            "for the selected product and partner."
        )

    # Convert database rows into monthly observations.
    monthly_totals = {}

    for row in rows:

        raw_month = row.sales_month

        if isinstance(raw_month, datetime):
            month_date = raw_month.date()

        elif isinstance(raw_month, date):
            month_date = raw_month

        else:
            month_date = pd.to_datetime(raw_month).date()

        period = pd.Period(month_date, freq="M")

        monthly_totals[period] = float(
            row.units_sold or 0
        )

    # Include missing calendar months as zero recorded dispatch.
    all_periods = pd.period_range(
        start=min(monthly_totals),
        end=max(monthly_totals),
        freq="M"
    )

    monthly_series = pd.Series(
        [
            monthly_totals.get(period, 0.0)
            for period in all_periods
        ],
        index=all_periods,
        dtype="float64"
    )

    if len(monthly_series) < MINIMUM_HISTORY_MONTHS:
        raise ForecastDataError(
            f"At least {MINIMUM_HISTORY_MONTHS} months of "
            f"historical sales are required. "
            f"Currently available: {len(monthly_series)} months."
        )

    if float(monthly_series.sum()) <= 0:
        raise ForecastDataError(
            "The selected product has no positive sales quantities."
        )

    return monthly_series


# ==========================================================
# STEP 2: FEATURE ENGINEERING
# ==========================================================

def build_feature_row(
    previous_values: list[float],
    target_period: pd.Period,
    trend_index: int
) -> dict:

    if len(previous_values) < LAG_MONTHS:
        raise ForecastDataError(
            "At least 12 previous monthly observations are required."
        )

    month_number = target_period.month

    return {
        "trend_index": float(trend_index),

        "month_number": float(month_number),

        "month_sin": float(
            np.sin(2 * np.pi * month_number / 12)
        ),

        "month_cos": float(
            np.cos(2 * np.pi * month_number / 12)
        ),

        "lag_1": float(previous_values[-1]),

        "lag_2": float(previous_values[-2]),

        "lag_3": float(previous_values[-3]),

        "lag_6": float(previous_values[-6]),

        "lag_12": float(previous_values[-12]),

        "rolling_mean_3": float(
            np.mean(previous_values[-3:])
        ),

        "rolling_mean_6": float(
            np.mean(previous_values[-6:])
        ),

        "rolling_mean_12": float(
            np.mean(previous_values[-12:])
        ),
    }


# ==========================================================
# STEP 3: CREATE SUPERVISED TRAINING DATASET
# ==========================================================

def build_training_dataset(
    monthly_series: pd.Series
):

    feature_rows = []
    target_values = []

    values = monthly_series.astype(float).tolist()

    periods = list(monthly_series.index)

    # Each row uses previous sales to predict the next month.
    for target_index in range(LAG_MONTHS, len(values)):

        previous_values = values[:target_index]

        target_period = periods[target_index]

        features = build_feature_row(
            previous_values,
            target_period,
            target_index
        )

        feature_rows.append(features)

        target_values.append(values[target_index])

    if len(feature_rows) < 6:
        raise ForecastDataError(
            "Not enough supervised training observations."
        )

    X = pd.DataFrame(
        feature_rows,
        columns=FEATURE_COLUMNS
    )

    y = np.asarray(
        target_values,
        dtype="float64"
    )

    return X, y


# ==========================================================
# STEP 4: TRAIN AND EVALUATE THE MODEL
# ==========================================================

def train_and_predict(
    monthly_series: pd.Series
):

    X, y = build_training_dataset(monthly_series)

    # Chronological split: older observations for training,
    # newer observations for testing.
    # Random shuffling is avoided to prevent time-series leakage.

    test_count = max(
        3,
        int(math.ceil(len(y) * 0.20))
    )

    split_index = len(y) - test_count

    if split_index < 5:
        raise ForecastDataError(
            "Insufficient training observations for chronological evaluation."
        )

    X_train = X.iloc[:split_index]
    X_test = X.iloc[split_index:]

    y_train = y[:split_index]
    y_test = y[split_index:]

    # Random Forest Regression model.
    evaluation_model = RandomForestRegressor(
        n_estimators=250,
        max_depth=8,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )

    # Fit the model.
    evaluation_model.fit(X_train, y_train)

    # Predict the testing observations.
    test_predictions = np.maximum(
        0,
        evaluation_model.predict(X_test)
    )

    # ======================================================
    # STEP 5: MODEL EVALUATION
    # ======================================================

    mae = float(
        mean_absolute_error(
            y_test,
            test_predictions
        )
    )

    rmse = float(
        np.sqrt(
            mean_squared_error(
                y_test,
                test_predictions
            )
        )
    )

    # Calculate MAPE only for non-zero actual observations.
    nonzero_mask = y_test != 0

    if np.any(nonzero_mask):

        mape = float(
            np.mean(
                np.abs(
                    (
                        y_test[nonzero_mask]
                        - test_predictions[nonzero_mask]
                    ) / y_test[nonzero_mask]
                )
            ) * 100
        )

    else:
        mape = None

    # Estimate prediction interval from held-out absolute errors.
    # This is an empirical interval, not a Bayesian confidence interval.

    absolute_errors = np.abs(
        y_test - test_predictions
    )

    error_margin = float(
        np.quantile(absolute_errors, 0.95)
    )

    # ======================================================
    # STEP 6: TRAIN FINAL MODEL USING ALL AVAILABLE DATA
    # ======================================================

    final_model = RandomForestRegressor(
        n_estimators=250,
        max_depth=8,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )

    final_model.fit(X, y)

    # ======================================================
    # STEP 7: PREDICT NEXT MONTH
    # ======================================================

    next_period = monthly_series.index[-1] + 1

    previous_values = monthly_series.astype(float).tolist()

    next_features = build_feature_row(
        previous_values=previous_values,
        target_period=next_period,
        trend_index=len(previous_values)
    )

    next_X = pd.DataFrame(
        [next_features],
        columns=FEATURE_COLUMNS
    )

    predicted_units = max(
        0,
        int(round(float(final_model.predict(next_X)[0])))
    )

    lower_bound = max(
        0,
        int(math.floor(predicted_units - error_margin))
    )

    upper_bound = max(
        predicted_units,
        int(math.ceil(predicted_units + error_margin))
    )

    return {
        "target_period": next_period,
        "predicted_units": predicted_units,
        "lower_bound": lower_bound,
        "upper_bound": upper_bound,
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "mape": round(mape, 3) if mape is not None else None
    }


# ==========================================================
# STEP 8: GENERATE COMPLETE FORECAST RESPONSE
# ==========================================================

def generate_product_forecast(
    db: Session,
    product: Product,
    partner_id: int | None,
    external_factors: dict[str, Any] | None = None,
    requested_target_period: str | None = None
):

    external_factors = external_factors or {}

    # Retrieve actual historical sales.
    monthly_series = load_monthly_sales(
        db,
        product.product_id,
        partner_id
    )

    # Train, evaluate and predict.
    result = train_and_predict(monthly_series)

    target_period = result["target_period"]

    predicted_units = result["predicted_units"]

    # Retrieve actual stock quantity.
    current_stock = (
        db.query(
            func.coalesce(
                func.sum(
                    InventoryBalance.quantity_on_hand
                ),
                0
            )
        )
        .filter(
            InventoryBalance.product_id == product.product_id
        )
        .scalar()
    )

    current_stock = float(current_stock or 0)

    # Revenue calculation using stored product selling price.
    selling_price = float(product.selling_price or 0)

    projected_gross_value = (
        predicted_units * selling_price
    )

    # Compare forecast with the same month in the previous year.
    comparison_period = target_period - 12

    if comparison_period in monthly_series.index:

        previous_year_sales = float(
            monthly_series.loc[comparison_period]
        )

    else:
        previous_year_sales = None

    if previous_year_sales and previous_year_sales > 0:

        yoy_growth = round(
            (
                (predicted_units - previous_year_sales)
                / previous_year_sales
            ) * 100,
            2
        )

    else:
        yoy_growth = None

    # Calculate stock buffer using supplier lead time.
    try:
        lead_time_days = int(
            external_factors.get("supplyLeadTimeDays", 14)
        )
    except (TypeError, ValueError):
        lead_time_days = 14

    lead_time_days = max(
        1,
        min(lead_time_days, 120)
    )

    days_in_month = calendar.monthrange(
        target_period.year,
        target_period.month
    )[1]

    average_daily_forecast = (
        predicted_units / days_in_month
    )

    recommended_buffer_units = int(
        math.ceil(
            average_daily_forecast
            * lead_time_days
            * 1.15
        )
    )

    recommended_reorder_quantity = max(
        0,
        recommended_buffer_units - int(math.floor(current_stock))
    )

    # Format historical database records for React.
    historical_records = []

    for period, quantity in monthly_series.items():

        historical_records.append({
            "date": str(period),
            "year": int(period.year),
            "month": int(period.month),
            "month_name": period.strftime("%B"),
            "label": (
                f"{period.strftime('%b')} "
                f"'{str(period.year)[-2:]}"
            ),
            "historical_sales": round(float(quantity), 3),
            "event_note": None
        })

    # Format predicted demand.
    prediction_record = {
        "date": str(target_period),
        "year": int(target_period.year),
        "month": int(target_period.month),
        "month_name": target_period.strftime("%B"),
        "label": (
            f"{target_period.strftime('%b')} "
            f"'{str(target_period.year)[-2:]} (Forecast)"
        ),
        "predicted_demand": predicted_units,
        "lower_confidence": result["lower_bound"],
        "upper_confidence": result["upper_bound"],
        "event_note": (
            "Random Forest Regression forecast "
            "using historical dispatched sales."
        )
    }

    # Complete response for the React frontend.
    return {

        "product": {
            "product_id": product.product_id,
            "sku": product.sku,
            "product_name": product.product_name
        },

        "partner_id": (
            partner_id if partner_id is not None else "all"
        ),

        "requested_target_period": requested_target_period,

        "forecast_target_period": str(target_period),

        "historical": historical_records,

        "predictions": [
            prediction_record
        ],

        "metrics": {
            "mae": result["mae"],
            "rmse": result["rmse"],
            "mape": result["mape"]
        },

        "inventory": {
            "quantity_on_hand": round(current_stock, 3)
        },

        "summary": {
            "projected_gross_value": round(
                projected_gross_value,
                2
            ),

            "yoy_growth_percent": yoy_growth,

            "recommended_buffer_units": recommended_buffer_units,

            "recommended_reorder_quantity": recommended_reorder_quantity,

            "model_name": "RandomForestRegressor"
        },

        "scenario": {
            "external_factors_applied": False,

            "message": (
                "Lead time is used in the stock-buffer calculation. "
                "Marketing, promotion, Christmas, New Year and "
                "Black Friday effects require historical event data "
                "and have not been applied to this model."
            )
        },

        "data_basis": (
            "Monthly dispatched and delivered fulfilment quantities. "
            "Cancelled, pending and unfulfilled orders are excluded."
        ),

        "evaluation_note": (
            "Metrics use chronological holdout testing. "
            "The prediction interval is estimated from holdout errors "
            "and is not a formally calibrated Bayesian interval."
        )
    }
