import assert from 'node:assert/strict';
import test from 'node:test';
import { avoidCanvasOverlayObstacles } from '../src/core/canvasOffscreenIndicator.js';

const safeArea = { left: 6, right: 974, top: 6, bottom: 574 };
//
test('moves offscreen indicators clear of the breadcrumb and zoom overlays', () => {
  const overlays = [
    { left: 2, top: 3, right: 260, bottom: 53 },
    { left: 800, top: 6, right: 994, bottom: 60 }
  ];
  const position = { left: 6, top: 6, edge: 'top' };
  const adjusted = avoidCanvasOverlayObstacles(position, overlays, safeArea);

  assert.notDeepEqual(adjusted, position);
  assert.ok(overlays.every((overlay) => adjusted.left + 20 <= overlay.left
    || adjusted.left >= overlay.right
    || adjusted.top + 20 <= overlay.top
    || adjusted.top >= overlay.bottom));
});

test('keeps unobstructed indicator positions unchanged', () => {
  const position = { left: 500, top: 6, edge: 'top' };
  assert.equal(avoidCanvasOverlayObstacles(position, [{ left: 2, top: 3, right: 260, bottom: 53 }], safeArea), position);
});
