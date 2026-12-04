
# Import abstract base class
from abc import ABC, abstractmethod


# Reusable parent class for forecasting models
class BaseForecastModel(ABC):

    def __init__(self):
        self.model = None

    @abstractmethod
    def train(self, X, y):
        pass

    @abstractmethod
    def predict(self, X):
        pass
