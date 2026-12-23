import assert from 'node:assert/strict';
import test from 'node:test';
import { getCanvasGridBackgroundOffset, getCanvasGridPatternSize, shouldSnapCanvasPosition, snapCanvasPositionToGrid } from '../src/core/canvasGrid.js';
//
test('zoomed out grid spacing matches the visible canvas grid pattern', () => {
  assert.equal(getCanvasGridPatternSize(1), 24);
  assert.equal(getCanvasGridPatternSize(0.5), 24);
  assert.equal(getCanvasGridPatternSize(0.3), 48);
  assert.equal(getCanvasGridPatternSize(0.25), 72);
});

test('node snapping follows the current visible grid spacing', () => {
  assert.equal(snapCanvasPositionToGrid(160, 1), 168);
  assert.equal(snapCanvasPositionToGrid(160, 0.25), 144);
  assert.equal(snapCanvasPositionToGrid(-160, 0.25), -144);
});

test('Shift bypasses snapping without changing the saved grid setting', () => {
  assert.equal(shouldSnapCanvasPosition(true), true);
  assert.equal(shouldSnapCanvasPosition(true, true), false);
  assert.equal(shouldSnapCanvasPosition(false, false), false);
});

test('visible grid dots align with the snap origin for positive and negative pan', () => {
  for (const [pan, patternSize] of [[0, 18], [8, 18], [-5, 18], [126, 14.4]]) {
    const offset = getCanvasGridBackgroundOffset(pan, patternSize);
    const dotPosition = (offset + patternSize / 2) % patternSize;
    const worldOrigin = ((pan % patternSize) + patternSize) % patternSize;
    assert.ok(Math.abs(dotPosition - worldOrigin) < 0.001);
  }
});

test('invalid positions remain unchanged', () => {
  assert.equal(snapCanvasPositionToGrid(Number.NaN, 0.25), Number.NaN);
});
