
# Import required libraries
import pandas as pd


# Create feature engineering class
class SalesFeatureEngineer:

    def create_features(self, data):

        data = data.copy()

        # Extract date-related features
        data["year"] = data["date"].dt.year
        data["month"] = data["date"].dt.month

        # Previous month sales
        grouped = data.groupby("product_id")["quantity_sold"]

        data["previous_month_sales"] = grouped.shift(1)

        # Sales from two months ago
        data["two_months_ago_sales"] = grouped.shift(2)

        # Sales from three months ago
        data["three_months_ago_sales"] = grouped.shift(3)

        # Calculate previous three-month average
        data["three_month_average"] = (
            data.groupby("product_id")["quantity_sold"]
            .transform(
                lambda x: x.shift(1).rolling(3).mean()
            )
        )

        # Remove incomplete historical records
        data = data.dropna(
            subset=[
                "previous_month_sales",
                "two_months_ago_sales",
                "three_months_ago_sales",
                "three_month_average"
            ]
        )

        return data.reset_index(drop=True)
