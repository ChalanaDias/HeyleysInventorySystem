import { useEffect, useState } from 'react';
import apiClient from '../../api/apiClient';

function getReceiveLines(po) {
  return (po?.items || [])
    .filter((item) => Number(item.remaining_qty) > 0)
    .map((item) => ({
      po_item_id: item.po_item_id,
      product_id: item.product_id,
      product_name: item.product_name || `Product #${item.product_id}`,
      sku_code: item.sku_code || '',
      ordered_qty: Number(item.ordered_qty) || 0,
      remaining_qty: Number(item.remaining_qty) || 0,
      actual_received_qty: Number(item.remaining_qty) || 0,
      rejected_qty: 0,
      batch_number: '',
      remarks: '',
    }));
}

function formatCurrency(value) {
  return `Rs. ${Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function GRNForm({
  purchaseOrders: initialPurchaseOrders = [],
  initialPo = null,
  onClose,
  onRecorded,
}) {
  const [purchaseOrders, setPurchaseOrders] = useState(initialPurchaseOrders);
  const [selectedPoId, setSelectedPoId] = useState(initialPo?.po_id ? String(initialPo.po_id) : '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [receivingBay, setReceivingBay] = useState('');
  const [carrierNumber, setCarrierNumber] = useState('');
  const [inspectorNotes, setInspectorNotes] = useState('');
  const [receiveLines, setReceiveLines] = useState(() => getReceiveLines(initialPo));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Load purchase orders directly from the backend when the GRN form opens.
  useEffect(() => {
    let isMounted = true;

    const fetchPurchaseOrders = async () => {
      try {
        const response = await apiClient.get('/api/v1/purchase-orders');

        const orders = Array.isArray(response.data)
          ? response.data
          : response.data?.items || response.data?.data || [];

        if (isMounted) {
          setPurchaseOrders(orders);

          if (initialPo?.po_id) {
            const matched = orders.find(
              (order) => String(order.po_id) === String(initialPo.po_id)
            );
            setSelectedPoId(String(initialPo.po_id));
            setReceiveLines(getReceiveLines(matched || initialPo));
          }
        }
      } catch (error) {
        console.error('Failed to load purchase orders:', error);
        if (isMounted) {
          setErrorMsg(
            error.response?.data?.detail ||
              'Failed to load purchase orders. Please try again.'
          );
        }
      }
    };

    fetchPurchaseOrders();

    return () => {
      isMounted = false;
    };
  }, [initialPo]);

  const eligibleOrders = purchaseOrders.filter(
    (po) =>
      po.status !== 'CANCELLED' &&
      (po.items || []).some((item) => Number(item.remaining_qty) > 0)
  );

  const selectedPo =
    eligibleOrders.find((po) => String(po.po_id) === String(selectedPoId)) ||
    (initialPo?.po_id && String(initialPo.po_id) === String(selectedPoId) ? initialPo : null);

  const selectPurchaseOrder = (poId) => {
    setSelectedPoId(poId);

    const po = purchaseOrders.find(
      (item) => String(item.po_id) === String(poId)
    );

    setReceiveLines(getReceiveLines(po));
    setErrorMsg('');
  };

  const updateLine = (index, field, value) => {
    setReceiveLines((prev) =>
      prev.map((line, lineIndex) => {
        if (lineIndex !== index) return line;
        if (field === 'actual_received_qty') {
          const actualReceived = Number(value);
          return {
            ...line,
            actual_received_qty: actualReceived,
            rejected_qty: Math.min(Number(line.rejected_qty) || 0, actualReceived),
          };
        }
        return { ...line, [field]: value };
      })
    );
  };

  const receivedTotal = receiveLines.reduce(
    (total, line) => total + (Number(line.actual_received_qty) || 0),
    0
  );
  const remainingTotal = receiveLines.reduce(
    (total, line) => total + (Number(line.remaining_qty) || 0),
    0
  );
  const receivedValue = receiveLines.reduce((total, line) => {
    const item = selectedPo?.items?.find((poItem) => poItem.po_item_id === line.po_item_id);
    return total + (Number(line.actual_received_qty) || 0) * (Number(item?.unit_cost) || 0);
  }, 0);
  const remainingValue = receiveLines.reduce((total, line) => {
    const item = selectedPo?.items?.find((poItem) => poItem.po_item_id === line.po_item_id);
    return total + (Number(line.remaining_qty) || 0) * (Number(item?.unit_cost) || 0);
  }, 0);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (!selectedPo) {
      setErrorMsg('Please select a Purchase Order to receive before confirming GRN intake.');
      return;
    }

    if (!invoiceNumber.trim() || !receivingBay.trim()) {
      setErrorMsg('Please enter both Supplier Invoice / Delivery Note and Receiving Bay / Staging Dock.');
      return;
    }

    const deliveredItems = receiveLines.filter(
      (line) => Number(line.actual_received_qty) > 0
    );
    if (deliveredItems.length === 0) {
      setErrorMsg('Enter a received quantity greater than 0 for at least one item.');
      return;
    }

    if (
      deliveredItems.some(
        (line) =>
          Number(line.actual_received_qty) > line.remaining_qty ||
          Number(line.rejected_qty) > Number(line.actual_received_qty) ||
          Number(line.rejected_qty) < 0
      )
    ) {
      setErrorMsg(
        'Received quantities cannot exceed the remaining PO quantities, and rejected quantities must be between 0 and received quantities.'
      );
      return;
    }

    const notes = [
      invoiceNumber.trim() && `Supplier Invoice / Delivery Note: ${invoiceNumber.trim()}`,
      receivingBay.trim() && `Receiving Bay: ${receivingBay.trim()}`,
      carrierNumber.trim() && `Carrier / Van: ${carrierNumber.trim()}`,
      inspectorNotes.trim() && `Inspector Notes: ${inspectorNotes.trim()}`,
    ]
      .filter(Boolean)
      .join(' | ');

    setSubmitting(true);
    try {
      const payload = {
        warehouse_id: selectedPo.warehouse_id || 1,
        notes: notes || null,
        items: deliveredItems.map((line) => {
          const actualQty = Number(line.actual_received_qty);
          const rejectedQty = Number(line.rejected_qty) || 0;
          const defaultRemark =
            rejectedQty > 0
              ? `Condition: ${rejectedQty >= actualQty ? 'Rejected' : 'Partially rejected'}`
              : 'Condition: Accepted';

          return {
            po_item_id: line.po_item_id,
            product_id: line.product_id,
            actual_received_qty: actualQty,
            rejected_qty: rejectedQty,
            batch_number: line.batch_number.trim() || null,
            remarks: line.remarks?.trim() || defaultRemark,
          };
        }),
      };

      const response = await apiClient.post(
        `/api/v1/receiving/purchase-orders/${selectedPo.po_id}/receive`,
        payload
      );

      const data = response.data;
      onRecorded?.(
        `GRN ${data.grn_number} recorded by ${data.received_by_name}! PO ${data.po_number} is now ${data.po_status}.`
      );
      onClose?.();
    } catch (error) {
      console.error('GRN submission failed:', error);
      setErrorMsg(
        error.response?.data?.detail || error.message || 'Failed to record warehouse receiving.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#001d13]/60 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose?.();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="grn-form-title"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#d5eadf] bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[#e2eee8] px-5 py-4 sm:px-6">
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#006241] text-white">
              ▤
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#006241]">
                Warehouse receiving
              </p>
              <h2 id="grn-form-title" className="text-lg font-extrabold text-[#10251d] sm:text-xl">
                Inbound Goods Received Note (GRN) Intake
              </h2>
              <p className="text-xs text-gray-500">
                Log physical warehouse intake against an approved purchase order.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close GRN intake modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#d5eadf] text-base font-bold text-gray-500 transition hover:bg-gray-100 hover:text-[#10251d] disabled:opacity-50"
          >
            ✕
          </button>
        </header>

        <form
          id="grn-form"
          noValidate
          onSubmit={handleSubmit}
          className="space-y-4 overflow-y-auto p-4 sm:p-6"
        >
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <section className="rounded-xl border border-[#cce9d9] bg-[#f1fbf5] p-4">
            <label htmlFor="grn-po" className="mb-2 block text-xs font-bold text-[#0d5236]">
              Select Purchase Order (PO) to Receive *
            </label>
            <select
              id="grn-po"
              value={selectedPoId}
              onChange={(event) => selectPurchaseOrder(event.target.value)}
              className="w-full rounded-lg border border-[#bce3d0] bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-[#006241]"
            >
              <option value="">Choose a purchase order</option>
              {eligibleOrders.map((po) => (
                <option key={po.po_id} value={po.po_id}>
                  {po.po_number} · {po.supplier_name} (
                  {Number(po.total_amount || 0).toLocaleString('en-US')} Rs.)
                </option>
              ))}
              {initialPo?.po_id && !eligibleOrders.some((po) => po.po_id === initialPo.po_id) && (
                <option value={initialPo.po_id}>
                  {initialPo.po_number} · {initialPo.supplier_name}
                </option>
              )}
            </select>

            {selectedPo ? (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-[#d5eadf] bg-white p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-500">Purchase Order</p>
                  <p className="mt-1 font-mono text-sm font-bold">{selectedPo.po_number}</p>
                </div>
                <div className="rounded-lg border border-[#d5eadf] bg-white p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-500">Supplier / Vendor</p>
                  <p className="mt-1 truncate text-sm font-bold">
                    {selectedPo.supplier_name || 'Supplier'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#d5eadf] bg-white p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-500">PO Committed Value</p>
                  <p className="mt-1 font-mono text-sm font-bold">
                    {formatCurrency(selectedPo.total_amount)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-gray-500">
                {eligibleOrders.length
                  ? 'Select an order to view its items.'
                  : 'No open purchase orders are available to receive.'}
              </p>
            )}
          </section>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-semibold text-[#345d50]">
              Supplier Invoice / Delivery Note *
              <input
                type="text"
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
                placeholder="e.g. INV-PG-74796"
                className="mt-1.5 w-full rounded-lg border border-[#cce9d9] bg-[#f6fcf8] px-3 py-2.5 text-sm text-[#10251d] outline-none focus:border-[#006241]"
              />
            </label>
            <label className="text-xs font-semibold text-[#345d50]">
              Receiving Bay / Staging Dock *
              <input
                type="text"
                value={receivingBay}
                onChange={(event) => setReceivingBay(event.target.value)}
                placeholder="e.g. Central Hub A (Bay 02)"
                className="mt-1.5 w-full rounded-lg border border-[#cce9d9] bg-[#f6fcf8] px-3 py-2.5 text-sm text-[#10251d] outline-none focus:border-[#006241]"
              />
            </label>
            <label className="text-xs font-semibold text-[#345d50]">
              Carrier Vehicle / Van Reg #
              <input
                type="text"
                value={carrierNumber}
                onChange={(event) => setCarrierNumber(event.target.value)}
                placeholder="e.g. WP-CAD-8819"
                className="mt-1.5 w-full rounded-lg border border-[#cce9d9] bg-[#f6fcf8] px-3 py-2.5 text-sm text-[#10251d] outline-none focus:border-[#006241]"
              />
            </label>
          </div>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#10251d]">
                PO Items &amp; Quantity Received Verification
              </h3>
              <span className="text-xs text-gray-500">Compare PO ordered vs actual received</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[#d5eadf]">
              <table className="w-full min-w-[790px] text-left text-xs">
                <thead className="bg-[#eefaf3] text-[10px] font-bold uppercase text-[#0d5236]">
                  <tr>
                    <th className="px-3 py-3">Item SKU &amp; Name</th>
                    <th className="px-3 py-3 text-center">PO Ordered Qty</th>
                    <th className="px-3 py-3 text-center">GRN Received Qty</th>
                    <th className="px-3 py-3 text-center">Variance</th>
                    <th className="px-3 py-3">Batch / Lot #</th>
                    <th className="px-3 py-3">Condition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7f1eb]">
                  {receiveLines.map((line, index) => {
                    const variance = Number(line.actual_received_qty) - line.remaining_qty;
                    return (
                      <tr key={line.po_item_id}>
                        <td className="px-3 py-3">
                          <p className="font-bold text-[#10251d]">{line.product_name}</p>
                          {line.sku_code && (
                            <p className="mt-0.5 font-mono text-[10px] text-gray-500">
                              {line.sku_code}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="inline-block rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 font-mono font-bold text-[#006241]">
                            {line.ordered_qty.toLocaleString()} units
                          </span>
                          <span className="mt-1 block text-[10px] text-gray-500">
                            {line.remaining_qty.toLocaleString()} remaining
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <input
                            aria-label={`Received quantity for ${line.product_name}`}
                            type="number"
                            min="0"
                            max={line.remaining_qty}
                            step="1"
                            value={line.actual_received_qty}
                            onChange={(event) =>
                              updateLine(index, 'actual_received_qty', event.target.value)
                            }
                            className="w-24 rounded-lg border border-[#cce9d9] px-2 py-2 text-center font-mono text-sm outline-none focus:border-[#006241]"
                          />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`rounded-full px-2.5 py-1 font-semibold ${
                              variance === 0
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {variance === 0
                              ? '✓ Match (0)'
                              : `${variance > 0 ? '+' : ''}${variance}`}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="text"
                            aria-label={`Batch or lot number for ${line.product_name}`}
                            value={line.batch_number}
                            onChange={(event) =>
                              updateLine(index, 'batch_number', event.target.value)
                            }
                            placeholder="LOT-GRN-6812"
                            className="w-32 rounded-lg border border-[#cce9d9] px-2 py-2 font-mono text-xs outline-none focus:border-[#006241]"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <select
                            aria-label={`Condition for ${line.product_name}`}
                            value={
                              line.rejected_qty === 0
                                ? 'accepted'
                                : line.rejected_qty >= line.actual_received_qty
                                  ? 'rejected'
                                  : 'partial'
                            }
                            onChange={(event) => {
                              const rejectedQty =
                                event.target.value === 'accepted'
                                  ? 0
                                  : event.target.value === 'rejected'
                                    ? Number(line.actual_received_qty)
                                    : Math.min(1, Number(line.actual_received_qty));
                              updateLine(index, 'rejected_qty', rejectedQty);
                            }}
                            className="w-32 rounded-lg border border-[#cce9d9] bg-white px-2 py-2 text-xs outline-none focus:border-[#006241]"
                          >
                            <option value="accepted">Accepted</option>
                            <option value="partial">Partially rejected</option>
                            <option value="rejected">Rejected</option>
                          </select>
                          <span className="mt-1 block text-[10px] text-gray-500">
                            {line.rejected_qty} rejected
                          </span>
                          {line.rejected_qty > 0 &&
                            line.rejected_qty < line.actual_received_qty && (
                              <input
                                aria-label={`Rejected quantity for ${line.product_name}`}
                                type="number"
                                min="1"
                                max={line.actual_received_qty}
                                step="1"
                                value={line.rejected_qty}
                                onChange={(event) =>
                                  updateLine(index, 'rejected_qty', Number(event.target.value))
                                }
                                className="mt-1 w-32 rounded-lg border border-[#cce9d9] px-2 py-1 text-center text-xs outline-none focus:border-[#006241]"
                              />
                            )}
                        </td>
                      </tr>
                    );
                  })}
                  {selectedPo && receiveLines.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-500">
                        This purchase order has no remaining quantities to receive.
                      </td>
                    </tr>
                  )}
                  {!selectedPo && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-500">
                        Select a purchase order to load items.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#cce9d9] bg-[#f1fbf5] px-4 py-3">
            <div>
              <p className="text-sm font-bold text-[#10251d]">
                {receivedTotal === remainingTotal
                  ? 'Quantities match remaining PO balance'
                  : 'Quantity variance against remaining PO balance'}
              </p>
              <p className="mt-1 text-xs text-gray-600">
                Remaining: {remainingTotal.toLocaleString()} units · Receiving:{' '}
                {receivedTotal.toLocaleString()} units
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase text-gray-500">Net value variance</p>
              <p className="font-mono text-sm font-extrabold text-[#006241]">
                {formatCurrency(receivedValue - remainingValue)}
              </p>
            </div>
          </div>

          <label className="block text-xs font-semibold text-[#345d50]">
            Receiving Inspector Notes &amp; Observations
            <textarea
              rows={2}
              value={inspectorNotes}
              onChange={(event) => setInspectorNotes(event.target.value)}
              placeholder="e.g. Seal intact on truck; temperature verified at 4°C."
              className="mt-1.5 w-full resize-y rounded-lg border border-[#cce9d9] bg-[#f6fcf8] px-3 py-2.5 text-sm text-[#10251d] outline-none focus:border-[#006241]"
            />
          </label>

          <footer className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-[#006241] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#004e34]"
            >
              {submitting ? 'Recording GRN…' : '✓ Confirm & Log GRN Intake'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}