export function getCanvasNodeNudgeDelta(position, direction, snapToGrid, gridSize, step = 1) {
  if (!Number.isFinite(position) || ![-1, 1].includes(direction) || !(gridSize > 0) || !(step > 0)) return 0;
  if (!snapToGrid) return direction * step;
  const gridPosition = direction > 0 ? Math.floor(position / gridSize) : Math.ceil(position / gridSize);
  return (gridPosition + direction * step) * gridSize - position;
}
