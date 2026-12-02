
/*
 * HAYLEYS STOCKPULSE
 * AI FORECAST API SERVICE
 *
 * This file handles the data required by the AI Forecast page.
 * For now, it uses sample data because backend integration
 * will be completed later.
 */

// Sample historical sales and forecast data.
// Replace this with real backend data in the future.
const forecastData = {
  product: {
    id: 101,
    name: "Premium Coconut Oil",
    category: "Cooking Oil",
  },

  inventory: {
    quantityOnHand: 1250,
    reorderLevel: 500,
  },

  historical: [
    { period: "Jul", actualDemand: 620 },
    { period: "Aug", actualDemand: 710 },
    { period: "Sep", actualDemand: 680 },
    { period: "Oct", actualDemand: 790 },
    { period: "Nov", actualDemand: 850 },
    { period: "Dec", actualDemand: 920 },
  ],

  predictions: [
    { period: "Jan", predictedDemand: 980 },
    { period: "Feb", predictedDemand: 1050 },
    { period: "Mar", predictedDemand: 1120 },
    { period: "Apr", predictedDemand: 1080 },
    { period: "May", predictedDemand: 1180 },
    { period: "Jun", predictedDemand: 1250 },
  ],

  metrics: {
    mae: 42.5,
    rmse: 58.2,
    mape: 6.8,
  },

  stockoutRisk: "Low",
  recommendedReorderQuantity: 850,
  modelName: "Supervised Learning Regression",
};

// Return forecast data for the selected product.
// This function can later call the real backend API.
export async function getForecast(productId) {
  // Simulate an asynchronous data request.
  await new Promise((resolve) => setTimeout(resolve, 300));

  return {
    ...forecastData,
    product: {
      ...forecastData.product,
      id: Number(productId),
    },
  };
}
