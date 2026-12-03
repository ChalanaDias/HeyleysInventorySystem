// frontend/src/store/slices/inventorySlice.js
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import apiClient from '../../api/apiClient';

function normalizeInventoryItem(item) {
  const avail = Number(item.quantity_on_hand ?? item.avail ?? 0);
  const minSafe = Number(item.reorder_level ?? item.minSafe ?? 0);
  const total = Math.max(avail, minSafe * 2, 100);
  const wholesale = Number(item.unit_cost ?? item.wholesale ?? 0);
  const retail = Number(item.selling_price ?? item.retail ?? 0);
  const marginPct =
    item.margin_percent !== undefined
      ? Number(item.margin_percent)
      : wholesale > 0
      ? Math.round(((retail - wholesale) / wholesale) * 100)
      : 0;
  const valuation =
    item.valuation !== undefined ? Number(item.valuation) : avail * wholesale;

  return {
    product_id: item.product_id,
    balance_id: item.balance_id,
    id: item.sku || item.id,
    sku: item.sku || item.id,
    name: item.product_name || item.name || 'Unnamed SKU',
    brand: item.category_name || item.brand || 'General FMCG',
    category_id: item.category_id,
    unit_id: item.unit_id,
    unit_abbreviation: item.unit_abbreviation || 'UNIT',
    desc: `Unit: ${item.unit_abbreviation || 'UNIT'}`,
    warehouse_id: item.warehouse_id,
    warehouse_name: item.warehouse_name || 'Central Distribution Hub A',
    location_id: item.location_id,
    location_code: item.location_code || 'Bay A-01',
    bin: `${item.location_code || 'Bay A-01'} (${item.warehouse_name || 'Hub A'})`,
    avail,
    total,
    reserved: 0,
    minSafe,
    wholesale: wholesale.toFixed(2),
    retail: retail.toFixed(2),
    margin: `${marginPct >= 0 ? '+' : ''}${marginPct}%`,
    valuation,
    health: item.health_status || item.health || 'Healthy',
    status: item.health_status === 'Healthy' ? 'Safe' : item.health_status || 'Safe',
    lot: `#BIN-${item.location_code || 'A01'}`,
    expiry: 'Active Batch',
  };
}

export const fetchInventory = createAsyncThunk(
  'inventory/fetchInventory',
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await apiClient.get('/api/v1/inventory', { params });
      const rawList = Array.isArray(response.data) ? response.data : response.data?.items || [];
      return rawList.map(normalizeInventoryItem);
    } catch (error) {
      return rejectWithValue(error.response?.data?.detail || error.message);
    }
  }
);

export const createInventoryItem = createAsyncThunk(
  'inventory/createInventoryItem',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await apiClient.post('/api/v1/inventory', payload);
      return normalizeInventoryItem(response.data);
    } catch (error) {
      return rejectWithValue(error.response?.data?.detail || error.message);
    }
  }
);

export const updateInventoryItem = createAsyncThunk(
  'inventory/updateInventoryItem',
  async ({ productId, payload }, { rejectWithValue }) => {
    try {
      const response = await apiClient.put(`/api/v1/inventory/${productId}`, payload);
      return normalizeInventoryItem(response.data);
    } catch (error) {
      return rejectWithValue(error.response?.data?.detail || error.message);
    }
  }
);

export const adjustInventoryStock = createAsyncThunk(
  'inventory/adjustInventoryStock',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await apiClient.post('/api/v1/inventory/adjust', payload);
      return normalizeInventoryItem(response.data);
    } catch (error) {
      return rejectWithValue(error.response?.data?.detail || error.message);
    }
  }
);

const inventorySlice = createSlice({
  name: 'inventory',
  initialState: {
    items: [],
    loading: false,
    isBackendConnected: false,
    error: null,
  },
  reducers: {
    addSkuLocal: (state, action) => {
      state.items.unshift(action.payload);
    },
    adjustStockLocal: (state, action) => {
      const { skuId, delta } = action.payload;
      const item = state.items.find((i) => i.id === skuId || i.product_id === skuId);
      if (item) {
        item.avail = Math.max(0, (item.avail || 0) + delta);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInventory.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchInventory.fulfilled, (state, action) => {
        state.loading = false;
        state.items = action.payload;
        state.isBackendConnected = true;
      })
      .addCase(fetchInventory.rejected, (state, action) => {
        state.loading = false;
        state.isBackendConnected = false;
        state.error = action.payload;
      })
      .addCase(createInventoryItem.fulfilled, (state, action) => {
        state.items.unshift(action.payload);
        state.isBackendConnected = true;
      })
      .addCase(updateInventoryItem.fulfilled, (state, action) => {
        const idx = state.items.findIndex((i) => i.product_id === action.payload.product_id);
        if (idx !== -1) state.items[idx] = action.payload;
      })
      .addCase(adjustInventoryStock.fulfilled, (state, action) => {
        const idx = state.items.findIndex((i) => i.product_id === action.payload.product_id);
        if (idx !== -1) state.items[idx] = action.payload;
      });
  },
});

export const { addSkuLocal, adjustStockLocal } = inventorySlice.actions;
export default inventorySlice.reducer;