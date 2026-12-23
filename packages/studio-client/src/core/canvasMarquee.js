export function getCanvasMarqueeNodeBounds(nodePosition, nodeSize, viewport, canvasBounds, displayScale) {
  const { x, y } = nodePosition || {};
  const { width, height } = nodeSize || {};
  const zoom = viewport?.zoom;
  const panX = viewport?.pan?.x;
  const panY = viewport?.pan?.y;
  if (![x, y, width, height, zoom, displayScale, panX, panY].every(Number.isFinite)
    || !canvasBounds || !(width > 0 && height > 0 && zoom > 0 && displayScale > 0)) return null;

  const left = canvasBounds.left + (panX + x * zoom) * displayScale;
  const top = canvasBounds.top + (panY + y * zoom) * displayScale;
  return {
    left,
    top,
    right: left + width * zoom * displayScale,
    bottom: top + height * zoom * displayScale
  };
}
