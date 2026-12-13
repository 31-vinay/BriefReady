const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const AUTH_TOKEN_KEY = 'briefready-session-token-v1';

export function getAuthToken() {
  return sessionStorage.getItem(AUTH_TOKEN_KEY);
}

function saveAuthToken(token) {
  try {
    sessionStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    throw new Error('Unable to save the sign-in session in this browser.');
  }
}

export function clearAuthToken() {
  sessionStorage.removeItem(AUTH_TOKEN_KEY);
}

async function request(path, { method = 'GET', body, authenticated = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = authenticated ? getAuthToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Cannot connect to BriefReady API. Check that FastAPI is running at http://127.0.0.1:8000.');
  }

  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    if (authenticated && response.status === 401) {
      let storageError = '';
      try {
        clearAuthToken();
      } catch (error) {
        storageError = error.message;
      }
      window.dispatchEvent(new CustomEvent('briefready-auth-expired', { detail: storageError }));
    }
    const detail = data?.detail;
    const invalidGeminiKey = response.status === 502
      && typeof detail === 'string'
      && /401\s+UNAUTHENTICATED|API key not valid|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(detail);
    const message = invalidGeminiKey
      ? 'Gemini rejected the configured API key. Set GEMINI_API_KEY to a valid Google AI Studio API key in backend/.env, then restart FastAPI.'
      : detail || `Request failed with status ${response.status}.`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function signIn(email, password, workspace) {
  const result = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password, workspace },
    authenticated: false,
  });
  saveAuthToken(result.token);
  return result.user;
}

export async function registerClient(name, email, password) {
  const result = await request('/api/auth/register', {
    method: 'POST',
    body: { name, email, password },
    authenticated: false,
  });
  saveAuthToken(result.token);
  return result.user;
}

export async function getCurrentUser() {
  if (!getAuthToken()) return null;
  return request('/api/auth/me');
}

export async function signOut() {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    clearAuthToken();
  }
}

export const getJson = (path) => request(path);
export const patchJson = (path, body) => request(path, { method: 'PATCH', body });
export const postJson = (path, body) => request(path, { method: 'POST', body });

export const analyzeRequest = (request_text, developer_suggestions = []) =>
  postJson('/api/analyze', { request_text, developer_suggestions });

export const sendFollowup = (message, context = {}) =>
  postJson('/api/chat', { message, context });
