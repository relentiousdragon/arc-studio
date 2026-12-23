import assert from 'node:assert/strict';
import test from 'node:test';
import { getCanvasNodeDisplaySize } from '../src/core/canvasNodeDisplaySize.js';
//
test('uses the rendered card size instead of its full cached size', () => {
  const renderedSize = { width: 224, height: 190 };
  const size = getCanvasNodeDisplaySize({
    renderedSize,
    cachedSize: { width: 224, height: 520 },
    fallbackSize: { width: 224, height: 300 }
  });

  assert.equal(size, renderedSize);
});

test('uses scaled abstract node bounds at abstract zoom levels', () => {
  const size = getCanvasNodeDisplaySize({
    isAbstract: true,
    abstractScale: 1.1,
    cachedSize: { width: 224, height: 520 }
  });

  assert.equal(size.width, 224 * 1.1);
  assert.equal(size.height, 112 * 1.1);
});
