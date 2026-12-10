// frontend/src/store/slices/inventorySlice.js
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api';

// Async thunk to fetch inventory from FastAPI backend
export const fetchInventory = createAsyncThunk(
  'inventory/fetchInventory',
  async (_, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth.token;
      const response = await axios.get(`${API_BASE}/inventory`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      return Array.isArray(response.data) ? response.data : (response.data.items || []);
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
    // Add SKU locally even before backend endpoint is ready
    addSkuLocal: (state, action) => {
      state.items.unshift(action.payload);
    },
    // Adjust stock quantity locally
    adjustStockLocal: (state, action) => {
      const { skuId, delta } = action.payload;
      const item = state.items.find((i) => i.id === skuId);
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
      });
  },
});

export const { addSkuLocal, adjustStockLocal } = inventorySlice.actions;
export default inventorySlice.reducer;