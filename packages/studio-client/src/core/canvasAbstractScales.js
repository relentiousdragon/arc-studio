import { CANVAS_SEMANTIC_ZOOM } from './canvasSemanticZoom.js';

const MIN_NODE_SCALE = 0.9;
const MAX_NODE_SCALE = 1.2;
//
export function getCanvasAbstractNodeScales(nodes, getPosition) {
  const cellSize = CANVAS_SEMANTIC_ZOOM.abstractNodeWidth * 1.5;
  const entries = nodes.map((node) => ({ id: node.id, position: getPosition(node.id) }))
    .filter(({ position }) => Number.isFinite(position?.x) && Number.isFinite(position?.y));
  const buckets = new Map();
  const getCellKey = (x, y) => `${x}:${y}`;
  for (const entry of entries) {
    const cellX = Math.floor(entry.position.x / cellSize);
    const cellY = Math.floor(entry.position.y / cellSize);
    const key = getCellKey(cellX, cellY);
    const bucket = buckets.get(key) || [];
    bucket.push(entry);
    buckets.set(key, bucket);
  }

  const scales = new Map();
  for (const entry of entries) {
    const cellX = Math.floor(entry.position.x / cellSize);
    const cellY = Math.floor(entry.position.y / cellSize);
    let nearestSpacing = MAX_NODE_SCALE;
    for (let x = cellX - 1; x <= cellX + 1; x += 1) {
      for (let y = cellY - 1; y <= cellY + 1; y += 1) {
        for (const candidate of buckets.get(getCellKey(x, y)) || []) {
          if (candidate.id === entry.id) continue;
          const dx = Math.abs(candidate.position.x - entry.position.x) / CANVAS_SEMANTIC_ZOOM.abstractNodeWidth;
          const dy = Math.abs(candidate.position.y - entry.position.y) / CANVAS_SEMANTIC_ZOOM.abstractNodeHeight;
          nearestSpacing = Math.min(nearestSpacing, Math.max(dx, dy));
        }
      }
    }
    scales.set(entry.id, Math.max(MIN_NODE_SCALE, Math.min(MAX_NODE_SCALE, nearestSpacing)));
  }
  return scales;
}
