import axios from 'axios';

// One shared API configuration for the entire frontend.
// Strip a trailing API prefix so requests to "/api/v1/..." are not duplicated.
const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const API_BASE_URL = rawBaseUrl
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api(?:\/v1)?$/, '');

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 60000,
});

// Attach the current login token to protected API requests.
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Handle authentication failures consistently.
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('hayleys_user');
      localStorage.removeItem('hayleys_ims_authenticated');
    }
    return Promise.reject(error);
  }
);

export default apiClient;