// frontend/src/pages/Inventory.jsx
import React, { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { Can, hasPermission } from '../utils/permissions';
import { fetchInventory } from '../store/slices/inventorySlice';
import apiClient from '../api/apiClient';
import AddSKU from '../components/forms/AddSKU.jsx';
import BatchAdjustStock from '../components/forms/BatchAdjustStock.jsx';

const SVG = {
  Search: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>,
  ChevronDown: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>,
  Plus: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>,
  Box: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>,
  Money: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2"></circle><path d="M6 12h.01M18 12h.01"></path></svg>,
  Cart: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>,
  Hammer: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.9 1.3 1.5 1.5 2.5"></path><path d="M9 18h6"></path><path d="M10 22h4"></path></svg>,
  Barcode: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 5v14M8 5v14M12 5v14M17 5v14M21 5v14"></path></svg>,
  Filter: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>,
  Edit: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>,
  ExternalLink: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>,
  BarChart: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="20" x2="12" y2="10"></line><line x1="18" y1="20" x2="18" y2="4"></line><line x1="6" y1="20" x2="6" y2="16"></line></svg>,
  CheckCircle: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>,
  ShieldCheck: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>,
  Thermometer: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"></path></svg>,
  Activity: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>,
};

export default function Inventory() {
  const dispatch = useDispatch();

  const { items: skuData, loading: isLoading, isBackendConnected, error } = useSelector(
    (state) => state.inventory
  );
  const { user, activeHub } = useSelector((state) => state.auth);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('All');
  const [selectedBin, setSelectedBin] = useState('All');
  const [selectedHealth, setSelectedHealth] = useState('All');
  const [isAddSkuOpen, setIsAddSkuOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isAdjustOpen, setIsAdjustOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (hasPermission(user, 'inventory:view')) {
      dispatch(fetchInventory());
    }
  }, [dispatch, user]);

  if (!hasPermission(user, 'inventory:view')) {
    return null;
  }

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const response = await apiClient.get('/api/v1/inventory/export', {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Hayleys_Inventory_Registry_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      setNotice('Inventory registry exported to CSV.');
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Failed to export inventory CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  const brandsList = ['All', ...Array.from(new Set(skuData.map((item) => item.brand).filter(Boolean)))];
  const binsList = ['All', ...Array.from(new Set(skuData.map((item) => item.location_code).filter(Boolean)))];

  const filteredData = skuData.filter((item) => {
    const matchesBrand = selectedBrand === 'All' || item.brand === selectedBrand;
    const matchesBin = selectedBin === 'All' || item.location_code === selectedBin;
    const matchesHealth = selectedHealth === 'All' || item.health === selectedHealth;
    const query = searchTerm.toLowerCase().trim();
    if (!query) return matchesBrand && matchesBin && matchesHealth;

    const matchesSearch =
      (item.name && item.name.toLowerCase().includes(query)) ||
      (item.id && item.id.toLowerCase().includes(query)) ||
      (item.bin && item.bin.toLowerCase().includes(query)) ||
      (item.brand && item.brand.toLowerCase().includes(query));

    return matchesBrand && matchesBin && matchesHealth && matchesSearch;
  });

  const totalValuation = skuData.reduce((acc, item) => {
    const rawVal = Number(item.valuation) || (item.avail || 0) * (parseFloat(item.wholesale) || 0);
    return acc + (isNaN(rawVal) ? 0 : rawVal);
  }, 0);

  const formattedValuation = totalValuation.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const lowStockCount = skuData.filter((item) => {
    const min = item.minSafe ?? 0;
    const avail = item.avail ?? 0;
    return avail <= min || item.health === 'Critical' || item.health === 'Out of Stock';
  }).length;

  const outOfStockCount = skuData.filter((item) => (item.avail ?? 0) <= 0).length;

  return (
    <div className="w-full flex flex-col min-h-screen text-[#10251d] font-sans pt-[68px]">
      <div className="p-6 flex flex-col gap-6">
        {/* Page Header */}
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-[#006241] bg-[#eef6f1] px-2 py-1 rounded border border-[#bce3d0] tracking-wider uppercase">
                {activeHub?.name || 'Hayleys Hub A'} Master Stock
              </span>
              <div className="flex items-center gap-1.5">
                <div
                  className={`w-1.5 h-1.5 rounded-full ${
                    isBackendConnected ? 'bg-[#00c993]' : 'bg-amber-400'
                  }`}
                ></div>
                <span className="text-xs text-gray-500 font-medium">
                  {isLoading
                    ? 'Syncing with PostgreSQL...'
                    : isBackendConnected
                    ? 'Live Backend Connected'
                    : 'Offline / Reconnecting'}
                </span>
              </div>
            </div>
            <h1 className="text-3xl font-bold text-[#10251d]">Inventory Catalog &amp; SKU Management</h1>
            <p className="text-gray-500 text-sm max-w-3xl">
              Complete directory of active SKUs, bin locations, batch lots, and stock health thresholds across Hayleys Central Distribution Hub A.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 flex-wrap">
            <Can permission="inventory:export">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={isExporting}
                className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-md text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
              >
                <SVG.ExternalLink /> {isExporting ? 'Exporting...' : 'Export Registry'}
              </button>
            </Can>

            <Can permission="inventory:adjust">
              <button
                type="button"
                onClick={() => setIsAdjustOpen(true)}
                className="flex items-center gap-2 px-4 py-2 bg-[#eef7f2] border border-[#bce3d0] rounded-md text-sm font-semibold text-[#0d5236] shadow-sm hover:bg-[#d1f0e4]"
              >
                <SVG.Filter /> Batch Adjust Stock
              </button>
            </Can>

            <Can permission="inventory:create">
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setIsAddSkuOpen(true);
                }}
                className="flex items-center gap-2 px-4 py-2 bg-[#006241] rounded-md text-sm font-semibold text-white shadow-sm hover:bg-[#004e34]"
              >
                <SVG.Plus /> Add New SKU
              </button>
            </Can>
          </div>
        </div>

        {/* Status Banner */}
        {(notice || error) && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
              error
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span>{error || notice}</span>
            <button type="button" onClick={() => setNotice('')}>
              ✕
            </button>
          </div>
        )}

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-gray-500 tracking-wider uppercase">Total Cataloged</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#10251d]">{skuData.length}</span>
                <span className="text-sm font-medium text-gray-500">SKUs</span>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-xs font-bold text-[#00c993]">Live Supabase Registry</span>
              </div>
            </div>
            <div className="w-10 h-10 rounded bg-[#eef6f1] text-[#00c993] flex items-center justify-center">
              <SVG.Box />
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-gray-500 tracking-wider uppercase">In-Stock Valuation</span>
              <div className="flex flex-col">
                <span className="text-sm font-bold text-[#10251d]">Rs.</span>
                <span className="text-2xl font-extrabold text-[#10251d]">{formattedValuation}</span>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <span className="text-xs font-bold bg-[#eef6f1] text-[#00c993] px-2 py-0.5 rounded-full">
                  At Wholesale Cost
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded bg-[#eef6f1] text-[#00c993] flex items-center justify-center">
              <SVG.Money />
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-gray-500 tracking-wider uppercase">Low Stock Warnings</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#10251d]">{lowStockCount}</span>
                <span className="text-sm font-bold text-red-500">Critical</span>
              </div>
              <div className="flex items-center justify-between mt-2 gap-2">
                <span className="text-xs font-bold text-red-600">Below Min Safe Level</span>
                <Can permission="po:view">
                  <Link to="/purchase-orders" className="text-xs font-bold text-[#006241] hover:underline">
                    Review POs
                  </Link>
                </Can>
              </div>
            </div>
            <div className="w-10 h-10 rounded bg-red-50 text-red-500 flex items-center justify-center">
              <SVG.Cart />
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-gray-500 tracking-wider uppercase">Out of Stock SKUs</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#10251d]">{outOfStockCount}</span>
                <span className="text-sm font-medium text-gray-500">Items</span>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <span className="text-xs font-bold bg-[#f1f5f9] text-[#475569] px-2 py-0.5 rounded">
                  Zero On-Hand
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded bg-gray-100 text-gray-500 flex items-center justify-center">
              <SVG.Hammer />
            </div>
          </div>
        </div>

        {/* Filter Section */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400">
                <SVG.Search />
              </span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search SKU code, item title, category or bin..."
                className="w-full bg-[#f8faf9] border border-gray-200 rounded-md py-2 pl-10 pr-24 text-sm focus:outline-none focus:ring-2 focus:ring-[#00c993]"
              />
              <button
                type="button"
                onClick={() => setSearchTerm('SKU-')}
                className="absolute inset-y-1.5 right-1.5 px-3 bg-[#eef7f2] border border-[#bce3d0] rounded text-[#0d5236] text-xs font-bold flex items-center gap-1"
              >
                <SVG.Barcode /> Scan
              </button>
            </div>

            <select
              value={selectedBin}
              onChange={(e) => setSelectedBin(e.target.value)}
              className="px-4 py-2 bg-[#f8faf9] border border-gray-200 rounded-md text-sm font-semibold text-gray-700"
            >
              {binsList.map((bin) => (
                <option key={bin} value={bin}>
                  {bin === 'All' ? 'All Hub Locations' : `Bin: ${bin}`}
                </option>
              ))}
            </select>

            <select
              value={selectedHealth}
              onChange={(e) => setSelectedHealth(e.target.value)}
              className="px-4 py-2 bg-[#eef7f2] border border-[#bce3d0] rounded-md text-sm font-semibold text-[#0d5236]"
            >
              <option value="All">All Health States</option>
              <option value="Healthy">Healthy</option>
              <option value="Critical">Critical (Low Stock)</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedBrand('All');
                setSelectedBin('All');
                setSelectedHealth('All');
              }}
              title="Reset Filters"
              className="px-3 py-2 bg-white border border-gray-200 rounded-md text-gray-500 hover:bg-gray-50 text-xs font-semibold"
            >
              Reset
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold text-gray-400 tracking-wider uppercase mr-2">
              Brand / Category:
            </span>
            {brandsList.map((brand) => {
              const count =
                brand === 'All'
                  ? skuData.length
                  : skuData.filter((i) => i.brand === brand).length;
              const isSelected = selectedBrand === brand;
              return (
                <button
                  key={brand}
                  type="button"
                  onClick={() => setSelectedBrand(brand)}
                  className={`px-3 py-1 text-xs font-bold rounded-full transition-colors ${
                    isSelected
                      ? 'bg-[#006241] text-white'
                      : 'bg-[#eef7f2] text-[#0d5236] hover:bg-[#d1f0e4]'
                  }`}
                >
                  {brand === 'All' ? `All Brands (${count})` : `${brand} (${count})`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Data Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="w-full min-w-[960px] text-left border-collapse">
            <thead>
              <tr className="bg-[#eef7f2] text-[#0d5236] text-[10px] uppercase tracking-wider font-bold border-b border-gray-200">
                <th className="px-4 py-3">SKU Identification</th>
                <th className="px-4 py-3">Brand / Category &amp; Bin</th>
                <th className="px-4 py-3 w-48">Stock Available</th>
                <th className="px-4 py-3 text-right">Wholesale (Rs.)</th>
                <th className="px-4 py-3 text-right">Retail (Rs.)</th>
                <th className="px-4 py-3 text-right">Valuation (Rs.)</th>
                <th className="px-4 py-3">Reorder &amp; Health</th>
                <Can permission="inventory:edit">
                  <th className="px-4 py-3 text-center">Actions</th>
                </Can>
              </tr>
            </thead>
            <tbody className="text-sm divide-y divide-gray-100">
              {isLoading && skuData.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-8 text-center text-gray-500">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-[#006241] border-t-transparent rounded-full animate-spin"></div>
                      Fetching latest inventory from PostgreSQL...
                    </div>
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-8 text-center text-gray-500 font-medium">
                    No inventory items found. Click &ldquo;+ Add New SKU&rdquo; to register your first product.
                  </td>
                </tr>
              ) : (
                filteredData.map((item, idx) => {
                  const avail = item.avail ?? 0;
                  const total = item.total ?? avail ?? 1;
                  const pct = total > 0 ? Math.min(100, Math.round((avail / total) * 100)) : 0;
                  const itemValuation = Number(item.valuation || 0).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  });

                  const badgeTone =
                    item.health === 'Out of Stock'
                      ? 'text-red-700 bg-red-50'
                      : item.health === 'Critical'
                      ? 'text-amber-800 bg-amber-50'
                      : 'text-[#006241] bg-[#eef7f2]';

                  const dotTone =
                    item.health === 'Out of Stock'
                      ? 'bg-red-500'
                      : item.health === 'Critical'
                      ? 'bg-amber-500'
                      : 'bg-[#00c993]';

                  return (
                    <tr key={item.product_id || item.id || idx} className="hover:bg-gray-50">
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-[#eef7f2] rounded border border-[#bce3d0] flex items-center justify-center">
                            <div className="flex gap-0.5 h-6">
                              <div className="w-1 bg-[#10251d]"></div>
                              <div className="w-0.5 bg-[#10251d]"></div>
                              <div className="w-1 bg-[#10251d]"></div>
                              <div className="w-1.5 bg-[#10251d]"></div>
                              <div className="w-0.5 bg-[#10251d]"></div>
                            </div>
                          </div>
                          <div className="flex flex-col">
                            <span className="font-bold text-[#10251d]">{item.name}</span>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] font-mono bg-[#eef6f1] text-[#006241] px-1.5 py-0.5 rounded">
                                {item.id}
                              </span>
                              <span className="text-xs text-gray-500">&bull; {item.desc}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col">
                          <span className="font-bold text-[#10251d]">{item.brand}</span>
                          <div className="flex items-center gap-1 mt-0.5 text-gray-500 text-xs">
                            <SVG.Box /> {item.bin}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between items-end">
                            <span className="font-bold text-[#006241]">{avail} Avail</span>
                            <span className="text-xs text-gray-500">{item.unit_abbreviation}</span>
                          </div>
                          <div className="w-full bg-gray-200 rounded-full h-1.5">
                            <div
                              className="bg-[#006241] h-1.5 rounded-full"
                              style={{ width: `${pct}%` }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <span className="font-bold text-[#10251d]">Rs. {item.wholesale}</span>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="flex flex-col items-end">
                          <span className="font-bold text-[#10251d]">Rs. {item.retail}</span>
                          <span className="text-[10px] font-bold text-[#00c993] bg-[#eef7f2] px-1 rounded mt-0.5">
                            {item.margin}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <span className="font-bold text-[#10251d]">Rs. {itemValuation}</span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${badgeTone}`}
                          >
                            <div className={`w-1.5 h-1.5 rounded-full ${dotTone}`}></div>
                            {item.health}
                          </span>
                          <span className="text-xs text-gray-500">Min Safe: {item.minSafe}</span>
                        </div>
                      </td>
                      <Can permission="inventory:edit">
                        <td className="px-4 py-4 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setIsAddSkuOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#eef7f2] text-[#0d5236] rounded text-xs font-bold border border-[#bce3d0] hover:bg-[#d1f0e4]"
                          >
                            <SVG.Edit /> Edit
                          </button>
                        </td>
                      </Can>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom Operational Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex flex-col gap-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 font-bold text-[#10251d]">
                <SVG.BarChart /> Hub A Capacity Load
              </div>
              <span className="text-xs font-bold text-[#006241]">81.4% Capacity</span>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Bay A &bull; Bulk Pallet Racks</span>
                  <span className="font-bold text-[#10251d]">92%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-1.5">
                  <div className="bg-red-500 h-1.5 rounded-full" style={{ width: '92%' }}></div>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Bay B &bull; Sterile / Pharma Vaults</span>
                  <span className="font-bold text-[#10251d]">68%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-1.5">
                  <div className="bg-[#006241] h-1.5 rounded-full" style={{ width: '68%' }}></div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex flex-col gap-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 font-bold text-[#10251d]">
                <SVG.CheckCircle /> Daily Cycle Counts
              </div>
              <span className="text-[10px] font-bold text-[#006241] bg-[#eef7f2] px-2 py-0.5 rounded">
                On Schedule
              </span>
            </div>
            <p className="text-sm text-gray-600 leading-relaxed">
              Stock adjustments and GRN receipts are logged immutably to the PostgreSQL stock movement ledger.
            </p>
            <div className="mt-auto bg-[#eef7f2] rounded-lg p-3 flex items-start gap-3 border border-[#bce3d0]">
              <div className="text-[#006241] mt-0.5">
                <SVG.Activity />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-bold text-[#0d5236]">Audit Trail Active</span>
                <span className="text-[10px] text-[#006241]">Every adjustment records user &amp; timestamp</span>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex flex-col gap-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 font-bold text-[#10251d]">
                <SVG.ShieldCheck /> ISO-13485 Compliance
              </div>
              <span className="text-[10px] font-bold text-[#006241] bg-[#eef7f2] px-2 py-0.5 rounded">
                Validated
              </span>
            </div>
            <p className="text-sm text-gray-600 leading-relaxed">
              Temperature and humidity logs in Vault-01 maintained strict 2.0°C to 8.0°C stability.
            </p>
            <div className="mt-auto flex items-center pt-4 border-t border-gray-100">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#006241]">
                <SVG.Thermometer /> Vault-01: +4.2°C Stable
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      <Can permission={['inventory:create', 'inventory:edit']}>
        {isAddSkuOpen && (
          <AddSKU
            initialItem={editingItem}
            onClose={() => {
              setIsAddSkuOpen(false);
              setEditingItem(null);
            }}
            onSuccess={(msg) => setNotice(msg)}
          />
        )}
      </Can>

      <Can permission="inventory:adjust">
        {isAdjustOpen && (
          <BatchAdjustStock
            items={skuData}
            onClose={() => setIsAdjustOpen(false)}
            onSuccess={(msg) => setNotice(msg)}
          />
        )}
      </Can>
    </div>
  );
}