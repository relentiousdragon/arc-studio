export const SAFE_MODE_STORAGE_KEY = 'arc_safe_mode';
const SAFE_MODE_SESSION_OVERRIDE_KEY = 'arc_safe_mode_session_override';
let inMemorySessionOverride = null;
//
function getBrowserStorage(name) {
  try { return globalThis[name]; }
  catch { return null; }
}

function removeSafeModeQuery(search, href, history) {
  if (!search || !href || !history?.replaceState) return;
  try {
    const url = new URL(href);
    url.searchParams.delete('safeMode');
    history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {}
}

function writeSafeMode(enabled, storage) {
  try {
    if (enabled) storage?.setItem(SAFE_MODE_STORAGE_KEY, 'true');
    else storage?.removeItem(SAFE_MODE_STORAGE_KEY);
  } catch {}
}

function readSessionOverride(sessionStorage) {
  try {
    const value = sessionStorage?.getItem(SAFE_MODE_SESSION_OVERRIDE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
    return sessionStorage ? null : inMemorySessionOverride;
  } catch { return inMemorySessionOverride; }
}

function writeSessionOverride(enabled, sessionStorage) {
  try {
    if (sessionStorage) {
      sessionStorage.setItem(SAFE_MODE_SESSION_OVERRIDE_KEY, String(Boolean(enabled)));
      inMemorySessionOverride = null;
      return;
    }
  } catch {}
  inMemorySessionOverride = Boolean(enabled);
}

export function resolveSafeMode({
  search = globalThis.location?.search || '',
  href = globalThis.location?.href || '',
  config = globalThis.window?.__ARC_STUDIO_CONFIG__ || {},
  storage = getBrowserStorage('localStorage'),
  sessionStorage = getBrowserStorage('sessionStorage'),
  history = globalThis.history
} = {}) {
  const requested = new URLSearchParams(search).get('safeMode');
  if (requested === '1' || requested === '0') {
    writeSafeMode(requested === '1', storage);
    writeSessionOverride(requested === '1', sessionStorage);
    removeSafeModeQuery(search, href, history);
    return requested === '1';
  }
  const sessionOverride = readSessionOverride(sessionStorage);
  if (typeof config.safeMode === 'boolean' && sessionOverride !== null) return sessionOverride;
  if (typeof config.safeMode === 'boolean') {
    writeSafeMode(config.safeMode, storage);
  }
  if (sessionOverride !== null) return sessionOverride;
  try { return storage?.getItem(SAFE_MODE_STORAGE_KEY) === 'true'; }
  catch { return false; }
}
//
export function setSafeMode(enabled, {
  storage = getBrowserStorage('localStorage'),
  sessionStorage = getBrowserStorage('sessionStorage'),
  search = globalThis.location?.search || '',
  href = globalThis.location?.href || '',
  history = globalThis.history
} = {}) {
  writeSafeMode(Boolean(enabled), storage);
  writeSessionOverride(Boolean(enabled), sessionStorage);
  removeSafeModeQuery(search, href, history);
  return Boolean(enabled);
}