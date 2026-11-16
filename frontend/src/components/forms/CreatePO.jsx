// frontend/src/components/forms/CreatePO.jsx
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api';

export default function CreatePO({ isOpen = true, onClose, onPoCreated, onSuccess, initialPo = null }) {
  const { token, activeHub } = useSelector((state) => state.auth);

  const [suppliers, setSuppliers] = useState([]);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [supplierId, setSupplierId] = useState(initialPo?.supplier_id || '');
  const [warehouseId, setWarehouseId] = useState(initialPo?.warehouse_id || activeHub?.id || 1);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    initialPo?.expected_delivery_date ? String(initialPo.expected_delivery_date).slice(0, 10) : ''
  );
  const [status, setStatus] = useState(initialPo?.status || 'PENDING');
  const [notes, setNotes] = useState(initialPo?.notes || '');

  const [lineItems, setLineItems] = useState(() => {
    if (initialPo?.items && initialPo.items.length > 0) {
      return initialPo.items.map((it) => ({
        product_id: it.product_id,
        ordered_qty: it.ordered_qty,
        unit_cost: it.unit_cost,
      }));
    }
    return [{ product_id: '', ordered_qty: 50, unit_cost: 1100.0 }];
  });

  const [loadingRefs, setLoadingRefs] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Fetch real Suppliers and Products from PostgreSQL on modal open
  useEffect(() => {
    if (!isOpen) return;
    async function loadReferenceData() {
      setLoadingRefs(true);
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        const [supRes, prodRes] = await Promise.all([
          fetch(`${API_BASE}/v1/suppliers`, { headers }),
          fetch(`${API_BASE}/v1/catalog-products`, { headers }),
        ]);

        if (supRes.ok) {
          const supData = await supRes.json();
          setSuppliers(supData);
          if (!initialPo && supData.length > 0) {
            setSupplierId(supData[0].supplier_id);
          }
        }

        if (prodRes.ok) {
          const prodData = await prodRes.json();
          setCatalogProducts(prodData);
          if (!initialPo && prodData.length > 0) {
            setLineItems([
              {
                product_id: prodData[0].product_id,
                ordered_qty: 50,
                unit_cost: prodData[0].default_cost || 500.0,
              },
            ]);
          }
        }
      } catch (err) {
        setErrorMsg('Unable to load suppliers and products from database.');
      } finally {
        setLoadingRefs(false);
      }
    }
    loadReferenceData();
  }, [isOpen, token, initialPo]);

  if (!isOpen) return null;

  const handleAddLineItem = () => {
    if (catalogProducts.length === 0) return;
    const usedIds = new Set(lineItems.map((li) => Number(li.product_id)));
    const nextProduct =
      catalogProducts.find((p) => !usedIds.has(p.product_id)) || catalogProducts[0];

    setLineItems((prev) => [
      ...prev,
      {
        product_id: nextProduct.product_id,
        ordered_qty: 10,
        unit_cost: nextProduct.default_cost || 100.0,
      },
    ]);
  };

  const handleRemoveLineItem = (index) => {
    if (lineItems.length <= 1) return;
    setLineItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleLineChange = (index, field, value) => {
    setLineItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (field === 'product_id') {
          const prodId = Number(value);
          const found = catalogProducts.find((p) => p.product_id === prodId);
          return {
            ...row,
            product_id: prodId,
            unit_cost: found ? found.default_cost : row.unit_cost,
          };
        }
        return {
          ...row,
          [field]: field === 'ordered_qty' ? Number(value) : parseFloat(value) || 0,
        };
      })
    );
  };

  const totalOrderAmount = lineItems.reduce(
    (sum, item) => sum + (Number(item.ordered_qty) || 0) * (Number(item.unit_cost) || 0),
    0
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!supplierId) {
      setErrorMsg('Please select a valid supplier.');
      return;
    }

    const productIds = lineItems.map((i) => Number(i.product_id));
    if (new Set(productIds).size !== productIds.length) {
      setErrorMsg('Duplicate products detected. Please combine quantities into a single line item.');
      return;
    }

    if (lineItems.some((i) => !i.product_id || Number(i.ordered_qty) <= 0)) {
      setErrorMsg('All line items must have a valid product and quantity greater than 0.');
      return;
    }

    setSubmitting(true);
    try {
      const isEdit = Boolean(initialPo?.po_id);
      const url = isEdit
        ? `${API_BASE}/v1/purchase-orders/${initialPo.po_id}`
        : `${API_BASE}/v1/purchase-orders`;
      const method = isEdit ? 'PUT' : 'POST';

      const payload = {
        supplier_id: Number(supplierId),
        warehouse_id: Number(warehouseId) || 1,
        expected_delivery_date: expectedDeliveryDate || null,
        status,
        notes: notes.trim() || null,
        items: lineItems.map((it) => ({
          product_id: Number(it.product_id),
          ordered_qty: Number(it.ordered_qty),
          unit_cost: Number(it.unit_cost),
        })),
      };

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to save Purchase Order.');
      }

      if (onPoCreated) onPoCreated(data);
      if (onSuccess) onSuccess(data);
      if (onClose) onClose();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-[#f8faf9] px-3 py-2 text-sm text-[#10251d] outline-none focus:border-[#006241] focus:ring-2 focus:ring-[#006241]/20';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#001d13]/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-[#d5eadf] overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between bg-[#eef7f2] px-6 py-4 border-b border-[#bce3d0]">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#006241]">
              PROCUREMENT &amp; REPLENISHMENT
            </span>
            <h2 className="text-xl font-extrabold text-[#10251d]">
              {initialPo ? `Update Purchase Order (${initialPo.po_number})` : 'Create New Purchase Order'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-white hover:text-gray-800"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-[#0d5236] uppercase mb-1">
                Supplier *
              </label>
              <select
                required
                disabled={loadingRefs}
                className={inputClass}
                value={supplierId}
                onChange={(e) => setSupplierId(Number(e.target.value))}
              >
                {suppliers.length === 0 ? (
                  <option value="">Loading suppliers from database...</option>
                ) : (
                  suppliers.map((s) => (
                    <option key={s.supplier_id} value={s.supplier_id}>
                      {s.supplier_code ? `${s.supplier_code} — ` : ''}
                      {s.supplier_name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0d5236] uppercase mb-1">
                Target Warehouse Hub *
              </label>
              <select
                className={inputClass}
                value={warehouseId}
                onChange={(e) => setWarehouseId(Number(e.target.value))}
              >
                <option value={1}>Central Distribution Hub A (Colombo)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0d5236] uppercase mb-1">
                Expected Delivery Date
              </label>
              <input
                type="date"
                className={inputClass}
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0d5236] uppercase mb-1">
                Order Status
              </label>
              <select
                className={inputClass}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="DRAFT">DRAFT</option>
                <option value="PENDING">PENDING (Awaiting Approval)</option>
                <option value="APPROVED">APPROVED (Ready for Delivery)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-[#d5eadf] bg-[#f7fcfa] p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#10251d]">
                  Order Line Items ({lineItems.length})
                </h3>
                <p className="text-xs text-gray-500">
                  Add one or more products with ordered quantities and unit purchase costs.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddLineItem}
                disabled={catalogProducts.length === 0}
                className="rounded-lg bg-[#eef7f2] border border-[#bce3d0] px-3 py-1.5 text-xs font-bold text-[#006241] hover:bg-[#d1f0e4] disabled:opacity-50"
              >
                + Add Product Line
              </button>
            </div>

            <div className="space-y-3">
              {lineItems.map((line, index) => {
                const lineSubtotal = (Number(line.ordered_qty) || 0) * (Number(line.unit_cost) || 0);
                return (
                  <div
                    key={index}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-white p-3 sm:grid-cols-12 items-end"
                  >
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
                        Product / SKU *
                      </label>
                      <select
                        className={inputClass}
                        value={line.product_id}
                        onChange={(e) => handleLineChange(index, 'product_id', e.target.value)}
                      >
                        {catalogProducts.length === 0 ? (
                          <option value="">Loading products...</option>
                        ) : (
                          catalogProducts.map((p) => (
                            <option key={p.product_id} value={p.product_id}>
                              [{p.sku_code}] {p.product_name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
                        Ordered Qty *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        className={inputClass}
                        value={line.ordered_qty}
                        onChange={(e) => handleLineChange(index, 'ordered_qty', e.target.value)}
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
                        Unit Cost (Rs.) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        className={inputClass}
                        value={line.unit_cost}
                        onChange={(e) => handleLineChange(index, 'unit_cost', e.target.value)}
                      />
                    </div>

                    <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                      <div className="text-right">
                        <span className="block text-[10px] text-gray-400">Subtotal</span>
                        <span className="text-xs font-extrabold text-[#10251d]">
                          Rs. {lineSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      {lineItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLineItem(index)}
                          className="rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-bold text-red-600 hover:bg-red-100"
                          title="Remove item"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex justify-end border-t border-emerald-100 pt-3">
              <div className="text-right">
                <span className="text-xs font-bold text-gray-500 uppercase mr-3">Total PO Value:</span>
                <span className="text-xl font-extrabold text-[#006241]">
                  Rs. {totalOrderAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0d5236] uppercase mb-1">
              Delivery &amp; Procurement Notes
            </label>
            <textarea
              rows={2}
              className={inputClass}
              placeholder="Optional instructions for supplier or receiving dock..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingRefs}
              className="rounded-xl bg-[#006241] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#004e34] disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : initialPo
                ? 'Update Purchase Order'
                : 'Submit Purchase Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}