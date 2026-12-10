
# Import required libraries
import pandas as pd
from pathlib import Path


# Create a class to load historical sales data
class SalesDataLoader:

    def __init__(self, file_path=None):
        self.file_path = file_path

    # Load sales dataset from CSV
    def load_data(self):

        if self.file_path is None:
            raise ValueError("Dataset file path is required.")

        file_path = Path(self.file_path)

        if not file_path.exists():
            raise FileNotFoundError(
                f"Dataset not found: {file_path}"
            )

        data = pd.read_csv(file_path)

        return data
