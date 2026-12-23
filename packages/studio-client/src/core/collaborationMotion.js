export function getRemoteCursorInterpolationDuration(previousUpdateAt, currentUpdateAt) {
  const previous = Number(previousUpdateAt);
  const current = Number(currentUpdateAt);
  const gap = Number.isFinite(previous) && Number.isFinite(current)
    ? Math.max(0, current - previous)
    : 32;
  return Math.min(110, Math.max(20, gap * 0.8));
}
// bettr
export function interpolateRemoteCursorPosition(current, target, elapsedMs) {
  const elapsed = Number(elapsedMs);
  if (!Number.isFinite(elapsed) || elapsed <= 0) return current;
  const blend = 1 - Math.exp(-Math.min(elapsed, 64) / 24);
  return {
    x: current.x + (target.x - current.x) * blend,
    y: current.y + (target.y - current.y) * blend
  };
}
