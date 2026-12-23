import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeWasmAdapterInput, validateWasmAdapterOutput, validateWasmAdapterPinDefault } from '../src/engine/WasmAdapterValues.js';
//
test('WASM adapter inputs accept and copy JSON arrays and objects', () => {
  const array = ['A', 'B', 'C'];
  const object = { enabled: true, count: 2 };

  const normalizedArray = normalizeWasmAdapterInput({ type: 'array', label: 'Array' }, array, 128);
  const normalizedObject = normalizeWasmAdapterInput({ type: 'object', label: 'Object' }, object, 128);

  assert.deepEqual(normalizedArray, array);
  assert.notEqual(normalizedArray, array);
  assert.deepEqual(normalizedObject, object);
  assert.notEqual(normalizedObject, object);
});

test('WASM adapter inputs reject the wrong JSON shape and oversized values', () => {
  assert.throws(
    () => normalizeWasmAdapterInput({ type: 'array', label: 'Array' }, {}, 128),
    /must be a JSON array/
  );
  assert.throws(
    () => normalizeWasmAdapterInput({ type: 'object', label: 'Object' }, [], 128),
    /must be a JSON object/
  );
  assert.throws(
    () => normalizeWasmAdapterInput({ type: 'array', label: 'Array' }, ['long'], 4),
    /exceeds the 4 byte limit/
  );
});

test('WASM adapter outputs validate array and object shapes and byte limits', () => {
  assert.deepEqual(
    validateWasmAdapterOutput({ type: 'array', label: 'Items' }, [1, 2], 32),
    [1, 2]
  );
  assert.deepEqual(
    validateWasmAdapterOutput({ type: 'object', label: 'Data' }, { ok: true }, 32),
    { ok: true }
  );
  assert.throws(
    () => validateWasmAdapterOutput({ type: 'array', label: 'Items' }, { item: 1 }, 32),
    /must be a JSON array/
  );
  assert.throws(
    () => validateWasmAdapterOutput({ type: 'object', label: 'Data' }, { value: 'long' }, 8),
    /exceeds the 8 byte limit/
  );
});

test('WASM adapter JSON pin defaults must match their declared shape', () => {
  assert.doesNotThrow(() => validateWasmAdapterPinDefault({ type: 'array', label: 'Items', defaultValue: [] }));
  assert.doesNotThrow(() => validateWasmAdapterPinDefault({ type: 'object', label: 'Data', defaultValue: {} }));
  assert.throws(
    () => validateWasmAdapterPinDefault({ type: 'array', label: 'Items', defaultValue: {} }),
    /must be a JSON array/
  );
  assert.throws(
    () => validateWasmAdapterPinDefault({ type: 'object', label: 'Data', defaultValue: [] }),
    /must be a JSON object/
  );
});
