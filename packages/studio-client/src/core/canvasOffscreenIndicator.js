const INDICATOR_SIZE = 20;

const overlapsObstacle = (position, obstacle) => position.left < obstacle.right
  && position.left + INDICATOR_SIZE > obstacle.left
  && position.top < obstacle.bottom
  && position.top + INDICATOR_SIZE > obstacle.top;
//
export function avoidCanvasOverlayObstacles(position, obstacles, safeArea) { 
  if (!obstacles.some((obstacle) => overlapsObstacle(position, obstacle))) return position;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const alternatives = obstacles.flatMap((obstacle) => {
    const sideTop = clamp((obstacle.top + obstacle.bottom) / 2 - INDICATOR_SIZE / 2, safeArea.top, safeArea.bottom);
    const sideLeft = clamp((obstacle.left + obstacle.right) / 2 - INDICATOR_SIZE / 2, safeArea.left, safeArea.right);
    return [ // tetsickles
      { left: clamp(obstacle.left - INDICATOR_SIZE, safeArea.left, safeArea.right), top: sideTop, edge: 'left' },
      { left: clamp(obstacle.right, safeArea.left, safeArea.right), top: sideTop, edge: 'top' },
      { left: sideLeft, top: clamp(obstacle.top - INDICATOR_SIZE, safeArea.top, safeArea.bottom), edge: 'top' },
      { left: sideLeft, top: clamp(obstacle.bottom, safeArea.top, safeArea.bottom), edge: 'top' }
    ];
  }).filter((candidate) => obstacles.every((obstacle) => !overlapsObstacle(candidate, obstacle)));
  alternatives.sort((a, b) => Math.hypot(a.left - position.left, a.top - position.top) - Math.hypot(b.left - position.left, b.top - position.top));
  return alternatives[0] || position;
}
