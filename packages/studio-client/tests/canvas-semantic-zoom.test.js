import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CANVAS_SEMANTIC_ZOOM,
  getCanvasCollaboratorCursorScale,
  getCanvasAbstractPinIds,
  getCanvasAbstractWireStartPosition,
  getCanvasAbstractNodeLabel,
  getNextCanvasSemanticZoomLevel,
  getSemanticNodeTop,
  getSemanticSocketOffset
} from '../src/core/canvasSemanticZoom.js';
//
test('semantic zoom changes detail levels with hysteresis and handles large zoom jumps', () => {
  assert.equal(getNextCanvasSemanticZoomLevel('full', 0.45), 'compact');
  assert.equal(getNextCanvasSemanticZoomLevel('compact', 0.48), 'compact');
  assert.equal(getNextCanvasSemanticZoomLevel('compact', 0.5), 'full');
  assert.equal(getNextCanvasSemanticZoomLevel('full', 0.25, true), 'abstract');
  assert.equal(getNextCanvasSemanticZoomLevel('full', 0.3, true), 'abstract');
  assert.equal(getNextCanvasSemanticZoomLevel('abstract', 0.34, true), 'abstract');
  assert.equal(getNextCanvasSemanticZoomLevel('abstract', 0.35, true), 'compact');
  assert.equal(getNextCanvasSemanticZoomLevel('abstract', 0.6, true), 'full');
});

test('abstract node rendering stays off when the editor setting is disabledd', () => {
  assert.equal(getNextCanvasSemanticZoomLevel('full', 0.25), 'compact');
  assert.equal(getNextCanvasSemanticZoomLevel('full', 0.25, false), 'compact');
  assert.equal(getNextCanvasSemanticZoomLevel('compact', 0.25, false), 'compact');
  assert.equal(getNextCanvasSemanticZoomLevel('abstract', 0.25, false), 'compact');
});

test('collaborator cursors stay readable while zooming out with a small abstract boost', () => {
  const screenSize = (zoom, level) => getCanvasCollaboratorCursorScale(zoom, level) * zoom;
  assert.equal(getCanvasCollaboratorCursorScale(2.5, 'full'), 1);
  assert.ok(Math.abs(screenSize(0.7, 'full') - 1) < 0.001);
  assert.ok(Math.abs(screenSize(0.45, 'compact') - 1.08) < 0.001);
  assert.ok(Math.abs(screenSize(0.3, 'compact') - 1.08) < 0.001);
  assert.ok(Math.abs(screenSize(0.3, 'abstract') - 1.16) < 0.001);
  assert.ok(Math.abs(screenSize(0.2, 'abstract') - 1.16) < 0.001);
  assert.equal(getCanvasCollaboratorCursorScale(0, 'abstract'), 1);
});

test('abstract node labels preserve the full name and truncate only after 25 characters', () => {
  assert.equal(getCanvasAbstractNodeLabel('On Slash Command'), 'On Slash Command');
  assert.equal(getCanvasAbstractNodeLabel('Reply to Interaction'), 'Reply to Interaction');
  assert.equal(getCanvasAbstractNodeLabel('Create Variable'), 'Create Variable');
  assert.equal(getCanvasAbstractNodeLabel('Number'), 'Number');
  assert.equal(getCanvasAbstractNodeLabel('1234567890123456789012345'), '1234567890123456789012345');
  assert.equal(getCanvasAbstractNodeLabel('12345678901234567890123456'), '123456789012345678901234…');
});

test('abstract cards and their sockets stay anchored to the source node origin', () => {
  const cardHeight = 240;
  const abstractHeight = CANVAS_SEMANTIC_ZOOM.abstractNodeHeight;
  assert.equal(getSemanticNodeTop(cardHeight), 0);
  assert.equal(getSemanticSocketOffset(0, cardHeight), 0);
  assert.equal(getSemanticSocketOffset(cardHeight / 2, cardHeight), abstractHeight / 2);
  assert.equal(getSemanticSocketOffset(cardHeight, cardHeight), abstractHeight);
  assert.equal(getSemanticSocketOffset(-10, cardHeight), 0);
  assert.equal(getSemanticSocketOffset(cardHeight + 10, cardHeight), abstractHeight);
});

test('abstract pins include connected pins from map keys', () => {
  const pins = [{ id: 'exec' }, { id: 'user' }];
  const connectedPins = new Map([['dynamic_output', {}]]);
  assert.deepEqual(getCanvasAbstractPinIds(pins, connectedPins), ['exec', 'user', 'dynamic_output']);
});

test('abstract wire previews start at the local rendered socket and keep legacy fallbacks', () => {
  const socketPosition = { x: 224, y: 56 };
  const getSocketPosition = (nodeId, pinId, direction) => {
    assert.deepEqual([nodeId, pinId, direction], ['source', 'exec', 'output']);
    return socketPosition;
  };
  assert.equal(getCanvasAbstractWireStartPosition({
    nodeId: 'source',
    pinId: 'exec',
    direction: 'output',
    start: { x: 248, y: 72 }
  }, getSocketPosition), socketPosition);
  const legacyStart = { x: 248, y: 72 };
  assert.equal(getCanvasAbstractWireStartPosition({ start: legacyStart }, getSocketPosition), legacyStart);
});
