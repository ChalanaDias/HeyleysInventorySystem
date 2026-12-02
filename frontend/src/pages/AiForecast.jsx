
import React, { useEffect, useState } from "react";

import { getForecast } from "../api/forecastApi";
import ForecastLineChart from "../components/forecast/ForecastLineChart";

import "./AiForecast.css";

/*
 * HAYLEYS STOCKPULSE
 * AI DEMAND FORECASTING DASHBOARD
 *
 * Frontend-only implementation.
 * Currently displays sample data from forecastApi.js.
 * Backend integration will be added later.
 */

// Sample products for the product selection dropdown.
const products = [
  { id: 101, name: "Premium Coconut Oil" },
  { id: 102, name: "White Sugar" },
  { id: 103, name: "Red Dhal" },
];

export default function AiForecast() {
  // Store the currently selected product.
  const [productId, setProductId] = useState("101");

  // Store the selected forecast duration.
  const [forecastPeriod, setForecastPeriod] = useState("6");

  // Store the forecast response.
  const [forecast, setForecast] = useState(null);

  // Track loading and error states.
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  /*
   * Load forecast information whenever the product changes.
   * This calls the API service, not fetch() directly.
   */
  useEffect(() => {
    let isActive = true;

    async function loadForecast() {
      setLoading(true);
      setError("");

      try {
        const result = await getForecast(productId);

        if (isActive) {
          setForecast(result);
        }
      } catch (err) {
        if (isActive) {
          setError("Unable to load forecast information.");
        }
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    }

    loadForecast();

    // Prevent updates if the component is no longer active.
    return () => {
      isActive = false;
    };
  }, [productId]);

  // Display a loading message while data is being prepared.
  if (loading && !forecast) {
    return (
      <div className="forecast-page">
        <p className="forecast-message">Loading forecast dashboard...</p>
      </div>
    );
  }

  if (error && !forecast) {
    return (
      <div className="forecast-page">
        <p className="forecast-error">{error}</p>
      </div>
    );
  }

  if (!forecast) return null;

  // Calculate the estimated forecast indicator from MAPE.
  // This is a MAPE-derived indicator, not a guaranteed model accuracy.
  const forecastIndicator = Math.max(
    0,
    Math.min(100, 100 - forecast.metrics.mape)
  );

  return (
    <main className="forecast-page">

      {/* Page heading and description */}
      <header className="forecast-header">
        <div>
          <p className="forecast-eyebrow">STOCKPULSE / ANALYTICS</p>

          <h1>AI Demand Forecast</h1>

          <p className="forecast-subtitle">
            Analyse historical sales and view predicted product demand.
          </p>
        </div>

        <div className="forecast-status">
          <span className="status-dot"></span>
          Forecast Dashboard
        </div>
      </header>

      {/* Product and forecast controls */}
      <section className="forecast-controls">

        <div className="forecast-field">
          <label htmlFor="product">Select Product</label>

          <select
            id="product"
            value={productId}
            onChange={(event) => setProductId(event.target.value)}
          >
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </div>

        <div className="forecast-field">
          <label htmlFor="forecast-period">Forecast Period</label>

          <select
            id="forecast-period"
            value={forecastPeriod}
            onChange={(event) =>
              setForecastPeriod(event.target.value)
            }
          >
            <option value="3">Next 3 Months</option>
            <option value="6">Next 6 Months</option>
            <option value="12">Next 12 Months</option>
          </select>
        </div>

        <button
          className="forecast-refresh-button"
          onClick={() => setProductId((current) => current)}
        >
          Refresh Data
        </button>

      </section>

      {/* Selected product information */}
      <section className="forecast-product-card">
        <div className="product-icon">📦</div>

        <div>
          <p className="card-label">Selected Product</p>
          <h2>{forecast.product.name}</h2>
          <p className="product-category">
            {forecast.product.category}
          </p>
        </div>

        <div className="product-id">
          <span>Product ID</span>
          <strong>{forecast.product.id}</strong>
        </div>
      </section>

      {/* Main inventory and forecasting metric cards */}
      <section className="forecast-metrics-grid">

        <article className="metric-card">
          <div className="metric-icon blue">📊</div>
          <p className="card-label">Current Stock</p>
          <h2>
            {forecast.inventory.quantityOnHand.toLocaleString()}
          </h2>
          <span className="metric-description">
            Units currently available
          </span>
        </article>

        <article className="metric-card">
          <div className="metric-icon orange">⚠️</div>
          <p className="card-label">Reorder Level</p>
          <h2>
            {forecast.inventory.reorderLevel.toLocaleString()}
          </h2>
          <span className="metric-description">
            Minimum stock quantity
          </span>
        </article>

        <article className="metric-card">
          <div className="metric-icon green">📈</div>
          <p className="card-label">Forecast Indicator</p>
          <h2>{forecastIndicator.toFixed(1)}%</h2>
          <span className="metric-description">
            Derived from MAPE
          </span>
        </article>

        <article className="metric-card">
          <div className="metric-icon purple">🛒</div>
          <p className="card-label">Suggested Reorder</p>
          <h2>
            {forecast.recommendedReorderQuantity.toLocaleString()}
          </h2>
          <span className="metric-description">
            Recommended units
          </span>
        </article>

      </section>

      {/* Historical demand and predicted demand chart */}
      <section className="forecast-panel">

        <div className="panel-header">
          <div>
            <h2>Demand Analysis</h2>
            <p>Historical sales compared with predicted demand</p>
          </div>

          <span className="panel-tag">DEMAND FORECAST</span>
        </div>

        <div className="chart-legend">
          <span>
            <i className="legend-blue"></i>
            Historical Demand
          </span>

          <span>
            <i className="legend-green"></i>
            Predicted Demand
          </span>
        </div>

        <ForecastLineChart
          historical={forecast.historical}
          predictions={forecast.predictions.slice(
            0,
            Number(forecastPeriod)
          )}
        />

        <p className="chart-note">
          Historical figures show previous demand. Predicted figures
          are sample estimates for the selected product.
        </p>

      </section>

      {/* Model evaluation and stock risk information */}
      <section className="forecast-bottom-grid">

        <article className="forecast-panel performance-panel">
          <div className="panel-header">
            <div>
              <h2>Model Performance</h2>
              <p>Forecast evaluation metrics</p>
            </div>
          </div>

          <div className="performance-row">
            <span>Mean Absolute Error (MAE)</span>
            <strong>{forecast.metrics.mae}</strong>
          </div>

          <div className="performance-row">
            <span>Root Mean Squared Error (RMSE)</span>
            <strong>{forecast.metrics.rmse}</strong>
          </div>

          <div className="performance-row">
            <span>Mean Absolute Percentage Error (MAPE)</span>
            <strong>{forecast.metrics.mape}%</strong>
          </div>

          <div className="model-information">
            <span>Forecasting approach</span>
            <strong>{forecast.modelName}</strong>
          </div>
        </article>

        <article className="forecast-panel risk-panel">
          <div className="panel-header">
            <div>
              <h2>Inventory Risk</h2>
              <p>Stock availability overview</p>
            </div>
          </div>

          <div className="risk-indicator">
            <span
              className={`risk-badge ${forecast.stockoutRisk.toLowerCase()}`}
            >
              {forecast.stockoutRisk} Risk
            </span>
          </div>

          <div className="risk-detail">
            <span>Current Stock</span>
            <strong>
              {forecast.inventory.quantityOnHand.toLocaleString()} units
            </strong>
          </div>

          <div className="risk-detail">
            <span>Reorder Level</span>
            <strong>
              {forecast.inventory.reorderLevel.toLocaleString()} units
            </strong>
          </div>

          <div className="risk-detail">
            <span>Suggested Reorder</span>
            <strong>
              {forecast.recommendedReorderQuantity.toLocaleString()} units
            </strong>
          </div>
        </article>

      </section>

      {/* Disclaimer for the current demonstration data */}
      <footer className="forecast-footer">
        <span>Hayleys StockPulse</span>
        <span>
          Demonstration data only — live forecasting will be connected later.
        </span>
      </footer>

    </main>
  );
}
