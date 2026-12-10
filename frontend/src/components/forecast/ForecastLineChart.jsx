
import React from "react";

/*
 * ForecastLineChart
 *
 * Displays historical sales and predicted demand.
 * This chart is built with SVG, so no chart library is required.
 */

export default function ForecastLineChart({
  historical = [],
  predictions = [],
}) {
  const chartWidth = 700;
  const chartHeight = 280;

  const padding = {
    top: 25,
    right: 25,
    bottom: 40,
    left: 45,
  };

  // Combine both datasets to calculate the chart scale.
  const allValues = [
    ...historical.map((item) => item.actualDemand),
    ...predictions.map((item) => item.predictedDemand),
  ];

  const maxValue = Math.max(...allValues, 100) * 1.15;

  const allLabels = [
    ...historical.map((item) => item.period),
    ...predictions.map((item) => item.period),
  ];

  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  // Convert a data value into an SVG Y coordinate.
  const getY = (value) =>
    padding.top + plotHeight - (value / maxValue) * plotHeight;

  // Convert a data index into an SVG X coordinate.
  const getX = (index) =>
    padding.left +
    (index / Math.max(allLabels.length - 1, 1)) * plotWidth;

  // Create the SVG path for historical demand.
  const historicalPath = historical
    .map((item, index) => {
      const x = getX(index);
      const y = getY(item.actualDemand);

      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");

  // Continue the forecast line from the final historical point.
  const forecastPoints = [
    ...(historical.length
      ? [{
          period: historical[historical.length - 1].period,
          predictedDemand:
            historical[historical.length - 1].actualDemand,
        }]
      : []),
    ...predictions,
  ];

  const forecastPath = forecastPoints
    .map((item, index) => {
      const x = getX(historical.length - 1 + index);
      const y = getY(item.predictedDemand);

      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");

  return (
    <div className="forecast-chart">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        role="img"
        aria-label="Historical and predicted product demand chart"
      >
        {/* Horizontal chart grid lines */}
        {[0, 1, 2, 3, 4].map((step) => {
          const y = padding.top + (plotHeight / 4) * step;

          return (
            <line
              key={step}
              x1={padding.left}
              y1={y}
              x2={chartWidth - padding.right}
              y2={y}
              stroke="#e9edf2"
              strokeDasharray="4 5"
            />
          );
        })}

        {/* Historical demand line */}
        {historical.length > 0 && (
          <path
            d={historicalPath}
            fill="none"
            stroke="#2878d0"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Predicted demand line */}
        {predictions.length > 0 && (
          <path
            d={forecastPath}
            fill="none"
            stroke="#16a477"
            strokeWidth="3"
            strokeDasharray="7 5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Historical data points */}
        {historical.map((item, index) => (
          <circle
            key={`history-${item.period}`}
            cx={getX(index)}
            cy={getY(item.actualDemand)}
            r="4"
            fill="#2878d0"
          />
        ))}

        {/* Predicted data points */}
        {predictions.map((item, index) => {
          const x = getX(historical.length + index);
          const y = getY(item.predictedDemand);

          return (
            <circle
              key={`prediction-${item.period}`}
              cx={x}
              cy={y}
              r="4"
              fill="#16a477"
            />
          );
        })}

        {/* Period labels along the bottom */}
        {allLabels.map((label, index) => (
          <text
            key={`${label}-${index}`}
            x={getX(index)}
            y={chartHeight - 12}
            textAnchor="middle"
            fill="#788494"
            fontSize="11"
          >
            {label}
          </text>
        ))}
      </svg>
    </div>
  );
}
