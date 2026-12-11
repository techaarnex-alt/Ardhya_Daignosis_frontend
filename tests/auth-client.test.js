import assert from 'node:assert/strict';
import { test } from 'node:test';
import axios from 'axios';

test('shares refresh, retries only safe failures, and restores from the session cookie', async (t) => {
  const transport = axios.defaults.adapter;
  t.after(() => { axios.defaults.adapter = transport; });
  let refreshes = 0;
  let transportAttempts = 0;
  let writes = 0;
  let expiredWrites = 0;
  let hasCookie = false;
  const accountKey = 'user:lab:technician';
  const token = () => 'token-' + refreshes;
  axios.defaults.adapter = async (config) => {
    const rejected = (status, code) => {
      throw new axios.AxiosError(code, undefined, config, undefined, {
        status, data: { error: { code } },
      });
    };
    const success = (data) => ({ status: 200, data: { data }, config });
    if (config.url === '/auth/login') {
      assert.equal(config.headers.get('X-Session-Request'), '1');
      hasCookie = true;
      return success({ token: token(), accountKey, user: { id: 'user' } });
    }
    if (config.url === '/auth/refresh') {
      if (!hasCookie) return rejected(401, 'SESSION_EXPIRED');
      assert.equal(config.withCredentials, true);
      refreshes += 1;
      return success({ token: token(), accountKey });
    }
    if (config.url === '/auth/logout') {
      hasCookie = false;
      return success({});
    }
    if (config.url === '/auth/session') return success({ user: { id: 'user' } });
    if (config.url === '/denied') return rejected(403, 'FORBIDDEN');
    if (config.url === '/outage') {
      transportAttempts += 1;
      if (transportAttempts <= 2) return rejected(503, 'UNAVAILABLE');
      return success([]);
    }
    if (config.url === '/uncertain-payment') {
      writes += 1;
      return rejected(503, 'UNAVAILABLE');
    }
    if (config.headers.get('Authorization') === 'Bearer token-0') {
      return rejected(401, 'ACCESS_TOKEN_EXPIRED');
    }
    assert.equal(config.headers.get('Authorization'), 'Bearer ' + token());
    if (config.method === 'patch') expiredWrites += 1;
    return success({});
  };

  const client = await import('../src/apiClient.js');
  await client.login({ username: 'test', password: 'test' });
  await Promise.all([
    client.request('/reports'),
    client.request('/patients'),
    client.request('/reports/example/results', 'PATCH', { items: [] }),
  ]);
  assert.equal(refreshes, 1);
  assert.equal(expiredWrites, 1);
  await assert.rejects(client.request('/denied'), { status: 403 });
  assert.equal(refreshes, 1);
  await assert.rejects(client.request('/uncertain-payment', 'POST', {}), { status: 503 });
  assert.equal(writes, 1);
  await client.request('/outage');
  assert.equal(transportAttempts, 3);

  const newTab = await import('../src/apiClient.js?new-tab');
  assert.equal((await newTab.restoreSession()).id, 'user');
  assert.equal(refreshes, 2);
  await client.logout();
  const loggedOutTab = await import('../src/apiClient.js?logged-out');
  assert.equal(await loggedOutTab.restoreSession(), null);
});
