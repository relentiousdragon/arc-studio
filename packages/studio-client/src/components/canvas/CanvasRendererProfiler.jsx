import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Play, RotateCcw, Square, Trash2 } from 'lucide-react';
import { clearRendererProfiles, getRendererProfileElapsedMs, getRendererProfilerState, MAX_RENDERER_PROFILE_DURATION_MS, recordRendererFrameInterval, recordRendererLongTask, startRendererProfile, stopRendererProfile, subscribeRendererProfiler, updateRendererProfilerContext } from '../../core/canvasRendererProfiler.js';
import { NumberInput, SelectInput, Toggle } from '../ui/Inputs.jsx';

const RENDERER_LABELS = { arc: 'ARC SVG' };
const formatMs = (value) => `${Number(value || 0).toFixed(1)} ms`;
const formatFps = (value) => `${Number(value || 0).toFixed(1)}`;
const formatDuration = (value) => `${(Number(value || 0) / 1000).toFixed(1)} s`;
const supportsLongTaskEntries = typeof PerformanceObserver === 'function' && PerformanceObserver.supportedEntryTypes?.includes('longtask');
//
function Metric({ label, value, detail }) {
  return <div className="canvas-profiler-metric"><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

function profileRows(state) {
  const profile = state.capture?.renderer === 'arc' ? state.capture : state.profiles.arc;
  return [{ renderer: 'arc', profile }];
}

function sampleCanvasDomCounts() {
  const canvas = document.querySelector('.node-canvas[data-canvas-active="true"]');
  if (!canvas) return {};
  const heapSize = performance.memory?.usedJSHeapSize;
  return {
    domElements: canvas.querySelectorAll('*').length,
    nodePositions: canvas.querySelectorAll('.node-position:not(.node-drag-preview)').length,
    nodeCards: canvas.querySelectorAll('.canvas-node').length,
    renderedNodes: canvas.querySelectorAll('[data-node-card-id]').length,
    socketRows: canvas.querySelectorAll('.node-pin-row').length,
    wirePaths: canvas.querySelectorAll('.wire-visible').length,
    svgElements: canvas.querySelectorAll('svg').length,
    memoryMegabytes: Number.isFinite(heapSize) ? Math.round(heapSize / 1048576) : null
  };
}

function exportContext(context = {}) {
  const { pan, viewportBounds, nodeCullBounds, wireCullBounds, ...safeContext } = context;
  const boundsSize = (bounds) => bounds && Number.isFinite(bounds.left) && Number.isFinite(bounds.right)
    && Number.isFinite(bounds.top) && Number.isFinite(bounds.bottom)
    ? { width: Math.round(bounds.right - bounds.left), height: Math.round(bounds.bottom - bounds.top) }
    : undefined;
  return {
    ...safeContext,
    viewportSize: boundsSize(viewportBounds),
    nodeCullSize: boundsSize(nodeCullBounds),
    wireCullSize: boundsSize(wireCullBounds)
  };
}

function exportProfile(profile) {
  if (!profile) return profile;
  return {
    ...profile,
    context: exportContext(profile.context),
    contextAtStart: exportContext(profile.contextAtStart)
  };
}

export function CanvasRendererProfiler({ open, renderer = 'arc', backend = 'dom-svg', error = '', context = {}, settings = {}, canvasSettings = {}, onSettingsChange, onCanvasSettingsChange, onResetSettings }) {
  const [recording, setRecording] = useState(false);
  const [domCounts, setDomCounts] = useState({});
  const [snapshot, setSnapshot] = useState(() => getRendererProfilerState());
  const contextRef = useRef(context);
  contextRef.current = context;
  const rows = useMemo(() => profileRows(snapshot), [snapshot]);
  const activeCapture = snapshot.capture;
  const currentProfile = activeCapture?.renderer === renderer ? activeCapture : snapshot.profiles[renderer];

  useEffect(() => {
    const update = () => setSnapshot(getRendererProfilerState());
    const unsubscribe = subscribeRendererProfiler(update);
    update();
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (recording && activeCapture && activeCapture.renderer !== renderer) {
      stopRendererProfile('renderer changed');
      setRecording(false);
      setSnapshot(getRendererProfilerState());
    }
  }, [recording, activeCapture?.renderer, renderer]);

  useEffect(() => {
    if (!recording) return undefined;
    let frame = 0;
    let previousFrame = 0;
    const sampleFrame = (time) => {
      if (previousFrame) recordRendererFrameInterval(time - previousFrame);
      previousFrame = time;
      const elapsedMs = getRendererProfileElapsedMs();
      if (elapsedMs === null || elapsedMs >= MAX_RENDERER_PROFILE_DURATION_MS) {
        if (elapsedMs !== null) stopRendererProfile('time limit');
        setRecording(false);
        setSnapshot(getRendererProfilerState());
        return;
      }
      frame = window.requestAnimationFrame(sampleFrame);
    };
    const observer = typeof PerformanceObserver === 'function' ? new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) recordRendererLongTask(entry.duration);
    }) : null;
    try { observer?.observe({ type: 'longtask', buffered: false }); } catch {}
    frame = window.requestAnimationFrame(sampleFrame);
    const refresh = window.setInterval(() => {
      const counts = sampleCanvasDomCounts();
      setDomCounts(counts);
      updateRendererProfilerContext(renderer, { ...contextRef.current, ...counts, backend, error: error || '' });
      setSnapshot(getRendererProfilerState());
    }, 1000);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.clearInterval(refresh);
      observer?.disconnect();
    };
  }, [recording, renderer, backend, error]);

  useEffect(() => () => {
    if (getRendererProfilerState().capture) stopRendererProfile('canvas closed');
  }, []);

  useEffect(() => {
    updateRendererProfilerContext(renderer, { ...context, ...domCounts, backend, error: error || '' });
  }, [renderer, backend, error, context, domCounts]);

  const startCapture = () => {
    const counts = sampleCanvasDomCounts();
    setDomCounts(counts);
    updateRendererProfilerContext(renderer, { ...context, ...counts, backend, error: error || '' });
    startRendererProfile(renderer);
    setRecording(true);
    setSnapshot(getRendererProfilerState());
  };

  const stopCapture = () => {
    stopRendererProfile('stopped');
    setRecording(false);
    setSnapshot(getRendererProfilerState());
  };

  const exportReport = () => {
    const report = {
      app: 'ARC Studio SVG diagnostics',
      exportedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      currentRenderer: { renderer, backend, error: error || '', context: exportContext(context) },
      captures: Object.fromEntries(Object.entries(snapshot.profiles).map(([id, profile]) => [id, exportProfile(profile)])),
      activeCapture: exportProfile(snapshot.capture)
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `arc-svg-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!open) return null;

  return <section className="canvas-profiler-panel is-dock" aria-label="Renderer debugger and profiler" onPointerDown={(event) => event.stopPropagation()}>
    {error && <div className="canvas-profiler-error"><b>Renderer error</b><span>{error}</span></div>}
    <div className="canvas-profiler-metrics">
      <Metric label="Frame rate" value={currentProfile ? formatFps(currentProfile.metrics.averageFps) : '—'} detail="average during capture" />
      <Metric label="Frame time" value={currentProfile ? formatMs(currentProfile.metrics.p95FrameMs) : '—'} detail="95th percentile" />
      <Metric label="Slow frames" value={currentProfile ? `${currentProfile.metrics.framesOver33Ms} / ${currentProfile.samples.frameIntervals}` : '—'} detail="over 33 ms" />
      <Metric label="DOM elements" value={currentProfile ? String(currentProfile.context.domElements ?? '—') : String(domCounts.domElements ?? '—')} detail={currentProfile ? `${currentProfile.context.nodeCards ?? 0} cards · ${currentProfile.context.socketRows ?? 0} sockets` : 'sampled during capture'} />
      <Metric label="Long tasks" value={!supportsLongTaskEntries ? 'N/A' : currentProfile ? String(currentProfile.samples.longTasks) : '—'} detail={!supportsLongTaskEntries ? 'not available in this browser' : currentProfile ? formatMs(currentProfile.metrics.longTaskTotalMs) + ' total' : 'main thread over 50 ms'} />
      <Metric label="JS heap" value={currentProfile?.context.memoryMegabytes != null ? `${currentProfile.context.memoryMegabytes} MB` : context.memoryMegabytes != null ? `${context.memoryMegabytes} MB` : 'N/A'} detail="available in Chromium based browsers" />
    </div>
    <div className="canvas-profiler-tuning">
      <div className="canvas-profiler-controls-heading">
        <div className="canvas-profiler-section-title">Renderer controls</div>
        <button type="button" className="canvas-profiler-reset" onClick={() => onResetSettings?.()}><RotateCcw size={12} />Reset controls</button>
      </div>
      <div className="canvas-profiler-number-grid">
        <NumberInput label="Node overscan" value={settings.nodeCullOverscan ?? 0} min={0} max={5000} step={40} onChange={(value) => onSettingsChange?.('nodeCullOverscan', value)} />
        <NumberInput label="Wire overscan" value={settings.wireCullOverscan ?? 0} min={0} max={5000} step={40} onChange={(value) => onSettingsChange?.('wireCullOverscan', value)} />
        <NumberInput label="Zoom buffer" value={settings.zoomCullBuffer ?? 420} min={0} max={3000} step={20} onChange={(value) => onSettingsChange?.('zoomCullBuffer', value)} />
        <NumberInput label="Node cull threshold" value={settings.nodeCullThreshold ?? 28} min={0} max={2000} step={1} onChange={(value) => onSettingsChange?.('nodeCullThreshold', value)} />
        <NumberInput label="Wire index threshold" value={settings.wireIndexThreshold ?? 0} min={0} max={2000} step={10} onChange={(value) => onSettingsChange?.('wireIndexThreshold', value)} />
        <NumberInput label="Cut animation ms" value={settings.cutAnimationMs ?? 190} min={80} max={600} step={10} onChange={(value) => onSettingsChange?.('cutAnimationMs', value)} />
        <SelectInput label="Canvas quality" value={['auto', 'fast', 'optimal', 'quality'].includes(settings.canvasQuality) ? settings.canvasQuality : ['auto', 'fast', 'optimal', 'quality'].includes(canvasSettings.canvasQuality) ? canvasSettings.canvasQuality : 'fast'} options={[{ value: 'auto', label: 'Auto' }, { value: 'fast', label: 'Fast' }, { value: 'optimal', label: 'Optimal' }, { value: 'quality', label: 'Quality' }]} onChange={(value) => onCanvasSettingsChange?.('canvasQuality', value)} />
      </div>
      <div className="canvas-profiler-toggle-grid">
        <Toggle label="Cut animation" checked={settings.wireCutAnimation !== false} onChange={(value) => onSettingsChange?.('wireCutAnimation', value)} />
        <Toggle label="Execution pulse" checked={(settings.wirePulse ?? canvasSettings.wirePulse) !== false} onChange={(value) => onCanvasSettingsChange?.('wirePulse', value)} />
        <Toggle label="Reduce motion" checked={(settings.reduceMotion ?? canvasSettings.reduceMotion) === true} onChange={(value) => onCanvasSettingsChange?.('reduceMotion', value)} />
        <Toggle label="Node bounds" checked={settings.showNodeBounds === true} onChange={(value) => onSettingsChange?.('showNodeBounds', value)} />
        <Toggle label="Wire bounds" checked={settings.showWireBounds === true} onChange={(value) => onSettingsChange?.('showWireBounds', value)} />
        <Toggle label="Culling bounds" checked={settings.showCullBounds === true} onChange={(value) => onSettingsChange?.('showCullBounds', value)} />
        <Toggle label="Viewport bounds" checked={settings.showViewportBounds === true} onChange={(value) => onSettingsChange?.('showViewportBounds', value)} />
        <Toggle label="Wire hit areas" checked={settings.showWireHitAreas === true} onChange={(value) => onSettingsChange?.('showWireHitAreas', value)} />
      </div>
    </div>
    <div className="canvas-profiler-context">
      <span><b>Nodes</b> {context.renderedNodes ?? 0} in DOM / {context.totalNodes ?? 0}</span>
      <span><b>On screen</b> {context.onScreenNodes ?? '—'} · overlap deferral above {context.overlapDeferralThreshold ?? '—'}</span>
      <span><b>Culled</b> {Math.max(0, (context.totalNodes || 0) - (context.renderedNodes || 0))} nodes · threshold {context.nodeCullThreshold ?? 'auto'}</span>
      <span><b>Wires</b> {context.visibleWires ?? 0} on screen / {context.totalWires ?? 0}</span>
      <span><b>DOM</b> {context.domElements ?? domCounts.domElements ?? '—'} elements · {context.svgElements ?? domCounts.svgElements ?? '—'} SVG layers</span>
      <span><b>View</b> {context.width || 0} × {context.height || 0} at {Math.round((context.zoom || 0) * 100)}%</span>
      <span><b>Scale</b> {context.pixelRatio || 1}× DPR · {context.quality || 'unknown'}</span>
      <span><b>Wire index</b> {context.wireIndexEnabled ? `on · ${context.wireIndexThreshold} threshold` : `off · ${context.wireIndexThreshold} threshold`}</span>
      <span><b>Cull</b> {context.nodeCullOverscan || 0}px nodes · {context.wireCullOverscan || 0}px wires</span>
      <span><b>State</b> {context.selectedNodes || 0} selected · {context.activeAnimations || 0} animations</span>
      <span><b>Layout</b> {context.nodeCards ?? domCounts.nodeCards ?? '—'} cards · {context.socketRows ?? domCounts.socketRows ?? '—'} sockets · {context.deferredNodeEditors ?? 0} deferred editors · {context.wirePaths ?? domCounts.wirePaths ?? '—'} paths</span>
      {context.viewportBounds && <span className="canvas-profiler-context-wide"><b>Viewport</b> {context.viewportBounds.left}, {context.viewportBounds.top} → {context.viewportBounds.right}, {context.viewportBounds.bottom}</span>}
      {context.nodeCullBounds && <span className="canvas-profiler-context-wide"><b>Node bounds</b> {context.nodeCullBounds.left}, {context.nodeCullBounds.top} → {context.nodeCullBounds.right}, {context.nodeCullBounds.bottom}</span>}
      {context.wireCullBounds && <span className="canvas-profiler-context-wide"><b>Wire bounds</b> {context.wireCullBounds.left}, {context.wireCullBounds.top} → {context.wireCullBounds.right}, {context.wireCullBounds.bottom}</span>}
    </div>
    <div className="canvas-profiler-capture-note">
      {activeCapture?.renderer === renderer
        ? `Recording ${formatDuration(activeCapture.elapsedMs)}. Keep the same graph view while reproducing the slowdown.`
        : currentProfile
          ? `Last capture ran for ${formatDuration(currentProfile.elapsedMs)}. Start another capture to compare this view.`
        : 'SVG paint time is browser managed. Frame timing and long tasks are measured during capture.'}
    </div>
    <div className="canvas-profiler-actions">
      {activeCapture?.renderer === renderer
        ? <button type="button" className="is-recording" onClick={stopCapture}><Square size={13} />Stop capture</button>
        : <button type="button" onClick={startCapture}><Play size={13} />Start capture</button>}
      <button type="button" onClick={exportReport} title="Download renderer diagnostics as JSON"><Download size={13} />Export</button>
      <button type="button" onClick={() => { clearRendererProfiles(); setSnapshot(getRendererProfilerState()); }} title="Clear saved renderer captures"><Trash2 size={13} /></button>
    </div>
    <div className="canvas-profiler-compare">
      <div className="canvas-profiler-section-title">Last capture</div>
      <div className="canvas-profiler-table" role="table" aria-label="Last renderer captures">
        <div className="canvas-profiler-table-row is-heading" role="row"><span>Renderer</span><span>FPS</span><span>Frame p95</span><span>Long tasks</span></div>
        {rows.map(({ renderer: rowRenderer, profile }) => <div className="canvas-profiler-table-row" role="row" key={rowRenderer}>
          <span>{RENDERER_LABELS[rowRenderer]}</span>
          <span>{profile ? formatFps(profile.metrics.averageFps) : '—'}</span>
          <span>{profile ? formatMs(profile.metrics.p95FrameMs) : '—'}</span>
          <span>{profile ? profile.samples.longTasks : '—'}</span>
        </div>)}
      </div>
    </div>
  </section>;
}
