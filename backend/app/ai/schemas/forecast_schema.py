
# Import Pydantic
from pydantic import BaseModel, Field


# Forecast request
class ForecastRequest(BaseModel):

    product_id: str = Field(
        ...,
        description="Product ID for demand forecasting"
    )


# Forecast response
class ForecastResponse(BaseModel):

    product_id: str

    forecast_month: str

    predicted_demand: float


# Model evaluation response
class ModelEvaluationResponse(BaseModel):

    mae: float

    mse: float

    rmse: float

    r2_score: float | None
