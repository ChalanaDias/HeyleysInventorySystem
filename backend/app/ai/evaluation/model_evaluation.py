
# Import evaluation metrics
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)

import numpy as np


# Create model evaluation class
class ModelEvaluator:

    def evaluate(self, actual, predicted):

        if len(actual) == 0:
            raise ValueError("No predictions available for evaluation.")

        # Mean Absolute Error
        mae = mean_absolute_error(actual, predicted)

        # Mean Squared Error
        mse = mean_squared_error(actual, predicted)

        # Root Mean Squared Error
        rmse = np.sqrt(mse)

        # R2 score requires at least two test observations
        r2 = (
            r2_score(actual, predicted)
            if len(actual) >= 2
            else None
        )

        return {
            "mae": round(float(mae), 2),
            "mse": round(float(mse), 2),
            "rmse": round(float(rmse), 2),
            "r2_score": (
                round(float(r2), 4)
                if r2 is not None
                else None
            )
        }
