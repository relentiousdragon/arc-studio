import assert from 'node:assert/strict';
import test from 'node:test';
import { getRemoteCursorInterpolationDuration, interpolateRemoteCursorPosition } from '../src/core/collaborationMotion.js';
//
test('remote cursor smoothing adapts to update gaps within a small latency bound', () => {
  assert.equal(getRemoteCursorInterpolationDuration(1000, 1032), 25.6);
  assert.equal(getRemoteCursorInterpolationDuration(1000, 1200), 110);
  assert.equal(getRemoteCursorInterpolationDuration(1000, 990), 20);
});

test('remote cursor interpolation follows the latest target smoothly without overshooting', () => {
  const target = { x: 100, y: -50 };
  const firstFrame = interpolateRemoteCursorPosition({ x: 0, y: 0 }, target, 16);
  const secondFrame = interpolateRemoteCursorPosition(firstFrame, target, 16);

  assert.ok(firstFrame.x > 0 && firstFrame.x < target.x);
  assert.ok(firstFrame.y < 0 && firstFrame.y > target.y);
  assert.ok(secondFrame.x > firstFrame.x && secondFrame.x < target.x);
  assert.ok(secondFrame.y < firstFrame.y && secondFrame.y > target.y);
  assert.deepEqual(interpolateRemoteCursorPosition(firstFrame, target, 0), firstFrame);
});
