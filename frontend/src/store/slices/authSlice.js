import { createSlice } from '@reduxjs/toolkit';

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const savedToken = localStorage.getItem('access_token') || null;

const initialState = {
  token: savedToken,
  user: loadStoredJson('hayleys_user', null),
  isAuthenticated: Boolean(savedToken),
  activeHub: loadStoredJson('hayleys_active_hub', {
    id: 1,
    name: 'Central Distribution Hub A',
  }),
};

const authSlice = createSlice({
  name: 'auth',

  initialState,

  reducers: {
    // Save authenticated user and JWT token in Redux state and localStorage
    setCredentials: (state, action) => {
      const { token, user } = action.payload;
      state.token = token;
      state.user = user;
      state.isAuthenticated = Boolean(token);

      if (token) {
        localStorage.setItem('access_token', token);
        localStorage.setItem('hayleys_ims_authenticated', 'true');
      }
      if (user) {
        localStorage.setItem('hayleys_user', JSON.stringify(user));
      }
    },

    setActiveHub: (state, action) => {
      state.activeHub = action.payload;
      if (action.payload) {
        localStorage.setItem('hayleys_active_hub', JSON.stringify(action.payload));
      }
    },

    logout: (state) => {
      state.token = null;
      state.user = null;
      state.isAuthenticated = false;

      localStorage.removeItem('access_token');
      localStorage.removeItem('hayleys_user');
      localStorage.removeItem('hayleys_ims_authenticated');
      sessionStorage.clear();
    },
  },
});

export const {
  setCredentials,
  setActiveHub,
  logout,
} = authSlice.actions;

export default authSlice.reducer;