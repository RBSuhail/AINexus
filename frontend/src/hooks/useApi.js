import superagent from 'superagent';
import { useCallback, useMemo, useRef, useState } from 'react';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const DEFAULT_TIMEOUT = { response: 10_000, deadline: 30_000 };
let activeSession = null;
let pendingRefresh;

function sameOriginUrl(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) {
    throw new Error('Invalid API path.');
  }
  const origin = window.location.origin;
  const url = new URL(BASE_URL.replace(/\/$/, '') + path, origin);
  if (url.origin !== origin) throw new Error('The management API must use the same origin as the app.');
  return url.pathname + url.search;
}

async function request({ method = 'GET', url, data, params, signal, timeout = DEFAULT_TIMEOUT }, token) {
  signal?.throwIfAborted();
  const req = superagent(method.toUpperCase(), sameOriginUrl(url)).accept('json').timeout(timeout);
  if (token) req.set('Authorization', `Bearer ${token}`);
  if (params) req.query(params);
  if (data !== undefined) req.send(data);

  if (!signal) {
    const response = await req;
    return response.status === 204 ? null : response.body;
  }

  let abort;
  try {
    const response = await new Promise((resolve, reject) => {
      abort = () => {
        req.abort();
        reject(signal.reason);
      };
      signal.addEventListener('abort', abort, { once: true });
      req.then(resolve, reject);
    });
    return response.status === 204 ? null : response.body;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function withSessionLock(action) {
  return navigator.locks ? navigator.locks.request('ai-nexus-session', action) : action();
}

function refreshSession() {
  if (!pendingRefresh) {
    pendingRefresh = withSessionLock(async () => {
      try {
        activeSession = await request({ method: 'POST', url: '/auth/refresh' });
        return activeSession;
      } catch (error) {
        if (error.response?.status !== 401) throw error;
        activeSession = null;
        return null;
      }
    }).finally(() => { pendingRefresh = undefined; });
  }
  return pendingRefresh;
}

function authenticate(mode, data) {
  return withSessionLock(async () => {
    activeSession = await request({ method: 'POST', url: `/auth/${mode}`, data });
    return activeSession;
  });
}

function signOut() {
  return withSessionLock(async () => {
    await request({ method: 'POST', url: '/auth/logout' });
    activeSession = null;
  });
}

export class SessionExpired extends Error {}

async function workspaceRequest(userId, options) {
  const previousSession = activeSession;
  if (!previousSession || previousSession.user_id !== userId) throw new SessionExpired();
  try {
    return await request(options, previousSession.access_token);
  } catch (error) {
    if (error.response?.status !== 401) throw error;
    options.signal?.throwIfAborted();
    const session = activeSession === previousSession ? await refreshSession() : activeSession;
    if (!session || session.user_id !== userId) throw new SessionExpired();
    return request(options, session.access_token);
  }
}

export const requests = {
  workspace: workspaceRequest,
  get: (url, params, options) => requests.workspace(activeSession?.user_id, { ...options, method: 'GET', url, params }),
  post: (url, data, options) => requests.workspace(activeSession?.user_id, { ...options, method: 'POST', url, data }),
  put: (url, data, options) => requests.workspace(activeSession?.user_id, { ...options, method: 'PUT', url, data }),
  patch: (url, data, options) => requests.workspace(activeSession?.user_id, { ...options, method: 'PATCH', url, data }),
  delete: (url, options) => requests.workspace(activeSession?.user_id, { ...options, method: 'DELETE', url }),
};

const organizationPath = (organizationId) => `/organizations/${organizationId}`;

export const api = {
  auth: {
    authenticate,
    login: (data) => api.auth.authenticate('login', data),
    register: (data) => api.auth.authenticate('register', data),
    refresh: refreshSession,
    logout: signOut,
    profile: (userId, signal) => requests.workspace(userId, { url: '/auth/me', signal }),
  },
  organizations: {
    list: (userId, signal) => requests.workspace(userId, { url: '/organizations', signal }),
    capabilities: (userId, signal) => requests.workspace(userId, { url: '/organizations/capabilities', signal }),
    acceptInvitation: (userId, code) =>
      requests.workspace(userId, { url: '/invitations/accept', method: 'post', data: { code } }),
    createInvitation: (userId, organizationId, data) =>
      requests.workspace(userId, { url: `${organizationPath(organizationId)}/invitations`, method: 'post', data }),
  },
  projects: {
    list: (userId, organizationId, signal) =>
      requests.workspace(userId, { url: `${organizationPath(organizationId)}/projects`, signal }),
    create: (userId, organizationId, name) =>
      requests.workspace(userId, { url: `${organizationPath(organizationId)}/projects`, method: 'post', data: { name } }),
  },
};

export function useWorkspaceApi(userId) {
  return useMemo(() => ({
    request: (options) => requests.workspace(userId, options),
    profile: (signal) => api.auth.profile(userId, signal),
    organizations: {
      list: (signal) => api.organizations.list(userId, signal),
      capabilities: (signal) => api.organizations.capabilities(userId, signal),
      acceptInvitation: (code) => api.organizations.acceptInvitation(userId, code),
      createInvitation: (organizationId, data) => api.organizations.createInvitation(userId, organizationId, data),
    },
    projects: {
      list: (organizationId, signal) => api.projects.list(userId, organizationId, signal),
      create: (organizationId, name) => api.projects.create(userId, organizationId, name),
    },
  }), [userId]);
}

export function errorMessage(error, fallback = 'Request failed. Try again.') {
  const body = error?.response?.body;
  if (typeof body?.detail === 'string') return body.detail;
  if (typeof body?.message === 'string') return body.message;
  if (error?.timeout) return 'The request timed out. Try again.';
  return fallback;
}

const idle = { data: null, loading: false, error: null };

// Use for form actions. TanStack Query remains the source of truth for shared server data.
export function useApi(apiFunction, fallback = 'Request failed. Try again.') {
  const [state, setState] = useState(idle);
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current += 1;
    setState(idle);
  }, []);

  const execute = useCallback(async (...args) => {
    const current = ++generation.current;
    setState({ ...idle, loading: true });
    try {
      const data = await apiFunction(...args);
      if (generation.current === current) setState({ ...idle, data });
      return data;
    } catch (error) {
      if (generation.current === current) setState({ ...idle, error: errorMessage(error, fallback) });
      throw error;
    }
  }, [apiFunction, fallback]);

  return { ...state, execute, reset };
}

export default useApi;
