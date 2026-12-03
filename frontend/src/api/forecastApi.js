
/*
 * HAYLEYS STOCKPULSE
 * AI FORECAST API SERVICE
 *
 * This file connects the React forecasting page to FastAPI.
 * It contains no sample products, sales history or predictions.
 */

import apiClient from './apiClient';

const FORECAST_BASE = '/api/v1/forecast';

// ---------------------------------------------
// RESPONSE HELPERS
// ---------------------------------------------

function unwrapResponse(response) {
  return response.data?.data ?? response.data;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

function extractList(response, resourceName) {
  const payload = unwrapResponse(response);

  const items = Array.isArray(payload)
    ? payload
    : payload?.items ?? payload?.results;

  if (!Array.isArray(items)) {
    throw new Error(
      `The ${resourceName} API did not return a valid list.`
    );
  }

  return items;
}

// ---------------------------------------------
// PRODUCT DATA NORMALIZATION
// ---------------------------------------------

function normalizeProduct(product) {
  return {
    ...product,

    id: String(
      product.id ??
      product.product_id ??
      product.sku_id ??
      ''
    ),

    sku: product.sku ?? product.sku_code ?? '',

    name: product.name ?? product.product_name ?? '',

    category:
      product.category ??
      product.category_name ??
      '',

    availableQty: toNumberOrNull(
      product.availableQty ??
      product.available_qty ??
      product.quantity_on_hand
    ),

    hub:
      product.hub ??
      product.warehouse_name ??
      '',

    unitPrice: toNumberOrNull(
      product.unitPrice ??
      product.unit_price ??
      product.selling_price
    ),
  };
}

// ---------------------------------------------
// PARTNER DATA NORMALIZATION
// ---------------------------------------------

function normalizePartner(partner) {
  return {
    ...partner,

    id: String(partner.id ?? partner.partner_id ?? ''),

    name: partner.name ?? partner.partner_name ?? '',

    type: partner.type ?? partner.partner_type ?? '',

    accountCode:
      partner.accountCode ??
      partner.account_code ??
      '',

    channel: partner.channel ?? '',

    location: partner.location ?? partner.address ?? '',
  };
}

// ---------------------------------------------
// HISTORICAL AND FORECAST POINT NORMALIZATION
// ---------------------------------------------

function normalizeForecastPoint(point, pointType) {
  const date = point.date ?? point.period ?? '';

  const dateParts = String(date).split('-');

  const actualValue =
    point.historicalSales ??
    point.historical_sales ??
    point.actualSales ??
    point.actual_sales ??
    point.actualDemand ??
    point.actual_demand;

  const predictedValue =
    point.predictedDemand ??
    point.predicted_demand;

  return {
    ...point,

    date,

    label:
      point.label ??
      point.period_label ??
      point.period ??
      date,

    year: toNumberOrNull(
      point.year ?? dateParts[0]
    ),

    month: toNumberOrNull(
      point.month ?? dateParts[1]
    ),

    monthName: point.monthName ?? point.month_name ?? '',

    historicalSales:
      pointType === 'historical'
        ? toNumberOrNull(actualValue)
        : null,

    predictedDemand:
      pointType === 'prediction'
        ? toNumberOrNull(predictedValue)
        : null,

    lowerConfidence: toNumberOrNull(
      point.lowerConfidence ??
      point.lower_confidence
    ),

    upperConfidence: toNumberOrNull(
      point.upperConfidence ??
      point.upper_confidence
    ),

    isForecast: pointType === 'prediction',

    eventNote:
      point.eventNote ??
      point.event_note ??
      '',
  };
}

// ---------------------------------------------
// FORECAST RESPONSE NORMALIZATION
// ---------------------------------------------

function normalizeForecast(payload) {
  const historicalRows =
    payload.historical ??
    payload.historical_sales ??
    [];

  const predictionRows =
    payload.predictions ??
    payload.forecasts ??
    [];

  if (
    !Array.isArray(historicalRows) ||
    !Array.isArray(predictionRows)
  ) {
    throw new Error(
      'The forecasting API returned an invalid historical or prediction dataset.'
    );
  }

  const rawMetrics = payload.metrics ?? {};

  const rawInventory = payload.inventory ?? {};

  const rawSummary = payload.summary ?? {};

  return {
    historical: historicalRows.map((point) =>
      normalizeForecastPoint(point, 'historical')
    ),

    predictions: predictionRows.map((point) =>
      normalizeForecastPoint(point, 'prediction')
    ),

    metrics: {
      mae: toNumberOrNull(rawMetrics.mae),
      rmse: toNumberOrNull(rawMetrics.rmse),
      mape: toNumberOrNull(rawMetrics.mape),
    },

    inventory: {
      quantityOnHand: toNumberOrNull(
        rawInventory.quantityOnHand ??
        rawInventory.quantity_on_hand
      ),

      reorderLevel: toNumberOrNull(
        rawInventory.reorderLevel ??
        rawInventory.reorder_level
      ),
    },

    summary: {
      projectedGrossValue: toNumberOrNull(
        rawSummary.projectedGrossValue ??
        rawSummary.projected_gross_value
      ),

      yoyGrowthPercent: toNumberOrNull(
        rawSummary.yoyGrowthPercent ??
        rawSummary.yoy_growth_percent
      ),

      recommendedBufferUnits: toNumberOrNull(
        rawSummary.recommendedBufferUnits ??
        rawSummary.recommended_buffer_units
      ),

      recommendedReorderQuantity: toNumberOrNull(
        rawSummary.recommendedReorderQuantity ??
        rawSummary.recommended_reorder_quantity
      ),

      stockoutRisk:
        rawSummary.stockoutRisk ??
        rawSummary.stockout_risk ??
        null,

      modelName:
        rawSummary.modelName ??
        rawSummary.model_name ??
        null,
    },
  };
}

// ---------------------------------------------
// 1. GET AVAILABLE PRODUCTS
// ---------------------------------------------

export async function getForecastProducts() {
  const response = await apiClient.get(
    `${FORECAST_BASE}/products`
  );

  return extractList(response, 'Products').map(
    normalizeProduct
  );
}

// ---------------------------------------------
// 2. GET AVAILABLE RETAILERS / DISTRIBUTORS
// ---------------------------------------------

export async function getForecastPartners() {
  const response = await apiClient.get(
    `${FORECAST_BASE}/partners`
  );

  return extractList(response, 'Partners').map(
    normalizePartner
  );
}

// ---------------------------------------------
// 3. GET MACHINE-LEARNING FORECAST
// ---------------------------------------------

export async function getForecast({
  productId,
  partnerId,
  forecastHorizonMonth,
  externalFactors,
  signal,
}) {
  if (!productId || !partnerId) {
    throw new Error(
      'Please select a product and business partner.'
    );
  }

  const requestBody = {
    product_id: productId,

    partner_id: partnerId,

    target_period: forecastHorizonMonth,

    external_factors: externalFactors,
  };

  const response = await apiClient.post(
    `${FORECAST_BASE}/predict`,
    requestBody,
    { signal }
  );

  return normalizeForecast(unwrapResponse(response));
}

// ---------------------------------------------
// 4. RECALCULATE FORECAST
// ---------------------------------------------

export async function recalculateForecast(parameters) {
  // Sends the latest external-factor settings to the
  // forecasting endpoint and receives updated predictions.

  return getForecast(parameters);
}
