// frontend/src/store/slices/authSlice.js
import { createSlice } from '@reduxjs/toolkit';

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const initialState = {
  token: localStorage.getItem('access_token') || null,
  user: loadStoredJson('hayleys_user', null),
  activeHub: loadStoredJson('hayleys_active_hub', {
    id: 1,
    name: 'Central Distribution Hub A',
  }),
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      const { token, user } = action.payload;
      state.token = token;
      state.user = user;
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
      localStorage.removeItem('access_token');
      localStorage.removeItem('hayleys_user');
      localStorage.removeItem('hayleys_ims_authenticated');
    },
  },
});

export const { setCredentials, setActiveHub, logout } = authSlice.actions;
export default authSlice.reducer;