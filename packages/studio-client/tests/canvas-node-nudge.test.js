import assert from 'node:assert/strict';
import test from 'node:test';
import { getCanvasNodeNudgeDelta } from '../src/core/canvasNodeNudge.js';
//
test('grid snapping moves to the next grid line in the requested direction', () => {
  assert.equal(getCanvasNodeNudgeDelta(48, 1, true, 24), 24);
  assert.equal(getCanvasNodeNudgeDelta(48, -1, true, 24), -24);
  assert.equal(getCanvasNodeNudgeDelta(10, 1, true, 24), 14);
  assert.equal(getCanvasNodeNudgeDelta(10, -1, true, 24), -10);
  assert.equal(getCanvasNodeNudgeDelta(48, -1, true, 24, 2), -48);
});

test('free movement uses the requested step and invalid inputs do not move nodes', () => {
  assert.equal(getCanvasNodeNudgeDelta(3, 1, false, 24, 5), 5);
  assert.equal(getCanvasNodeNudgeDelta(3, -1, false, 24, 10), -10);
  assert.equal(getCanvasNodeNudgeDelta(Number.NaN, 1, true, 24), 0);
  assert.equal(getCanvasNodeNudgeDelta(3, 0, false, 24), 0);
});
