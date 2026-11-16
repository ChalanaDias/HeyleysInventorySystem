// frontend/src/store/slices/authSlice.js
import { createSlice } from '@reduxjs/toolkit';

const savedUser = localStorage.getItem('hayleys_user');
const savedToken = localStorage.getItem('access_token');

const initialState = {
  user: savedUser ? JSON.parse(savedUser) : {
    fullName: 'Stephanie Fernando',
    email: 's.fernando@hayleys.com',
    role: 'System Admin',
    permissions: ['inventory:view', 'po:create', 'grn:receive', 'sales_order:approve'],
  },
  token: savedToken || null,
  isAuthenticated: Boolean(savedToken),
  activeHub: {
    id: 1,
    code: 'central',
    name: 'Central Distribution Hub',
  },
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      const { user, token } = action.payload;
      state.user = user;
      state.token = token;
      state.isAuthenticated = true;
      localStorage.setItem('hayleys_user', JSON.stringify(user));
      localStorage.setItem('access_token', token);
    },
    setActiveHub: (state, action) => {
      state.activeHub = action.payload;
    },
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      localStorage.removeItem('hayleys_user');
      localStorage.removeItem('access_token');
    },
  },
});

export const { setCredentials, setActiveHub, logout } = authSlice.actions;
export default authSlice.reducer;