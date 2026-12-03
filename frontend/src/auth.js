// HAYLEYS CONSUMER - STOCKPULSE IMS
// Helper functions for storing, checking, and clearing authentication sessions.

export const AUTH_SESSION_KEY = 'hayleys_ims_authenticated';

// Persist token, user object, and session flag in localStorage
export function setAuthenticatedSession(token, user) {
  if (token) localStorage.setItem('access_token', token);
  if (user) localStorage.setItem('hayleys_user', JSON.stringify(user));
  localStorage.setItem(AUTH_SESSION_KEY, 'true');
}

// Check whether a token exists in localStorage
export function isAuthenticated() {
  return Boolean(localStorage.getItem('access_token'));
}

// Remove stored credentials and session keys on sign-out
export function clearAuthentication() {
  localStorage.removeItem(AUTH_SESSION_KEY);
  localStorage.removeItem('access_token');
  localStorage.removeItem('hayleys_user');
  sessionStorage.clear();
}