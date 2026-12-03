import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import apiClient from '../../api/apiClient';
import { createInventoryItem, updateInventoryItem } from '../../store/slices/inventorySlice';

const DEFAULT_CATEGORIES = [
  'Gillette',
  'Healthcare & Pharma',
  'Personal Care',
  'Food & Beverages',
  'General FMCG',
  'Mister Potato',
  'Sun Up',
  'Olay',
  'Head & Shoulders',
  'Pampers',
  'Vicks',
  'Whisper',
  'Tide',
  'Mabroc',
];

export default function AddSKU({ onClose, initialItem = null, onSuccess }) {
  const dispatch = useDispatch();
  const isEdit = Boolean(initialItem?.product_id);

  const [formData, setFormData] = useState({
    sku: initialItem?.sku || initialItem?.id || '',
    product_name: initialItem?.name || '',
    category_name: initialItem?.brand || 'Gillette',
    unit_id: initialItem?.unit_id || '',
    location_code: initialItem?.location_code || 'Bay F-01',
    initial_quantity: initialItem?.avail ?? 100,
    reorder_level: initialItem?.minSafe ?? 50,
    unit_cost: initialItem?.wholesale || '100.00',
    selling_price: initialItem?.retail || '120.00',
  });

  const [meta, setMeta] = useState({ categories: [], units: [], locations: [] });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const firstInputRef = useRef(null);

  useEffect(() => {
    firstInputRef.current?.focus();
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/api/v1/inventory/meta')
      .then((res) => {
        if (!active) return;
        setMeta(res.data || { categories: [], units: [], locations: [] });
        if (!isEdit && res.data?.units?.length > 0) {
          setFormData((prev) => ({
            ...prev,
            unit_id: prev.unit_id || res.data.units[0].unit_id,
          }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isEdit]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const categoryOptions = Array.from(
    new Set([
      ...(meta.categories || []).map((c) => c.category_name),
      ...DEFAULT_CATEGORIES,
    ])
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg('');

    try {
      if (isEdit) {
        const updatePayload = {
          sku: formData.sku.trim(),
          product_name: formData.product_name.trim(),
          category_name: formData.category_name,
          unit_id: formData.unit_id ? Number(formData.unit_id) : undefined,
          location_code: formData.location_code.trim() || undefined,
          reorder_level: Number(formData.reorder_level) || 0,
          unit_cost: parseFloat(formData.unit_cost) || 0,
          selling_price: parseFloat(formData.selling_price) || 0,
        };
        await dispatch(
          updateInventoryItem({
            productId: initialItem.product_id,
            payload: updatePayload,
          })
        ).unwrap();
        onSuccess?.(`SKU ${updatePayload.sku} updated successfully.`);
      } else {
        const createPayload = {
          sku: formData.sku.trim() || `SKU-${Date.now().toString().slice(-4)}`,
          product_name: formData.product_name.trim(),
          category_name: formData.category_name,
          unit_id: formData.unit_id ? Number(formData.unit_id) : undefined,
          location_code: formData.location_code.trim() || 'Bay F-01',
          initial_quantity: Number(formData.initial_quantity) || 0,
          reorder_level: Number(formData.reorder_level) || 0,
          unit_cost: parseFloat(formData.unit_cost) || 0,
          selling_price: parseFloat(formData.selling_price) || 0,
        };
        await dispatch(createInventoryItem(createPayload)).unwrap();
        onSuccess?.(`SKU ${createPayload.sku} registered in database.`);
      }
      onClose();
    } catch (err) {
      setErrorMsg(typeof err === 'string' ? err : 'Failed to save SKU.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-xl overflow-hidden my-8">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-[#f7fcf9]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#eef7f2] border border-[#bce3d0] text-[#006241] flex items-center justify-center font-bold">
              {isEdit ? '✎' : '+'}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#10251d]">
                {isEdit ? `Edit Master SKU (${initialItem.sku})` : 'Add New Master SKU'}
              </h2>
              <p className="text-xs text-gray-500">
                Catalog item registration for Hayleys Central Distribution Hub
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 flex items-center justify-center text-lg"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 max-h-[75vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-red-50 text-red-800 text-xs rounded-lg font-semibold border border-red-200">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                SKU Identification Code *
              </label>
              <input
                ref={firstInputRef}
                required
                type="text"
                name="sku"
                value={formData.sku}
                onChange={handleChange}
                placeholder="e.g. SKU-GLT-05"
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Brand / Category *
              </label>
              <select
                name="category_name"
                value={formData.category_name}
                onChange={handleChange}
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
              Item Title / Product Name *
            </label>
            <input
              required
              type="text"
              name="product_name"
              value={formData.product_name}
              onChange={handleChange}
              placeholder="e.g. Gillette Mach 3 Turbo Razor"
              className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Assigned Bin / Storage Location
              </label>
              <input
                list="storage-bins"
                type="text"
                name="location_code"
                value={formData.location_code}
                onChange={handleChange}
                placeholder="e.g. Bay F-01"
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              />
              <datalist id="storage-bins">
                {(meta.locations || []).map((loc) => (
                  <option key={loc.location_id} value={loc.location_code}>
                    {loc.description || loc.location_code}
                  </option>
                ))}
              </datalist>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Unit of Measure
              </label>
              <select
                name="unit_id"
                value={formData.unit_id}
                onChange={handleChange}
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              >
                {meta.units?.length > 0 ? (
                  meta.units.map((u) => (
                    <option key={u.unit_id} value={u.unit_id}>
                      {u.unit_name} ({u.abbreviation})
                    </option>
                  ))
                ) : (
                  <option value="">Unit (UNIT)</option>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {!isEdit && (
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                  Initial Stock
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  name="initial_quantity"
                  value={formData.initial_quantity}
                  onChange={handleChange}
                  className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Min Safe Stock
              </label>
              <input
                type="number"
                min="0"
                step="1"
                name="reorder_level"
                value={formData.reorder_level}
                onChange={handleChange}
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Wholesale (Rs.)
              </label>
              <input
                required
                type="number"
                min="0"
                step="0.01"
                name="unit_cost"
                value={formData.unit_cost}
                onChange={handleChange}
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Retail (Rs.)
              </label>
              <input
                required
                type="number"
                min="0"
                step="0.01"
                name="selling_price"
                value={formData.selling_price}
                onChange={handleChange}
                className="bg-[#f8faf9] border border-gray-200 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              />
            </div>
          </div>

          <div className="flex justify-end items-center gap-2.5 pt-3 border-t border-gray-100 mt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-[#006241] hover:bg-[#004e34] disabled:opacity-60 text-white rounded-lg text-xs font-bold shadow-sm transition-colors"
            >
              {isSubmitting
                ? 'Saving to Database...'
                : isEdit
                ? 'Save SKU Changes'
                : '+ Save & Register SKU'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}