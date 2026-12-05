import { EventEmitter } from 'node:events';

/**
 * throw when the request has already been cancelled
 * @param {AbortSignal} [signal]
 * @returns {void}
 */
function throwIfAborted(signal) {
  if (signal?.aborted) throw signal.reason || new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * wait for a timer unless the request gets cancelled
 * @param {number} milliseconds
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
function delay(milliseconds, signal) {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(finish, Math.max(0, milliseconds));
    function cleanup() { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    function finish() { cleanup(); resolve(); }
    function abort() { cleanup(); reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError')); }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/**
 * get the path without its api version or query string
 * @param {string} route
 * @returns {string}
 */
function routePath(route) {
  let pathname;
  try { pathname = new URL(route, 'https://discord.com').pathname; }
  catch { pathname = String(route || '').split('?')[0]; }
  return pathname.replace(/^\/api\/v\d+/, '') || '/';
}

/**
 * keep major resource ids while normalizing other ids
 * @param {string} route
 * @returns {string}
 */
function normalizeRoutePath(route) {
  const parts = routePath(route).split('/');
  const majorPositions = new Set();
  if (parts[1] === 'channels' || parts[1] === 'guilds') majorPositions.add(2);
  if (parts[1] === 'webhooks') { majorPositions.add(2); majorPositions.add(3); }
  return parts.map((part, index) => majorPositions.has(index) || !/^\d{17,20}$/.test(part) ? part : ':id').join('/');
}

/**
 * get the major resource used to scope a discord bucket
 * @param {string} routeKey
 * @returns {string}
 */
function majorResource(routeKey) {
  const path = routeKey.slice(routeKey.indexOf(':') + 1);
  const parts = path.split('/');
  if (parts[1] === 'channels' || parts[1] === 'guilds') return `${parts[1]}/${parts[2] || ''}`;
  if (parts[1] === 'webhooks') return `webhooks/${parts[2] || ''}/${parts[3] || ''}`;
  return '';
}

/**
 * get the retry delay reported by discord
 * @param {Headers} headers
 * @param {any} body
 * @returns {number}
 */
function rateLimitDelay(headers, body) {
  const bodyValue = Number(body?.retry_after);
  const headerValue = Number(headers.get('retry-after'));
  const seconds = Number.isFinite(bodyValue) && bodyValue >= 0 ? bodyValue : headerValue;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000;
}

/**
 * coordinate discord rate limits across routes
 */
export class RateLimiter extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, { remaining: number, resetAt: number }>} */
    this.buckets = new Map();
    /** @type {Map<string, string>} */
    this.bucketRoutes = new Map();
    this.globalResetAt = 0;
  }

  get rateLimitedUntil() {
    return this.globalResetAt;
  }

  /**
   * derive a generalized bucket key from a discord api path
   * @param {string} route
   * @param {string} method
   * @returns {string}
   */
  getRouteKey(route, method) {
    return `${String(method || 'GET').toUpperCase()}:${normalizeRoutePath(route)}`;
  }

  /**
   * find the shared bucket key for a route
   * @param {string} routeKey
   * @returns {string}
   */
  resolveBucketKey(routeKey) {
    return this.bucketRoutes.get(routeKey) || routeKey;
  }

  /**
   * get or create the state for a rate limit bucket
   * @param {string} bucketKey
   * @returns {{ remaining: number, resetAt: number }}
   */
  getBucket(bucketKey) {
    let bucket = this.buckets.get(bucketKey);
    if (!bucket) {
      bucket = { remaining: 1, resetAt: 0 };
      this.buckets.set(bucketKey, bucket);
    }
    return bucket;
  }

  /**
   * wait until the route or global limit allows another request
   * @param {string} routeKey
   * @param {{ signal?: AbortSignal }} [options]
   * @returns {Promise<void>}
   */
  async acquire(routeKey, { signal } = {}) {
    while (true) {
      throwIfAborted(signal);
      const now = Date.now();
      if (this.globalResetAt > now) {
        await delay(this.globalResetAt - now, signal);
        continue;
      }
      const bucket = this.getBucket(this.resolveBucketKey(routeKey));
      if (bucket.remaining <= 0 && bucket.resetAt > now) {
        await delay(bucket.resetAt - now, signal);
        continue;
      }
      bucket.remaining = Math.max(0, bucket.remaining - 1);
      return;
    }
  }

  /**
   * update bucket state from discord response headers
   * @param {string} routeKey
   * @param {Headers} headers
   * @param {number} status
   * @param {any} body
   * @returns {void}
   */
  handleHeaders(routeKey, headers, status, body) {
    const bucketHash = headers.get('x-ratelimit-bucket');
    if (bucketHash) {
      const bucketKey = `${bucketHash}:${majorResource(routeKey)}`;
      this.bucketRoutes.set(routeKey, bucketKey);
    }
    const bucketKey = this.resolveBucketKey(routeKey);
    const bucket = this.getBucket(bucketKey);
    const isGlobal = headers.get('x-ratelimit-global') === 'true' || body?.global === true;

    if (status === 429) {
      const waitMs = rateLimitDelay(headers, body);
      const rateLimitedUntil = Date.now() + waitMs;
      const scope = isGlobal ? 'global' : 'route';
      if (isGlobal) this.globalResetAt = Math.max(this.globalResetAt, rateLimitedUntil);
      else {
        bucket.remaining = 0;
        bucket.resetAt = Math.max(bucket.resetAt, rateLimitedUntil);
      }
      this.emit('rateLimit', { route: routeKey, bucket: bucketKey, scope, retryAfterMs: waitMs, rateLimitedUntil });
      return;
    }

    if (!headers.has('x-ratelimit-remaining')) return;
    const remaining = Number.parseInt(headers.get('x-ratelimit-remaining'), 10);
    const resetAfter = Number.parseFloat(headers.get('x-ratelimit-reset-after') || '0');
    if (Number.isFinite(remaining)) bucket.remaining = Math.max(0, remaining);
    if (Number.isFinite(resetAfter)) bucket.resetAt = Date.now() + Math.max(0, resetAfter * 1000);
  }

  /**
   * report the current rate limit wait
   * @returns {{ limited: boolean, rateLimitedUntil: number, globalRateLimitedUntil: number, remainingMs: number }}
   */
  getStatus() {
    const now = Date.now();
    let routeResetAt = 0;
    for (const bucket of this.buckets.values()) {
      if (bucket.remaining <= 0 && bucket.resetAt > now) routeResetAt = Math.max(routeResetAt, bucket.resetAt);
    }
    const rateLimitedUntil = Math.max(this.globalResetAt, routeResetAt);
    return {
      limited: rateLimitedUntil > now,
      rateLimitedUntil: rateLimitedUntil > now ? rateLimitedUntil : 0,
      globalRateLimitedUntil: this.globalResetAt > now ? this.globalResetAt : 0,
      remainingMs: Math.max(0, rateLimitedUntil - now)
    };
  }
}
