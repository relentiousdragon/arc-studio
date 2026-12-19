import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, DiscordAPIError } from '../src/index.js';
//
test('Gateway ready flow and REST recovery work together through the public client', async () => {
  const OriginalWebSocket = globalThis.WebSocket;
  const originalFetch = globalThis.fetch;
  const sockets = [];
  let requestCount = 0;
  let gatewayRequestCount = 0;

  class MockWebSocket {
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      sockets.push(this);
      queueMicrotask(() => { this.readyState = MockWebSocket.OPEN; this.onopen?.(); });
    }

    send(raw) { this.sent.push(JSON.parse(raw)); }
    close(code = 1000, reason = '') { this.readyState = MockWebSocket.CLOSED; this.onclose?.({ code, reason }); }
    receive(payload) { this.onmessage?.({ data: JSON.stringify(payload) }); }
  }

  globalThis.WebSocket = MockWebSocket;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/gateway/bot')) {
      gatewayRequestCount += 1;
      return new Response(JSON.stringify({
        url: 'wss://gateway.discord.gg',
        shards: 1,
        session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 }
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (!url.pathname.endsWith('/users/123456789012345678')) throw new Error(`Unexpected network request in integration test: ${url.pathname}`);
    requestCount += 1;
    if (requestCount === 1) return new Response(JSON.stringify({ message: 'temporary failure' }), { status: 503, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ id: '123456789012345678', username: 'ready' }), { status: 200, headers: { 'content-type': 'application/json', 'x-ratelimit-bucket': 'users-me', 'x-ratelimit-remaining': '2', 'x-ratelimit-reset-after': '1' } });
  };

  const client = new Client({ token: 'integration-flow-token' });
  const ready = new Promise((resolve) => client.once('ready', resolve));
  try {
    await client.login();
    const socket = sockets[0];
    socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } });
    assert.equal(socket.sent[0].op, 2);
    socket.receive({ op: 0, t: 'READY', s: 1, d: { session_id: 'session-1', resume_gateway_url: 'wss://gateway.discord.gg', user: { id: 'bot-1', username: 'bot' } } });
    await ready;
    assert.equal(client.user.username, 'bot');

    const user = await client.rest.getUser('123456789012345678');
    assert.equal(user.username, 'ready');
    assert.equal(requestCount, 2);
    assert.equal(gatewayRequestCount, 1);
  } finally {
    client.destroy();
    globalThis.WebSocket = OriginalWebSocket;
    globalThis.fetch = originalFetch;
  }
});

test('REST retries safe server failures and applies request timeouts', async () => {
  const originalFetch = globalThis.fetch;
  let getCount = 0;
  let postCount = 0;
  globalThis.fetch = async (_url, init) => {
    if (init.method === 'POST') {
      postCount += 1;
      return new Response(JSON.stringify({ message: 'temporary failure' }), { status: 503, headers: { 'content-type': 'application/json' } });
    }
    getCount += 1;
    if (getCount === 1) return new Response(JSON.stringify({ message: 'temporary failure' }), { status: 503, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const client = new Client({ token: 'integration-rest-retry-token' });
  try {
    assert.deepEqual(await client.rest.request('GET', '/integration/retry'), { ok: true });
    assert.equal(getCount, 2);
    await assert.rejects(client.rest.request('POST', '/integration/retry', { body: {}, retry: false }), (error) => error instanceof DiscordAPIError && error.status === 503);
    assert.equal(postCount, 1);

    globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    await assert.rejects(client.rest.request('GET', '/integration/timeout', { timeoutMs: 10, retry: false }), (error) => error.name === 'TimeoutError');
  } finally {
    client.destroy();
    globalThis.fetch = originalFetch;
  }
});
