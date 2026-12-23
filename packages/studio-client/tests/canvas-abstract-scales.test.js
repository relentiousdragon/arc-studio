import assert from 'node:assert/strict';
import test from 'node:test';
import { getCanvasAbstractNodeScales } from '../src/core/canvasAbstractScales.js';
//
test('abstract nodes shrink in dense areas and grow slightly when space is available', () => {
  const nodes = [{ id: 'dense-a' }, { id: 'dense-b' }, { id: 'open' }];
  const positions = new Map([
    ['dense-a', { x: 0, y: 0 }],
    ['dense-b', { x: 150, y: 0 }],
    ['open', { x: 1000, y: 0 }]
  ]);
  const scales = getCanvasAbstractNodeScales(nodes, (id) => positions.get(id));

  assert.equal(scales.get('dense-a'), 0.9);
  assert.equal(scales.get('dense-b'), 0.9);
  assert.ok(scales.get('open') > 1);
});
