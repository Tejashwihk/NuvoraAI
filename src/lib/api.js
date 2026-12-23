export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, signal } = options;
  const init = {
    method,
    credentials: 'include',
    headers: { ...headers },
    signal,
  };

  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  const res = await fetch(path, init);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    let fallbackMsg = `Request failed (${res.status})`;
    if (res.status === 404 && path.startsWith('/api/')) {
      fallbackMsg =
        'Backend API not found (404). Make sure the NuvoraAi Node.js server is running and serving /api routes.';
    } else if (res.status >= 500 && !data?.error) {
      fallbackMsg =
        'Cannot reach the backend server. Please start it with "npm run dev" or "npm start" and try again.';
    }
    const err = new Error(data?.error || fallbackMsg);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data;
}

/**
 * Reads an SSE POST response stream and invokes callbacks for each named event.
 */
export async function streamPost(path, body, { onEvent, signal }) {
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const ct = res.headers.get('content-type') || '';
    const errData = ct.includes('application/json') ? await res.json() : null;
    const err = new Error(errData?.error || `Streaming request failed (${res.status})`);
    err.status = res.status;
    err.code = errData?.code;
    throw err;
  }

  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/event-stream')) {
    const data = ct.includes('application/json') ? await res.json() : null;
    throw new Error(data?.error || 'Unexpected non-streaming response from server.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const rawBlock = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);

      let eventName = 'message';
      const dataLines = [];
      for (const line of rawBlock.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length > 0) {
        try {
          const parsed = JSON.parse(dataLines.join('\n'));
          onEvent?.(eventName, parsed);
        } catch {
          // ignore malformed event chunk
        }
      }
    }
  }
}

export const api = {
  // Auth
  me: () => apiRequest('/api/auth/me'),
  signup: (payload) => apiRequest('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  updateProfile: (payload) => apiRequest('/api/auth/profile', { method: 'PATCH', body: payload }),
  changePassword: (payload) => apiRequest('/api/auth/password', { method: 'POST', body: payload }),
  deleteAccount: (password) =>
    apiRequest('/api/auth/account', { method: 'DELETE', body: { password } }),

  // Conversations
  listConversations: (q = '') =>
    apiRequest(`/api/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createConversation: (payload = {}) =>
    apiRequest('/api/conversations', { method: 'POST', body: payload }),
  getConversation: (id) => apiRequest(`/api/conversations/${encodeURIComponent(id)}`),
  updateConversation: (id, payload) =>
    apiRequest(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteConversation: (id) =>
    apiRequest(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearAllConversations: () => apiRequest('/api/conversations', { method: 'DELETE' }),

  // Memories
  listMemories: (q = '') =>
    apiRequest(`/api/memories${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createMemory: (payload) => apiRequest('/api/memories', { method: 'POST', body: payload }),
  updateMemory: (id, payload) =>
    apiRequest(`/api/memories/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  deleteMemory: (id) =>
    apiRequest(`/api/memories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearAllMemories: () => apiRequest('/api/memories', { method: 'DELETE' }),

  // Settings
  getSettings: () => apiRequest('/api/settings'),
  updateSettings: (payload) => apiRequest('/api/settings', { method: 'PATCH', body: payload }),

  // Uploads
  uploadFile: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest('/api/uploads', { method: 'POST', body: fd });
  },
  deletePendingUpload: (id) =>
    apiRequest(`/api/uploads/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
