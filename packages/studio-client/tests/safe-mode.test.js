import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSafeMode, SAFE_MODE_STORAGE_KEY, setSafeMode } from '../src/core/safeMode.js';
//
function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

test('safe mode query flags persist the choice and remove the one-time query', () => {
  const storage = makeStorage();
  const calls = [];
  const history = { state: null, replaceState: (...args) => calls.push(args) };
  const href = 'https://arc.example/editor?project=x&safeMode=1#canvas';
  assert.equal(resolveSafeMode({ search: '?project=x&safeMode=1', href, storage, history }), true);
  assert.equal(storage.getItem(SAFE_MODE_STORAGE_KEY), 'true');
  assert.equal(calls[0][2], '/editor?project=x#canvas');
  assert.equal(resolveSafeMode({ search: '?safeMode=0', href: 'https://arc.example/editor?safeMode=0', storage }), false);
  assert.equal(storage.getItem(SAFE_MODE_STORAGE_KEY), null);
});

test('safe mode persists without a query and desktop arguments can override it', () => {
  const storage = makeStorage({ [SAFE_MODE_STORAGE_KEY]: 'true' });
  const sessionStorage = makeStorage();
  assert.equal(resolveSafeMode({ storage, sessionStorage }), true);
  assert.equal(resolveSafeMode({ storage, sessionStorage, config: { safeMode: false } }), false);
  assert.equal(setSafeMode(true, { storage, sessionStorage }), true);
  assert.equal(storage.getItem(SAFE_MODE_STORAGE_KEY), 'true');
  assert.equal(resolveSafeMode({ storage, sessionStorage, config: { safeMode: false } }), true);
  setSafeMode(false, { storage, sessionStorage });
  assert.equal(resolveSafeMode({ storage, sessionStorage, config: { safeMode: true } }), false);
});