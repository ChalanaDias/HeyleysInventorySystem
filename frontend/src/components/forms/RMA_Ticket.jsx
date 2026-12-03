import { useEffect, useState } from 'react';
import apiClient from '../../api/apiClient';
import './RMA_Ticket.css';

const REASONS = [
  'Damaged in Transit (Logistics / Packaging Fault)',
  'Expired Product',
  'Product Quality Issue',
  'Incorrect Product Delivered',
  'Other',
];

function RmaIcon({ name, size = 20 }) {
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
  if (name === 'close') return <svg {...common}><path d="m6 6 12 12M18 6 6 18" /></svg>;
  if (name === 'verified') return <svg {...common}><path d="m9 12 2 2 4-4" /><circle cx="12" cy="12" r="9" /></svg>;
  return <svg {...common}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 8v8m-4-4h8" /></svg>;
}

export default function RMATicket({ onClose, onCreated }) {
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [unitsReturned, setUnitsReturned] = useState('-1');
  const [reason, setReason] = useState(REASONS[0]);
  const [condition, setCondition] = useState('Damaged');
  const [disposition, setDisposition] = useState('quarantined');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/api/v1/sales/orders')
      .then((res) => {
        if (!active) return;
        const list = (res.data || []).filter((o) => o.items && o.items.length > 0);
        setOrders(list);
        if (list.length > 0) {
          setSelectedOrderId(String(list[0].sales_order_id));
          setSelectedItemId(String(list[0].items[0].sales_order_item_id));
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Unable to load sales orders from backend.');
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedOrder = orders.find((o) => String(o.sales_order_id) === String(selectedOrderId));
  const selectedItem = selectedOrder?.items?.find(
    (i) => String(i.sales_order_item_id) === String(selectedItemId)
  );

  const absQty = Math.abs(Number(unitsReturned) || 0);
  const creditImpact = selectedItem ? -Math.round(absQty * Number(selectedItem.unit_price || 0)) : 0;

  const handleOrderChange = (orderId) => {
    setSelectedOrderId(orderId);
    const ord = orders.find((o) => String(o.sales_order_id) === String(orderId));
    setSelectedItemId(ord?.items?.[0] ? String(ord.items[0].sales_order_item_id) : '');
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedOrder || !selectedItem) {
      setErrorMsg('Please select a valid sales order and line item first.');
      return;
    }
    if (absQty <= 0 || absQty > Number(selectedItem.ordered_quantity)) {
      setErrorMsg(
        `Returned quantity must be between 1 and ${selectedItem.ordered_quantity} units.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post('/api/v1/returns', {
        sales_order_id: selectedOrder.sales_order_id,
        sales_order_item_id: selectedItem.sales_order_item_id,
        returned_quantity: Number(unitsReturned),
        reason,
        condition,
        disposition,
      });
      onCreated?.(res.data);
      onClose();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to create RMA ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="rma-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <section className="rma-modal" role="dialog" aria-modal="true" aria-labelledby="rma-modal-title">
        <header className="rma-modal-header">
          <span className="rma-modal-icon" aria-hidden="true">
            <RmaIcon name="ticket" size={23} />
          </span>
          <div className="rma-modal-heading">
            <h2 id="rma-modal-title">Create New RMA Inbound Ticket</h2>
            <p>Hayleys Reverse Logistics Core • Linked to Sales Orders Ledger</p>
          </div>
          <button className="rma-modal-close" type="button" onClick={onClose} aria-label="Close form">
            <RmaIcon name="close" />
          </button>
        </header>

        <form className="rma-form" onSubmit={handleSubmit}>
          <div className="rma-form-fields">
            <label className="rma-field rma-field-full">
              <span>Original Sales Order / Customer <b>*</b></span>
              <select
                required
                disabled={loadingOrders}
                value={selectedOrderId}
                onChange={(e) => handleOrderChange(e.target.value)}
              >
                {loadingOrders ? (
                  <option value="">Loading sales orders...</option>
                ) : orders.length === 0 ? (
                  <option value="">No sales orders found — place a POS order first</option>
                ) : (
                  orders.map((o) => (
                    <option key={o.sales_order_id} value={o.sales_order_id}>
                      {o.order_number} — {o.customer_name} ({o.status})
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className="rma-field rma-field-full">
              <span>Returned SKU Line Item <b>*</b></span>
              <select
                required
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                disabled={!selectedOrder}
              >
                {(selectedOrder?.items || []).map((it) => (
                  <option key={it.sales_order_item_id} value={it.sales_order_item_id}>
                    [{it.sku}] {it.product_name} — Ordered: {it.ordered_quantity} @ Rs. {it.unit_price}
                  </option>
                ))}
              </select>
            </label>

            <label className="rma-field rma-quantity-field">
              <span>
                <span>Units Returned (negative) <b>*</b></span>
                <strong>Max: {selectedItem?.ordered_quantity ?? 0}</strong>
              </span>
              <input
                className="rma-negative-input"
                type="number"
                step="1"
                max="-1"
                min={selectedItem ? -Number(selectedItem.ordered_quantity) : -1}
                value={unitsReturned}
                onChange={(e) => setUnitsReturned(e.target.value)}
                required
              />
            </label>

            <label className="rma-field">
              <span>Est Credit Impact (Rs.)</span>
              <input className="rma-credit-input" type="text" value={`Rs. ${creditImpact.toLocaleString()}`} readOnly />
            </label>

            <label className="rma-field rma-field-full">
              <span>Reason Category <b>*</b></span>
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                {REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>

            <label className="rma-field">
              <span>Item Condition</span>
              <select value={condition} onChange={(e) => setCondition(e.target.value)}>
                <option value="Damaged">Damaged</option>
                <option value="Unopened / Good">Unopened / Good</option>
                <option value="Expired">Expired</option>
                <option value="Defective">Defective</option>
              </select>
            </label>

            <label className="rma-field">
              <span>Initial QA Disposition</span>
              <select value={disposition} onChange={(e) => setDisposition(e.target.value)}>
                <option value="quarantined">Quarantined (QA Hold)</option>
                <option value="inspection">Pending Quality Inspection</option>
                <option value="restock">Eligible for Restock</option>
                <option value="rejected">Rejected Return</option>
              </select>
            </label>
          </div>

          {errorMsg && <p className="rma-form-notice" role="alert">{errorMsg}</p>}

          <footer className="rma-form-footer">
            <button className="rma-cancel-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button
              className="rma-submit-button"
              type="submit"
              disabled={submitting || orders.length === 0}
            >
              <RmaIcon name="verified" size={19} />
              {submitting ? 'Logging RMA...' : 'Confirm RMA Intake'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}