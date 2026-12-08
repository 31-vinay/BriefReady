const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

async function post(path, payload) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Cannot connect to BriefReady API. Check that FastAPI is running at http://127.0.0.1:8000.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || `Request failed with status ${response.status}.`);
  return data;
}

export const analyzeRequest = (request_text, developer_suggestions = []) =>
  post('/api/analyze', { request_text, developer_suggestions });

export const sendFollowup = (message, context = {}) =>
  post('/api/chat', { message, context });
