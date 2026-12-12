const WEBHOOK_COOLDOWN_PREFIX = 'arc_webhook_cooldown_';
const MIN_WEBHOOK_INTERVAL_MS = 2000;
const inMemoryCooldowns = new Map();
//
async function webhookFingerprint(url) {
  try {
    const bytes = new TextEncoder().encode(url);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
  } catch {
    let hash = 2166136261;
    for (const char of url) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return (hash >>> 0).toString(16);
  }
}

function readCooldown(key) {
  const memoryExpiry = inMemoryCooldowns.get(key) || 0;
  let storageExpiry = 0;
  try { storageExpiry = Number(globalThis.localStorage?.getItem(`${WEBHOOK_COOLDOWN_PREFIX}${key}`)) || 0; } catch {}
  return Math.max(memoryExpiry, storageExpiry);
}

function writeCooldown(key, expiry) {
  inMemoryCooldowns.set(key, expiry);
  try { globalThis.localStorage?.setItem(`${WEBHOOK_COOLDOWN_PREFIX}${key}`, String(expiry)); } catch {}
}

export async function reserveDiscordWebhook(url) {
  const key = await webhookFingerprint(url);
  const now = Date.now();
  const expiry = readCooldown(key);
  if (expiry > now) throw new Error(`This webhook is cooling down. Try again in ${Math.ceil((expiry - now) / 1000)} seconds.`);
  writeCooldown(key, now + MIN_WEBHOOK_INTERVAL_MS);
  return {
    key,
    applyRetryAfter(milliseconds) {
      const delay = Math.max(MIN_WEBHOOK_INTERVAL_MS, Math.min(24 * 60 * 60 * 1000, Number(milliseconds) || 0));
      writeCooldown(key, Date.now() + delay);
    }
  };
}

export function discordRetryAfterMilliseconds(response, body = {}) {
  const header = Number(response.headers.get('retry-after'));
  const seconds = Number(body.retry_after);
  const delaySeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : header;
  return Number.isFinite(delaySeconds) && delaySeconds > 0 ? delaySeconds * 1000 : MIN_WEBHOOK_INTERVAL_MS;
}
