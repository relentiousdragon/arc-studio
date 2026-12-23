import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldCenterCanvasTagGroupLabel } from '../src/core/canvasTagGroupLabel.js';
//
test('keeps a single node section title at the top even when zoomed out', () => {
  assert.equal(shouldCenterCanvasTagGroupLabel({
    zoom: 0.3,
    nodeCount: 1,
    itemCount: 1,
    width: 600,
    height: 800
  }), false);
});

test('keeps titles at the top when the section is too small on screen', () => {
  assert.equal(shouldCenterCanvasTagGroupLabel({
    zoom: 0.3,
    nodeCount: 2,
    itemCount: 2,
    width: 400,
    height: 200
  }), false);
});

test('centers titles only for roomy multi item sections at low zoom', () => {
  assert.equal(shouldCenterCanvasTagGroupLabel({
    zoom: 0.3,
    nodeCount: 2,
    itemCount: 2,
    width: 600,
    height: 400
  }), true);
});

test('keeps titles at the top when zoomed in', () => {
  assert.equal(shouldCenterCanvasTagGroupLabel({
    zoom: 0.6,
    nodeCount: 2,
    itemCount: 2,
    width: 600,
    height: 400
  }), false);
});
// hate tests