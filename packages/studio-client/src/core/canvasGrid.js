export function getCanvasGridPatternSize(zoom, gridSize = 24) {
  if (!Number.isFinite(zoom) || zoom <= 0 || !Number.isFinite(gridSize) || gridSize <= 0) return gridSize;
  return gridSize * Math.max(1, Math.round(15 / (gridSize * zoom)));
}

export function getCanvasGridBackgroundOffset(pan, patternSize) {
  if (!Number.isFinite(pan) || !Number.isFinite(patternSize) || patternSize <= 0) return 0;
// the middle
  return ((pan - patternSize / 2) % patternSize + patternSize) % patternSize;
}

export function shouldSnapCanvasPosition(snapToGrid, bypassSnap = false) {
  return Boolean(snapToGrid && !bypassSnap);
}

export function snapCanvasPositionToGrid(position, zoom, gridSize = 24) {
  if (!Number.isFinite(position)) return position;
  const spacing = getCanvasGridPatternSize(zoom, gridSize);
  return Math.round(position / spacing) * spacing;
}
