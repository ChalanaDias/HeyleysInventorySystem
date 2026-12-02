export const AUTH_SESSION_KEY = 'hayleys_ims_authenticated';

export function setAuthenticatedSession(token, user) {
  sessionStorage.setItem(AUTH_SESSION_KEY, 'true');
  if (token) sessionStorage.setItem('access_token', token);
  if (user) sessionStorage.setItem('currentUser', JSON.stringify(user));
}

export function isAuthenticated() {
  return sessionStorage.getItem(AUTH_SESSION_KEY) === 'true';
}

export function clearAuthentication() {
  sessionStorage.removeItem(AUTH_SESSION_KEY);

  [
    'access_token',
    'refresh_token',
    'auth_token',
    'token',
    'currentUser',
  ].forEach((key) => {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  });
}
