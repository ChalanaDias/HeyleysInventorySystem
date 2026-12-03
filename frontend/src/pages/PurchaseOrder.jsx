// frontend/src/pages/PurchaseOrder.jsx
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Can, hasPermission } from '../utils/permissions';
import CreatePO from '../components/forms/CreatePO.jsx';

// Normalize VITE_API_BASE_URL so it always points to "<host>/api" without duplicate "/api"
const rawApiUrl = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8000';
const API_BASE = `${rawApiUrl.replace(/\/+$/, '').replace(/\/api$/, '')}/api`;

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
  const [receivingPo, setReceivingPo] = useState(null);
  const [receiveLines, setReceiveLines] = useState([]);
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receivingSubmitting, setReceivingSubmitting] = useState(false);

  const canViewPo = hasPermission(user, 'po:view');
  const canViewGrn = hasPermission(user, ['grn:view', 'grn:receive']);

  const authHeaders = React.useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  // Fetch Purchase Orders from backend
  async function loadPurchaseOrders() {
    if (!canViewPo) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (statusFilter !== 'ALL') params.append('status', statusFilter);

      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`${API_BASE}/v1/purchase-orders${queryString}`, {
        headers: authHeaders,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Failed to load purchase orders.');
      }

      const data = await res.json();
      setPurchaseOrders(data);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Fetch Goods Received Notes (GRN) history
  async function loadGrns() {
    if (!canViewGrn) return;
    try {
      const res = await fetch(`${API_BASE}/v1/receiving/grns`, {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = await res.json();
        setGrnRecords(data);
      }
    } catch (err) {
      console.warn('Unable to load GRNs:', err.message);
    }
  }

  useEffect(() => {
    loadPurchaseOrders();
  }, [token, statusFilter]);

  useEffect(() => {
    if (activeTab === 'grns') {
      loadGrns();
    }
  }, [activeTab, token]);

  // Hide entire page if user has neither po:view nor grn:view
  if (!canViewPo && !canViewGrn) {
    return null;
  }

  // Handle Search Form Submit
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadPurchaseOrders();
  };

  // Approve or Cancel PO via PATCH /api/v1/purchase-orders/{po_id}/status
  const handleStatusChange = async (po, nextStatus) => {
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE}/v1/purchase-orders/${po.po_id}/status`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed to mark PO as ${nextStatus}.`);

      setPurchaseOrders((prev) => prev.map((item) => (item.po_id === data.po_id ? data : item)));
      setNotice(`Purchase Order ${data.po_number} updated to ${data.status}.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // Open Warehouse Manager Receiving Modal for a specific PO
  const openReceivingModal = (po) => {
    setErrorMsg('');
    setReceivingPo(po);
    setReceiveNotes('');
    setReceiveLines(
      (po.items || []).map((item) => ({
        po_item_id: item.po_item_id,
        product_id: item.product_id,
        product_name: item.product_name || `Product #${item.product_id}`,
        sku_code: item.sku_code || '',
        ordered_qty: item.ordered_qty,
        already_received_qty: item.actual_received_qty || 0,
        remaining_qty: item.remaining_qty,
        actual_received_qty: item.remaining_qty, // Default to remaining balance
        rejected_qty: 0,
        batch_number: '',
        remarks: '',
      }))
    );
  };

  // Submit Warehouse Receiving (GRN) to POST /api/v1/receiving/purchase-orders/{po_id}/receive
  const handleRecordReceiving = async (e) => {
    e.preventDefault();
    if (!receivingPo) return;
    setErrorMsg('');

    // Filter only items where delivered quantity > 0
    const deliveredItems = receiveLines.filter((line) => Number(line.actual_received_qty) > 0);
    if (deliveredItems.length === 0) {
      setErrorMsg('Please enter an actual received quantity greater than 0 for at least one item.');
      return;
    }

    setReceivingSubmitting(true);
    try {
      const payload = {
        warehouse_id: receivingPo.warehouse_id || 1,
        notes: receiveNotes.trim() || null,
        items: deliveredItems.map((line) => ({
          po_item_id: line.po_item_id,
          product_id: line.product_id,
          actual_received_qty: Number(line.actual_received_qty),
          rejected_qty: Number(line.rejected_qty) || 0,
          batch_number: line.batch_number.trim() || null,
          remarks: line.remarks.trim() || null,
        })),
      };

      const res = await fetch(
        `${API_BASE}/v1/receiving/purchase-orders/${receivingPo.po_id}/receive`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to record warehouse receiving.');
      }

      setNotice(
        `GRN ${data.grn_number} recorded by ${data.received_by_name}! PO ${data.po_number} is now ${data.po_status}.`
      );
      setReceivingPo(null);
      loadPurchaseOrders();
      loadGrns();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setReceivingSubmitting(false);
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
              Create multi-item supplier purchase orders, approve replenishments, and record actual delivered quantities at the warehouse dock.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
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
            <button onClick={() => setNotice('')}>✕</button>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg('')}>✕</button>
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

        {/* Mode Switch Tabs (Purchase Orders vs GRN Receiving Log) */}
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
                        No purchase orders found. Click &ldquo;+ Create Purchase Order&rdquo; to create one.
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
                              <div className="font-mono font-bold text-[#006241]">{po.po_number}</div>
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
                                {(po.items || []).length} Product(s) • {totalReceived} / {totalOrdered} Units Received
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
                              Rs. {Number(po.total_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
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
                                {/* Approve & Cancel buttons for PENDING orders */}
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

                                {/* Edit button for PENDING / DRAFT orders */}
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

                                {/* Warehouse Manager Receiving (GRN) Button */}
                                {po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                                  <Can permission="grn:receive">
                                    <button
                                      type="button"
                                      onClick={() => openReceivingModal(po)}
                                      className="rounded-lg bg-[#006241] px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#004e34]"
                                    >
                                      📦 Record Receiving
                                    </button>
                                  </Can>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Line Items Sub-Table */}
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
                                        <th className="px-3 py-2 text-right">Actual Received Qty</th>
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
                                            {Number(item.unit_cost).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold">
                                            {Number(item.line_total).toLocaleString('en-US', { minimumFractionDigits: 2 })}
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
                            <td className="px-3 py-2 text-right font-semibold">{gi.remaining_qty}</td>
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

      {/* Warehouse Manager Receiving (GRN) Modal */}
      {receivingPo && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#001d13]/60 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setReceivingPo(null);
          }}
        >
          <div className="w-full max-w-4xl rounded-2xl border border-[#d5eadf] bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#bce3d0] bg-[#eef7f2] px-6 py-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#006241]">
                  WAREHOUSE RECEIVING OPERATION (GRN)
                </span>
                <h2 className="text-xl font-extrabold text-[#10251d]">
                  Record Delivered Quantities — {receivingPo.po_number}
                </h2>
                <p className="text-xs text-gray-600">
                  Supplier: <b>{receivingPo.supplier_name}</b> • Recording Officer:{' '}
                  <b>{user?.fullName}</b> ({user?.role})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordReceiving} className="p-6 overflow-y-auto space-y-5">
              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#eef7f2] text-[#0d5236] font-bold uppercase">
                      <th className="px-3 py-3">Product</th>
                      <th className="px-3 py-3 text-right">Ordered</th>
                      <th className="px-3 py-3 text-right">Prev. Received</th>
                      <th className="px-3 py-3 text-right">Remaining</th>
                      <th className="px-3 py-3 w-32">Actual Delivered *</th>
                      <th className="px-3 py-3 w-28">Rejected / Damaged</th>
                      <th className="px-3 py-3 w-36">Batch / Lot #</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {receiveLines.map((line, idx) => (
                      <tr key={line.po_item_id}>
                        <td className="px-3 py-3 font-bold text-[#10251d]">
                          {line.sku_code ? `[${line.sku_code}] ` : ''}
                          {line.product_name}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold">{line.ordered_qty}</td>
                        <td className="px-3 py-3 text-right text-gray-500">
                          {line.already_received_qty}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-amber-700">
                          {line.remaining_qty}
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="number"
                            min={0}
                            max={line.remaining_qty}
                            disabled={line.remaining_qty === 0}
                            className="w-full rounded-lg border border-emerald-300 bg-[#f7fcfa] px-2.5 py-1.5 text-sm font-bold text-[#006241] outline-none"
                            value={line.actual_received_qty}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setReceiveLines((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, actual_received_qty: val } : r
                                )
                              );
                            }}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="number"
                            min={0}
                            max={line.actual_received_qty}
                            disabled={line.remaining_qty === 0}
                            className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm outline-none"
                            value={line.rejected_qty}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setReceiveLines((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, rejected_qty: val } : r))
                              );
                            }}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="text"
                            placeholder="LOT-2026-01"
                            disabled={line.remaining_qty === 0}
                            className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                            value={line.batch_number}
                            onChange={(e) => {
                              const val = e.target.value;
                              setReceiveLines((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, batch_number: val } : r))
                              );
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#0d5236] mb-1">
                  Delivery Note / Lorry Number / Inspection Remarks
                </label>
                <input
                  type="text"
                  placeholder="e.g., Lorry WP-LB-4421, seal verified by Warehouse Manager"
                  className="w-full rounded-lg border border-gray-300 bg-[#f8faf9] px-3 py-2 text-sm outline-none focus:border-[#006241]"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  onClick={() => setReceivingPo(null)}
                  className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={receivingSubmitting}
                  className="rounded-xl bg-[#006241] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#004e34] disabled:opacity-50"
                >
                  {receivingSubmitting ? 'Recording GRN...' : 'Confirm & Record Goods Received'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}