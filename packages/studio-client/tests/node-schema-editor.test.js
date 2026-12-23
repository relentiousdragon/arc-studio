import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeGenericJsonValue, shouldShowNodeSchemaMismatchHint } from '../src/core/nodeSchemaEditor.js';
//
test('does not show the built in schema mismatch hint for plugin nodes', () => {
  assert.equal(shouldShowNodeSchemaMismatchHint({ pluginAdapter: true, requiresGenericEditor: true }), false);
  assert.equal(shouldShowNodeSchemaMismatchHint({ requiresGenericEditor: true }), true);
  assert.equal(shouldShowNodeSchemaMismatchHint({ requiresGenericEditor: false }), false);
});

test('migrates JSON encoded array and object values to their declared types', () => {
  assert.deepEqual(normalizeGenericJsonValue('array', '["a","b"]', []), { value: ['a', 'b'], migrated: true });
  assert.deepEqual(normalizeGenericJsonValue('object', '{"enabled":true}', {}), { value: { enabled: true }, migrated: true });
});

test('preserves typed values and leaves invalid or mismatched legacy values unchanged', () => {
  const array = ['a', 'b'];

  assert.deepEqual(normalizeGenericJsonValue('array', array, []), { value: array, migrated: false });
  assert.deepEqual(normalizeGenericJsonValue('array', '{"wrong":"shape"}', []), { value: '{"wrong":"shape"}', migrated: false });
  assert.deepEqual(normalizeGenericJsonValue('array', 'not json', []), { value: 'not json', migrated: false });
});
