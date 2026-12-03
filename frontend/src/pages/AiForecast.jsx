import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { hasPermission } from '../utils/permissions';

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000')
  .replace(/\/+$/, '')
  .replace(/\/api(?:\/v1)?$/, '');
const FORECAST_API = `${API_ORIGIN}/api/v1/forecast`;

async function forecastRequest(path, token, options = {}) {
  const url = `${FORECAST_API}${path}`;
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch (error) {
    throw new Error(
      `Could not connect to the forecast API at ${url}. Check that the backend is running and VITE_API_BASE_URL is correct.`,
      { cause: error }
    );
  }

  const responseText = await response.text();
  let data = responseText;
  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    // Keep plain-text API errors, such as a proxy's "Not Found" response.
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        `Forecast endpoint not found: ${url}. The backend must expose /api/v1/forecast routes.`
      );
    }

    const detail =
      typeof data === 'string'
        ? data
        : data?.detail || data?.message || `Request failed (${response.status}).`;
    throw new Error(detail);
  }

  return data;
}

function formatNumber(value, maximumFractionDigits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }

  return new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(value);
}

function MetricCard({ label, value, detail }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </div>
  );
}

export default function AiForecast() {
  const { token, user } = useSelector((state) => state.auth);
  const canView = hasPermission(user, 'forecast:view');
  const canRun = hasPermission(user, 'forecast:run');

  const [products, setProducts] = useState([]);
  const [partners, setPartners] = useState([]);
  const [productId, setProductId] = useState('');
  const [partnerId, setPartnerId] = useState('all');
  const [forecast, setForecast] = useState(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingForecast, setLoadingForecast] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !canView) return undefined;

    let active = true;
    async function loadOptions() {
      setLoadingOptions(true);
      setError('');

      try {
        const [productData, partnerData] = await Promise.all([
          forecastRequest('/products', token),
          forecastRequest('/partners', token),
        ]);

        if (!Array.isArray(productData) || !Array.isArray(partnerData)) {
          throw new Error('The forecast API returned an unexpected response.');
        }

        if (active) {
          setProducts(productData);
          setPartners(partnerData);
          setProductId((current) =>
            productData.some((product) => String(product.product_id) === current)
              ? current
              : String(productData[0]?.product_id || '')
          );
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    loadOptions();
    return () => {
      active = false;
    };
  }, [token, canView]);

  async function handleForecastSubmit(event) {
    event.preventDefault();
    if (!productId || !canRun) return;

    setLoadingForecast(true);
    setError('');
    setForecast(null);

    try {
      const data = await forecastRequest('/predict', token, {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(productId),
          partner_id: partnerId,
        }),
      });
      setForecast(data);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingForecast(false);
    }
  }

  if (!canView) {
    return (
      <div className="p-8 md:p-10">
        <div className="max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
          Your account does not have permission to view AI demand forecasts.
        </div>
      </div>
    );
  }

  const prediction = forecast?.predictions?.[0];

  return (
    <div className="p-6 md:p-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-7">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-700">
            Forecasting
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-slate-900">
            AI demand forecasting
          </h1>
          <p className="mt-2 max-w-2xl text-slate-600">
            Forecast product demand from dispatched sales history and review recommended stock.
          </p>
        </div>

        <form
          onSubmit={handleForecastSubmit}
          className="grid gap-4 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm md:grid-cols-[1fr_1fr_auto] md:items-end"
        >
          <label className="block text-sm font-semibold text-slate-700">
            Product
            <select
              className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal"
              value={productId}
              onChange={(event) => {
                setProductId(event.target.value);
                setForecast(null);
              }}
              disabled={loadingOptions || products.length === 0}
            >
              {products.length === 0 && <option value="">No active products available</option>}
              {products.map((product) => (
                <option key={product.product_id} value={product.product_id}>
                  {product.name} ({product.sku})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Customer / partner
            <select
              className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal"
              value={partnerId}
              onChange={(event) => {
                setPartnerId(event.target.value);
                setForecast(null);
              }}
              disabled={loadingOptions}
            >
              {partners.map((partner) => (
                <option key={partner.id} value={partner.id}>
                  {partner.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={
              !canRun || !productId || loadingOptions || loadingForecast || products.length === 0
            }
            className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loadingForecast ? 'Generating…' : 'Generate forecast'}
          </button>
        </form>

        {!canRun && (
          <p className="mt-3 text-sm text-amber-800">
            Your account can view forecast data but does not have permission to run forecasts.
          </p>
        )}

        {loadingOptions && (
          <p className="mt-5 text-sm text-slate-500">Connecting to the forecast API…</p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <p className="font-semibold">Unable to load AI Forecast</p>
            <p className="mt-1">{error}</p>
          </div>
        )}

        {!loadingOptions && !error && products.length === 0 && (
          <p className="mt-5 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            There are no active products to forecast.
          </p>
        )}

        {forecast && prediction && (
          <section className="mt-7" aria-live="polite">
            <div className="mb-4">
              <h2 className="text-xl font-bold text-slate-900">
                {forecast.product?.product_name || 'Forecast result'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Forecast period: {prediction.month_name} {prediction.year}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Predicted demand"
                value={`${formatNumber(prediction.predicted_demand)} units`}
                detail={`Range: ${formatNumber(prediction.lower_confidence)}–${formatNumber(prediction.upper_confidence)} units`}
              />
              <MetricCard
                label="Stock on hand"
                value={`${formatNumber(forecast.inventory?.quantity_on_hand, 2)} units`}
              />
              <MetricCard
                label="Recommended reorder"
                value={`${formatNumber(forecast.summary?.recommended_reorder_quantity)} units`}
              />
              <MetricCard
                label="Year-over-year change"
                value={
                  forecast.summary?.yoy_growth_percent == null
                    ? '—'
                    : `${formatNumber(forecast.summary.yoy_growth_percent, 2)}%`
                }
              />
            </div>

            <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h3 className="font-bold text-slate-900">Recent sales history</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Month</th>
                      <th className="px-5 py-3 text-right font-semibold">Units dispatched</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...(forecast.historical || [])].slice(-6).reverse().map((row) => (
                      <tr key={row.date} className="border-t border-slate-100">
                        <td className="px-5 py-3 text-slate-700">{row.month_name} {row.year}</td>
                        <td className="px-5 py-3 text-right font-medium text-slate-900">
                          {formatNumber(row.historical_sales, 2)}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-emerald-100 bg-emerald-50">
                      <td className="px-5 py-3 font-semibold text-emerald-900">
                        {prediction.month_name} {prediction.year} (forecast)
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-emerald-900">
                        {formatNumber(prediction.predicted_demand)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                {forecast.data_basis}
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
