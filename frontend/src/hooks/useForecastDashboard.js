
/*
 * HAYLEYS STOCKPULSE
 * AI FORECAST DASHBOARD HOOK
 *
 * Controls the data and interactions of the AI Forecast page.
 * All product, partner, historical and prediction data comes
 * from the FastAPI forecasting API.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  getForecastProducts,
  getForecastPartners,
  getForecast,
  recalculateForecast,
} from '../api/forecastApi';

// These are default UI control settings, not sales data
// or machine-learning predictions.
const DEFAULT_EXTERNAL_FACTORS = {
  christmasSeasonality: true,
  christmasLiftPercent: 28,

  newYearSurge: true,
  newYearLiftPercent: 16,

  blackFridayPeak: true,
  blackFridayLiftPercent: 22,

  nationalMarketingCampaign: true,
  adSpendBudget: 45000,
  marketingLiftPercent: 18,

  retailerEndCapDisplay: true,
  promotionalDiscountPercent: 15,
  storeCoveragePercent: 85,

  supplyLeadTimeDays: 14,
  competitorStockoutLift: false,
};

export function useForecastDashboard() {

  // -------------------------------------------
  // PRODUCT AND PARTNER STATE
  // -------------------------------------------

  const [skuList, setSkuList] = useState([]);
  const [partners, setPartners] = useState([]);

  const [selectedSkuId, setSelectedSkuId] = useState('');
  const [selectedPartnerId, setSelectedPartnerId] = useState('');

  // -------------------------------------------
  // FORECAST FILTER STATE
  // -------------------------------------------

  const [forecastHorizonMonth, setForecastHorizonMonth] =
    useState('Next Month (November 2024)');

  const [timelineZoom, setTimelineZoom] = useState('5Y');

  // -------------------------------------------
  // EXTERNAL FACTOR SETTINGS
  // -------------------------------------------

  const [externalFactors, setExternalFactors] = useState(
    DEFAULT_EXTERNAL_FACTORS
  );

  // -------------------------------------------
  // API RESPONSE STATE
  // -------------------------------------------

  const [forecast, setForecast] = useState(null);

  const [isLoadingProducts, setIsLoadingProducts] = useState(true);

  const [isForecastLoading, setIsForecastLoading] = useState(false);

  const [isRecalculating, setIsRecalculating] = useState(false);

  const [error, setError] = useState('');

  const [actionMessage, setActionMessage] = useState('');

  const [hoveredPoint, setHoveredPoint] = useState(null);

  const [syncSuccessModal, setSyncSuccessModal] = useState(false);

  // -------------------------------------------
  // 1. LOAD PRODUCTS AND PARTNERS FROM BACKEND
  // -------------------------------------------

  useEffect(() => {
    let active = true;

    async function loadSelectionData() {
      setIsLoadingProducts(true);
      setError('');

      try {
        const [products, partnerList] = await Promise.all([
          getForecastProducts(),
          getForecastPartners(),
        ]);

        if (!active) return;

        setSkuList(products);
        setPartners(partnerList);

        // Preserve prototype behaviour:
        // Select a Gillette SKU if the real product list contains one.
        // Otherwise select the first product returned by the API.

        const defaultSku =
          products.find((item =>
            String(item.sku).includes('GLT')
          )) || products[0];

        if (defaultSku) {
          setSelectedSkuId(String(defaultSku.id));
        }

        // Prefer a consolidated partner if the API returns one.
        // Otherwise use the first real partner.

        const defaultPartner =
          partnerList.find((item) =>
            String(item.type).toLowerCase() === 'consolidated' ||
            String(item.name).toLowerCase().includes('all consolidated')
          ) || partnerList[0];

        if (defaultPartner) {
          setSelectedPartnerId(String(defaultPartner.id));
        }

        if (!products.length || !partnerList.length) {
          setError(
            'No products or business partners are available for forecasting.'
          );
        }

      } catch (err) {
        if (!active) return;

        console.error('Forecast selection loading error:', err);

        setError(
          err.response?.data?.detail ||
          err.message ||
          'Unable to load products and partners from the backend.'
        );

      } finally {
        if (active) {
          setIsLoadingProducts(false);
        }
      }
    }

    loadSelectionData();

    return () => {
      active = false;
    };
  }, []);

  // -------------------------------------------
  // 2. SELECTED PRODUCT AND PARTNER
  // -------------------------------------------

  const selectedSku = useMemo(
    () =>
      skuList.find(
        (item) => String(item.id) === String(selectedSkuId)
      ) || null,
    [skuList, selectedSkuId]
  );

  const selectedPartner = useMemo(
    () =>
      partners.find(
        (item) => String(item.id) === String(selectedPartnerId)
      ) || null,
    [partners, selectedPartnerId]
  );

  // -------------------------------------------
  // 3. REQUEST FORECAST FROM BACKEND
  // -------------------------------------------

  useEffect(() => {
    if (
      !selectedSkuId ||
      !selectedPartnerId ||
      isLoadingProducts
    ) {
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    async function loadForecast() {
      setIsForecastLoading(true);
      setError('');
      setForecast(null);

      try {
        const result = await getForecast({
          productId: selectedSkuId,
          partnerId: selectedPartnerId,
          forecastHorizonMonth,
          externalFactors,
          signal: controller.signal,
        });

        if (active) {
          setForecast(result);
        }

      } catch (err) {
        if (!active || err.name === 'CanceledError') return;

        console.error('Forecast API error:', err);

        setError(
          err.response?.data?.detail ||
          err.message ||
          'Unable to retrieve forecasting information.'
        );

      } finally {
        if (active) {
          setIsForecastLoading(false);
        }
      }
    }

    loadForecast();

    return () => {
      active = false;
      controller.abort();
    };

    // External-factor controls are deliberately not dependencies.
    // They are submitted when the user presses Recalculate Forecast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedSkuId,
    selectedPartnerId,
    forecastHorizonMonth,
    isLoadingProducts,
  ]);

  // -------------------------------------------
  // 4. COMBINE BACKEND HISTORICAL AND PREDICTED DATA
  // -------------------------------------------

  const fullTimelineData = useMemo(() => {
    if (!forecast) return [];

    const historical = (forecast.historical || []).map((item) => ({
      ...item,
      isForecast: false,
    }));

    const predictions = (forecast.predictions || []).map((item) => ({
      ...item,
      isForecast: true,
    }));

    // These values are returned by the backend.
    // No historical records or predictions are generated here.

    return [...historical, ...predictions];

  }, [forecast]);

  // -------------------------------------------
  // 5. FILTER THE CHART TIMELINE
  // -------------------------------------------

  const displayedTimeline = useMemo(() => {
    if (timelineZoom === '1Y') {
      return fullTimelineData.slice(-13);
    }

    if (timelineZoom === '3Y') {
      return fullTimelineData.slice(-37);
    }

    return fullTimelineData;
  }, [fullTimelineData, timelineZoom]);

  // -------------------------------------------
  // 6. READ PREDICTION SUMMARY FROM BACKEND
  // -------------------------------------------

  const nextMonthPrediction = useMemo(
    () =>
      fullTimelineData.find((item) => item.isForecast) || null,
    [fullTimelineData]
  );

  const lastYearSameMonth = useMemo(
    () =>
      fullTimelineData.find(
        (item) =>
          item.year ===
            (nextMonthPrediction?.year
              ? nextMonthPrediction.year - 1
              : null) &&
          item.month === nextMonthPrediction?.month
      ) || null,
    [fullTimelineData, nextMonthPrediction]
  );

  // These are backend-provided values.
  // The React page does not calculate demand or model accuracy.

  const yoyGrowthPercent =
    forecast?.summary?.yoyGrowthPercent ?? null;

  const projectedGrossValue =
    forecast?.summary?.projectedGrossValue ?? null;

  const recommendedBufferUnits =
    forecast?.summary?.recommendedBufferUnits ??
    forecast?.summary?.recommendedReorderQuantity ??
    null;

  // -------------------------------------------
  // 7. RECALCULATE FORECAST
  // -------------------------------------------

  const handleRecalculate = useCallback(async () => {
    if (!selectedSkuId || !selectedPartnerId) {
      setError('Please select a product and business partner.');
      return;
    }

    setIsRecalculating(true);
    setError('');
    setActionMessage('');

    try {
      const updatedForecast = await recalculateForecast({
        productId: selectedSkuId,
        partnerId: selectedPartnerId,
        forecastHorizonMonth,
        externalFactors,
      });

      setForecast(updatedForecast);

      setActionMessage(
        'Forecast successfully refreshed using the response from the forecasting API.'
      );

    } catch (err) {
      console.error('Forecast recalculation error:', err);

      setError(
        err.response?.data?.detail ||
        err.message ||
        'Unable to recalculate the forecast.'
      );

    } finally {
      setIsRecalculating(false);
    }

  }, [
    selectedSkuId,
    selectedPartnerId,
    forecastHorizonMonth,
    externalFactors,
  ]);

  // -------------------------------------------
  // 8. EXPORT BACKEND FORECAST DATA TO CSV
  // -------------------------------------------

  const handleExportCSV = useCallback(() => {
    if (!forecast || !fullTimelineData.length) {
      setActionMessage('No backend forecast data is available to export.');
      return;
    }

    const headers = [
      'Date',
      'Year',
      'Month',
      'SKU',
      'Product',
      'Business Partner',
      'Historical Sales',
      'Predicted Demand',
      'Lower Confidence',
      'Upper Confidence',
      'Event Note',
    ];

    const escapeCsv = (value) => {
      const safeValue = value ?? '';

      return `"${String(safeValue).replace(/"/g, '""')}"`;
    };

    const rows = fullTimelineData.map((point) => [
      point.date,
      point.year,
      point.month,
      selectedSku?.sku,
      selectedSku?.name,
      selectedPartner?.name,
      point.historicalSales,
      point.predictedDemand,
      point.lowerConfidence,
      point.upperConfidence,
      point.eventNote,
    ].map(escapeCsv));

    const csvContent = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n');

    const file = new Blob(
      [csvContent],
      { type: 'text/csv;charset=utf-8;' }
    );

    const url = URL.createObjectURL(file);
    const link = document.createElement('a');

    link.href = url;

    link.download =
      `StockPulse_Forecast_${selectedSku?.sku || 'Product'}_${new Date().toISOString().slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);

    setActionMessage('Backend forecast data exported successfully.');

  }, [forecast, fullTimelineData, selectedSku, selectedPartner]);

  // -------------------------------------------
  // 9. ERP SYNC PLACEHOLDER
  // -------------------------------------------

  const handleSyncToErp = useCallback(() => {
    // No live SAP integration is implemented by this frontend service.
    // Do not display a false success message.

    setSyncSuccessModal(false);

    setActionMessage(
      'SAP integration is not connected yet. This action will be enabled when the ERP API is implemented.'
    );

  }, []);

  // -------------------------------------------
  // RETURN VALUES TO AI FORECAST PAGE
  // -------------------------------------------

  return {
    skuList,
    partners,

    selectedSku,
    selectedPartner,

    selectedSkuId,
    setSelectedSkuId,

    selectedPartnerId,
    setSelectedPartnerId,

    forecastHorizonMonth,
    setForecastHorizonMonth,

    timelineZoom,
    setTimelineZoom,

    externalFactors,
    setExternalFactors,

    forecast,

    fullTimelineData,
    displayedTimeline,

    nextMonthPrediction,
    lastYearSameMonth,

    yoyGrowthPercent,
    projectedGrossValue,
    recommendedBufferUnits,

    isLoadingProducts,
    isForecastLoading,
    isRecalculating,

    error,
    setError,

    actionMessage,
    setActionMessage,

    hoveredPoint,
    setHoveredPoint,

    syncSuccessModal,
    setSyncSuccessModal,

    handleRecalculate,
    handleExportCSV,
    handleSyncToErp,
  };
}
