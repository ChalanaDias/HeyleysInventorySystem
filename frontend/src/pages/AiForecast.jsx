import { useForecastDashboard } from '../hooks/useForecastDashboard';

export default function AiForecast() {
  const {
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
    displayedTimeline,
    nextMonthPrediction,
    yoyGrowthPercent,
    projectedGrossValue,
    isLoadingProducts,
    isForecastLoading,
    isRecalculating,
    error,
    actionMessage,
    setActionMessage,
    hoveredPoint,
    setHoveredPoint,
    handleRecalculate,
    handleExportCSV,
    handleSyncToErp,
  } = useForecastDashboard();

  const hasInsufficientSalesHistory =
    /No dispatched or delivered sales history|months of historical sales|no positive sales quantities|supervised training observations/i.test(
      error || ''
    );

  // Loading state
  if (isLoadingProducts || (isForecastLoading && !forecast)) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f4f8f5] p-6 pt-[84px] min-[1600px]:pt-[101px]">
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-10 w-10 border-4 border-emerald-700 border-t-transparent mx-auto" />
          <p className="font-semibold text-[#005a36]">
            Loading AI Forecast data from backend...
          </p>
        </div>
      </main>
    );
  }

  // Error state
  if (error && !forecast) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f4f8f5] p-6 pt-[84px] min-[1600px]:pt-[101px]">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-red-200 p-6 text-center space-y-4 shadow-sm">
          <h2 className="text-lg font-bold text-red-700">
            {hasInsufficientSalesHistory
              ? 'Insufficient sales history'
              : 'Unable to load AI Forecast'}
          </h2>

          <p className="text-sm text-slate-600">{error}</p>

          <p className="text-xs text-slate-500">
            {hasInsufficientSalesHistory
              ? 'Forecasting requires at least 24 months of dispatched or delivered sales history for this product and partner. Try another selection or add the missing sales history.'
              : 'Check the forecast API connection and try again.'}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-[#005a36] text-white font-semibold text-sm"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  // Empty data state
  if (!selectedSku || !selectedPartner || !nextMonthPrediction) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f4f8f5] p-6 pt-[84px] min-[1600px]:pt-[101px]">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-[#d8ece1] p-6 text-center space-y-3 shadow-sm">
          <h2 className="text-lg font-bold text-[#061911]">
            No forecast data available
          </h2>

          <p className="text-sm text-slate-600">
            The backend has not returned a product, partner,
            historical sales record and prediction for this selection.
          </p>

          {error && (
            <p className="text-xs text-red-700">{error}</p>
          )}
        </div>
      </main>
    );
  }

  // ==========================================
  // SVG CHART GEOMETRY
  // ==========================================

  const chartHeight = 320;
  const chartWidth = 920;

  const padding = {
    top: 30,
    right: 60,
    bottom: 45,
    left: 65,
  };

  const usableWidth = chartWidth - padding.left - padding.right;
  const usableHeight = chartHeight - padding.top - padding.bottom;

  // Chart scale comes from backend historical and prediction values.
  const allValues = displayedTimeline
    .flatMap((d) => [
      d.historicalSales || 0,
      d.predictedDemand || 0,
      d.upperConfidence || 0,
    ])
    .filter((v) => v > 0);

  const maxValue = Math.max(...allValues, 1000) * 1.12;
  const minValue = 0;

  const getX = (index) => {
    if (displayedTimeline.length <= 1) {
      return padding.left;
    }

    return (
      padding.left +
      (index / (displayedTimeline.length - 1)) * usableWidth
    );
  };

  const getY = (val) => {
    const ratio = (val - minValue) / (maxValue - minValue);

    return (
      padding.top +
      usableHeight -
      ratio * usableHeight
    );
  };

  // Historical sales line
  const historicalPoints = displayedTimeline
    .map((d, i) =>
      d.historicalSales != null
        ? {
            x: getX(i),
            y: getY(d.historicalSales),
            data: d,
          }
        : null
    )
    .filter(Boolean);

  const historicalPathD = historicalPoints.reduce(
    (acc, pt, i) => {
      return i === 0
        ? `M ${pt.x},${pt.y}`
        : `${acc} L ${pt.x},${pt.y}`;
    },
    ''
  );

  // Forecast connecting line
  const forecastIndex = displayedTimeline.findIndex(
    (d) => d.isForecast
  );

  const lastHistoricalIndex = forecastIndex - 1;

  const lastHistoricalPt =
    lastHistoricalIndex >= 0
      ? {
          x: getX(lastHistoricalIndex),
          y: getY(
            displayedTimeline[lastHistoricalIndex].historicalSales || 0
          ),
        }
      : null;

  const forecastPt =
    forecastIndex >= 0
      ? {
          x: getX(forecastIndex),
          y: getY(
            displayedTimeline[forecastIndex].predictedDemand || 0
          ),
          data: displayedTimeline[forecastIndex],
        }
      : null;

  const forecastLineD =
    lastHistoricalPt && forecastPt
      ? `M ${lastHistoricalPt.x},${lastHistoricalPt.y} L ${forecastPt.x},${forecastPt.y}`
      : '';

  // Prediction confidence interval
  const confidencePolygonD =
    lastHistoricalPt &&
    forecastPt &&
    forecastPt.data.lowerConfidence != null &&
    forecastPt.data.upperConfidence != null
      ? `M ${lastHistoricalPt.x},${lastHistoricalPt.y} L ${forecastPt.x},${getY(forecastPt.data.upperConfidence)} L ${forecastPt.x},${getY(forecastPt.data.lowerConfidence)} Z`
      : '';

  // ==========================================
  // MAIN PAGE
  // ==========================================

  return (
    <div className="w-full min-w-0 max-w-7xl mx-auto px-4 pb-4 pt-[84px] space-y-6 sm:px-6 sm:pb-6 lg:px-8 lg:pb-8 min-[1600px]:pt-[101px]">

      {/* API Error Message */}
      {error && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Action Message */}
      {actionMessage && (
        <div
          className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 shadow-sm"
          role="status"
        >
          <span>{actionMessage}</span>

          <button
            type="button"
            onClick={() => setActionMessage('')}
            className="font-bold text-amber-800 hover:text-amber-950"
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </div>
      )}

      {/* ======================================
          1. HEADER SECTION
      ====================================== */}

      <div className="bg-[#0a2318] text-white p-5 sm:p-6 rounded-2xl border border-[#143d2c] shadow-md flex flex-col xl:flex-row xl:items-center justify-between gap-4">

        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">

            <div className="w-10 h-10 rounded-xl bg-[#005a36] border border-emerald-500/40 flex items-center justify-center text-white shadow-md">
              <span className="material-symbols-outlined text-[24px] text-emerald-300">
                auto_graph
              </span>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold text-emerald-400 uppercase tracking-widest font-mono">
                  HAYLEYS ADVANTIS
                </span>

                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.2 rounded font-mono">
                  ML CORE
                </span>
              </div>

              <h1 className="min-w-0 text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
                AI-Powered Demand &amp; Supply Forecasting
              </h1>

              <p className="text-xs sm:text-sm text-[#a3c9b7]">
                Historical sales analysis and supervised machine-learning demand projection
              </p>
            </div>
          </div>
        </div>

        {/* Backend and Model Information */}
        <div className="flex items-center gap-2 flex-wrap text-xs self-start xl:self-center">

          <div className="px-3 py-1.5 rounded-xl bg-[#0e2f21] border border-[#184834] text-emerald-200 flex items-center gap-1.5 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Forecast API: Data Loaded</span>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 flex items-center gap-1.5 font-semibold">
            <span className="material-symbols-outlined text-[15px] text-amber-300">
              auto_awesome
            </span>

            <span>
              Model: {forecast?.summary?.modelName || 'Model information unavailable'}
            </span>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono font-bold">
            MAPE: {forecast?.metrics?.mape == null
              ? 'Not available'
              : `${Number(forecast.metrics.mape).toFixed(2)}%`}
          </div>
        </div>
      </div>

      {/* ======================================
          2. FORECAST SCOPE AND PARAMETERS
      ====================================== */}

      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#d8ece1] shadow-xs space-y-4">

        <div className="flex items-center justify-between border-b border-[#e6f4ed] pb-3">
          <div className="flex items-center gap-2 text-[#061911] font-bold text-sm">
            <span className="material-symbols-outlined text-[19px] text-[#005a36]">
              tune
            </span>
            <span>Forecast Scope &amp; Target Parameters</span>
          </div>

          <span className="text-xs text-[#527967]">
            Select SKU &amp; Commercial Partner Channel
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 text-xs">

          {/* Product Selector */}
          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-[#061911] uppercase tracking-wider mb-1.5">
              Select Product / SKU
            </label>

            <div className="relative">
              <select
                value={selectedSkuId}
                disabled={!skuList.length}
                onChange={(e) => setSelectedSkuId(e.target.value)}
                className="w-full pl-3 pr-8 py-2.5 bg-[#f0fdf4] hover:bg-[#e6f4ed] border border-[#d1fae5] rounded-xl font-semibold text-[#061911] focus:outline-none focus:ring-2 focus:ring-[#005a36] cursor-pointer shadow-2xs appearance-none"
              >
                {skuList.map((sku) => (
                  <option key={sku.id} value={sku.id}>
                    {sku.sku} - {sku.name} ({sku.unitPrice == null
                      ? 'Price unavailable'
                      : `Rs. ${Number(sku.unitPrice).toFixed(2)}`})
                  </option>
                ))}
              </select>

              <span className="material-symbols-outlined text-[18px] text-[#005a36] absolute right-2.5 top-3 pointer-events-none">
                expand_more
              </span>
            </div>

            <div className="mt-1 text-[11px] text-[#527967] flex items-center justify-between">
              <span>
                Category: <strong>{selectedSku.category || 'Not available'}</strong>
              </span>

              <span className="text-[#005a36] font-bold">
                Stock: {selectedSku.availableQty ?? 'Not available'}
              </span>
            </div>
          </div>

          {/* Partner Selector */}
          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-[#061911] uppercase tracking-wider mb-1.5">
              Select Distributor or Retailer
            </label>

            <div className="relative">
              <select
                value={selectedPartnerId}
                disabled={!partners.length}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                className="w-full pl-3 pr-8 py-2.5 bg-[#f0fdf4] hover:bg-[#e6f4ed] border border-[#d1fae5] rounded-xl font-semibold text-[#061911] focus:outline-none focus:ring-2 focus:ring-[#005a36] cursor-pointer shadow-2xs appearance-none"
              >
                {partners.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {partner.name} ({partner.type})
                  </option>
                ))}
              </select>

              <span className="material-symbols-outlined text-[18px] text-[#005a36] absolute right-2.5 top-3 pointer-events-none">
                expand_more
              </span>
            </div>

            <div className="mt-1 text-[11px] text-[#527967] flex items-center justify-between">
              <span>
                Channel: <strong>{selectedPartner.channel || 'Not available'}</strong>
              </span>

              <span className="font-mono text-[#005a36] font-bold">
                {selectedPartner.accountCode || 'Not available'}
              </span>
            </div>
          </div>

          {/* Forecast Horizon */}
          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-[#061911] uppercase tracking-wider mb-1.5">
              Target Forecast Horizon
            </label>

            <div className="relative">
              <select
                value={forecastHorizonMonth}
                onChange={(e) => setForecastHorizonMonth(e.target.value)}
                className="w-full pl-3 pr-8 py-2.5 bg-[#f0fdf4] hover:bg-[#e6f4ed] border border-[#d1fae5] rounded-xl font-semibold text-[#061911] focus:outline-none focus:ring-2 focus:ring-[#005a36] cursor-pointer shadow-2xs appearance-none"
              >
                <option value="Next Month (November 2024)">
                  Next Month (November 2024)
                </option>

                <option value="Holiday Peak (December 2024)">
                  Holiday Peak (December 2024)
                </option>

                <option value="Q1 Replenishment (January 2025)">
                  Q1 Replenishment (January 2025)
                </option>
              </select>

              <span className="material-symbols-outlined text-[18px] text-[#005a36] absolute right-2.5 top-3 pointer-events-none">
                expand_more
              </span>
            </div>

            <div className="mt-1 text-[11px] text-[#005a36] font-semibold flex items-center gap-1">
              <span className="material-symbols-outlined text-[13px]">
                calendar_month
              </span>

              <span>Primary Cycle: 30-Day Forward Lookahead</span>
            </div>
          </div>

          {/* Historical Timeline Zoom */}
          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-[#061911] uppercase tracking-wider mb-1.5">
              Historical Timeline Zoom
            </label>

            <div className="grid grid-cols-3 gap-1 bg-[#f0fdf4] p-1 rounded-xl border border-[#d1fae5]">

              {['5Y', '3Y', '1Y'].map((zoom) => (
                <button
                  key={zoom}
                  type="button"
                  onClick={() => setTimelineZoom(zoom)}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    timelineZoom === zoom
                      ? 'bg-[#005a36] text-white shadow-2xs'
                      : 'text-[#005a36] hover:bg-[#e6f4ed]'
                  }`}
                >
                  {zoom === '5Y'
                    ? 'Past 5 Years'
                    : zoom === '3Y'
                    ? 'Past 3 Years'
                    : 'Past 1 Year'}
                </button>
              ))}
            </div>

            <div className="mt-1 text-[11px] text-[#527967]">
              Showing{' '}
              <strong>
                {displayedTimeline.filter((point) => !point.isForecast).length}
              </strong>{' '}
              historical months +{' '}
              <strong>
                {displayedTimeline.filter((point) => point.isForecast).length}
              </strong>{' '}
              predictions
            </div>
          </div>

        </div>
      </div>

      {/* ======================================
          3. HISTORICAL VS PREDICTED CHART
      ====================================== */}

      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#d8ece1] shadow-sm space-y-4">

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e6f4ed]">

          <div>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[22px] text-[#005a36]">
                show_chart
              </span>

              <h2 className="font-bold text-base sm:text-lg text-[#061911]">
                5-Year Historical Sales vs. AI-Predicted Demand
              </h2>
            </div>

            <p className="text-xs text-[#527967] mt-0.5">
              Historical actual sales and backend-generated demand predictions with confidence intervals
            </p>
          </div>

          {/* Chart Legend */}
          <div className="flex items-center gap-3.5 flex-wrap text-xs">

            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-1 bg-[#005a36] rounded-full"></span>
              <span className="font-bold text-[#005a36]">
                Historical Sales (Past 5 Yrs)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-1 border-b-2 border-dashed border-amber-500"></span>

              <span className="font-bold text-amber-700 flex items-center gap-1">
                <span className="material-symbols-outlined text-[13px] text-amber-500">
                  auto_awesome
                </span>
                AI Predicted (Next Month)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-2 bg-emerald-100 border border-emerald-300 rounded-xs"></span>

              <span className="text-[#527967] font-medium">
                95% Confidence Band
              </span>
            </div>

          </div>
        </div>

        {/* Forecast Summary Statistics */}
        <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-3 bg-gradient-to-r from-[#f0fdf4] via-[#ecfdf5] to-[#f7faf8] p-3.5 rounded-xl border border-[#d1fae5] text-xs">

          <div>
            <span className="text-[11px] text-[#527967] font-medium block">
              Target Forecast Period
            </span>

            <span className="font-bold text-[#061911] text-sm">
              {forecastHorizonMonth}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-[#527967] font-medium block">
              AI-Predicted Demand
            </span>

            <span className="font-bold text-[#005a36] font-mono text-base">
              {nextMonthPrediction.predictedDemand == null
                ? 'Not available'
                : `${Number(nextMonthPrediction.predictedDemand).toLocaleString()} units`}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-[#527967] font-medium block">
              Forecast Gross Revenue
            </span>

            <span className="font-bold text-emerald-700 font-mono text-base">
              {projectedGrossValue == null
                ? 'Not available'
                : `Rs. ${Number(projectedGrossValue).toLocaleString('en-US', {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0,
                  })}`}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-[#527967] font-medium block">
              Projected YoY Growth
            </span>

            <span
              className={`font-bold font-mono text-base flex items-center gap-0.5 ${
                yoyGrowthPercent == null || yoyGrowthPercent >= 0
                  ? 'text-emerald-700'
                  : 'text-rose-600'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">
                {yoyGrowthPercent == null
                  ? 'info'
                  : yoyGrowthPercent >= 0
                  ? 'trending_up'
                  : 'trending_down'}
              </span>

              {yoyGrowthPercent == null
                ? 'Not available'
                : `${yoyGrowthPercent >= 0 ? '+' : ''}${yoyGrowthPercent}% vs previous year`}
            </span>
          </div>

        </div>

        {/* SVG Chart */}
        <div className="relative w-full overflow-x-auto bg-[#fbfdfc] rounded-xl p-2 border border-[#d8ece1]">

          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="w-full h-auto min-w-[700px] select-none"
          >
            <defs>

              <linearGradient id="historicalGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#005a36" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#005a36" stopOpacity="0.0" />
              </linearGradient>

              <linearGradient id="confidenceGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#059669" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.32" />
              </linearGradient>

              <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>

            </defs>

            {/* Horizontal Grid Lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
              const val = Math.round(
                minValue + (maxValue - minValue) * pct
              );

              const y = getY(val);

              return (
                <g key={i}>
                  <line
                    x1={padding.left}
                    y1={y}
                    x2={chartWidth - padding.right}
                    y2={y}
                    stroke="#e2eee7"
                    strokeDasharray={pct === 0 ? 'none' : '3 3'}
                    strokeWidth={pct === 0 ? '1.5' : '1'}
                  />

                  <text
                    x={padding.left - 10}
                    y={y + 3.5}
                    textAnchor="end"
                    className="text-[10px] fill-slate-400 font-mono font-medium"
                  >
                    {val >= 1000
                      ? `${(val / 1000).toFixed(1)}k`
                      : val}
                  </text>
                </g>
              );
            })}

            {/* Confidence Interval */}
            {confidencePolygonD && (
              <path
                d={confidencePolygonD}
                fill="url(#confidenceGrad)"
                stroke="#10b981"
                strokeWidth="1"
                strokeDasharray="2 2"
                opacity="0.85"
              />
            )}

            {/* Historical Area */}
            {historicalPoints.length > 0 && (
              <path
                d={`${historicalPathD} L ${historicalPoints[historicalPoints.length - 1].x},${getY(0)} L ${historicalPoints[0].x},${getY(0)} Z`}
                fill="url(#historicalGrad)"
              />
            )}

            {/* Historical Sales Line */}
            <path
              d={historicalPathD}
              fill="none"
              stroke="#005a36"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Forecast Line */}
            {forecastLineD && (
              <path
                d={forecastLineD}
                fill="none"
                stroke="#d97706"
                strokeWidth="3.2"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
            )}

            {/* Timeline Points */}
            {displayedTimeline.map((pt, i) => {
              const x = getX(i);

              const showLabel =
                timelineZoom === '1Y'
                  ? true
                  : timelineZoom === '3Y'
                  ? i % 3 === 0 || pt.isForecast
                  : i % 6 === 0 || pt.isForecast;

              return (
                <g key={`${pt.date}-${i}`}>

                  {/* January Divider */}
                  {pt.month === 1 && !pt.isForecast && (
                    <line
                      x1={x}
                      y1={padding.top}
                      x2={x}
                      y2={padding.top + usableHeight}
                      stroke="#d1fae5"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* Forecast Divider */}
                  {pt.isForecast && (
                    <g>
                      <line
                        x1={x}
                        y1={padding.top}
                        x2={x}
                        y2={padding.top + usableHeight}
                        stroke="#d97706"
                        strokeWidth="1.5"
                        strokeDasharray="4 2"
                      />

                      <rect
                        x={x - 45}
                        y={padding.top - 20}
                        width="90"
                        height="18"
                        rx="4"
                        fill="#005a36"
                      />

                      <text
                        x={x}
                        y={padding.top - 8}
                        textAnchor="middle"
                        fill="#ffffff"
                        className="text-[9px] font-bold uppercase tracking-wider"
                      >
                        AI Forecast Target
                      </text>
                    </g>
                  )}

                  {/* X Axis Label */}
                  {showLabel && (
                    <text
                      x={x}
                      y={chartHeight - 12}
                      textAnchor="middle"
                      className={`text-[10px] font-medium font-mono ${
                        pt.isForecast
                          ? 'fill-[#005a36] font-bold'
                          : 'fill-slate-500'
                      }`}
                    >
                      {pt.label}
                    </text>
                  )}

                  {/* Historical Data Point */}
                  {!pt.isForecast && pt.historicalSales != null && (
                    <circle
                      cx={x}
                      cy={getY(pt.historicalSales)}
                      r={hoveredPoint?.date === pt.date ? 5.5 : 2.5}
                      fill={hoveredPoint?.date === pt.date ? '#00482b' : '#005a36'}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      className="cursor-pointer transition-all"
                      onMouseEnter={() => setHoveredPoint(pt)}
                    />
                  )}

                  {/* Predicted Data Point */}
                  {pt.isForecast && pt.predictedDemand != null && (
                    <g
                      filter="url(#glow)"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredPoint(pt)}
                    >
                      {pt.upperConfidence != null && pt.lowerConfidence != null && (
                        <g>
                          <line
                            x1={x}
                            y1={getY(pt.lowerConfidence)}
                            x2={x}
                            y2={getY(pt.upperConfidence)}
                            stroke="#d97706"
                            strokeWidth="2"
                          />

                          <line
                            x1={x - 6}
                            y1={getY(pt.upperConfidence)}
                            x2={x + 6}
                            y2={getY(pt.upperConfidence)}
                            stroke="#d97706"
                            strokeWidth="2"
                          />

                          <line
                            x1={x - 6}
                            y1={getY(pt.lowerConfidence)}
                            x2={x + 6}
                            y2={getY(pt.lowerConfidence)}
                            stroke="#d97706"
                            strokeWidth="2"
                          />
                        </g>
                      )}

                      <circle
                        cx={x}
                        cy={getY(pt.predictedDemand)}
                        r="7"
                        fill="#d97706"
                        stroke="#ffffff"
                        strokeWidth="2.5"
                      />

                      <circle
                        cx={x}
                        cy={getY(pt.predictedDemand)}
                        r="12"
                        fill="#f59e0b"
                        opacity="0.3"
                        className="animate-ping"
                      />
                    </g>
                  )}

                </g>
              );
            })}

          </svg>

          {/* Chart Hover Tooltip */}
          {hoveredPoint && (
            <div className="absolute top-4 right-4 bg-slate-900/95 text-white p-3 rounded-xl shadow-xl border border-slate-700 text-xs max-w-xs animate-in fade-in duration-100">

              <div className="flex items-center justify-between gap-3 border-b border-slate-700 pb-1.5 mb-1.5">

                <span className="font-bold text-slate-100 flex items-center gap-1">
                  {hoveredPoint.isForecast && (
                    <span className="text-amber-400">★</span>
                  )}

                  {hoveredPoint.label}
                </span>

                <span
                  className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    hoveredPoint.isForecast
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {hoveredPoint.isForecast
                    ? 'AI Projected'
                    : 'Actual Sales'}
                </span>

              </div>

              <div className="space-y-1 font-mono">

                {hoveredPoint.historicalSales != null && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Actual Units:</span>

                    <span className="font-bold text-emerald-300">
                      {hoveredPoint.historicalSales.toLocaleString()}
                    </span>
                  </div>
                )}

                {hoveredPoint.predictedDemand != null && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Predicted Demand:</span>

                    <span className="font-bold text-amber-300">
                      {hoveredPoint.predictedDemand.toLocaleString()}
                    </span>
                  </div>
                )}

                {hoveredPoint.lowerConfidence != null &&
                  hoveredPoint.upperConfidence != null && (
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>95% Bounds:</span>

                      <span>
                        {hoveredPoint.lowerConfidence.toLocaleString()}
                        {' – '}
                        {hoveredPoint.upperConfidence.toLocaleString()}
                      </span>
                    </div>
                  )}

                {hoveredPoint.eventNote && (
                  <div className="pt-1 mt-1 border-t border-slate-800 text-[11px] text-indigo-300 font-sans">
                    Note: {hoveredPoint.eventNote}
                  </div>
                )}

              </div>
            </div>
          )}

        </div>
      </div>

      {/* ======================================
          4. EXTERNAL FACTORS CONTROL PANEL
      ====================================== */}

      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#d8ece1] shadow-xs space-y-4">

        <div className="flex items-center justify-between border-b border-[#e6f4ed] pb-3">
          <div className="flex items-center gap-2 text-[#061911] font-bold text-base">
            <span className="material-symbols-outlined text-[20px] text-[#005a36]">
              settings_suggest
            </span>

            <span>External Factors &amp; Market Drivers Control Panel</span>
          </div>

          <span className="text-xs text-[#527967]">
            Adjust season holiday lifts, ad budgets, and retailer promotions to fine-tune AI projections
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Left Column: Seasonality Controls */}
          <div className="space-y-3.5 bg-[#f0fdf4]/50 p-4 rounded-xl border border-[#d1fae5]">

            <div className="flex items-center justify-between text-xs font-bold text-[#061911] uppercase tracking-wider pb-2 border-b border-[#d1fae5]">
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px] text-amber-600">
                  ac_unit
                </span>
                Seasonality &amp; Holiday Drivers
              </span>

              <span className="text-[11px] text-[#527967] font-normal">
                Active Adjustments
              </span>
            </div>

            {/* Christmas */}
            <div className="p-3 bg-white rounded-xl border border-[#d8ece1] space-y-2">

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-[#061911]">
                    Christmas &amp; Holiday Gifting Peak
                  </h4>

                  <p className="text-[11px] text-[#527967]">
                    High-volume surge for personal grooming &amp; wellness gift packs (Nov 20 – Dec 31)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExternalFactors((prev) => ({
                      ...prev,
                      christmasSeasonality: !prev.christmasSeasonality,
                    }))
                  }
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                    externalFactors.christmasSeasonality
                      ? 'bg-[#005a36]'
                      : 'bg-slate-300'
                  }`}
                  aria-label="Toggle Christmas seasonality"
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      externalFactors.christmasSeasonality
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {externalFactors.christmasSeasonality && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#e6f4ed] text-xs">

                  <span className="text-[#3d5a4c] font-medium">
                    Seasonal Lift Multiplier:
                  </span>

                  <div className="flex items-center gap-2">

                    <input
                      type="range"
                      min="5"
                      max="60"
                      value={externalFactors.christmasLiftPercent}
                      onChange={(e) =>
                        setExternalFactors((prev) => ({
                          ...prev,
                          christmasLiftPercent: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-24 sm:w-32 accent-[#005a36] cursor-pointer"
                    />

                    <div className="flex items-center bg-[#f0fdf4] px-2 py-0.5 rounded border border-[#d1fae5]">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={externalFactors.christmasLiftPercent}
                        onChange={(e) =>
                          setExternalFactors((prev) => ({
                            ...prev,
                            christmasLiftPercent: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-10 text-center font-bold font-mono text-[#005a36] bg-transparent focus:outline-none text-xs"
                      />

                      <span className="font-bold text-[#005a36] text-xs">%</span>
                    </div>

                  </div>
                </div>
              )}
            </div>

            {/* New Year */}
            <div className="p-3 bg-white rounded-xl border border-[#d8ece1] space-y-2">

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-[#061911]">
                    New Year &amp; Fresh-Start Surge
                  </h4>

                  <p className="text-[11px] text-[#527967]">
                    Post-holiday hygiene, fitness, and daily replenishment cycle (Dec 28 – Jan 15)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExternalFactors((prev) => ({
                      ...prev,
                      newYearSurge: !prev.newYearSurge,
                    }))
                  }
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                    externalFactors.newYearSurge
                      ? 'bg-[#005a36]'
                      : 'bg-slate-300'
                  }`}
                  aria-label="Toggle New Year surge"
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      externalFactors.newYearSurge
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {externalFactors.newYearSurge && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#e6f4ed] text-xs">

                  <span className="text-[#3d5a4c] font-medium">
                    New Year Demand Lift:
                  </span>

                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0"
                      max="40"
                      value={externalFactors.newYearLiftPercent}
                      onChange={(e) =>
                        setExternalFactors((prev) => ({
                          ...prev,
                          newYearLiftPercent: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-24 sm:w-32 accent-[#005a36] cursor-pointer"
                    />

                    <div className="flex items-center bg-[#f0fdf4] px-2 py-0.5 rounded border border-[#d1fae5]">
                      <input
                        type="number"
                        min="0"
                        max="50"
                        value={externalFactors.newYearLiftPercent}
                        onChange={(e) =>
                          setExternalFactors((prev) => ({
                            ...prev,
                            newYearLiftPercent: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-10 text-center font-bold font-mono text-[#005a36] bg-transparent focus:outline-none text-xs"
                      />

                      <span className="font-bold text-[#005a36] text-xs">%</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Black Friday */}
            <div className="p-3 bg-white rounded-xl border border-[#d8ece1] space-y-2">

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-[#061911]">
                    Black Friday / Cyber Week Acceleration
                  </h4>

                  <p className="text-[11px] text-[#527967]">
                    Bulk razor multi-packs &amp; online replenishment spike (Late November)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExternalFactors((prev) => ({
                      ...prev,
                      blackFridayPeak: !prev.blackFridayPeak,
                    }))
                  }
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                    externalFactors.blackFridayPeak
                      ? 'bg-[#005a36]'
                      : 'bg-slate-300'
                  }`}
                  aria-label="Toggle Black Friday peak"
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      externalFactors.blackFridayPeak
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {externalFactors.blackFridayPeak && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#e6f4ed] text-xs">

                  <span className="text-[#3d5a4c] font-medium">
                    Cyber Week Volume Lift:
                  </span>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-[#005a36] bg-[#f0fdf4] px-2 py-0.5 rounded border border-[#d1fae5]">
                      +{externalFactors.blackFridayLiftPercent}% Volume
                    </span>
                  </div>

                </div>
              )}
            </div>

          </div>

          {/* Right Column: Marketing & Promotions */}
          <div className="space-y-3.5 bg-[#f0fdf4]/50 p-4 rounded-xl border border-[#d1fae5]">

            <div className="flex items-center justify-between text-xs font-bold text-[#061911] uppercase tracking-wider pb-2 border-b border-[#d1fae5]">
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px] text-[#005a36]">
                  campaign
                </span>
                Marketing Campaigns &amp; Trade Promos
              </span>

              <span className="text-[11px] text-[#527967] font-normal">
                Elasticity Model
              </span>
            </div>

            {/* National Marketing Campaign */}
            <div className="p-3 bg-white rounded-xl border border-[#d8ece1] space-y-2">

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-[#061911]">
                    National Media &amp; Digital Ad Campaign
                  </h4>

                  <p className="text-[11px] text-[#527967]">
                    Paid social, influencer activations, and linear TV grooming spots
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExternalFactors((prev) => ({
                      ...prev,
                      nationalMarketingCampaign: !prev.nationalMarketingCampaign,
                    }))
                  }
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                    externalFactors.nationalMarketingCampaign
                      ? 'bg-[#005a36]'
                      : 'bg-slate-300'
                  }`}
                  aria-label="Toggle marketing campaign"
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      externalFactors.nationalMarketingCampaign
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {externalFactors.nationalMarketingCampaign && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#e6f4ed] text-xs">

                  <div>
                    <label className="block text-[10px] font-bold text-[#527967] uppercase mb-0.5">
                      Ad Spend Budget (Rs.)
                    </label>

                    <div className="flex items-center bg-[#f0fdf4] border border-[#d1fae5] rounded-lg px-2 py-1">
                      <span className="text-[#527967] text-xs mr-1">
                        Rs.
                      </span>

                      <input
                        type="number"
                        step="5000"
                        min="5000"
                        max="250000"
                        value={externalFactors.adSpendBudget}
                        onChange={(e) =>
                          setExternalFactors((prev) => ({
                            ...prev,
                            adSpendBudget: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full font-bold font-mono text-[#061911] bg-transparent focus:outline-none text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#527967] uppercase mb-0.5">
                      Projected Lift (%)
                    </label>

                    <div className="flex items-center bg-[#f0fdf4] border border-[#d1fae5] rounded-lg px-2 py-1">
                      <span className="text-[#527967] text-xs mr-1">+</span>

                      <input
                        type="number"
                        min="0"
                        max="60"
                        value={externalFactors.marketingLiftPercent}
                        onChange={(e) =>
                          setExternalFactors((prev) => ({
                            ...prev,
                            marketingLiftPercent: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full font-bold font-mono text-[#005a36] bg-transparent focus:outline-none text-xs"
                      />

                      <span className="text-[#527967] text-xs">%</span>
                    </div>
                  </div>

                </div>
              )}
            </div>

            {/* Retailer End-Cap Display */}
            <div className="p-3 bg-white rounded-xl border border-[#d8ece1] space-y-2">

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-[#061911]">
                    Retailer End-Cap &amp; Feature Co-Op Promo
                  </h4>

                  <p className="text-[11px] text-[#527967]">
                    Aisle end-caps and in-store point-of-sale displays at key retailer partners
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExternalFactors((prev) => ({
                      ...prev,
                      retailerEndCapDisplay: !prev.retailerEndCapDisplay,
                    }))
                  }
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                    externalFactors.retailerEndCapDisplay
                      ? 'bg-[#005a36]'
                      : 'bg-slate-300'
                  }`}
                  aria-label="Toggle retailer promotion"
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      externalFactors.retailerEndCapDisplay
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {externalFactors.retailerEndCapDisplay && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#e6f4ed] text-xs">

                  <div>
                    <label className="block text-[10px] font-bold text-[#527967] uppercase mb-0.5">
                      Discount Depth (%)
                    </label>

                    <input
                      type="number"
                      min="5"
                      max="40"
                      value={externalFactors.promotionalDiscountPercent}
                      onChange={(e) =>
                        setExternalFactors((prev) => ({
                          ...prev,
                          promotionalDiscountPercent: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full font-bold font-mono text-[#061911] bg-[#f0fdf4] border border-[#d1fae5] rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#005a36]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#527967] uppercase mb-0.5">
                      Store Coverage (%)
                    </label>

                    <input
                      type="number"
                      min="10"
                      max="100"
                      value={externalFactors.storeCoveragePercent}
                      onChange={(e) =>
                        setExternalFactors((prev) => ({
                          ...prev,
                          storeCoveragePercent: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full font-bold font-mono text-[#061911] bg-[#f0fdf4] border border-[#d1fae5] rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#005a36]"
                    />
                  </div>

                </div>
              )}
            </div>

            {/* Supply Chain and Competitor Factors */}
            <div className="grid grid-cols-2 gap-2 text-xs">

              <div className="p-2.5 bg-white rounded-xl border border-[#d8ece1]">
                <label className="block text-[10px] font-bold text-[#527967] uppercase mb-1">
                  Supplier Lead Time (Days)
                </label>

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="3"
                    max="60"
                    value={externalFactors.supplyLeadTimeDays}
                    onChange={(e) =>
                      setExternalFactors((prev) => ({
                        ...prev,
                        supplyLeadTimeDays: Math.max(
                          1,
                          Number(e.target.value) || 14
                        ),
                      }))
                    }
                    className="w-16 font-bold font-mono text-[#061911] bg-[#f0fdf4] border border-[#d1fae5] rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#005a36]"
                  />

                  <span className="text-[11px] text-[#527967]">
                    Days buffer
                  </span>
                </div>
              </div>

              <div className="p-2.5 bg-white rounded-xl border border-[#d8ece1] flex items-center justify-between">

                <div>
                  <span className="block text-[11px] font-bold text-[#061911]">
                    Competitor Stockout
                  </span>

                  <span className="text-[10px] text-[#527967]">
                    +12% capture lift
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExternalFactors((prev) => ({
                      ...prev,
                      competitorStockoutLift: !prev.competitorStockoutLift,
                    }))
                  }
                  className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                    externalFactors.competitorStockoutLift
                      ? 'bg-[#005a36]'
                      : 'bg-slate-300'
                  }`}
                  aria-label="Toggle competitor stockout factor"
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      externalFactors.competitorStockoutLift
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>

              </div>

            </div>
          </div>
        </div>
      </div>

      {/* ======================================
          5. FORECAST ACTION AREA
      ====================================== */}

      <div className="bg-[#0a2318] text-white rounded-2xl p-5 sm:p-6 border border-[#143d2c] shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">

        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-emerald-400">
              verified
            </span>

            <h3 className="font-bold text-base text-white">
              Execute Forecast Operationalization
            </h3>
          </div>

          <p className="text-xs text-[#9fc2b2]">
            Recalculate the forecast using selected external factors.
            SAP ERP integration will be enabled separately.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">

          {/* Recalculate Forecast */}
          <button
            type="button"
            onClick={handleRecalculate}
            disabled={isRecalculating}
            className="px-4 py-2.5 bg-[#005a36] hover:bg-[#00482b] active:scale-98 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 border border-emerald-500/30"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${
                isRecalculating ? 'animate-spin' : ''
              }`}
            >
              {isRecalculating ? 'sync' : 'refresh'}
            </span>

            <span>
              {isRecalculating
                ? 'Requesting updated model forecast...'
                : 'Recalculate Forecast'}
            </span>
          </button>

          {/* Export Forecast CSV */}
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3.5 py-2.5 bg-[#123626] hover:bg-[#194833] active:scale-98 text-[#e6f4ed] border border-[#1e523b] font-semibold text-xs sm:text-sm rounded-xl shadow-xs flex items-center gap-2 transition-all cursor-pointer"
            title="Download backend historical and forecast data as CSV"
          >
            <span className="material-symbols-outlined text-[18px] text-emerald-300">
              download
            </span>

            <span>Export Forecast (CSV)</span>
          </button>

          {/* SAP ERP integration is not enabled yet */}
          <button
            type="button"
            onClick={handleSyncToErp}
            className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs flex items-center gap-2 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">
              cloud_sync
            </span>

            <span>Sync to Hayleys SAP ERP</span>
          </button>

        </div>
      </div>

    </div>
  );
}
