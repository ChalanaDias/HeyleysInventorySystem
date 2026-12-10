
# Import required libraries
import pandas as pd


# Create prediction service class
class PredictionService:

    def predict_next_month(
        self,
        models,
        historical_data,
        product_id
    ):

        product_id = str(product_id)

        if product_id not in models:
            raise ValueError(
                f"No trained model available for product {product_id}."
            )

        product_data = historical_data[
            historical_data["product_id"].astype(str) == product_id
        ].sort_values("date")

        if len(product_data) < 3:
            raise ValueError(
                "At least three months of sales are required."
            )

        # Get the latest three months of sales
        latest = product_data.tail(3)

        sales = latest["quantity_sold"].tolist()

        # Extract previous sales values
        previous_month = sales[-1]
        two_months_ago = sales[-2]
        three_months_ago = sales[-3]

        # Calculate moving average
        average = sum(sales) / 3

        # Determine next month
        last_date = latest["date"].iloc[-1]

        next_date = (
            last_date + pd.offsets.MonthBegin(1)
        )

        # Prepare prediction input
        input_data = pd.DataFrame([{
            "year": next_date.year,
            "month": next_date.month,
            "previous_month_sales": previous_month,
            "two_months_ago_sales": two_months_ago,
            "three_months_ago_sales": three_months_ago,
            "three_month_average": average
        }])

        # Predict product demand
        model = models[product_id]

        prediction = model.predict(input_data)[0]

        return {
            "product_id": product_id,
            "forecast_month": next_date.strftime("%Y-%m"),
            "predicted_demand": max(
                0,
                round(float(prediction), 2)
            )
        }
