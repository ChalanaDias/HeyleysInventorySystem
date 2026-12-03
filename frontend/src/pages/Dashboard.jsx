import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import apiClient from '../api/apiClient';
import { Can, hasPermission } from '../utils/permissions';
import CreatePO from '../components/forms/CreatePO.jsx';
import './Dashboard.css';

function Icon({ name, size = 18 }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  if (name === 'download') return <svg {...common}><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" /></svg>;
  if (name === 'calendar') return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>;
  if (name === 'plus') return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
  if (name === 'arrow') return <svg {...common}><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
  if (name === 'search') return <svg {...common}><circle cx="10.8" cy="10.8" r="6.5" /><path d="m16 16 4 4" /></svg>;
  if (name === 'filter') return <svg {...common}><path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" /></svg>;
  if (name === 'box') return <svg {...common}><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9" /></svg>;
  if (name === 'network') return <svg {...common}><circle cx="12" cy="5" r="2" /><circle cx="5" cy="18" r="2" /><circle cx="19" cy="18" r="2" /><path d="m11 7-5 9m7-9 5 9M7 18h10" /></svg>;
  if (name === 'clock') return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  if (name === 'returns') return <svg {...common}><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2" /></svg>;
  return null;
}

function MetricCard({ title, value, valueLabel, icon, tone, badge, children }) {
  return (
    <section className={`dashboard-card metric-card metric-${tone}`}>
      <div className="metric-card-heading">
        <p className="dashboard-label">{title}</p>
        {badge ? (
          <span className={`metric-badge badge-${tone}`}>{badge}</span>
        ) : (
          <span className="metric-icon" aria-hidden="true">
            <Icon name={icon} />
          </span>
        )}
      </div>
      <div className="metric-main">
        <strong className="metric-value">{value}</strong>
        <span className="metric-unit">{valueLabel}</span>
      </div>
      {children}
    </section>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const canView = hasPermission(user, 'dashboard:view');

  const [days, setDays] = useState('30');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [exporting, setExporting] = useState(false);

  // Table filter & pagination state
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [page, setPage] = useState(1);

  // Modals
  const [isPurchaseOrderOpen, setIsPurchaseOrderOpen] = useState(false);
  const [isAlertsModalOpen, setIsAlertsModalOpen] = useState(false);
  const createPoButtonRef = useRef(null);

  async function loadDashboard(selectedDays = days) {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient.get('/api/v1/dashboard/summary', {
        params: { days: Number(selectedDays) },
      });
      setSummary(res.data);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (canView) loadDashboard(days);
  }, [canView, days]);

  const rows = summary?.inventory_rows || [];
  const alerts = summary?.alerts || [];

  const categories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category_name).filter(Boolean))).sort(),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      const matchCat = !categoryFilter || r.category_name === categoryFilter;
      const matchStatus = !statusFilter || r.health_status === statusFilter;
      const matchSearch =
        !q ||
        `${r.product_name} ${r.sku} ${r.category_name} ${r.location_code}`
          .toLowerCase()
          .includes(q);
      return matchCat && matchStatus && matchSearch;
    });
  }, [rows, searchTerm, categoryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / rowsPerPage));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = filteredRows.slice(
    (safePage - 1) * rowsPerPage,
    safePage * rowsPerPage
  );

  if (!canView) return null;

  const closePurchaseOrder = () => {
    setIsPurchaseOrderOpen(false);
    window.requestAnimationFrame(() => createPoButtonRef.current?.focus());
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await apiClient.get('/api/v1/dashboard/export', {
        params: { days: Number(days) },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Hayleys_Dashboard_Overview_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to export dashboard report.');
    } finally {
      setExporting(false);
    }
  };

  const fmtNum = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US'));
  const fmtMoney = (v) =>
    `Rs. ${Number(v || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const topLowStockAlert = alerts.find((a) => a.severity === 'OUT_OF_STOCK') || alerts[0];

  return (
    <div className="dashboard-page">
      <div className="dashboard-top">
        <div className="dashboard-title">
          <h1>Inventory &amp; Fulfillment Overview</h1>
          <p>
            Real-time stock levels, replenishment tracking, and distributor returns across Hayleys
            Advantis distribution hubs.
          </p>
        </div>

        <div className="dashboard-toolbar" aria-label="Dashboard actions">
          <div className="toolbar-range-group">
            <button
              className="toolbar-button toolbar-button-muted"
              type="button"
              disabled={exporting || loading}
              onClick={handleExportCsv}
              style={{ cursor: 'pointer' }}
            >
              <Icon name="download" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
            <label className="date-range-control">
              <Icon name="calendar" />
              <span className="sr-only">Dashboard date range</span>
              <select
                value={days}
                onChange={(e) => setDays(e.target.value)}
                aria-label="Dashboard date range"
              >
                <option value="7">Last 7 Days</option>
                <option value="30">Last 30 Days</option>
                <option value="90">Last 90 Days</option>
              </select>
            </label>
          </div>
          <Can permission="po:create">
            <button
              ref={createPoButtonRef}
              className="toolbar-button"
              type="button"
              onClick={() => setIsPurchaseOrderOpen(true)}
              style={{ cursor: 'pointer' }}
            >
              <Icon name="plus" />
              Create PO
            </button>
          </Can>
          <Can permission="grn:receive">
            <button
              className="toolbar-button toolbar-button-primary"
              type="button"
              onClick={() => navigate('/purchase-orders', { state: { openGrn: true } })}
              style={{ cursor: 'pointer' }}
            >
              <Icon name="plus" />
              Add GRN
            </button>
          </Can>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Live Alerts Panel */}
      <section className="dashboard-card alerts-panel" aria-label="Automated inventory alerts">
        <div className="alerts-list">
          <article className="alert-row alert-row-stock">
            <span className="alert-icon" aria-hidden="true">!</span>
            <div>
              <p className="alert-title">
                Low stock &amp; reorder alert ({summary ? summary.open_reorder_alerts : '—'})
              </p>
              <p className="alert-copy">
                {loading
                  ? 'Checking live warehouse balances...'
                  : topLowStockAlert
                  ? topLowStockAlert.message
                  : 'All active SKUs are currently above their minimum safe reorder points.'}
              </p>
            </div>
          </article>
          <article className="alert-row alert-row-expiry">
            <span className="alert-icon" aria-hidden="true">
              <Icon name="clock" />
            </span>
            <div>
              <p className="alert-title">Inbound replenishment status</p>
              <p className="alert-copy">
                {loading
                  ? 'Checking open purchase orders...'
                  : `${summary?.pending_inbound_pos ?? 0} purchase order(s) awaiting dock receiving (GRN) • Total stock valuation: ${fmtMoney(summary?.total_inventory_valuation)}.`}
              </p>
            </div>
          </article>
        </div>
        <button
          className="alerts-link"
          type="button"
          onClick={() => setIsAlertsModalOpen(true)}
          style={{ cursor: 'pointer' }}
        >
          View Automated Alerts <span>({alerts.length})</span>
          <Icon name="arrow" />
        </button>
      </section>

      {/* 4 Live KPI Cards */}
      <section className="dashboard-metrics" aria-label="Inventory and fulfillment summary">
        <MetricCard
          title="Total active SKUs"
          value={loading ? '—' : fmtNum(summary?.total_active_skus)}
          valueLabel="SKUs"
          icon="box"
          tone="stock"
        >
          <p className="metric-note">
            {summary ? `${summary.in_stock_rate}% in-stock rate across live catalog` : 'Loading...'}
          </p>
          <div className="stock-health-track">
            <span style={{ width: `${summary?.in_stock_rate ?? 0}%` }} />
          </div>
          <div className="stock-health-legend">
            <span>Healthy: {summary?.healthy_skus ?? '—'}</span>
            <span>Low: {summary?.low_stock_skus ?? '—'}</span>
            <span>Out: {summary?.out_of_stock_skus ?? '—'}</span>
          </div>
        </MetricCard>

        <MetricCard
          title="Total retailers serviced"
          value={loading ? '—' : fmtNum(summary?.total_retailers)}
          valueLabel="accounts"
          icon="network"
          tone="retailers"
          badge="Active Network"
        >
          <p className="metric-note">
            {summary
              ? `${summary.fulfilled_orders_period} of ${summary.total_orders_period} orders dispatched (${days}d)`
              : 'Loading...'}
          </p>
          <div className="metric-card-footer">
            <span>Fulfillment rate</span>
            <strong>{summary ? `${summary.fulfillment_rate}%` : '—'}</strong>
          </div>
        </MetricCard>

        <MetricCard
          title="Open reorder alerts"
          value={loading ? '—' : fmtNum(summary?.open_reorder_alerts)}
          valueLabel="SKUs"
          icon="clock"
          tone="expiry"
          badge="Advisory"
        >
          <p className="metric-note">
            At-risk stock value: <strong>{summary ? fmtMoney(summary.at_risk_valuation) : '—'}</strong>
          </p>
          <div className="metric-card-footer">
            <span>Pending inbound POs</span>
            <strong>{summary?.pending_inbound_pos ?? '—'}</strong>
          </div>
        </MetricCard>

        <MetricCard
          title={`Net returned items (${days}d)`}
          value={loading ? '—' : fmtNum(summary?.returned_units_period)}
          valueLabel="units"
          icon="returns"
          tone="returns"
          badge="RMA Outflow"
        >
          <p className="metric-note">
            {summary
              ? `${summary.returns_tickets_period} tickets • ${summary.restocked_returns_period} restocked • ${summary.quarantined_returns_period} quarantined`
              : 'Loading...'}
          </p>
          <div className="metric-card-footer">
            <span>Manage RMA ledger</span>
            <button
              type="button"
              onClick={() => navigate('/returns')}
              style={{
                border: 0,
                background: 'transparent',
                color: '#006241',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Open →
            </button>
          </div>
        </MetricCard>
      </section>

      {/* Live Inventory Table */}
      <section className="dashboard-card inventory-card">
        <div className="inventory-controls">
          <label className="inventory-search">
            <Icon name="search" />
            <span className="sr-only">Search inventory</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by SKU name, code, category, or bin..."
            />
          </label>

          <div className="inventory-filters">
            <label>
              <span className="sr-only">Filter by category</span>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by stock status</span>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Status: All Levels</option>
                <option value="Healthy">Healthy</option>
                <option value="Critical">Critical (Low)</option>
                <option value="Out of Stock">Out of Stock</option>
              </select>
            </label>
            <button
              className="filter-button"
              type="button"
              title="Reset filters"
              onClick={() => {
                setSearchTerm('');
                setCategoryFilter('');
                setStatusFilter('');
                setPage(1);
              }}
              style={{ cursor: 'pointer' }}
            >
              <Icon name="filter" />
            </button>
          </div>
        </div>

        <div className="table-scroll">
          <table className="inventory-table">
            <thead>
              <tr>
                <th scope="col">SKU details</th>
                <th scope="col">Category · location</th>
                <th scope="col">Available qty</th>
                <th scope="col">Health status</th>
                <th scope="col">Returned ({days}d)</th>
                <th scope="col">Re-order point</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" className="dashboard-empty">
                    Loading live inventory analytics from PostgreSQL...
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan="7" className="dashboard-empty">
                    No inventory records match the active filter.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => (
                  <tr key={row.product_id}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#10251d' }}>{row.product_name}</div>
                      <div style={{ fontSize: '10px', color: '#006241', fontFamily: 'monospace' }}>
                        {row.sku}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.category_name}</div>
                      <div style={{ fontSize: '10px', color: '#64748b' }}>
                        {row.location_code} · {row.warehouse_name}
                      </div>
                    </td>
                    <td>
                      <strong style={{ color: '#006241' }}>
                        {fmtNum(row.quantity_on_hand)}
                      </strong>{' '}
                      <span style={{ color: '#64748b' }}>{row.unit_abbreviation}</span>
                    </td>
                    <td>
                      <span
                        className={`metric-badge ${
                          row.health_status === 'Out of Stock'
                            ? 'badge-returns'
                            : row.health_status === 'Critical'
                            ? 'badge-expiry'
                            : ''
                        }`}
                      >
                        {row.health_status}
                      </span>
                    </td>
                    <td>
                      {row.returned_qty_period > 0 ? (
                        <strong style={{ color: '#c92832' }}>-{row.returned_qty_period}</strong>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>0</span>
                      )}
                    </td>
                    <td>{fmtNum(row.reorder_level)}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => navigate('/inventory')}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #ccebd9',
                          background: '#effbf4',
                          color: '#006241',
                          fontWeight: 700,
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        Manage SKU
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="inventory-footer">
          <div className="inventory-totals">
            <span>
              <i className="total-dot total-dot-green" />
              Total available units: <strong>{fmtNum(summary?.total_available_units)}</strong>
            </span>
            <span>
              <i className="total-dot total-dot-teal" />
              Inbound POs pending: <strong>{fmtNum(summary?.pending_inbound_pos)}</strong>
            </span>
            <span>
              <i className="total-dot total-dot-red" />
              Returned units ({days}d): <strong>{fmtNum(summary?.returned_units_period)}</strong>
            </span>
          </div>
          <div className="inventory-pagination" aria-label="Inventory pagination">
            <label>
              Rows per page
              <select
                value={rowsPerPage}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
              >
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
              </select>
            </label>
            <span>
              Showing {paginatedRows.length} of {filteredRows.length} (Page {safePage}/{totalPages})
            </span>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              ‹
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              ›
            </button>
          </div>
        </footer>
      </section>

      {isPurchaseOrderOpen && (
        <CreatePO
          onClose={closePurchaseOrder}
          onPoCreated={() => loadDashboard(days)}
        />
      )}

      {/* Automated Reorder Alerts Modal */}
      {isAlertsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsAlertsModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-[#d9eae1] overflow-hidden max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between bg-[#eef7f2] px-6 py-4 border-b border-[#bce3d0]">
              <div>
                <h2 className="text-lg font-extrabold text-[#10251d]">
                  Automated Reorder &amp; Stock Alerts ({alerts.length})
                </h2>
                <p className="text-xs text-gray-600">
                  SKUs currently at or below their minimum safe threshold
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAlertsModalOpen(false)}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-white"
              >
                ✕
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {alerts.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500">
                  No active reorder alerts. All inventory levels are healthy.
                </p>
              ) : (
                alerts.map((al) => (
                  <div
                    key={al.product_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5"
                  >
                    <div>
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          al.severity === 'OUT_OF_STOCK'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {al.severity === 'OUT_OF_STOCK' ? 'OUT OF STOCK' : 'LOW STOCK'}
                      </span>
                      <p className="mt-1 text-sm font-bold text-[#10251d]">
                        [{al.sku}] {al.product_name}
                      </p>
                      <p className="text-xs text-gray-600">{al.message}</p>
                    </div>
                    <Can permission="po:create">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAlertsModalOpen(false);
                          setIsPurchaseOrderOpen(true);
                        }}
                        className="rounded-lg bg-[#006241] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#004e34]"
                      >
                        + Create PO
                      </button>
                    </Can>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}