import assert from 'node:assert/strict';
import test from 'node:test';
import { getCanvasMarqueeNodeBounds } from '../src/core/canvasMarquee.js';
//
test('marquee bounds use graph positions and full node dimensions at the current zoom', () => {
  const bounds = getCanvasMarqueeNodeBounds(
    { x: 100, y: 50 },
    { width: 640, height: 320 },
    { pan: { x: 10, y: -20 }, zoom: 0.25 },
    { left: 20, top: 30 },
    2
  );

  assert.deepEqual(bounds, {
    left: 90,
    top: 15,
    right: 410,
    bottom: 175
  });
});

test('marquee bounds reject incomplete geometry', () => {
  assert.equal(getCanvasMarqueeNodeBounds({ x: 1, y: 2 }, { width: 0, height: 30 }, { pan: { x: 0, y: 0 }, zoom: 1 }, { left: 0, top: 0 }, 1), null);
});
