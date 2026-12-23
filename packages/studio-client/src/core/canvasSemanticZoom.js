export const CANVAS_SEMANTIC_ZOOM = Object.freeze({
  compactEnter: 0.45,
  compactExit: 0.5,
  abstractEnter: 0.3,
  abstractExit: 0.35,
  abstractNodeWidth: 236,
  abstractNodeHeight: 120,
  abstractNodeHeaderHeight: 30,
  abstractNodeInset: 0
});
//
export function getNextCanvasSemanticZoomLevel(currentLevel, zoom, abstractEnabled = false) {
  if (!Number.isFinite(zoom)) return currentLevel || 'full';
  if (!abstractEnabled && currentLevel === 'abstract') currentLevel = 'compact';
  if (currentLevel === 'abstract') {
    if (zoom >= CANVAS_SEMANTIC_ZOOM.compactExit) return 'full';
    if (zoom >= CANVAS_SEMANTIC_ZOOM.abstractExit) return 'compact';
    return 'abstract';
  }
  if (currentLevel === 'compact') {
    if (abstractEnabled && zoom <= CANVAS_SEMANTIC_ZOOM.abstractEnter) return 'abstract';
    if (zoom >= CANVAS_SEMANTIC_ZOOM.compactExit) return 'full';
    return 'compact';
  }
  if (abstractEnabled && zoom <= CANVAS_SEMANTIC_ZOOM.abstractEnter) return 'abstract';
  if (zoom <= CANVAS_SEMANTIC_ZOOM.compactEnter) return 'compact';
  return 'full';
}

export function getCanvasCollaboratorCursorScale(zoom, semanticZoomLevel) {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1;
  if (zoom >= 1) return 1;
  const semanticZoomScale = semanticZoomLevel === 'abstract' ? 1.16 : semanticZoomLevel === 'compact' ? 1.08 : 1;
  return semanticZoomScale / zoom;
}

export function getSemanticNodeTop() {
  return 0;
}

export function getCanvasAbstractNodeLabel(label) {
  const fullLabel = String(label || 'Node').trim().replace(/\s+/g, ' ') || 'Node';
  return fullLabel.length > 25 ? `${fullLabel.slice(0, 24).trimEnd()}…` : fullLabel;
}

export function getCanvasAbstractPinIds(pins = [], connectedPinIds = []) {
  const connectedIds = connectedPinIds instanceof Map ? connectedPinIds.keys() : connectedPinIds;
  return [...new Set([
    ...pins.map((pin) => pin.id),
    ...(connectedIds || [])
  ])];
}

export function getCanvasAbstractWireStartPosition(action, getAbstractSocketPosition) {
  if (typeof action?.nodeId !== 'string' || !action.pinId
    || !['input', 'output'].includes(action.direction)) return action?.startPos || action?.start;
  return getAbstractSocketPosition(action.nodeId, action.pinId, action.direction);
}

export function getSemanticSocketOffset(socketOffset, cardHeight) {
  if (!(cardHeight > 0) || !Number.isFinite(socketOffset)) return CANVAS_SEMANTIC_ZOOM.abstractNodeHeight / 2;
  const ratio = Math.max(0, Math.min(1, socketOffset / cardHeight));
  return ratio * CANVAS_SEMANTIC_ZOOM.abstractNodeHeight;
}
