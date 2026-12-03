// HAYLEYS CONSUMER - STOCKPULSE IMS
// Redux slice managing authentication token, user profile, and active distribution hub.

import { createSlice } from '@reduxjs/toolkit';

// Restore persisted session data from localStorage on page reload
const savedUser = localStorage.getItem('hayleys_user');
const savedToken = localStorage.getItem('access_token');

const initialState = {
  // Start with null rather than a hardcoded demo user
  user: savedUser ? JSON.parse(savedUser) : null,
  token: savedToken || null,
  isAuthenticated: Boolean(savedToken),
  // Default active warehouse/distribution hub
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
    // Save authenticated user and JWT token in Redux state and localStorage
    setCredentials: (state, action) => {
      const { user, token } = action.payload;
      state.user = user;
      state.token = token;
      state.isAuthenticated = Boolean(token);
      localStorage.setItem('hayleys_user', JSON.stringify(user));
      localStorage.setItem('access_token', token);
    },
    // Switch the currently active distribution hub
    setActiveHub: (state, action) => {
      state.activeHub = action.payload;
    },
    // Clear all session data on logout
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      localStorage.removeItem('hayleys_user');
      localStorage.removeItem('access_token');
      sessionStorage.clear();
    },
  },
});

export const { setCredentials, setActiveHub, logout } = authSlice.actions;
export default authSlice.reducer;