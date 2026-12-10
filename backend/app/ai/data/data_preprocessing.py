
# Import required libraries
import pandas as pd


# Create preprocessing class
class SalesDataPreprocessor:

    def clean_data(self, data):

        # Preserve original dataset
        data = data.copy()

        # Convert date into datetime format
        data["date"] = pd.to_datetime(
            data["date"],
            errors="coerce"
        )

        # Remove duplicate records
        data = data.drop_duplicates()

        # Remove records with missing essential values
        data = data.dropna(
            subset=["product_id", "date", "quantity_sold"]
        )

        # Convert sales quantity into numeric format
        data["quantity_sold"] = pd.to_numeric(
            data["quantity_sold"],
            errors="coerce"
        )

        data = data.dropna(subset=["quantity_sold"])

        # Remove negative sales quantities
        data = data[data["quantity_sold"] >= 0]

        # Sort sales records
        data = data.sort_values(
            ["product_id", "date"]
        )

        return data.reset_index(drop=True)
