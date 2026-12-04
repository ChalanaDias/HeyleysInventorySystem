
# Import required libraries
from pathlib import Path

# Import data processing classes
from ..data.data_loader import SalesDataLoader
from ..data.data_preprocessing import SalesDataPreprocessor
from ..data.feature_engineering import SalesFeatureEngineer

# Import model training class
from ..models.model_trainer import ModelTrainer

# Import prediction service
from .prediction_service import PredictionService

# Import model utilities
from ..utils.model_utils import ModelUtils


# Create main forecasting service
class ForecastingService:

    def __init__(self, dataset_path=None):

        # Default dataset location
        self.dataset_path = dataset_path or (
            Path(__file__).resolve().parents[1]
            / "data"
            / "sales_history.csv"
        )

        # Initialize processing classes
        self.loader = SalesDataLoader(self.dataset_path)

        self.preprocessor = SalesDataPreprocessor()

        self.feature_engineer = SalesFeatureEngineer()

        self.trainer = ModelTrainer()

        self.prediction_service = PredictionService()

        self.historical_data = None

        self.trained_models = None

    # Load and prepare sales data
    def prepare_data(self):

        raw_data = self.loader.load_data()

        cleaned_data = self.preprocessor.clean_data(raw_data)

        # Convert sales records into monthly periods
        cleaned_data["date"] = (
            cleaned_data["date"]
            .dt.to_period("M")
            .dt.to_timestamp()
        )

        # Combine sales records for the same product and month
        monthly_data = (
            cleaned_data.groupby(
                ["product_id", "date"],
                as_index=False
            )["quantity_sold"].sum()
        )

        self.historical_data = monthly_data

        # Create machine learning features
        prepared_data = self.feature_engineer.create_features(
            monthly_data
        )

        return prepared_data

    # Train machine learning models
    def train_forecasting_model(self):

        prepared_data = self.prepare_data()

        result = self.trainer.train_model(prepared_data)

        self.trained_models = result["models"]

        # Save trained models
        ModelUtils.save_model(self.trained_models)

        return result["evaluation"]

    # Generate future product demand
    def forecast_product(self, product_id):

        if self.historical_data is None:
            self.prepare_data()

        if self.trained_models is None:
            self.trained_models = ModelUtils.load_model()

        return self.prediction_service.predict_next_month(
            self.trained_models,
            self.historical_data,
            product_id
        )
