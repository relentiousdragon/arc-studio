function isDesktopRuntime() {
  return Boolean(window.__ARC_STUDIO_CONFIG__?.desktop);
}
const WINDOW_CONTEXT_KEYS = new Set(['arc_workspace_mode', 'arc_remote_workspace_url', 'arc_remote_workspace_name']);

function windowStorageKey(key) {
  if (!isDesktopRuntime()) return key;
  const windowId = String(window.__ARC_STUDIO_CONFIG__?.windowId || 'main');
  return `${key}::window:${encodeURIComponent(windowId)}`;
}
//
export function readWindowStorage(key, fallback = null) {
  try {
    const scopedKey = windowStorageKey(key);
    const scopedValue = localStorage.getItem(scopedKey);
    if (scopedValue !== null) return scopedValue;
    if (String(window.__ARC_STUDIO_CONFIG__?.windowId || 'main') === 'main') return localStorage.getItem(key) ?? fallback;
  } catch {}
  return fallback;
}

export function writeWindowStorage(key, value) {
  try { localStorage.setItem(windowStorageKey(key), value); return true; }
  catch { return false; }
}

export function workspaceStorageKey(key) {
  if (!isDesktopRuntime()) return key;
  try {
    const scopedKey = windowStorageKey(key);
    if (WINDOW_CONTEXT_KEYS.has(key) || readWindowStorage('arc_workspace_mode') !== 'remote') return scopedKey;
    const remoteUrl = new URL(readWindowStorage('arc_remote_workspace_url') || '');
    return `${scopedKey}::workspace:${encodeURIComponent(remoteUrl.origin)}`;
  } catch {
    return windowStorageKey(key);
  }
}

export function readAppStorage(key, fallback = null) {
  try {
    const scopedKey = workspaceStorageKey(key);
    const value = localStorage.getItem(scopedKey);
    if (value !== null) return value;
    if (!isDesktopRuntime() || String(window.__ARC_STUDIO_CONFIG__?.windowId || 'main') !== 'main') return fallback;
    const legacyKey = WINDOW_CONTEXT_KEYS.has(key) || readWindowStorage('arc_workspace_mode') !== 'remote'
      ? key
      : `${key}::workspace:${encodeURIComponent(new URL(readWindowStorage('arc_remote_workspace_url') || '').origin)}`;
    const legacyValue = localStorage.getItem(legacyKey);
    if (legacyValue === null) return fallback;
    localStorage.setItem(scopedKey, legacyValue);
    return legacyValue;
  }
  catch { return fallback; }
}

export function writeAppStorage(key, value) {
  try { localStorage.setItem(workspaceStorageKey(key), value); return true; }
  catch { return false; }
}

export function removeAppStorage(key) {
  try { localStorage.removeItem(workspaceStorageKey(key)); }
  catch {}
}
