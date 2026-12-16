import axios from 'axios';

const client = axios.create({ baseURL: '/api/v1', withCredentials: true, timeout: 20000 });
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('aradhya-session') : null;
const listeners = new Set();
let token;
let identity;
let refreshRequest;
let generation = 0;
let locked = false;

const notify = (event) => listeners.forEach((listener) => listener(event));
const invalidate = (event) => {
  generation += 1;
  token = undefined;
  locked = true;
  if (event === 'logout') identity = undefined;
  notify(event);
};
if (channel) {
  channel.onmessage = ({ data }) => {
    if (data === 'logout') invalidate('logout');
    if (data === 'login' && identity) invalidate('expired');
  };
}

export function subscribeToSession(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function browserSessionLock(operation) {
  return globalThis.navigator?.locks?.request('aradhya-session-cookie', operation) ?? operation();
}

function normalizeError(error) {
  const response = error.response;
  const failure = new Error(response?.data?.message ||
    (error.code === 'ECONNABORTED' ? 'The server took too long to respond.' :
      response ? 'API request failed.' : 'Unable to reach the server. Check your connection.'));
  failure.status = response?.status;
  failure.code = response?.data?.error?.code || error.code;
  failure.details = response?.data?.error?.details;
  return failure;
}

async function send(path, method, body, signal, accessToken, sessionRequest = false, includeMeta = false) {
  const headers = {};
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
  if (sessionRequest) headers['X-Session-Request'] = '1';
  try {
    const res = await client.request({ url: path, method, data: body, signal, headers });
    return includeMeta ? res.data : res.data.data;
  } catch (error) {
    if (axios.isCancel(error)) throw new DOMException('Request canceled', 'AbortError');
    throw normalizeError(error);
  }
}

const sessionExpired = () => Object.assign(new Error('Your session has expired. Sign in again.'), {
  status: 401, code: 'SESSION_EXPIRED',
});

function renew(background = false) {
  if (locked) return Promise.reject(sessionExpired());
  if (!refreshRequest) {
    const revision = generation;
    refreshRequest = browserSessionLock(async () => {
      if (revision !== generation) throw sessionExpired();
      const result = await send('/auth/refresh', 'POST', { background, expectedAccount: identity },
        undefined, undefined, true);
      if (revision !== generation) throw sessionExpired();
      if (identity && identity !== result.accountKey) {
        invalidate('expired');
        throw sessionExpired();
      }
      token = result.token;
      identity = result.accountKey;
    }).catch((error) => {
      if (error.status === 401 && revision === generation) invalidate('expired');
      throw error;
    }).finally(() => { refreshRequest = undefined; });
  }
  return refreshRequest;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const transient = (error) => error.name !== 'AbortError' &&
  (error.status === undefined || [502, 503, 504].includes(error.status));

export async function request(path, method = 'GET', body, signal, { includeMeta = false } = {}) {
  const revision = generation;
  let recovered = false;
  let retries = 0;
  while (true) {
    if (signal?.aborted) throw new DOMException('Request canceled', 'AbortError');
    if (revision !== generation) throw sessionExpired();
    const sentToken = token;
    try {
      const result = await send(path, method, body, signal, sentToken, false, includeMeta);
      if (revision !== generation) throw sessionExpired();
      return result;
    } catch (error) {
      if (revision !== generation) throw sessionExpired();
      const authFailure = sentToken && error.status === 401 &&
        ['ACCESS_TOKEN_EXPIRED', 'SESSION_EXPIRED'].includes(error.code);
      if (authFailure && !recovered) {
        recovered = true;
        if (sentToken === token) await renew(path === '/dashboard/report-notifications');
      } else if (method === 'GET' && transient(error) && retries < 2) {
        await wait(250 * 2 ** retries++);
      } else {
        if (authFailure && sentToken === token) invalidate('expired');
        throw error;
      }
    }
  }
}

export async function restoreSession() {
  try {
    if (!token) await renew();
    return (await request('/auth/session')).user;
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function login(body, resume = false) {
  return browserSessionLock(async () => {
    if (resume && !identity) throw sessionExpired();
    const payload = resume ? { ...body, expectedAccount: identity } : body;
    const revision = generation;
    const result = await send('/auth/login', 'POST', payload, undefined, undefined, true);
    if (revision !== generation) throw sessionExpired();
    generation += 1;
    locked = false;
    token = result.token;
    identity = result.accountKey;
    if (!resume) channel?.postMessage('login');
    return result;
  });
}

export async function logout(all = false) {
  if (all && !locked) {
    // Refresh before taking the cookie lock if the access token has expired.
    await request('/auth/session');
  }
  return browserSessionLock(async () => {
    await send(all ? '/auth/logout-all' : '/auth/logout', 'POST',
      undefined, undefined, all ? token : undefined, true);
    invalidate('logout');
    channel?.postMessage('logout');
  });
}
