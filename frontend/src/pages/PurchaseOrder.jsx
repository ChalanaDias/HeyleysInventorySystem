// frontend/src/pages/PurchaseOrder.jsx
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import apiClient from '../api/apiClient';
import { Can, hasPermission } from '../utils/permissions';
import CreatePO from '../components/forms/CreatePO.jsx';
import GRNForm from '../components/forms/GRNForm.jsx';

const STATUS_TABS = ['ALL', 'PENDING', 'APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'];

function getStatusBadge(status) {
  const s = (status || 'PENDING').toUpperCase();
  if (s === 'RECEIVED') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (s === 'PARTIALLY_RECEIVED') return 'bg-amber-100 text-amber-800 border-amber-200';
  if (s === 'APPROVED') return 'bg-sky-100 text-sky-800 border-sky-200';
  if (s === 'CANCELLED') return 'bg-red-100 text-red-700 border-red-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export default function PurchaseOrder() {
  const { token, user } = useSelector((state) => state.auth);
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'grns'
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [grnRecords, setGrnRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedPoId, setExpandedPoId] = useState(null);

  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Create / Edit PO Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingPo, setEditingPo] = useState(null);

  // Warehouse Receiving (GRN) Modal state
  const [receivingPo, setReceivingPo] = useState(() =>
    location.state?.openGrn ? {} : null
  );

  const canViewPo = hasPermission(user, 'po:view');
  const canViewGrn = hasPermission(user, ['grn:view', 'grn:receive']);

  // Fetch Purchase Orders from backend via apiClient
  async function loadPurchaseOrders(overrideSearch = searchQuery, overrideStatus = statusFilter) {
    if (!canViewPo) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const params = {};
      if (overrideSearch.trim()) params.search = overrideSearch.trim();
      if (overrideStatus !== 'ALL') params.status = overrideStatus;

      const res = await apiClient.get('/api/v1/purchase-orders', { params });
      setPurchaseOrders(res.data || []);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || err.message || 'Failed to load purchase orders.');
    } finally {
      setLoading(false);
    }
  }

  // Fetch Goods Received Notes (GRN) history via apiClient
  async function loadGrns() {
    if (!canViewGrn) return;
    try {
      const res = await apiClient.get('/api/v1/receiving/grns');
      setGrnRecords(res.data || []);
    } catch (err) {
      console.warn('Unable to load GRNs:', err.message);
    }
  }

  useEffect(() => {
    loadPurchaseOrders(searchQuery, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, statusFilter]);

  useEffect(() => {
    if (activeTab === 'grns') {
      loadGrns();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, token]);

  useEffect(() => {
    if (location.state?.openGrn) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  // Hide entire page if user has neither po:view nor grn:view
  if (!canViewPo && !canViewGrn) {
    return null;
  }

  // Handle Search Form Submit
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadPurchaseOrders(searchQuery, statusFilter);
  };

  // Approve or Cancel PO via PATCH /api/v1/purchase-orders/{po_id}/status
  const handleStatusChange = async (po, nextStatus) => {
    setErrorMsg('');
    try {
      const res = await apiClient.patch(`/api/v1/purchase-orders/${po.po_id}/status`, {
        status: nextStatus,
      });
      const data = res.data;
      setPurchaseOrders((prev) => prev.map((item) => (item.po_id === data.po_id ? data : item)));
      setNotice(`Purchase Order ${data.po_number} updated to ${data.status}.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || `Failed to mark PO as ${nextStatus}.`);
    }
  };

  // Summary metrics
  const totalOrdersCount = purchaseOrders.length;
  const pendingCount = purchaseOrders.filter((p) => p.status === 'PENDING').length;
  const partialCount = purchaseOrders.filter((p) => p.status === 'PARTIALLY_RECEIVED').length;
  const totalProcurementValue = purchaseOrders.reduce(
    (sum, p) => sum + (Number(p.total_amount) || 0),
    0
  );

  return (
    <div className="min-h-screen bg-[#f3faf6] px-4 pb-8 pt-24 text-[#10251d] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1320px] space-y-6">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#006241] bg-[#eef7f2] px-2.5 py-1 rounded border border-[#bce3d0]">
              PROCUREMENT &amp; WAREHOUSE INBOUND
            </span>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#10251d]">
              Purchase Orders &amp; Warehouse Receiving (GRN)
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Create multi-item supplier purchase orders, approve replenishments, and record actual
              delivered quantities at the warehouse dock.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Can permission="grn:receive">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setReceivingPo({});
                }}
                className="rounded-xl border border-[#bce3d0] bg-[#eef7f2] px-4 py-2.5 text-sm font-bold text-[#006241] shadow-sm hover:bg-[#d1f0e4]"
              >
                📦 Record GRN
              </button>
            </Can>
            <Can permission="po:create">
              <button
                type="button"
                onClick={() => {
                  setEditingPo(null);
                  setIsCreateOpen(true);
                }}
                className="rounded-xl bg-[#006241] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#004e34]"
              >
                + Create Purchase Order
              </button>
            </Can>
          </div>
        </div>

        {/* Notifications */}
        {notice && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')}>
              ✕
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')}>
              ✕
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#d5eadf] bg-white p-5 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Total Purchase Orders
            </span>
            <p className="mt-2 text-3xl font-extrabold text-[#10251d]">{totalOrdersCount}</p>
            <span className="mt-1 block text-xs text-emerald-700">Active procurement records</span>
          </div>

          <div className="rounded-xl border border-[#d5eadf] bg-white p-5 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Awaiting Approval
            </span>
            <p className="mt-2 text-3xl font-extrabold text-amber-600">{pendingCount}</p>
            <span className="mt-1 block text-xs text-gray-500">Requires manager sign-off</span>
          </div>

          <div className="rounded-xl border border-[#d5eadf] bg-white p-5 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Partially Received
            </span>
            <p className="mt-2 text-3xl font-extrabold text-sky-700">{partialCount}</p>
            <span className="mt-1 block text-xs text-gray-500">Open balance at dock</span>
          </div>

          <div className="rounded-xl border border-[#d5eadf] bg-white p-5 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Total PO Valuation
            </span>
            <p className="mt-2 text-2xl font-extrabold text-[#006241]">
              Rs. {totalProcurementValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
            <span className="mt-1 block text-xs text-gray-500">Across filtered orders</span>
          </div>
        </div>

        {/* Mode Switch Tabs */}
        <div className="flex gap-2 rounded-2xl border border-[#d5eadf] bg-white p-2 shadow-sm">
          {canViewPo && (
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`flex-1 rounded-xl py-3 text-sm font-bold transition ${
                activeTab === 'orders'
                  ? 'bg-[#005b3d] text-white'
                  : 'text-[#345d50] hover:bg-emerald-50'
              }`}
            >
              ▧ Purchase Orders ({purchaseOrders.length})
            </button>
          )}
          {canViewGrn && (
            <button
              type="button"
              onClick={() => setActiveTab('grns')}
              className={`flex-1 rounded-xl py-3 text-sm font-bold transition ${
                activeTab === 'grns'
                  ? 'bg-[#005b3d] text-white'
                  : 'text-[#345d50] hover:bg-emerald-50'
              }`}
            >
              📦 Goods Received Notes / GRN Audit ({grnRecords.length})
            </button>
          )}
        </div>

        {activeTab === 'orders' ? (
          <>
            {/* Search & Status Filter Bar */}
            <div className="rounded-xl border border-[#d5eadf] bg-white p-4 shadow-sm space-y-3">
              <form onSubmit={handleSearchSubmit} className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by PO number (e.g. PO-2026...), supplier name, SKU, or product..."
                  className="flex-1 rounded-lg border border-gray-300 bg-[#f8faf9] px-4 py-2 text-sm outline-none focus:border-[#006241]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#006241] px-5 py-2 text-sm font-bold text-white hover:bg-[#004e34]"
                >
                  Search POs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                    loadPurchaseOrders('', 'ALL');
                  }}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Reset
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase text-gray-400 mr-1">Status:</span>
                {STATUS_TABS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                      statusFilter === st
                        ? 'bg-[#006241] text-white'
                        : 'bg-[#eef7f2] text-[#0d5236] hover:bg-[#d1f0e4]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Purchase Orders Table */}
            <div className="overflow-x-auto rounded-xl border border-[#d5eadf] bg-white shadow-sm">
              <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-[#eef7f2] text-[11px] font-bold uppercase tracking-wider text-[#0d5236]">
                    <th className="px-4 py-3.5">PO Number</th>
                    <th className="px-4 py-3.5">Supplier</th>
                    <th className="px-4 py-3.5">Items &amp; Quantities</th>
                    <th className="px-4 py-3.5 text-right">Total Amount</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-gray-500">
                        Loading purchase orders from PostgreSQL...
                      </td>
                    </tr>
                  ) : purchaseOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-gray-500">
                        No purchase orders found. Click &ldquo;+ Create Purchase Order&rdquo; to
                        create one.
                      </td>
                    </tr>
                  ) : (
                    purchaseOrders.map((po) => {
                      const totalOrdered = (po.items || []).reduce((s, i) => s + i.ordered_qty, 0);
                      const totalReceived = (po.items || []).reduce(
                        (s, i) => s + (i.actual_received_qty || 0),
                        0
                      );
                      const isExpanded = expandedPoId === po.po_id;

                      return (
                        <React.Fragment key={po.po_id}>
                          <tr className="hover:bg-gray-50 align-middle">
                            <td className="px-4 py-4">
                              <div className="font-mono font-bold text-[#006241]">
                                {po.po_number}
                              </div>
                              <div className="text-xs text-gray-400">
                                Date: {po.order_date ? String(po.order_date).slice(0, 10) : 'Today'}
                              </div>
                            </td>

                            <td className="px-4 py-4">
                              <div className="font-bold text-[#10251d]">
                                {po.supplier_name || `Supplier #${po.supplier_id}`}
                              </div>
                              <div className="text-xs text-gray-500">
                                {po.warehouse_name || 'Central Distribution Hub A'}
                              </div>
                            </td>

                            <td className="px-4 py-4">
                              <div className="font-semibold text-[#10251d]">
                                {(po.items || []).length} Product(s) • {totalReceived} /{' '}
                                {totalOrdered} Units Received
                              </div>
                              <button
                                type="button"
                                onClick={() => setExpandedPoId(isExpanded ? null : po.po_id)}
                                className="mt-1 text-xs font-bold text-[#006241] hover:underline"
                              >
                                {isExpanded ? '▲ Hide Line Items' : '▼ View Line Items'}
                              </button>
                            </td>

                            <td className="px-4 py-4 text-right font-extrabold text-[#10251d]">
                              Rs.{' '}
                              {Number(po.total_amount || 0).toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                              })}
                            </td>

                            <td className="px-4 py-4">
                              <span
                                className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${getStatusBadge(
                                  po.status
                                )}`}
                              >
                                {po.status}
                              </span>
                            </td>

                            <td className="px-4 py-4 text-right">
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {po.status === 'PENDING' && (
                                  <Can permission="po:approve">
                                    <button
                                      type="button"
                                      onClick={() => handleStatusChange(po, 'APPROVED')}
                                      className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                                    >
                                      ✓ Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStatusChange(po, 'CANCELLED')}
                                      className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                                    >
                                      Cancel
                                    </button>
                                  </Can>
                                )}

                                {(po.status === 'PENDING' || po.status === 'DRAFT') && (
                                  <Can permission="po:create">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingPo(po);
                                        setIsCreateOpen(true);
                                      }}
                                      className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50"
                                    >
                                      ✎ Edit
                                    </button>
                                  </Can>
                                )}

                                {po.status !== 'RECEIVED' && (po.items || []).some(
    (item) => Number(item.remaining_qty) > 0
  )  && (
                                  <Can permission="grn:receive">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setErrorMsg('');
                                        setReceivingPo(po);
                                      }}
                                      className="rounded-lg bg-[#006241] px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#004e34]"
                                    >
                                      📦 Record Receiving
                                    </button>
                                  </Can>
                                )}
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-[#f8fcfa]">
                              <td colSpan={6} className="px-6 py-4">
                                <div className="rounded-lg border border-[#d5eadf] bg-white p-3">
                                  <p className="mb-2 text-xs font-bold uppercase text-[#0d5236]">
                                    Line Item Breakdown — Ordered vs Actual Received Quantities
                                  </p>
                                  <table className="w-full text-left text-xs">
                                    <thead>
                                      <tr className="border-b bg-[#eef7f2] text-[#0d5236]">
                                        <th className="px-3 py-2">SKU / Product</th>
                                        <th className="px-3 py-2 text-right">Ordered Qty</th>
                                        <th className="px-3 py-2 text-right">
                                          Actual Received Qty
                                        </th>
                                        <th className="px-3 py-2 text-right">Remaining Qty</th>
                                        <th className="px-3 py-2 text-right">Unit Cost (Rs.)</th>
                                        <th className="px-3 py-2 text-right">Line Total (Rs.)</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                      {(po.items || []).map((item) => (
                                        <tr key={item.po_item_id}>
                                          <td className="px-3 py-2 font-bold">
                                            {item.sku_code ? `[${item.sku_code}] ` : ''}
                                            {item.product_name || `Product #${item.product_id}`}
                                          </td>
                                          <td className="px-3 py-2 text-right font-semibold">
                                            {item.ordered_qty}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold text-emerald-700">
                                            {item.actual_received_qty}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold text-amber-700">
                                            {item.remaining_qty}
                                          </td>
                                          <td className="px-3 py-2 text-right">
                                            {Number(item.unit_cost).toLocaleString('en-US', {
                                              minimumFractionDigits: 2,
                                            })}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold">
                                            {Number(item.line_total).toLocaleString('en-US', {
                                              minimumFractionDigits: 2,
                                            })}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {po.notes && (
                                    <p className="mt-2 text-xs text-gray-500">
                                      <b>Notes:</b> {po.notes}
                                    </p>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          /* GRN History Audit View */
          <div className="space-y-4">
            {grnRecords.length === 0 ? (
              <div className="rounded-xl border border-[#d5eadf] bg-white p-10 text-center text-sm text-gray-500">
                No Goods Received Notes (GRN) recorded yet.
              </div>
            ) : (
              grnRecords.map((grn) => (
                <div
                  key={grn.grn_id}
                  className="rounded-xl border border-[#d5eadf] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div>
                      <span className="font-mono text-sm font-extrabold text-[#006241]">
                        {grn.grn_number}
                      </span>
                      <span className="mx-2 text-gray-300">|</span>
                      <span className="text-sm font-bold text-[#10251d]">PO: {grn.po_number}</span>
                    </div>
                    <div className="text-xs text-gray-600">
                      Recorded by: <b className="text-[#006241]">{grn.received_by_name}</b> (
                      {grn.received_by_role}) • Date:{' '}
                      {grn.received_date ? String(grn.received_date).slice(0, 10) : 'Today'}
                    </div>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-[#eef7f2] text-[#0d5236]">
                          <th className="px-3 py-2">Product</th>
                          <th className="px-3 py-2 text-right">Ordered Qty</th>
                          <th className="px-3 py-2 text-right">Actual Delivered</th>
                          <th className="px-3 py-2 text-right">Accepted</th>
                          <th className="px-3 py-2 text-right">Rejected</th>
                          <th className="px-3 py-2 text-right">Remaining Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {(grn.items || []).map((gi) => (
                          <tr key={gi.grn_item_id}>
                            <td className="px-3 py-2 font-bold">
                              {gi.product_name || `Product #${gi.product_id}`}
                            </td>
                            <td className="px-3 py-2 text-right">{gi.ordered_qty}</td>
                            <td className="px-3 py-2 text-right font-bold text-emerald-700">
                              {gi.actual_received_qty}
                            </td>
                            <td className="px-3 py-2 text-right">{gi.accepted_qty}</td>
                            <td className="px-3 py-2 text-right text-red-600">{gi.rejected_qty}</td>
                            <td className="px-3 py-2 text-right font-semibold">
                              {gi.remaining_qty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {grn.notes && (
                    <p className="mt-2 text-xs text-gray-500">
                      <b>Delivery Remarks:</b> {grn.notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Purchase Order Modal */}
      {isCreateOpen && (
        <CreatePO
          initialPo={editingPo}
          onClose={() => {
            setIsCreateOpen(false);
            setEditingPo(null);
          }}
          onPoCreated={(savedPo) => {
            setNotice(
              editingPo
                ? `Purchase Order ${savedPo.po_number} updated successfully.`
                : `Purchase Order ${savedPo.po_number} created successfully.`
            );
            loadPurchaseOrders();
          }}
        />
      )}

      {/* Warehouse Receiving (GRN) Modal */}
      {receivingPo && (
        <GRNForm
          purchaseOrders={purchaseOrders}
          initialPo={receivingPo}
          onClose={() => setReceivingPo(null)}
          onRecorded={(message) => {
            setNotice(message);
            loadPurchaseOrders();
            loadGrns();
          }}
        />
      )}
    </div>
  );
}