
# Import required libraries
from sklearn.model_selection import train_test_split

from .knn_forecaster import KNNForecaster
from ..evaluation.model_evaluation import ModelEvaluator


# Create model trainer class
class ModelTrainer:

    FEATURES = [
        "year",
        "month",
        "previous_month_sales",
        "two_months_ago_sales",
        "three_months_ago_sales",
        "three_month_average"
    ]

    def __init__(self, neighbors=3):

        self.neighbors = neighbors
        self.evaluator = ModelEvaluator()

    # Train an individual model for each product
    def train_model(self, data):

        product_models = {}
        all_actual = []
        all_predictions = []

        for product_id, product_data in data.groupby("product_id"):

            product_data = product_data.sort_values("date")

            if len(product_data) < 5:
                continue

            X = product_data[self.FEATURES]
            y = product_data["quantity_sold"]

            # Preserve chronological order
            X_train, X_test, y_train, y_test = train_test_split(
                X,
                y,
                test_size=0.2,
                shuffle=False
            )

            if len(X_train) < 3:
                continue

            # Create product-specific KNN model
            model = KNNForecaster(
                neighbors=min(self.neighbors, len(X_train))
            )

            # Train model
            model.train(X_train, y_train)

            # Evaluate predictions
            predictions = model.predict(X_test)

            product_models[str(product_id)] = model

            all_actual.extend(y_test.tolist())
            all_predictions.extend(predictions.tolist())

        if not product_models:
            raise ValueError(
                "No products have enough historical data for training."
            )

        # Evaluate overall model performance
        evaluation = self.evaluator.evaluate(
            all_actual,
            all_predictions
        )

        return {
            "models": product_models,
            "evaluation": evaluation,
            "features": self.FEATURES
        }
