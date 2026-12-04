
# Import required library
import joblib

from pathlib import Path


# Create model utility class
class ModelUtils:

    MODEL_PATH = (
        Path(__file__).resolve().parents[1]
        / "artifacts"
        / "knn_forecasting_model.joblib"
    )

    # Save all trained product models
    @classmethod
    def save_model(cls, models):

        cls.MODEL_PATH.parent.mkdir(
            parents=True,
            exist_ok=True
        )

        joblib.dump(models, cls.MODEL_PATH)

    # Load trained product models
    @classmethod
    def load_model(cls):

        if not cls.MODEL_PATH.exists():

            raise FileNotFoundError(
                "Trained AI model not found. Train the model first."
            )

        return joblib.load(cls.MODEL_PATH)
