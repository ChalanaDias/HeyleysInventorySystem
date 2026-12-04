
# Import machine learning libraries
from sklearn.neighbors import KNeighborsRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .base_model import BaseForecastModel


# Create KNN regression model
class KNNForecaster(BaseForecastModel):

    def __init__(self, neighbors=3):

        super().__init__()

        # Create machine learning pipeline
        self.model = Pipeline([
            ("scaler", StandardScaler()),
            (
                "knn",
                KNeighborsRegressor(
                    n_neighbors=neighbors,
                    weights="distance"
                )
            )
        ])

    # Train model using historical sales
    def train(self, X, y):

        self.model.fit(X, y)

        return self

    # Predict future product demand
    def predict(self, X):

        return self.model.predict(X)
