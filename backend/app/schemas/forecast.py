
# HAYLEYS STOCKPULSE - AI FORECASTING
# File: schemas/forecast.py
# Purpose: Validate AI forecasting API requests.

from typing import Any
from pydantic import BaseModel, ConfigDict, Field


class ForecastRequest(BaseModel):
    """Input received from the React AI Forecast page."""

    model_config = ConfigDict(extra="forbid")

    product_id: int = Field(gt=0)

    # Numeric customer ID or "all" for consolidated forecasting.
    partner_id: str = Field(default="all", min_length=1, max_length=30)

    # Display label supplied by the frontend.
    target_period: str | None = Field(
        default=None,
        max_length=100
    )

    # Marketing, seasonality, promotion and lead-time settings.
    external_factors: dict[str, Any] = Field(
        default_factory=dict
    )
