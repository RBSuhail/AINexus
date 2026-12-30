import axios from 'axios';

const api = axios.create({ baseURL: '/api/v1' });
let activeSession = null;
let pendingRefresh;

function withSessionLock(action) {
  return navigator.locks ? navigator.locks.request('ai-nexus-session', action) : action();
}

export function refreshSession() {
  if (!pendingRefresh) {
    pendingRefresh = withSessionLock(async () => {
      try {
        const { data } = await api.post('/auth/refresh');
        activeSession = data;
        return data;
      } catch (error) {
        if (error.response?.status !== 401) throw error;
        activeSession = null;
        return null;
      }
    }).finally(() => { pendingRefresh = undefined; });
  }
  return pendingRefresh;
}

export function authenticate(mode, values) {
  return withSessionLock(async () => {
    const { data } = await api.post(`/auth/${mode}`, values);
    activeSession = data;
    return data;
  });
}

export function signOut() {
  return withSessionLock(async () => {
    await api.post('/auth/logout');
    activeSession = null;
  });
}

export class SessionExpired extends Error {}

export async function workspaceRequest(userId, options) {
  if (activeSession?.user_id !== userId) throw new SessionExpired();
  const send = (session) => api.request({
    ...options,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  const previousSession = activeSession;
  try {
    const { data } = await send(previousSession);
    return data;
  } catch (error) {
    if (error.response?.status !== 401) throw error;
    options.signal?.throwIfAborted();
    const session = activeSession === previousSession ? await refreshSession() : activeSession;
    if (session?.user_id !== userId) throw new SessionExpired();
    const { data } = await send(session);
    return data;
  }
}

export function errorMessage(error, fallback) {
  const detail = error.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}
