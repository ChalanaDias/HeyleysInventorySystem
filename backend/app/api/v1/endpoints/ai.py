<<<<<<< HEAD

# Import FastAPI components
from fastapi import APIRouter, HTTPException

# Import AI forecasting service
from app.ai.services.forecasting_service import ForecastingService

# Import API schemas
from app.ai.schemas.forecast_schema import (
    ForecastRequest,
    ForecastResponse,
    ModelEvaluationResponse
)


# Create API router
router = APIRouter(
    prefix="/ai",
    tags=["AI Demand Forecasting"]
)

# Initialize forecasting service
forecasting_service = ForecastingService()


# Endpoint 1: Train AI model
@router.post(
    "/train",
    response_model=ModelEvaluationResponse
)
def train_forecasting_model():

    try:

        evaluation = (
            forecasting_service.train_forecasting_model()
        )

        return evaluation

    except (ValueError, FileNotFoundError) as error:

        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# Endpoint 2: Predict product demand
@router.post(
    "/predict",
    response_model=ForecastResponse
)
def predict_product_demand(request: ForecastRequest):

    try:

        result = forecasting_service.forecast_product(
            request.product_id
        )

        return result

    except FileNotFoundError as error:

        raise HTTPException(
            status_code=404,
            detail=str(error)
        )

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail="Unable to generate demand forecast."
=======
from fastapi import APIRouter, Depends, HTTPException

from app.ai.services.forecasting_service import ForecastingService
from app.ai.schemas.forecast_schema import (
    ForecastRequest,
    ForecastResponse,
    ModelEvaluationResponse,
)
from HeyleysInventorySystem.backend.app.core.security import require_permission

router = APIRouter(
    prefix="/ai",
    tags=["AI Demand Forecasting"],
)

forecasting_service = ForecastingService()


@router.post("/train", response_model=ModelEvaluationResponse)
def train_forecasting_model(
    current_user: dict = Depends(require_permission("forecast:run")),
):
    try:
        return forecasting_service.train_forecasting_model()
    except (ValueError, FileNotFoundError) as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.post("/predict", response_model=ForecastResponse)
def predict_product_demand(
    request: ForecastRequest,
    current_user: dict = Depends(require_permission("forecast:view")),
):
    try:
        return forecasting_service.forecast_product(request.product_id)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to generate demand forecast.",
>>>>>>> main
        )
