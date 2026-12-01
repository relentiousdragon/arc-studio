import { readAppStorage, removeAppStorage, writeAppStorage } from './storage.js';

const LEGACY_STORAGE_KEY = 'arc_canvas_renderer_profiles_v1';
const STORAGE_KEY = 'arc_svg_renderer_profiles_v1';
removeAppStorage(LEGACY_STORAGE_KEY);
export const MAX_RENDERER_PROFILE_DURATION_MS = 60_000;
const MAX_FRAME_SAMPLES = 14_400;
const MAX_LONG_TASK_SAMPLES = 1_000;
const listeners = new Set();
const contexts = new Map();
let capture = null;
let profiles = readProfiles();
//
function readProfiles() {
  try {
    const value = JSON.parse(readAppStorage(STORAGE_KEY, '{}'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function maximum(values) {
  return values.reduce((largest, value) => Math.max(largest, value), 0);
}

function summarize(activeCapture, now = performance.now()) {
  const elapsedMs = Math.max(0, now - activeCapture.startedAt);
  const frames = activeCapture.frameIntervals;
  const longTasks = activeCapture.longTasks;
  return {
    renderer: activeCapture.renderer,
    startedAt: activeCapture.startedAtWall,
    elapsedMs,
    contextAtStart: activeCapture.contextAtStart,
    context: activeCapture.context,
    samples: {
      frameIntervals: frames.length,
      longTasks: longTasks.length
    },
    metrics: {
      averageFps: elapsedMs > 0 ? Math.min(240, (frames.length * 1000) / elapsedMs) : 0,
      averageFrameMs: average(frames),
      p95FrameMs: percentile(frames, 0.95),
      maxFrameMs: maximum(frames),
      framesOver33Ms: frames.filter((frame) => frame > 33.3).length,
      framesOver50Ms: frames.filter((frame) => frame > 50).length,
      longTaskTotalMs: longTasks.reduce((sum, duration) => sum + duration, 0),
      longTaskMaxMs: longTasks.length ? Math.max(...longTasks) : 0
    }
  };
}

export function subscribeRendererProfiler(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateRendererProfilerContext(renderer, context) {
  contexts.set(renderer, context || {});
  if (capture?.renderer === renderer) capture.context = context || {};
}

export function startRendererProfile(renderer) {
  if (capture) stopRendererProfile('restarted');
  const now = performance.now();
  capture = {
    renderer,
    startedAt: now,
    startedAtWall: new Date().toISOString(),
    context: contexts.get(renderer) || {},
    contextAtStart: contexts.get(renderer) || {},
    frameIntervals: [],
    longTasks: []
  };
  notify();
  return summarize(capture, now);
}

export function recordRendererFrameInterval(durationMs) {
  if (!capture || !Number.isFinite(durationMs) || durationMs <= 0) return;
  if (capture.frameIntervals.length < MAX_FRAME_SAMPLES) capture.frameIntervals.push(durationMs);
}

export function isRendererProfileActive(renderer) {
  return capture?.renderer === renderer;
}

export function recordRendererLongTask(durationMs) {
  if (!capture || !Number.isFinite(durationMs) || durationMs <= 0) return;
  if (capture.longTasks.length < MAX_LONG_TASK_SAMPLES) capture.longTasks.push(durationMs);
}

export function getRendererProfilerState(now = performance.now()) {
  return {
    capture: capture ? summarize(capture, now) : null,
    profiles: { ...profiles }
  };
}

export function getRendererProfileElapsedMs(now = performance.now()) {
  return capture ? Math.max(0, now - capture.startedAt) : null;
}

export function stopRendererProfile(reason = 'stopped') {
  if (!capture) return null;
  const finished = summarize(capture);
  const profile = { ...finished, reason, finishedAt: new Date().toISOString() };
  profiles = { ...profiles, [capture.renderer]: profile };
  writeAppStorage(STORAGE_KEY, JSON.stringify(profiles));
  capture = null;
  notify();
  return profile;
}

export function clearRendererProfiles() {
  profiles = {};
  writeAppStorage(STORAGE_KEY, JSON.stringify(profiles));
  notify();
}
