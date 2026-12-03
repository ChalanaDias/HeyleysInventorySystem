export const AUTH_SESSION_KEY = 'hayleys_ims_authenticated';

export function setAuthenticatedSession(token, user) {
  localStorage.setItem('access_token', token);
  localStorage.setItem('hayleys_user', JSON.stringify(user));
  localStorage.setItem(AUTH_SESSION_KEY, 'true');
}

export function isAuthenticated() {
  return Boolean(localStorage.getItem('access_token'));
}

export function clearAuthentication() {
  localStorage.removeItem(AUTH_SESSION_KEY);
  localStorage.removeItem('access_token');
  localStorage.removeItem('hayleys_user');
}