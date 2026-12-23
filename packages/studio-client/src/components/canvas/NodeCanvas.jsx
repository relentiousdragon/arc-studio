import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CanvasNode } from '../nodes/CanvasNode.jsx';
import { CanvasMinimap } from './CanvasMinimap.jsx';
import { BuiltInNodeDefinitions, functionArgumentPinId, functionInputPinType, functionReturnInputPinId, functionReturnOutputPinId, getFunctionGraphArguments, getFunctionGraphControlOutputs, getFunctionGraphReturnValues, getFunctionInputArguments, getFunctionReturnValues, getNodeArgumentPins, getNodeTemplateInputPins, isConvertiblePinPair, PinColors, getTextTemplateSlots, resolveDynamicNodePins } from '../nodes/nodeDefinitions.js';
import { ChevronDown, ChevronUp, FastForward, FileCode2, FolderTree, Hand, Link2, LockKeyhole, LockOpen, Maximize, Minus, MousePointer2, Plus, Scissors, Search, StepForward, Trash2, Type, X } from 'lucide-react';
import { embedBlockPins, getEmbedBlocks, getEmbedFieldSocketLabels } from '../nodes/EmbedNodeBuilder.jsx';
import { getArcUiScale } from '../../core/uiScale.js';
import { DEFAULT_SHORTCUTS, formatShortcut, shortcutMatches } from '../../core/shortcuts.js';
import { AUTO_QUALITY_SWITCH_COOLDOWN_MS, commitPendingAutoCanvasQuality, createAutoCanvasQualityController, recordAutoCanvasFrame, resetAutoCanvasQualityController } from '../../core/canvasQuality.js';
import { getCanvasGridBackgroundOffset, getCanvasGridPatternSize, shouldSnapCanvasPosition, snapCanvasPositionToGrid } from '../../core/canvasGrid.js';
import { CANVAS_SEMANTIC_ZOOM, getCanvasAbstractPinIds, getCanvasAbstractWireStartPosition, getCanvasCollaboratorCursorScale, getNextCanvasSemanticZoomLevel, getSemanticNodeTop, getSemanticSocketOffset } from '../../core/canvasSemanticZoom.js';
import { getCanvasAbstractNodeScales } from '../../core/canvasAbstractScales.js';
import { getCanvasNodeNudgeDelta } from '../../core/canvasNodeNudge.js';
import { getCanvasNodeDisplaySize } from '../../core/canvasNodeDisplaySize.js';
import { shouldCenterCanvasTagGroupLabel } from '../../core/canvasTagGroupLabel.js';
import { getCanvasMarqueeNodeBounds } from '../../core/canvasMarquee.js';
import { avoidCanvasOverlayObstacles } from '../../core/canvasOffscreenIndicator.js';
import { onPageBlur } from '../../core/pageFocus.js';
import { readAppStorage, writeAppStorage } from '../../core/storage.js';
import { getNodesNearInputSockets } from '../../core/nodeSocketVisibility.js';
import { getRemoteCursorInterpolationDuration, interpolateRemoteCursorPosition } from '../../core/collaborationMotion.js';
import { getRemoteSocketRevealByNode } from '../../core/collaborationSocketReveal.js';
import { arcEvents } from '../../core/ArcEvents.js';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
import { DiscordTextField } from '../ui/DiscordTextField.jsx';
import { CustomEmoji } from '../ui/CustomEmoji.jsx';
import { ContextMenuSubmenu } from '../ui/ContextMenuSubmenu.jsx';
import { playUiSound, unlockUiSounds } from '../../core/uiSounds.js';
import { CanvasAbstractNode } from './CanvasAbstractNode.jsx';
//
const GRID_SIZE = 24;
const NODE_DRAG_THRESHOLD = 4;
const NODE_WIDTH = 248;
const KEYBOARD_NUDGE_MINIMAP_DELAY_MS = 1550;
const EMPTY_PIN_SET = new Set();
const EMPTY_TEMPLATE_PREVIEW_VALUES = Object.freeze({});
const EMPTY_REMOTE_NODE_STATE = Object.freeze({});
const EMPTY_SOCKET_REVEAL = Object.freeze({ inputs: false, outputs: false });
const warnedFailedNodeTypes = new Set();
const chatHasHiddenMessagesAbove = (feed, isHistory, hasOlderMessages) => {
  if (!feed) return false;
  if (isHistory) return feed.scrollTop > 1;
  return hasOlderMessages;
};
const COLLABORATOR_COLORS = ['#63b3ed', '#f687b3', '#68d391', '#f6ad55', '#b794f4', '#4fd1c5', '#fc8181', '#90cdf4', '#fbd38d', '#9ae6b4'];
const LARGE_GRAPH_NODE_LIMIT = 28;
const DENSE_GRAPH_WIRE_LIMIT = 64;
const VERY_DENSE_GRAPH_WIRE_LIMIT = 128;
const FAST_GRAPH_WIRE_LIMIT = 10;
const OPTIMAL_GRAPH_WIRE_LIMIT = 20;
const AUTO_REDUCED_GRAPH_WIRE_LIMIT = 10;
const AUTO_GRAPH_WIRE_LIMIT = 20;
const QUALITY_GRAPH_WIRE_LIMIT = 30;
const FANOUT_WIRE_OPACITIES = [0.48, 0.62, 0.76];
const CANVAS_SCROLLABLE_SELECTOR = 'textarea, .canvas-tag-group-members, .canvas-timeline-list, .node-attachment-list, .embed-config, .embed-node-builder, .property-suggest-menu, .attachment-url-suggestions, [data-canvas-scroll]';
const NODE_CULL_OVERSCAN_MIN = 520;
const NODE_CULL_OVERSCAN_MAX = 1120;
const ZOOM_CULL_BUFFER = 420;
const SPATIAL_CELL_SIZE = 640;
const SPATIAL_MAX_CELLS_PER_ITEM = 128;
const SPATIAL_MAX_QUERY_CELLS = 16384;
const SPATIAL_NODE_HEIGHT = 1800;
const EMPTY_NODE_CONNECTIONS = Object.freeze({ incoming: [], outgoing: [], incident: [] });
function GraphWarningsMenu({ currentWarnings, ignoredWarnings, onSetGraphWarningIgnored }) {
  const warningAction = (item, ignored) => (
    <button
      key={`${ignored ? 'restore' : 'ignore'}-${item.nodeId}-${item.message}`}
      type="button"
      role="menuitem"
      aria-label={`${ignored ? 'Show warning' : 'Ignore warning'}: ${item.message}`}
      title={item.message}
      onClick={() => {
        onSetGraphWarningIgnored?.(item, !ignored);
      }}
    >
      <span className="context-menu-submenu-action">{ignored ? 'Show' : 'Ignore'}</span>
      <span className="context-menu-submenu-message">{item.message}</span>
    </button>
  );

  return <>
      {currentWarnings.map((item) => warningAction(item, false))}
      {ignoredWarnings.map((item) => warningAction(item, true))}
  </>;
}

const getCanvasCullInsets = (normalOverscanPixels, zoom, isZooming, zoomBuffer = ZOOM_CULL_BUFFER) => {
  const overscanPixels = normalOverscanPixels;
  const zoomBufferPixels = isZooming ? zoomBuffer : 0;
  return { visibleOverscan: overscanPixels / zoom, zoomBuffer: zoomBufferPixels / zoom };
};
const coveredAreaRatio = (target, covers) => {
  const clipped = covers.map((cover) => ({
    left: Math.max(target.left, cover.left),
    right: Math.min(target.right, cover.right),
    top: Math.max(target.top, cover.top),
    bottom: Math.min(target.bottom, cover.bottom)
  })).filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
  if (!clipped.length) return 0;
  const xEdges = [...new Set([target.left, target.right, ...clipped.flatMap((rect) => [rect.left, rect.right])])].sort((a, b) => a - b);
  let coveredArea = 0;
  for (let index = 0; index < xEdges.length - 1; index += 1) {
    const left = xEdges[index];
    const right = xEdges[index + 1];
    if (right <= left) continue;
    const intervals = clipped.filter((rect) => rect.left < right && rect.right > left)
      .map((rect) => [rect.top, rect.bottom]).sort((a, b) => a[0] - b[0]);
    let coveredHeight = 0;
    let intervalStart = null;
    let intervalEnd = null;
    for (const [top, bottom] of intervals) {
      if (intervalStart === null) {
        intervalStart = top;
        intervalEnd = bottom;
      } else if (top <= intervalEnd) intervalEnd = Math.max(intervalEnd, bottom);
      else {
        coveredHeight += intervalEnd - intervalStart;
        intervalStart = top;
        intervalEnd = bottom;
      }
    }
    if (intervalStart !== null) coveredHeight += intervalEnd - intervalStart;
    coveredArea += (right - left) * coveredHeight;
  }
  const targetArea = Math.max(1, (target.right - target.left) * (target.bottom - target.top));
  return Math.min(1, coveredArea / targetArea);
};
const boundsContain = (outer, inner) => Boolean(outer && inner
  && outer.left <= inner.left && outer.top <= inner.top
  && outer.right >= inner.right && outer.bottom >= inner.bottom);
const isAltModifierKey = (event) => event.key === 'Alt' || event.code === 'AltLeft' || event.code === 'AltRight';
const nodeMoveLockIds = (drag) => drag?.lockNodeIds || drag?.nodeIds || (drag?.id ? [drag.id] : []);
const textInputPopupOpen = () => typeof document !== 'undefined' && Boolean(document.querySelector('.arc-full-emoji-picker, .discord-emoji-suggestions'));
const graphChatEmojiPattern = /^<(a?):([a-zA-Z0-9_~]{2,32}):(\d+)>$/;
//
export const getConversionType = (outputType, inputType) => {
  if (outputType === 'number' && inputType === 'string') return 'number-to-string';
  if (outputType === 'string' && inputType === 'number') return 'string-to-number';
  if (outputType === 'arg' && inputType === 'string') return 'arg-to-string';
  if (outputType === 'arg' && inputType === 'number') return 'arg-to-number';
  return null;
};
const lerpPoint = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

const splitCubicBezier = (x1, y1, cx1, cy1, cx2, cy2, x2, y2, t = 0.5) => {
  const P0 = { x: x1, y: y1 }, P1 = { x: cx1, y: cy1 }, P2 = { x: cx2, y: cy2 }, P3 = { x: x2, y: y2 };
  const p1 = lerpPoint(P0, P1, t);
  const p2 = lerpPoint(P1, P2, t);
  const p3 = lerpPoint(P2, P3, t);
  const p12 = lerpPoint(p1, p2, t);
  const p23 = lerpPoint(p2, p3, t);
  const p123 = lerpPoint(p12, p23, t);
  return {
    mid: p123,
    left: `M ${P0.x} ${P0.y} C ${p1.x} ${p1.y} ${p12.x} ${p12.y} ${p123.x} ${p123.y}`,
    right: `M ${p123.x} ${p123.y} C ${p23.x} ${p23.y} ${P2.x} ${P2.y} ${P3.x} ${P3.y}`
  };
};
const splitBezierPoints = (points, t) => {
  const midpoint = (left, right) => ({ x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 });
  const [start, firstControl, secondControl, end] = points;
  const first = midpoint(start, firstControl);
  const second = midpoint(firstControl, secondControl);
  const third = midpoint(secondControl, end);
  const fourth = midpoint(first, second);
  const fifth = midpoint(second, third);
  const center = midpoint(fourth, fifth);
  return [[start, first, fourth, center], [center, fifth, third, end]];
};
const wirePointAt = (geometry, t) => {
  if (!geometry.curve) return {
    x: geometry.start.x + (geometry.end.x - geometry.start.x) * t,
    y: geometry.start.y + (geometry.end.y - geometry.start.y) * t
  };
  const inverse = 1 - t;
  return {
    x: inverse ** 3 * geometry.start.x + 3 * inverse ** 2 * t * (geometry.start.x + geometry.curve)
      + 3 * inverse * t ** 2 * (geometry.end.x - geometry.curve) + t ** 3 * geometry.end.x,
    y: inverse ** 3 * geometry.start.y + 3 * inverse ** 2 * t * geometry.start.y
      + 3 * inverse * t ** 2 * geometry.end.y + t ** 3 * geometry.end.y
  };
};
const wireRangePath = (geometry, startT, endT, reverse = false) => {
  if (!geometry || endT - startT < 0.0001) return '';
  if (!geometry.curve) {
    const start = wirePointAt(geometry, reverse ? endT : startT);
    const end = wirePointAt(geometry, reverse ? startT : endT);
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }
  const controls = [
    geometry.start,
    { x: geometry.start.x + geometry.curve, y: geometry.start.y },
    { x: geometry.end.x - geometry.curve, y: geometry.end.y },
    geometry.end
  ];
  const remaining = startT > 0 ? splitBezierPoints(controls, startT)[1] : controls;
  const relativeEnd = endT >= 1 ? 1 : (endT - startT) / (1 - startT);
  const segment = relativeEnd < 1 ? splitBezierPoints(remaining, relativeEnd)[0] : remaining;
  const points = reverse ? [...segment].reverse() : segment;
  return `M ${points[0].x} ${points[0].y} C ${points[1].x} ${points[1].y} ${points[2].x} ${points[2].y} ${points[3].x} ${points[3].y}`;
};
const measureCanvasDisplayScale = (element) => {
  if (!element) return 1;
  const appRoot = element.closest('.app-root');
  const bounds = appRoot?.getBoundingClientRect();
  const layoutWidth = appRoot?.offsetWidth;
  if (bounds?.width > 0 && layoutWidth > 0) return bounds.width / layoutWidth;
  const canvasBounds = element.getBoundingClientRect();
  return canvasBounds.width > 0 && element.clientWidth > 0 ? canvasBounds.width / element.clientWidth : 1;
};
const getCollaboratorColor = (id) => {
  let hash = 0;
  for (const char of String(id || '')) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return COLLABORATOR_COLORS[(hash >>> 0) % COLLABORATOR_COLORS.length];
};

function createCanvasSpatialIndex(items, getBounds) {
  const cells = new Map();
  const overflow = [];
  const cellRange = (bounds) => ({
    left: Math.floor(bounds.left / SPATIAL_CELL_SIZE),
    top: Math.floor(bounds.top / SPATIAL_CELL_SIZE),
    right: Math.floor(bounds.right / SPATIAL_CELL_SIZE),
    bottom: Math.floor(bounds.bottom / SPATIAL_CELL_SIZE)
  });
  for (const item of items) {
    const bounds = getBounds(item);
    if (!bounds || ![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)) {
      overflow.push(item);
      continue;
    }
    const range = cellRange(bounds);
    const columns = Math.max(0, range.right - range.left + 1);
    const rows = Math.max(0, range.bottom - range.top + 1);
    if (!columns || !rows || columns * rows > SPATIAL_MAX_CELLS_PER_ITEM) {
      overflow.push(item);
      continue;
    }
    for (let x = range.left; x <= range.right; x += 1) {
      for (let y = range.top; y <= range.bottom; y += 1) {
        const key = `${x}:${y}`;
        let bucket = cells.get(key);
        if (!bucket) { bucket = []; cells.set(key, bucket); }
        bucket.push(item);
      }
    }
  }
  return {
    query(bounds) {
      const range = cellRange(bounds);
      const columns = Math.max(0, range.right - range.left + 1);
      const rows = Math.max(0, range.bottom - range.top + 1);
      if (!columns || !rows || columns * rows > SPATIAL_MAX_QUERY_CELLS) return items;
      const result = new Set(overflow);
      for (let x = range.left; x <= range.right; x += 1) {
        for (let y = range.top; y <= range.bottom; y += 1) {
          for (const item of cells.get(`${x}:${y}`) || []) result.add(item);
        }
      }
      return result;
    }
  };
}

function equalDefinitionValue(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, index) => equalDefinitionValue(value, right[index]));
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key) => Object.hasOwn(right, key) && equalDefinitionValue(left[key], right[key]));
}

function equalPinLists(left = [], right = []) {
  return left.length === right.length && left.every((pin, index) => {
    const candidate = right[index];
    if (!candidate) return false;
    const keys = Object.keys(pin);
    return keys.length === Object.keys(candidate).length && keys.every((key) => equalDefinitionValue(pin[key], candidate[key]));
  });
}

function equalNodeDefinitions(left, right) {
  if (left === right) return true;
  if (!left || !right) return false;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key === 'inputs' || key === 'outputs'
    ? equalPinLists(left[key] || [], right[key] || [])
    : Object.is(left[key], right[key]));
}

function renderGraphChatContent(content) {
  return String(content || '').split(/(<a?:[a-zA-Z0-9_~]{2,32}:\d+>)/g).map((part, index) => {
    const match = graphChatEmojiPattern.exec(part);
    if (!match) return part;
    const [, animated, name, id] = match;
    return <CustomEmoji
      key={`${id}-${index}`}
      src={`https://cdn.discordapp.com/emojis/${encodeURIComponent(id)}.${animated ? 'gif' : 'webp'}?size=48`}
      alt={`:${name}:`}
      className="canvas-chat-bubble-emoji"
    />;
  });
}

function chatDisplayName(value) {
  const name = String(value || 'Collaborator').trim() || 'Collaborator';
  return name.length > 24 ? `${name.slice(0, 23)}…` : name;
}

function GraphChatBubble({ bubble, isOwn, zoom, displayScale, onMove }) {
  const [position, setPosition] = useState({ x: bubble.x, y: bubble.y });
  const remainingMs = Math.max(1, bubble.expiresAt - Date.now());
  const untilFadeMs = Math.max(0, Math.min(remainingMs, (bubble.createdAt || Date.now()) + (bubble.stayMs || 0) - Date.now()));
  const dragRef = useRef(null);
  const lastMoveSentRef = useRef(0);
  const pendingMoveRef = useRef(null);
  useEffect(() => { if (!dragRef.current) setPosition({ x: bubble.x, y: bubble.y }); }, [bubble.x, bubble.y]);
  const sendPosition = (point) => { onMove?.(bubble.id, point); lastMoveSentRef.current = Date.now(); pendingMoveRef.current = null; };
  return <div
    className={`canvas-chat-bubble ${isOwn ? 'is-own' : 'is-remote'}${bubble.failed ? ' is-failed' : ''}`}
    style={{ left: position.x, top: position.y, '--collaborator-color': bubble.color, '--chat-start-opacity': bubble.failed ? '.48' : '1', '--chat-fade-duration': `${bubble.failed ? 5000 : Math.max(1, bubble.fadeMs || 1000)}ms`, '--chat-fade-delay': `${bubble.failed ? 1000 : untilFadeMs}ms` }}
    onPointerDown={(event) => {
      event.stopPropagation();
      if (!isOwn || bubble.failed || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: position.x, y: position.y };
    }}
    onPointerMove={(event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      event.stopPropagation();
      const next = { x: drag.x + (event.clientX - drag.startX) / (displayScale * zoom), y: drag.y + (event.clientY - drag.startY) / (displayScale * zoom) };
      setPosition(next); pendingMoveRef.current = next;
      if (Date.now() - lastMoveSentRef.current >= 50) sendPosition(next);
    }}
    onPointerUp={(event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      event.stopPropagation();
      if (pendingMoveRef.current) sendPosition(pendingMoveRef.current);
      dragRef.current = null;
    }}
    onPointerCancel={() => { if (pendingMoveRef.current) sendPosition(pendingMoveRef.current); dragRef.current = null; }}
    onContextMenu={(event) => event.stopPropagation()}
    aria-label={`${bubble.username} says ${bubble.content}`}
  >
    <span className="canvas-chat-bubble-author"><i />{chatDisplayName(bubble.username)}{bubble.failed && <small>Not sent</small>}</span>
    <span className="canvas-chat-bubble-message">{renderGraphChatContent(bubble.content)}</span>
  </div>;
}

function RemoteCollaborationCursor({ peer, scale }) {
  const elementRef = useRef(null);
  const displayedRef = useRef(null);
  const targetRef = useRef(null);
  const animationFrameRef = useRef(null);
  const lastFrameAtRef = useRef(0);
  const cursor = peer.action.cursor;
  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element || !Number.isFinite(cursor?.x) || !Number.isFinite(cursor?.y)) return undefined;
    const target = { x: cursor.x, y: cursor.y };
    targetRef.current = target;
    if (!displayedRef.current) {
      displayedRef.current = target;
      element.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
      return undefined;
    }
    if (animationFrameRef.current !== null) return undefined;
    lastFrameAtRef.current = performance.now();
    const step = (now) => {
      animationFrameRef.current = null;
      const current = displayedRef.current;
      const latestTarget = targetRef.current;
      if (!element || !current || !latestTarget) return;
      if (Math.hypot(latestTarget.x - current.x, latestTarget.y - current.y) <= 0.2) {
        displayedRef.current = latestTarget;
        element.style.transform = `translate3d(${latestTarget.x}px, ${latestTarget.y}px, 0)`;
        lastFrameAtRef.current = 0;
        return;
      }
      const point = interpolateRemoteCursorPosition(current, latestTarget, now - lastFrameAtRef.current);
      displayedRef.current = point;
      element.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
      lastFrameAtRef.current = now;
      animationFrameRef.current = requestAnimationFrame(step);
    };
    animationFrameRef.current = requestAnimationFrame(step);
  }, [cursor?.x, cursor?.y, peer.updatedAt]);
  useEffect(() => () => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);
  const idle = peer.action.kind === 'idle' || peer.action.cursorIdle;
  return <div ref={elementRef} className={`canvas-collaborator-cursor is-${idle ? 'idle' : peer.action.mode || peer.action.kind}`} style={{ '--collaborator-color': idle ? '#858c98' : peer.color, '--cursor-scale': scale }}>
    <div className="canvas-collaborator-cursor-content">
      {peer.action.mode === 'text' ? <Type size={16} strokeWidth={2.4} /> : peer.action.mode === 'cut' ? <Scissors size={16} strokeWidth={2.4} /> : ['node-drag', 'note-drag', 'library-drag', 'pan'].includes(peer.action.kind) || peer.action.mode === 'pan' ? <Hand size={17} strokeWidth={2.4} /> : <MousePointer2 size={17} strokeWidth={2.4} />}
      <span>{peer.username}</span>
      {peer.action.mode === 'chat-typing' && <span className="canvas-chat-typing-indicator" title="Typing" aria-label="Typing"><i /><i /><i /></span>}
      {peer.action.kind === 'tag-group' && peer.action.operation === 'creating' && <small>Creating color section</small>}
      {peer.action.kind === 'wire-drag' && <small>Connecting</small>}
      {peer.action.kind === 'arrow-drag' && <small>Drawing arrow</small>}
      {peer.action.kind === 'node-drag' && <small>Moving {peer.action.nodeIds?.length > 1 ? `${peer.action.nodeIds.length} nodes` : 'node'}</small>}
      {peer.action.kind === 'note-drag' && <small>Moving note</small>}
      {peer.action.kind === 'node-edit' && <small>{peer.action.mode === 'rename' ? 'Renaming node' : 'Editing node'}</small>}
      {peer.action.kind === 'library-drag' && <small>Adding {peer.action.label || 'node'}</small>}
      {peer.action.kind === 'studio-focus' && <small>Editing {peer.action.label || peer.action.studioType}</small>}
      {peer.action.kind === 'studio-draft' && <small>Editing {peer.action.studioType === 'text' ? 'text' : peer.action.studioType === 'arguments' ? 'command arguments' : 'embed'}</small>}
    </div>
  </div>;
}

function RemoteWirePreview({ peer, start, computePath, abstract = false }) {
  const pathRef = useRef(null);
  const circleRef = useRef(null);
  const displayedRef = useRef(null);
  const lastUpdateRef = useRef(0);
  const lastStartRef = useRef('');
  const computePathRef = useRef(computePath);
  computePathRef.current = computePath;
  const { cursor } = peer.action;
  useLayoutEffect(() => {
    if (!Number.isFinite(cursor?.x) || !Number.isFinite(cursor?.y) || !start) return undefined;
    const receivedAt = performance.now();
    const target = { x: cursor.x, y: cursor.y };
    const startKey = `${start.x}:${start.y}`;
    const sameStart = lastStartRef.current === startKey;
    if (!displayedRef.current || !sameStart) {
      displayedRef.current = target;
      lastStartRef.current = startKey;
      lastUpdateRef.current = receivedAt;
      if (pathRef.current) pathRef.current.setAttribute('d', computePathRef.current(start.x, start.y, target.x, target.y, abstract ? 'straight' : undefined));
      if (circleRef.current) { circleRef.current.setAttribute('cx', String(target.x)); circleRef.current.setAttribute('cy', String(target.y)); }
      return undefined;
    }
    const from = displayedRef.current;
    const updateGap = lastUpdateRef.current ? Math.max(0, receivedAt - lastUpdateRef.current) : 0;
    const duration = sameStart && displayedRef.current ? Math.min(125, Math.max(50, updateGap * 1.2)) : 0;
    lastStartRef.current = startKey;
    lastUpdateRef.current = receivedAt;
    const startedAt = performance.now();
    let frame = 0;
    const step = (now) => {
      const progress = duration ? Math.min(1, (now - startedAt) / duration) : 1;
      const eased = 1 - (1 - progress) ** 3;
      const point = { x: from.x + (target.x - from.x) * eased, y: from.y + (target.y - from.y) * eased };
      displayedRef.current = point;
      if (pathRef.current) pathRef.current.setAttribute('d', computePathRef.current(start.x, start.y, point.x, point.y, abstract ? 'straight' : undefined));
      if (circleRef.current) { circleRef.current.setAttribute('cx', String(point.x)); circleRef.current.setAttribute('cy', String(point.y)); }
      if (progress < 1) frame = requestAnimationFrame(step);
      else displayedRef.current = target;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [start?.x, start?.y, cursor?.x, cursor?.y, peer.updatedAt, abstract]);
  return <g className={`collaboration-wire-preview${abstract ? ' is-abstract' : ''}`} style={{ '--collaborator-color': peer.color }}>
    <path ref={pathRef} />
    <circle ref={circleRef} r={abstract ? 6 : 4} />
  </g>;
}

export function NodeCanvas({
  isActive = true, isStudioOpen = false, projectName = '',
  nodes: suppliedNodes = [], connections: suppliedConnections = [], graphId = '', projectId = '', focusRequest = null, followRequest = null, onFollowComplete, activePulseNodeIds = [], debugStep = null, simulationOverlay = null, onClearSimulationOverlay, onDebugAction, settings = {}, isLocked = false, canvasLocked = isLocked, canWriteGraphs = true, desktopMode = false, shortcutPlatform = 'windows', authToken = '', graphName = 'Untitled graph',
  tagGroups = [], notes = [], arrows = [], transientArrows = [], currentUser = null, projectOwnerId = '', noteEditLocks = {}, nodeMoveLocks = {}, collaborationOnline = false, collaborationReady = false, collaborationMotionSupported = false, collaborationClientId = '', onRequestNoteEditLock, onReleaseNoteEditLock, onRequestNodeMoveLock, onReleaseNodeMoveLock, onNotesChange, onArrowsChange, onCanvasArrowAction, onTagGroupsChange, onRequestCreateTagGroup, onRequestEditTagGroup, onRenameNode,
  graphVariables = [], validationWarningItems = [], ignoredWarningItems = [], onSetGraphWarningIgnored, eventTemplatePaths = [], functionGraphs = [], callableGraphs = functionGraphs, appEmojis = [], mediaAssets = [], onUploadMedia, onLoadMediaContent, nodeDefinitions = BuiltInNodeDefinitions, nodeDefinitionsReady = false, onNodesChange, onConnectionsChange, onOpenPalette, onViewportCenterChange, onSelectedNodeChange, onSelectedNodeCountChange, onOpenLibrary, onOpenVariables,
  onHistoryGroupStart, onHistoryGroupEnd, onNodeDrop, onSaveNodePrefab, onOpenEmbedStudio, onOpenTextStudio, onOpenPermissionStudio, onOpenSlashCommandStudio, onOpenModalStudio, onOpenFunctionGraph, remoteActions = [], onCollaborationAction, onNodeMoveCommit,
  graphChatEnabled = false, graphChatBubbles = [], graphChatHistory = [], onSendGraphChat, onMoveGraphChatBubble
}) {
  const previousNodesRef = useRef([]);
  const nodes = useMemo(() => {
    const next = Array.isArray(suppliedNodes) ? suppliedNodes.filter((node) => node && typeof node === 'object' && typeof node.type === 'string') : [];
    const previous = previousNodesRef.current;
    if (previous.length === next.length && previous.every((node, index) => equalDefinitionValue(node, next[index]))) return previous;
    previousNodesRef.current = next;
    return next;
  }, [suppliedNodes]);
  const previousConnectionsRef = useRef([]);
  const connections = useMemo(() => {
    const next = Array.isArray(suppliedConnections) ? suppliedConnections.filter((connection) => connection && typeof connection === 'object') : [];
    const previous = previousConnectionsRef.current;
    if (previous.length === next.length && previous.every((connection, index) => equalDefinitionValue(connection, next[index]))) return previous;
    previousConnectionsRef.current = next;
    return next;
  }, [suppliedConnections]);
  const graphVariablesRef = useRef({ value: graphVariables });
  const canvasGraphVariables = useMemo(() => {
    const previous = graphVariablesRef.current;
    if (equalDefinitionValue(previous.value, graphVariables)) return previous.value;
    graphVariablesRef.current = { value: graphVariables };
    return graphVariables;
  }, [graphVariables]);
  const functionGraphDefinitionViewsRef = useRef({ signature: '', value: [] });
  const functionGraphDefinitionViews = useMemo(() => {
    const availableFunctionGraphs = Array.isArray(functionGraphs) ? functionGraphs : [];
    const availableCallableGraphs = Array.isArray(callableGraphs) ? callableGraphs : [];
    const source = availableFunctionGraphs.length ? availableFunctionGraphs : availableCallableGraphs.filter((graph) => graph.graphType === 'function' || (graph.nodes || []).some((node) => ['function_input', 'function_return', 'function_return_exec'].includes(node.type)));
    const signatureData = source.map((graph) => ({
      id: graph.id,
      name: graph.name,
      nodes: (graph.nodes || []).filter((node) => ['function_input', 'function_return', 'function_return_exec'].includes(node.type)).map((node) => node.type === 'function_input'
        ? [node.id, node.type, getFunctionInputArguments(node)]
        : [node.id, node.type, getFunctionReturnValues(node)])
    }));
    const signature = JSON.stringify(signatureData);
    const previous = functionGraphDefinitionViewsRef.current;
    if (signature === previous.signature) return previous.value;
    const value = source.map((graph) => ({
      id: graph.id,
      name: graph.name,
      graphType: 'function',
      nodes: (graph.nodes || []).filter((node) => ['function_input', 'function_return', 'function_return_exec'].includes(node.type))
    }));
    functionGraphDefinitionViewsRef.current = { signature, value };
    return value;
  }, [functionGraphs, callableGraphs]);
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const nodeOrderById = useMemo(() => new Map(nodes.map((node, index) => [node.id, index])), [nodes]);
  const nodeByIdRef = useRef(nodeById);
  nodeByIdRef.current = nodeById;
  const previousNodePositionsRef = useRef(new Map());
  const nodePositionById = useMemo(() => {
    const previous = previousNodePositionsRef.current;
    const positions = new Map(nodes.map((node) => [node.id, { x: node.x, y: node.y }]));
    const unchanged = previous.size === positions.size && [...positions].every(([id, position]) => {
      const oldPosition = previous.get(id);
      return oldPosition?.x === position.x && oldPosition?.y === position.y;
    });
    if (unchanged) return previous;
    previousNodePositionsRef.current = positions;
    return positions;
  }, [nodes]);
  const nodeLayoutCacheKey = `${projectId}:${graphId}`;
  const nodeWorldSizeCacheRef = useRef({ key: nodeLayoutCacheKey, sizes: new Map(), renderedSizes: new Map() });
  if (nodeWorldSizeCacheRef.current.key !== nodeLayoutCacheKey) nodeWorldSizeCacheRef.current = { key: nodeLayoutCacheKey, sizes: new Map(), renderedSizes: new Map() };
  const nodeDefinitionInputsRef = useRef({ token: {}, entries: new Map() });
  const nodeDefinitionInputsToken = useMemo(() => {
    const previous = nodeDefinitionInputsRef.current;
    const unchanged = previous.entries.size === nodes.length && nodes.every((node) => {
      const entry = previous.entries.get(node.id);
      return entry?.type === node.type && entry?.label === node.label && equalDefinitionValue(entry.data, node.data);
    });
    if (unchanged) return previous.token;
    const entries = new Map(nodes.map((node) => [node.id, { type: node.type, label: node.label, data: node.data }]));
    for (const [id, entry] of previous.entries) {
      const next = entries.get(id);
      if (!next || next.type !== entry.type || next.label !== entry.label || !equalDefinitionValue(next.data, entry.data)) {
        nodeWorldSizeCacheRef.current.sizes.delete(id);
        nodeWorldSizeCacheRef.current.renderedSizes.delete(id);
      }
    }
    for (const id of entries.keys()) if (!previous.entries.has(id)) {
      nodeWorldSizeCacheRef.current.sizes.delete(id);
      nodeWorldSizeCacheRef.current.renderedSizes.delete(id);
    }
    const token = {};
    nodeDefinitionInputsRef.current = { token, entries };
    return token;
  }, [nodes]);
  const nodeCardIdsRef = useRef({ token: {}, ids: [] });
  const nodeCardIdsToken = useMemo(() => {
    const previous = nodeCardIdsRef.current;
    if (previous.ids.length === nodes.length && previous.ids.every((id, index) => id === nodes[index].id)) return previous.token;
    const token = {};
    nodeCardIdsRef.current = { token, ids: nodes.map((node) => node.id) };
    return token;
  }, [nodes]);
  const definitionNodesById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodeDefinitionInputsToken]);
  const nodeConnectionsById = useMemo(() => {
    const byNode = new Map();
    const ensure = (id) => {
      let entry = byNode.get(id);
      if (!entry) { entry = { incoming: [], outgoing: [], incident: [] }; byNode.set(id, entry); }
      return entry;
    };
    for (const connection of connections) {
      const outgoing = ensure(connection.sourceNodeId);
      const incoming = ensure(connection.targetNodeId);
      outgoing.outgoing.push(connection);
      outgoing.incident.push(connection);
      incoming.incoming.push(connection);
      if (incoming !== outgoing) incoming.incident.push(connection);
    }
    return byNode;
  }, [connections]);
  const connectionByNodePin = useMemo(() => {
    const incoming = new Map();
    const outgoing = new Map();
    for (const connection of connections) {
      let targetPins = incoming.get(connection.targetNodeId);
      if (!targetPins) { targetPins = new Map(); incoming.set(connection.targetNodeId, targetPins); }
      if (!targetPins.has(connection.targetPinId)) targetPins.set(connection.targetPinId, connection);
      let sourcePins = outgoing.get(connection.sourceNodeId);
      if (!sourcePins) { sourcePins = new Map(); outgoing.set(connection.sourceNodeId, sourcePins); }
      if (!sourcePins.has(connection.sourcePinId)) sourcePins.set(connection.sourcePinId, connection);
    }
    return { incoming, outgoing };
  }, [connections]);
  const shortcutModifier = shortcutPlatform === 'macos' ? '⌘' : 'Ctrl';
  const containerRef = useRef(null);
  const canvasGeometryRef = useRef({ bounds: null, scale: 1, width: 0, height: 0, sidebar: null, dock: null, tools: null, breadcrumbs: null });
  const getCanvasDisplayScale = () => canvasGeometryRef.current.scale || 1;
  const visibleNodeIdsCacheRef = useRef(null);
  const visibleWireIdsCacheRef = useRef(null);
  const visibleNodeCullBoundsRef = useRef(null);
  const visibleWireCullBoundsRef = useRef(null);
  const visibleNodeQueryInputsRef = useRef(null);
  const visibleWireQueryInputsRef = useRef(null);
  const pointerMoveFrameRef = useRef(0);
  const pendingPointerMoveRef = useRef(null);
  const pointerMoveHandlerRef = useRef(null);
  const canvasInteractionActiveRef = useRef(false);
  const pinDoubleClickRef = useRef(null);
  const pendingPinDragRef = useRef(null);
  const canvasWorldRef = useRef(null);
  const autoPanFrameTimeRef = useRef(0);
  const wheelPanTimerRef = useRef(0);
  const wheelPanGestureActiveRef = useRef(false);
  const wheelPanFrameRef = useRef(0);
  const wheelPanDeltaRef = useRef({ x: 0, y: 0 });
  const wheelZoomTimerRef = useRef(0);
  const wheelZoomFrameRef = useRef(0);
  const wheelZoomDeltaRef = useRef(0);
  const wheelZoomPointRef = useRef(null);
  const wheelZoomActiveRef = useRef(false);
  const [autoCanvasQuality, setAutoCanvasQuality] = useState('optimal');
  const autoQualityControllerRef = useRef(null);
  if (!autoQualityControllerRef.current) autoQualityControllerRef.current = createAutoCanvasQualityController();
  const autoQualityCooldownTimerRef = useRef(0);
  const debugMode = settings.debugMode === true;
  const rendererDebug = settings.rendererDebug && typeof settings.rendererDebug === 'object' ? settings.rendererDebug : {};
  const canvasQualitySetting = debugMode && ['auto', 'fast', 'optimal', 'quality'].includes(rendererDebug.canvasQuality)
    ? rendererDebug.canvasQuality
    : settings.canvasQuality;
  const canvasQualityMode = ['auto', 'fast', 'optimal', 'quality'].includes(canvasQualitySetting) ? canvasQualitySetting : 'fast';
  const wirePulseSetting = debugMode && typeof rendererDebug.wirePulse === 'boolean' ? rendererDebug.wirePulse : settings.wirePulse;
  const reduceMotion = debugMode && typeof rendererDebug.reduceMotion === 'boolean' ? rendererDebug.reduceMotion : settings.reduceMotion === true;
  const canvasQualityModeRef = useRef(canvasQualityMode);
  canvasQualityModeRef.current = canvasQualityMode;
  const performanceReduced = canvasQualityMode === 'auto' && autoCanvasQuality === 'fast';
  const socketPositionCacheRef = useRef({ positions: new Map() });
  const wireGeometryCacheRef = useRef(new Map());
  const handledFocusRequestRef = useRef(null);
  const viewportGraphKey = graphId ? `arc_project_${projectId || 'default'}_arc_canvas_view_${graphId}` : '';
  const viewportGraphKeyRef = useRef(viewportGraphKey);
  const [pan, setPan] = useState({ x: 22, y: 18 });
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  if (!wheelZoomActiveRef.current) zoomRef.current = zoom;
  const semanticZoomLevelRef = useRef('full');
  const semanticZoomLevel = getNextCanvasSemanticZoomLevel(
    semanticZoomLevelRef.current,
    zoomRef.current,
    settings.nodeAbstraction === true
  );
  semanticZoomLevelRef.current = semanticZoomLevel;
  const isCompactSemanticZoom = semanticZoomLevel !== 'full';
  const isAbstractSemanticZoom = semanticZoomLevel === 'abstract';
  const [canvasFindOpen, setCanvasFindOpen] = useState(false);
  const [canvasFindQuery, setCanvasFindQuery] = useState('');
  const [canvasFindCaseSensitive, setCanvasFindCaseSensitive] = useState(false);
  const [canvasFindWholeWord, setCanvasFindWholeWord] = useState(false);
  const [canvasFindRegex, setCanvasFindRegex] = useState(false);
  const [canvasFindIndex, setCanvasFindIndex] = useState(-1);
  const canvasFindInputRef = useRef(null);
  const viewportRef = useRef({ pan, zoom });
  const [isPanning, setIsPanning] = useState(false);
  const [isWheelPanning, setIsWheelPanning] = useState(false);
  const [isWheelZooming, setIsWheelZooming] = useState(false);
  viewportRef.current = {
    pan: isPanning || isWheelPanning || wheelZoomActiveRef.current ? viewportRef.current.pan : pan,
    zoom: wheelZoomActiveRef.current ? viewportRef.current.zoom : zoom
  };
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState([]);
  const [nodeEditorFocused, setNodeEditorFocused] = useState(false);
  const [hoveredCanvasNode, setHoveredCanvasNode] = useState(null);
  const overlappingCanvasNodeIdsRef = useRef(new Set());
  const onCanvasNodeHover = useCallback((nodeId, hovered, depth = 15) => {
    if (!overlappingCanvasNodeIdsRef.current.has(nodeId)) return;
    setHoveredCanvasNode((current) => hovered ? { id: nodeId, depth } : current?.id === nodeId ? null : current);
  }, []);
  const [selectedNoteIds, setSelectedNoteIds] = useState([]);
  const [selectedArrowIds, setSelectedArrowIds] = useState([]);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const [deleteConfirmationIds, setDeleteConfirmationIds] = useState(null);
  const [deleteConfirmationNoteIds, setDeleteConfirmationNoteIds] = useState([]);
  const [deleteConfirmationArrowIds, setDeleteConfirmationArrowIds] = useState([]);
  const [selectionBox, setSelectionBox] = useState(null);
  const [draggingNode, setDraggingNode] = useState(null);
  const [keyboardNudgePreview, setKeyboardNudgePreview] = useState(null);
  const [nodeMovePending, setNodeMovePending] = useState(false);
  const draggingNodeRef = useRef(draggingNode);
  draggingNodeRef.current = draggingNode;
  const pendingNodeMoveDragRef = useRef(null);
  const keyboardNodeNudgeRef = useRef(null);
  const finishKeyboardNudgeRef = useRef(null);
  const minimapNudgeTimerRef = useRef(0);
  const minimapNudgeHeldRef = useRef(false);
  const [deferMinimapRedraw, setDeferMinimapRedraw] = useState(false);
  const finishPointerRef = useRef(null);
  const [draggingNote, setDraggingNote] = useState(null);
  const [draggingArrows, setDraggingArrows] = useState(null);
  const [drawingArrow, setDrawingArrow] = useState(null);
  const [localTransientArrows, setLocalTransientArrows] = useState([]);
  const [arrowClock, setArrowClock] = useState(Date.now());
  const observedArrowSourcesRef = useRef(new Map());
  const [focusedNote, setFocusedNote] = useState(null);
  const [graphChatComposerOpen, setGraphChatComposerOpen] = useState(false);
  const [graphChatDraft, setGraphChatDraft] = useState('');
  const [graphChatAnchor, setGraphChatAnchor] = useState(null);
  const [graphChatHasHiddenAbove, setGraphChatHasHiddenAbove] = useState(false);
  const [graphChatHasHiddenBelow, setGraphChatHasHiddenBelow] = useState(false);
  const [liveGraphChatMessages, setLiveGraphChatMessages] = useState([]);
  const [graphChatClock, setGraphChatClock] = useState(Date.now());
  const [graphChatHovered, setGraphChatHovered] = useState(false);
  const graphChatHoveredRef = useRef(false);
  const graphChatOverlayRef = useRef(null);
  const graphChatInputRef = useRef(null);
  const graphChatFeedRef = useRef(null);
  const pendingGraphChatDraftScrollRef = useRef(null);
  const graphChatWasOpenRef = useRef(false);
  const graphChatHistoryAtBottomRef = useRef(true);
  const graphChatTypingRef = useRef(false);
  const graphChatTypingTimerRef = useRef(null);
  useEffect(() => {
    const incoming = graphChatBubbles.filter((bubble) => bubble?.id && bubble.projectId === projectId && typeof bubble.content === 'string');
    if (!incoming.length) return;
    setLiveGraphChatMessages((current) => {
      const byKey = new Map(current.map((bubble) => [bubble.clientActionId || bubble.id, bubble]));
      const now = Date.now();
      for (const bubble of incoming) {
        const key = bubble.clientActionId || bubble.id;
        const previous = byKey.get(key);
        byKey.set(key, previous
          ? { ...previous, ...bubble, dimAt: previous.dimAt, fadeAt: previous.fadeAt, removeAt: previous.removeAt }
          : { ...bubble, dimAt: now + 5000, fadeAt: now + 10000, removeAt: now + 11000 });
      }
      return [...byKey.values()].slice(-80);
    });
  }, [graphChatBubbles, projectId]);
  useEffect(() => {
    if (!liveGraphChatMessages.length) return undefined;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setGraphChatClock(now);
      if (settings.keepChatMessagesVisible === false && !graphChatHoveredRef.current) {
        setLiveGraphChatMessages((current) => {
          const next = current.filter((bubble) => bubble.removeAt > now);
          return next.length === current.length ? current : next;
        });
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [liveGraphChatMessages.length, settings.keepChatMessagesVisible]);
  useEffect(() => {
    const updateHoverState = (hovered) => {
      if (graphChatHoveredRef.current === hovered) return;
      graphChatHoveredRef.current = hovered;
      setGraphChatHovered(hovered);
      if (hovered) return;
      const now = Date.now();
      setGraphChatClock(now);
      setLiveGraphChatMessages((current) => current.map((bubble) => ({ ...bubble, dimAt: now + 5000, fadeAt: now + 10000, removeAt: now + 11000 })));
    };
    const handlePointerMove = (event) => {
      const bounds = graphChatOverlayRef.current?.getBoundingClientRect();
      updateHoverState(Boolean(graphChatEnabled && bounds
        && event.clientX >= bounds.left && event.clientX <= bounds.right
        && event.clientY >= bounds.top && event.clientY <= bounds.bottom));
    };
    const handleWindowBlur = () => updateHoverState(false);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [graphChatEnabled]);
  const [noteLockClock, setNoteLockClock] = useState(Date.now());
  const focusedNoteRef = useRef(null);
  const noteEditHistoryRef = useRef(null);
  const collaborationRoomKey = `${projectId}:${graphId}`;
  const focusedNoteId = focusedNote?.roomKey === collaborationRoomKey ? focusedNote.noteId : '';
  const focusedNoteLock = focusedNoteId ? noteEditLocks[focusedNoteId] : null;
  const ownsFocusedNoteLock = Boolean(focusedNoteLock && focusedNoteLock.userId === currentUser?.id && focusedNoteLock.clientId === collaborationClientId);
  const userRank = { viewer: 1, operator: 2, editor: 3, admin: 4, owner: 5 };
  const mayManageArrow = (arrow) => !arrow.locked || Boolean(canWriteGraphs && currentUser && (
    arrow.createdById === currentUser.id
    || currentUser.id === projectOwnerId
    || (userRank[String(currentUser.role || '').toLowerCase()] || 0) > (userRank[String(arrow.createdByRole || 'viewer').toLowerCase()] || 0)
  ));
  const mayEditNote = (note) => !note.locked || Boolean(currentUser && (
    (note.createdById && currentUser.id && note.createdById === currentUser.id)
    || (note.createdBy && currentUser.username && note.createdBy.toLocaleLowerCase() === currentUser.username.toLocaleLowerCase())
    || (userRank[String(currentUser.role || '').toLowerCase()] || 0) > (userRank[String(note.createdByRole || 'viewer').toLowerCase()] || 0)
  ));
  const focusedNoteRecord = focusedNoteId ? notes.find((note) => note.id === focusedNoteId) : null;
  const canRequestFocusedNoteLock = Boolean(focusedNoteRecord && !isLocked && mayEditNote(focusedNoteRecord));
  const canvasArrows = useMemo(() => {
    const byId = new Map();
    for (const arrow of transientArrows) if (arrow?.id && arrow.start && arrow.end) byId.set(arrow.id, arrow);
    for (const arrow of localTransientArrows) if (arrow?.id && arrow.start && arrow.end) byId.set(arrow.id, arrow);
    for (const arrow of arrows) if (arrow?.locked && arrow.id && arrow.start && arrow.end) byId.set(arrow.id, arrow);
    return [...byId.values()].filter((arrow) => !arrow.hidden);
  }, [arrows, transientArrows, localTransientArrows]);

  useEffect(() => {
    setLocalTransientArrows([]);
    setSelectedArrowIds([]);
    if (drawingArrow) onCollaborationAction?.({ kind: 'cursor', cursor: drawingArrow.end, mode: 'move', selectedNodeIds }, true);
    setDrawingArrow(null);
    setDraggingArrows(null);
  }, [graphId, projectId]);
  useEffect(() => () => {
    const pending = pendingNodeMoveDragRef.current;
    if (pending) {
      pending.cancelled = true;
      pendingNodeMoveDragRef.current = null;
    }
    setNodeMovePending(false);
    const activeDrag = draggingNodeRef.current;
    if (activeDrag) onReleaseNodeMoveLock?.(nodeMoveLockIds(activeDrag), graphId, projectId);
    draggingNodeRef.current = null;
  }, [graphId, projectId, onReleaseNodeMoveLock]);
  useEffect(() => {
    if (isActive) return;
    const pending = pendingNodeMoveDragRef.current;
    if (pending) {
      pending.cancelled = true;
      pendingNodeMoveDragRef.current = null;
    }
    setNodeMovePending(false);
    const activeDrag = draggingNodeRef.current;
    if (activeDrag) {
      onReleaseNodeMoveLock?.(nodeMoveLockIds(activeDrag), graphId, projectId);
      draggingNodeRef.current = null;
      setDraggingNode(null);
    }
  }, [graphId, isActive, onReleaseNodeMoveLock, projectId]);
  useEffect(() => {
    if (!draggingNode || !collaborationOnline) return undefined;
    if (!collaborationReady) {
      const request = draggingNode.lockRequest;
      if (request && !request.granted) {
        request.cancelled = true;
        if (pendingNodeMoveDragRef.current === request) pendingNodeMoveDragRef.current = null;
        setNodeMovePending(false);
      }
      onReleaseNodeMoveLock?.(nodeMoveLockIds(draggingNode), graphId, projectId);
      if (draggingNode.historyStarted) onHistoryGroupEnd?.();
      draggingNodeRef.current = null;
      setDraggingNode(null);
      arcEvents.emit('toast:notify', { title: 'Node movement stopped', message: 'Reconnect to the shared graph before continuing to move this node.', type: 'warning' });
      return undefined;
    }
    if (!draggingNode.lockGranted) return undefined;
    const ids = nodeMoveLockIds(draggingNode);
    const timer = window.setInterval(() => {
      Promise.resolve(onRequestNodeMoveLock?.(ids)).then((result) => {
        const granted = result === true || result?.granted === true;
        if (granted) return;
        const current = draggingNodeRef.current;
        if (current?.id !== draggingNode.id) return;
        if (current.historyStarted) onHistoryGroupEnd?.();
        const request = current.lockRequest;
        if (request) {
          request.cancelled = true;
          if (pendingNodeMoveDragRef.current === request) pendingNodeMoveDragRef.current = null;
        }
        draggingNodeRef.current = null;
        setDraggingNode(null);
        setNodeMovePending(false);
        onReleaseNodeMoveLock?.(ids, graphId, projectId);
        arcEvents.emit('toast:notify', { title: 'Node movement lock lost', message: result?.message || 'The shared workspace could not renew this node reservation.', type: 'warning' });
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [collaborationOnline, collaborationReady, draggingNode?.id, draggingNode?.lockGranted, draggingNode?.lockRequest, draggingNode?.nodeIds, graphId, onHistoryGroupEnd, onReleaseNodeMoveLock, onRequestNodeMoveLock, projectId]);
  useEffect(() => {
    if (!canvasArrows.length && !localTransientArrows.length) return undefined;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setArrowClock(now);
      setLocalTransientArrows((previous) => previous.filter((arrow) => arrow.expiresAt > now));
    }, 100);
    return () => window.clearInterval(timer);
  }, [canvasArrows.length, localTransientArrows.length]);
  useEffect(() => {
    const acknowledged = new Set(transientArrows.map((arrow) => arrow?.clientActionId).filter(Boolean));
    if (!acknowledged.size) return;
    setLocalTransientArrows((previous) => previous.filter((arrow) => !acknowledged.has(arrow.clientActionId)));
  }, [transientArrows]);
  useEffect(() => {
    const current = new Map([
      ...transientArrows.filter((arrow) => arrow?.id && arrow.start && arrow.end).map((arrow) => [arrow.id, arrow]),
      ...arrows.filter((arrow) => arrow?.locked && arrow.id && arrow.start && arrow.end).map((arrow) => [arrow.id, arrow])
    ]);
    const previous = observedArrowSourcesRef.current;
    const removed = [...previous].filter(([id]) => !current.has(id)).map(([, arrow]) => arrow);
    observedArrowSourcesRef.current = current;
    if (removed.length) {
      const now = Date.now();
      const removedIds = new Set(removed.map((arrow) => arrow.id));
      setLocalTransientArrows((existing) => {
        const hiddenIds = new Set(existing.filter((arrow) => arrow.hidden).map((arrow) => arrow.id));
        return [
          ...existing.filter((arrow) => hiddenIds.has(arrow.id) || !removedIds.has(arrow.id)),
          ...removed.filter((arrow) => !hiddenIds.has(arrow.id)).map((arrow) => ({ ...arrow, removing: true, expiresAt: now + 220 }))
        ];
      });
    }
  }, [arrows, transientArrows]);
  useEffect(() => {
    const activeIds = new Set(canvasArrows.filter((arrow) => !arrow.removing).map((arrow) => arrow.id));
    setSelectedArrowIds((previous) => {
      const next = previous.filter((id) => activeIds.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [canvasArrows]);
  useEffect(() => {
    setGraphChatComposerOpen(false);
    setGraphChatDraft('');
    setGraphChatAnchor(null);
    graphChatTypingRef.current = false;
    window.clearTimeout(graphChatTypingTimerRef.current);
    graphChatTypingTimerRef.current = null;
  }, [graphChatEnabled, collaborationReady, graphId, projectId]);
  useEffect(() => {
    if (!graphChatComposerOpen) return undefined;
    const frame = window.requestAnimationFrame(() => graphChatInputRef.current?.focus());
    const closeOnOutsidePointer = (event) => {
      if (graphChatOverlayRef.current?.contains(event.target)
        || event.target instanceof Element && event.target.closest('.discord-emoji-picker, .discord-emoji-suggestions')) return;
      clearGraphChatTyping();
      setGraphChatComposerOpen(false);
      setGraphChatDraft('');
      setGraphChatAnchor(null);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
    const removePageBlurListener = onPageBlur(() => {
      clearGraphChatTyping();
      setGraphChatComposerOpen(false);
      setGraphChatDraft('');
      setGraphChatAnchor(null);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
      removePageBlurListener();
      window.clearTimeout(graphChatTypingTimerRef.current);
    };
  }, [graphChatComposerOpen]);

  useEffect(() => {
    const feed = graphChatFeedRef.current;
    if (!graphChatComposerOpen || !feed) {
      graphChatWasOpenRef.current = graphChatComposerOpen;
      return;
    }
    const justOpened = !graphChatWasOpenRef.current;
    if (justOpened || graphChatHistoryAtBottomRef.current) {
      feed.scrollTop = feed.scrollHeight;
      graphChatHistoryAtBottomRef.current = true;
    }
    setGraphChatHasHiddenAbove(feed.scrollTop > 1);
    graphChatWasOpenRef.current = true;
  }, [graphChatComposerOpen, graphChatHistory.length, graphChatHistory[graphChatHistory.length - 1]?.id]);

  useEffect(() => {
    if (!Object.keys(noteEditLocks).length) return undefined;
    const timer = window.setInterval(() => setNoteLockClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [noteEditLocks]);

  useEffect(() => {
    if (!focusedNoteId || !canRequestFocusedNoteLock || !collaborationOnline || !collaborationReady) return undefined;
    const requestWhileFocused = () => {
      if (focusedNoteRef.current?.roomKey === collaborationRoomKey && focusedNoteRef.current.noteId === focusedNoteId) onRequestNoteEditLock?.(focusedNoteId);
    };
    if (!focusedNoteLock) {
      requestWhileFocused();
      const retry = window.setInterval(requestWhileFocused, 1000);
      return () => window.clearInterval(retry);
    }
    if (!ownsFocusedNoteLock) return undefined;
    const renewal = window.setInterval(requestWhileFocused, 5000);
    return () => window.clearInterval(renewal);
  }, [canRequestFocusedNoteLock, collaborationOnline, collaborationReady, collaborationRoomKey, focusedNoteId, focusedNoteLock?.clientId, focusedNoteLock?.expiresAt, focusedNoteLock?.userId, onRequestNoteEditLock, ownsFocusedNoteLock]);

  useEffect(() => { onSelectedNodeChange?.(selectedNodeId || null); }, [onSelectedNodeChange, selectedNodeId]);
  useEffect(() => { onSelectedNodeCountChange?.(selectedNodeIds.length); }, [onSelectedNodeCountChange, selectedNodeIds.length]);
  useEffect(() => {
    const noteIds = new Set(notes.map((note) => note.id));
    setSelectedNoteIds((current) => {
      const filtered = current.filter((id) => noteIds.has(id));
      return filtered.length === current.length ? current : filtered;
    });
  }, [notes]);
  useEffect(() => () => {
    if (noteEditHistoryRef.current?.historyStarted) onHistoryGroupEnd?.();
  }, [graphId, onHistoryGroupEnd]);
  const [libraryDragPreview, setLibraryDragPreview] = useState(null);
  const [wireLayoutRevision, refreshWireLayout] = useState(0);
  const [socketLayoutRevision, refreshSocketLayout] = useState(0);
  const [nodeBoundsRevision, refreshNodeBounds] = useState(0);
  const [minimapOverride, setMinimapOverride] = useState(null);
  const minimapEnabled = settings.showMinimap === true;
  const defaultMinimapVisible = nodes.length >= LARGE_GRAPH_NODE_LIMIT;
  const minimapVisible = minimapEnabled && (minimapOverride ?? defaultMinimapVisible);
  const minimapShortcutStateRef = useRef({ enabled: minimapEnabled, defaultVisible: defaultMinimapVisible });
  minimapShortcutStateRef.current = { enabled: minimapEnabled, defaultVisible: defaultMinimapVisible };
  const [connectingWire, setConnectingWire] = useState(null);
  const [pendingPinDragNodeId, setPendingPinDragNodeId] = useState(null);
  const [autoRevealInputNodeIds, setAutoRevealInputNodeIds] = useState(EMPTY_PIN_SET);
  useEffect(() => {
    if (!connectingWire || settings.progressiveSocketReveal === false) setAutoRevealInputNodeIds(EMPTY_PIN_SET);
  }, [connectingWire, settings.progressiveSocketReveal]);
  canvasInteractionActiveRef.current = Boolean(isPanning || (draggingNode?.historyStarted && !draggingNode.released) || draggingNote || connectingWire || selectionBox);
  const autoQualityInteractionActive = canvasQualityMode === 'auto' && Boolean(isPanning || isWheelPanning || isWheelZooming || (draggingNode?.historyStarted && !draggingNode.released) || draggingNote || connectingWire);
  const autoQualityInteractionActiveRef = useRef(autoQualityInteractionActive);
  autoQualityInteractionActiveRef.current = autoQualityInteractionActive;
  const autoQualityModeWasActiveRef = useRef(canvasQualityMode === 'auto');
  const applyPendingAutoQuality = () => {
    if (canvasQualityModeRef.current !== 'auto' || autoQualityInteractionActiveRef.current) return;
    const controller = autoQualityControllerRef.current;
    const nextPreset = commitPendingAutoCanvasQuality(controller);
    if (nextPreset) {
      setAutoCanvasQuality(nextPreset);
    }
    if (!controller.pendingPreset || controller.pendingPreset === controller.preset) return;
    window.clearTimeout(autoQualityCooldownTimerRef.current);
    const delay = Math.max(32, controller.lastSwitchAt + AUTO_QUALITY_SWITCH_COOLDOWN_MS - performance.now());
    autoQualityCooldownTimerRef.current = window.setTimeout(applyPendingAutoQuality, delay);
  };

  useEffect(() => {
    const enabled = canvasQualityMode === 'auto';
    if (enabled && !autoQualityModeWasActiveRef.current) {
      resetAutoCanvasQualityController(autoQualityControllerRef.current);
      setAutoCanvasQuality('optimal');
    }
    autoQualityModeWasActiveRef.current = enabled;
    if (!enabled) {
      window.clearTimeout(autoQualityCooldownTimerRef.current);
      autoQualityControllerRef.current.pendingPreset = null;
    }
  }, [canvasQualityMode]);

  useEffect(() => {
    if (!autoQualityInteractionActive) return undefined;
    let lastFrame = 0;
    let frameId = 0;
    const sampleFrame = (timestamp) => {
      if (document.visibilityState === 'hidden') {
        lastFrame = 0;
      } else if (lastFrame) {
        const result = recordAutoCanvasFrame(autoQualityControllerRef.current, timestamp - lastFrame, timestamp);
        if (result?.immediatePreset) {
          const nextPreset = commitPendingAutoCanvasQuality(autoQualityControllerRef.current, timestamp, true);
          if (nextPreset) {
            setAutoCanvasQuality(nextPreset);
          }
        }
      }
      lastFrame = document.visibilityState === 'hidden' ? 0 : timestamp;
      frameId = window.requestAnimationFrame(sampleFrame);
    };
    frameId = window.requestAnimationFrame(sampleFrame);
    return () => window.cancelAnimationFrame(frameId);
  }, [autoQualityInteractionActive]);

  useEffect(() => {
    if (autoQualityInteractionActive || canvasQualityMode !== 'auto') return undefined;
    applyPendingAutoQuality();
    return () => window.clearTimeout(autoQualityCooldownTimerRef.current);
  }, [autoQualityInteractionActive, canvasQualityMode]);

  const connectingWireRef = useRef(connectingWire);
  connectingWireRef.current = connectingWire;
  const [wireCutAnimations, setWireCutAnimations] = useState([]);
  const wirePendingClickRef = useRef(null);
  useEffect(() => {
    return () => {
      if (wirePendingClickRef.current) window.clearTimeout(wirePendingClickRef.current.timer);
    };
  }, []);
  const [hoveredWireId, setHoveredWireId] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [viewportSectionId, setViewportSectionId] = useState(null);
  const [shakingNodeId, setShakingNodeId] = useState(null);
  const clipboardRef = useRef(null);
  const pointerPositionRef = useRef(null);
  const touchPointersRef = useRef(new Map());
  const touchPinchRef = useRef(null);
  const touchNodeGestureRef = useRef(null);
  const lastPastePositionRef = useRef(null);
  const pasteCascadeRef = useRef(0);
  const uiScale = getArcUiScale();
  const contextMenuRef = useRef(null);
  const contextMenuDismissedEventRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const wireCutTimersRef = useRef(new Map());
  const panStartRef = useRef({ x: 0, y: 0 });
  const selectionStartRef = useRef(null);
  const rightPanMovedRef = useRef(false);
  const rightPanOriginRef = useRef(null);
  const collaborationCursorRef = useRef(null);
  const socketRevealHoverRef = useRef(null);
  const dismissCanvasTooltip = () => window.dispatchEvent(new Event('arc:canvas-viewport-change'));
  const applyPanDuringGesture = (nextPan) => {
    if (nextPan.x !== viewportRef.current.pan.x || nextPan.y !== viewportRef.current.pan.y) dismissCanvasTooltip();
    viewportRef.current = { ...viewportRef.current, pan: nextPan };
    setPan(nextPan);
  };
  const flushPendingWheelPan = () => {
    if (wheelPanFrameRef.current) window.cancelAnimationFrame(wheelPanFrameRef.current);
    wheelPanFrameRef.current = 0;
    const delta = wheelPanDeltaRef.current;
    wheelPanDeltaRef.current = { x: 0, y: 0 };
    if (delta.x || delta.y) {
      const current = viewportRef.current.pan;
      const nextPan = { x: current.x - delta.x, y: current.y - delta.y };
      viewportRef.current = { ...viewportRef.current, pan: nextPan };
      setPan(nextPan);
    }
    window.clearTimeout(wheelPanTimerRef.current);
    wheelPanTimerRef.current = 0;
    setIsWheelPanning(false);
  };
  const applyPendingWheelZoom = () => {
    const deltaY = wheelZoomDeltaRef.current;
    const pointer = wheelZoomPointRef.current;
    wheelZoomDeltaRef.current = 0;
    if (!deltaY || !pointer) return;
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const cursorX = (pointer.clientX - bounds.left) / displayScale;
    const cursorY = (pointer.clientY - bounds.top) / displayScale;
    const current = viewportRef.current;
    const nextZoom = clamp(current.zoom * Math.exp(-(deltaY / displayScale) * 0.006), 0.25, 2.5);
    if (nextZoom === current.zoom) return;
    dismissCanvasTooltip();
    const nextPan = {
      x: cursorX - ((cursorX - current.pan.x) / current.zoom) * nextZoom,
      y: cursorY - ((cursorY - current.pan.y) / current.zoom) * nextZoom
    };
    viewportRef.current = { pan: nextPan, zoom: nextZoom };
    zoomRef.current = nextZoom;
    setPan(nextPan);
    setZoom(nextZoom);
  };
  const commitWheelZoomPreview = () => {
    if (wheelZoomFrameRef.current) window.cancelAnimationFrame(wheelZoomFrameRef.current);
    wheelZoomFrameRef.current = 0;
    applyPendingWheelZoom();
    window.clearTimeout(wheelZoomTimerRef.current);
    wheelZoomTimerRef.current = 0;
    if (!wheelZoomActiveRef.current) {
      setIsWheelZooming(false);
      return;
    }
    wheelZoomActiveRef.current = false;
    setPan(viewportRef.current.pan);
    setZoom(viewportRef.current.zoom);
    setIsWheelZooming(false);
  };
  const scheduleWheelZoomPreview = (event) => {
    wheelZoomActiveRef.current = true;
    setIsWheelZooming(true);
    wheelZoomDeltaRef.current += event.deltaY;
    wheelZoomPointRef.current = { clientX: event.clientX, clientY: event.clientY };
    if (!wheelZoomFrameRef.current) wheelZoomFrameRef.current = window.requestAnimationFrame(() => {
      wheelZoomFrameRef.current = 0;
      applyPendingWheelZoom();
    });
    window.clearTimeout(wheelZoomTimerRef.current);
    wheelZoomTimerRef.current = window.setTimeout(commitWheelZoomPreview, 160);
  };
  const zoomAtScreenPoint = (requestedZoom, clientX, clientY) => {
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    flushPendingWheelPan();
    commitWheelZoomPreview();
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const cursorX = (clientX - bounds.left) / displayScale;
    const cursorY = (clientY - bounds.top) / displayScale;
    const current = viewportRef.current;
    const nextZoom = clamp(requestedZoom, 0.25, 2.5);
    if (nextZoom === current.zoom) return;
    dismissCanvasTooltip();
    const nextPan = {
      x: cursorX - ((cursorX - current.pan.x) / current.zoom) * nextZoom,
      y: cursorY - ((cursorY - current.pan.y) / current.zoom) * nextZoom
    };
    panStartRef.current = { x: clientX / displayScale - nextPan.x, y: clientY / displayScale - nextPan.y };
    zoomRef.current = nextZoom;
    viewportRef.current = { pan: nextPan, zoom: nextZoom };
    setPan(nextPan);
    setZoom(nextZoom);
    setIsWheelZooming(true);
    window.clearTimeout(wheelZoomTimerRef.current);
    wheelZoomTimerRef.current = window.setTimeout(() => setIsWheelZooming(false), 160);
  };
  const zoomAtViewportCenter = (requestedZoom) => {
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    zoomAtScreenPoint(requestedZoom, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
  };
  useEffect(() => {
    collaborationCursorRef.current = null;
    socketRevealHoverRef.current = null;
  }, [graphId]);
  const reportGraphChatCursorMode = (mode) => {
    let cursor = collaborationCursorRef.current;
    const pointer = pointerPositionRef.current;
    const bounds = canvasGeometryRef.current.bounds;
    if (pointer && bounds) {
      const displayScale = getCanvasDisplayScale(containerRef.current);
      cursor = {
        x: ((pointer.x - bounds.left) / displayScale - viewportRef.current.pan.x) / viewportRef.current.zoom,
        y: ((pointer.y - bounds.top) / displayScale - viewportRef.current.pan.y) / viewportRef.current.zoom
      };
      collaborationCursorRef.current = cursor;
    }
    if (cursor) onCollaborationAction?.({ kind: 'cursor', cursor, mode, selectedNodeIds }, true);
  };
  const updateGraphChatTyping = (value) => {
    window.clearTimeout(graphChatTypingTimerRef.current);
    graphChatTypingTimerRef.current = null;
    const typing = Boolean(String(value || '').trim());
    graphChatTypingRef.current = typing;
    reportGraphChatCursorMode(typing ? 'chat-typing' : 'move');
    if (typing) {
      graphChatTypingTimerRef.current = window.setTimeout(() => {
        graphChatTypingTimerRef.current = null;
        graphChatTypingRef.current = false;
        reportGraphChatCursorMode('move');
      }, 5000);
    }
  };
  const clearGraphChatTyping = () => {
    window.clearTimeout(graphChatTypingTimerRef.current);
    graphChatTypingTimerRef.current = null;
    graphChatTypingRef.current = false;
    reportGraphChatCursorMode('move');
  };
  const spaceDownRef = useRef(false);
  const altDownRef = useRef(false);
  const shiftDownRef = useRef(false);
  const wireCutDragRef = useRef(null);
  const suppressWireClickUntilRef = useRef(0);
  const cancelConnectingWire = useCallback(({ restoreOriginal = true } = {}) => {
    suppressWireClickUntilRef.current = Date.now() + 400;
    const current = connectingWireRef.current;
    connectingWireRef.current = null;
    if (restoreOriginal && current?.originalConnection && !current.clickToConnect) onConnectionsChange?.([...connections.filter((item) => item.id !== current.originalConnection.id), current.originalConnection]);
    setConnectingWire(null);
    if (current) onCollaborationAction?.({ kind: 'cursor', cursor: current.currentPos, mode: 'move', selectedNodeIds }, true);
  }, [connections, onConnectionsChange, onCollaborationAction, selectedNodeIds]);
  useEffect(() => {
    const active = connectingWireRef.current;
    const pending = pendingPinDragRef.current;
    if (pending && !nodes.some((node) => node.id === pending.nodeId)) {
      pendingPinDragRef.current = null;
      setPendingPinDragNodeId(null);
    }
    if (!active) return;
    const missingNodeIds = [active.nodeId, active.originalConnection?.sourceNodeId, active.originalConnection?.targetNodeId]
      .filter((id) => id && !nodes.some((node) => node.id === id));
    if (missingNodeIds.length) cancelConnectingWire({ restoreOriginal: false });
  }, [cancelConnectingWire, nodes]);
  useEffect(() => {
    if (!isAbstractSemanticZoom) return;
    if (wirePendingClickRef.current) {
      window.clearTimeout(wirePendingClickRef.current.timer);
      wirePendingClickRef.current = null;
    }
    wireCutDragRef.current = null;
    pendingPinDragRef.current = null;
    pinDoubleClickRef.current = null;
    setPendingPinDragNodeId(null);
    setHoveredWireId(null);
    if (connectingWireRef.current) cancelConnectingWire({ restoreOriginal: true });
  }, [cancelConnectingWire, isAbstractSemanticZoom]);
  const snapToGrid = settings.snapToGrid ?? true;
  const wireStyle = settings.wireStyle || 'bezier';
  const automaticWireIndexThreshold = canvasQualityMode === 'fast'
    ? FAST_GRAPH_WIRE_LIMIT
    : canvasQualityMode === 'optimal'
      ? OPTIMAL_GRAPH_WIRE_LIMIT
      : canvasQualityMode === 'auto' && performanceReduced
        ? AUTO_REDUCED_GRAPH_WIRE_LIMIT
        : canvasQualityMode === 'auto'
          ? AUTO_GRAPH_WIRE_LIMIT
          : QUALITY_GRAPH_WIRE_LIMIT;
  const wireIndexThreshold = debugMode && Number(rendererDebug.wireIndexThreshold) > 0
    ? clamp(Number(rendererDebug.wireIndexThreshold), 10, 2000)
    : automaticWireIndexThreshold;
  const wirePulse = wirePulseSetting ?? true;
  const denseWiring = connections.length >= 14;
  const singleWireOpacity = connections.length >= VERY_DENSE_GRAPH_WIRE_LIMIT
    ? 0.7
    : connections.length >= DENSE_GRAPH_WIRE_LIMIT ? 0.76 : 0.84;
  const wireFanout = useMemo(() => {
    const counts = new Map();
    const orders = new Map();
    const indices = new Map();
    connections.forEach((connection, index) => {
      const key = `${connection.sourceNodeId}:${connection.sourcePinId}`;
      const order = counts.get(key) || 0;
      orders.set(connection.id, order);
      indices.set(connection.id, index);
      counts.set(key, order + 1);
    });
    return { counts, orders, indices };
  }, [connections]);
  const activePulseNodeSet = useMemo(() => new Set(activePulseNodeIds), [activePulseNodeIds]);
  const simulationMetricsByNode = useMemo(() => {
    const metrics = new Map();
    for (const step of simulationOverlay?.nodeTimings || []) {
      if (!step?.nodeId) continue;
      const metric = metrics.get(step.nodeId) || { count: 0, totalMs: 0, lastMs: 0, status: 'completed' };
      metric.count += 1;
      metric.totalMs += Number(step.durationMs) || 0;
      metric.lastMs = Number(step.durationMs) || 0;
      metric.lastGapMs = Number.isFinite(Number(step.sincePreviousNodeMs)) ? Number(step.sincePreviousNodeMs) : null;
      metric.incomingWire = step.incomingWire || null;
      metric.status = step.status || 'completed';
      metrics.set(step.nodeId, metric);
    }
    return metrics;
  }, [simulationOverlay?.nodeTimings]);
  const simulationWireKeys = useMemo(() => new Set((simulationOverlay?.wirePath || []).map((wire) => `${wire.sourceNodeId}:${wire.sourcePinId}->${wire.targetNodeId}:${wire.targetPinId}`)), [simulationOverlay?.wirePath]);
  const latestSimulationStep = simulationOverlay?.nodeTimings?.at(-1);
  const formatSimulationTime = (value) => `${value < 0.1 && value > 0 ? '<0.1' : Number(value || 0).toFixed(value >= 10 ? 1 : 2)} ms`;

  useLayoutEffect(() => {
    viewportGraphKeyRef.current = viewportGraphKey;
    if (!viewportGraphKey) { setPan({ x: 22, y: 18 }); setZoom(1); return; }
    try {
      const saved = JSON.parse(readAppStorage(viewportGraphKey) || 'null');
      const valid = Number.isFinite(saved?.pan?.x) && Number.isFinite(saved?.pan?.y) && Number.isFinite(saved?.zoom);
      setPan(valid ? saved.pan : { x: 22, y: 18 });
      setZoom(valid ? clamp(saved.zoom, 0.25, 2.5) : 1);
    } catch { setPan({ x: 22, y: 18 }); setZoom(1); }
  }, [viewportGraphKey]);
  useEffect(() => setMinimapOverride(null), [graphId]);
  useEffect(() => {
    if (!minimapEnabled) setMinimapOverride(null);
  }, [minimapEnabled]);

  useEffect(() => {
    if (!viewportGraphKeyRef.current) return;
    const timer = window.setTimeout(() => writeAppStorage(viewportGraphKeyRef.current, JSON.stringify(viewportRef.current)), 120);
    return () => window.clearTimeout(timer);
  }, [pan, zoom]);

  const publishViewportCenterRef = useRef(null);
  publishViewportCenterRef.current = () => {
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    const displayScale = getCanvasDisplayScale(containerRef.current);
    onViewportCenterChange?.({
      x: Math.round((bounds.width / displayScale / 2 - pan.x) / zoom),
      y: Math.round((bounds.height / displayScale / 2 - pan.y) / zoom)
    });
  };
  useLayoutEffect(() => {
    if (!isActive) return undefined;
    const publishCenter = () => publishViewportCenterRef.current?.();
    const observer = typeof ResizeObserver === 'function' && containerRef.current ? new ResizeObserver(publishCenter) : null;
    if (observer && containerRef.current) observer.observe(containerRef.current);
    window.addEventListener('resize', publishCenter);
    return () => { observer?.disconnect(); window.removeEventListener('resize', publishCenter); };
  }, [isActive]);
  useLayoutEffect(() => {
    if (isActive) publishViewportCenterRef.current?.();
  }, [isActive, pan, zoom, onViewportCenterChange]);

  useEffect(() => {
    if (!isActive) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Shift') {
        shiftDownRef.current = true;
        setShiftHeld(true);
      }
      if (isAltModifierKey(event)) {
        altDownRef.current = true;
        setAltHeld(true);
      }
      const shortcutBlocked = isTextTarget(event.target) || (event.target instanceof HTMLElement && Boolean(event.target.closest('[role="dialog"]')));
      if (event.code === 'Space' && event.shiftKey && !event.repeat && !shortcutBlocked && minimapShortcutStateRef.current.enabled) {
        event.preventDefault();
        setMinimapOverride((current) => !(current ?? minimapShortcutStateRef.current.defaultVisible));
        return;
      }
      if (event.code === 'Space' && !event.repeat && !shortcutBlocked) spaceDownRef.current = true;
    };
    const onKeyUp = (event) => {
      if (event.code === 'Space') spaceDownRef.current = false;
      if (event.key === 'Shift') {
        shiftDownRef.current = false;
        setShiftHeld(false);
      }
      if (isAltModifierKey(event)) {
        altDownRef.current = false;
        setAltHeld(false);
      }
    };
    const resetModifiers = () => {
      spaceDownRef.current = false;
      altDownRef.current = false;
      shiftDownRef.current = false;
      setAltHeld(false);
      setShiftHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', resetModifiers);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', resetModifiers);
      resetModifiers();
    };
  }, [isActive]);

  const isNodeBeingMovedByOther = useCallback((nodeId) => {
    const lock = nodeMoveLocks[nodeId];
    return Boolean(collaborationOnline && lock && (lock.userId !== currentUser?.id || lock.clientId !== collaborationClientId));
  }, [nodeMoveLocks, collaborationOnline, currentUser?.id, collaborationClientId]);

  useEffect(() => {
    if (!isActive) return undefined;
    const holdMinimapForNudge = () => {
      window.clearTimeout(minimapNudgeTimerRef.current);
      if (minimapNudgeHeldRef.current) return;
      minimapNudgeHeldRef.current = true;
      setDeferMinimapRedraw(true);
    };
    const releaseMinimapAfterNudge = (delay = KEYBOARD_NUDGE_MINIMAP_DELAY_MS) => {
      window.clearTimeout(minimapNudgeTimerRef.current);
      if (!minimapNudgeHeldRef.current) return;
      if (delay <= 0) {
        minimapNudgeHeldRef.current = false;
        setDeferMinimapRedraw(false);
        return;
      }
      minimapNudgeTimerRef.current = window.setTimeout(() => {
        minimapNudgeHeldRef.current = false;
        setDeferMinimapRedraw(false);
      }, delay);
    };
    const finishKeyboardNudge = (nudge, cancel = false) => {
      if (!nudge || nudge.finished) return;
      nudge.keys.clear();
      if (nudge.pending) {
        nudge.released = true;
        nudge.cancelled ||= cancel;
        return;
      }
      nudge.finished = true;
      window.clearInterval(nudge.renewTimer);
      if (nudge.published && !cancel) {
        const currentNodes = [...nodeByIdRef.current.values()];
        onNodesChange?.(currentNodes.map((node) => {
          const position = nudge.positions.get(node.id);
          return position ? { ...node, ...position } : node;
        }));
        const positions = nudge.nodeIds.map((id) => ({ id, ...nudge.positions.get(id) })).filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
        onNodeMoveCommit?.(positions);
        onCollaborationAction?.({
          kind: 'selection',
          selectedNodeIds: nudge.nodeIds,
          nodePositions: collaborationMotionSupported ? positions : undefined
        }, true);
      }
      if (nudge.published) setKeyboardNudgePreview(null);
      if (nudge.moved) releaseMinimapAfterNudge(cancel ? 0 : KEYBOARD_NUDGE_MINIMAP_DELAY_MS);
      if (nudge.historyStarted) onHistoryGroupEnd?.();
      if (nudge.lockGranted) onReleaseNodeMoveLock?.(nudge.nodeIds, graphId, projectId);
      if (keyboardNodeNudgeRef.current === nudge) keyboardNodeNudgeRef.current = null;
    };
    finishKeyboardNudgeRef.current = finishKeyboardNudge;
    const publishKeyboardNudge = (nudge) => {
      if (nudge.pending || !nudge.lockGranted || !nudge.moved || nudge.cancelled) return;
      if (!nudge.historyStarted) {
        onHistoryGroupStart?.();
        nudge.historyStarted = true;
      }
      holdMinimapForNudge();
      setKeyboardNudgePreview(new Map(nudge.positions));
      nudge.published = true;
    };
    const loseKeyboardNudge = (nudge, message) => {
      if (nudge.finished) return;
      finishKeyboardNudge(nudge, true);
      arcEvents.emit('toast:notify', { title: 'Node movement stopped', message, type: 'warning' });
    };
    const onKeyDown = (event) => {
      if (typeof event.key !== 'string') return;
      if (canvasFindOpen && event.key === 'Escape') return;
      const shortcutBlocked = isTextTarget(event.target) || (event.target instanceof HTMLElement && Boolean(event.target.closest('[role="dialog"]')));
      const target = event.target instanceof Element ? event.target : null;
      const controlFocused = Boolean(target?.closest('button, input, textarea, select, [contenteditable="true"], [role="slider"], [role="spinbutton"], .arc-dropdown'));
      const arrowDirections = {
        ArrowLeft: { axis: 'x', direction: -1 },
        ArrowRight: { axis: 'x', direction: 1 },
        ArrowUp: { axis: 'y', direction: -1 },
        ArrowDown: { axis: 'y', direction: 1 }
      };
      const arrow = arrowDirections[event.key];
      if (arrow && !shortcutBlocked && !controlFocused && !event.metaKey && !event.ctrlKey && !event.altKey
        && !isLocked && !canvasLocked && canWriteGraphs && !isStudioOpen && !contextMenu && !graphChatComposerOpen
        && !connectingWire && !drawingArrow && !nodeMovePending) {
        const selectedIds = [...new Set(selectedNodeIds.length ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : [])]
          .filter((id) => nodeByIdRef.current.has(id));
        if (!selectedIds.length) return;
        if (selectedIds.some(isNodeBeingMovedByOther)) return;
        event.preventDefault();
        event.stopPropagation();
        let nudge = keyboardNodeNudgeRef.current;
        let previousNudgePositions = null;
        if (nudge && (nudge.nodeIds.length !== selectedIds.length || nudge.nodeIds.some((id) => !selectedIds.includes(id)))) {
          previousNudgePositions = nudge.positions;
          finishKeyboardNudge(nudge);
          nudge = null;
        }
        if (!nudge) {
          const positions = new Map(selectedIds.map((id) => {
            const node = nodeByIdRef.current.get(id);
            return [id, previousNudgePositions?.get(id) || { x: node.x, y: node.y }];
          }));
          const primaryId = selectedNodeId && positions.has(selectedNodeId) ? selectedNodeId : selectedIds[0];
          nudge = {
            nodeIds: selectedIds,
            primaryId,
            positions,
            keys: new Map(),
            pending: false,
            lockGranted: !collaborationOnline,
            released: false,
            moved: false,
            published: false,
            historyStarted: false,
            finished: false,
            cancelled: false,
            renewTimer: 0
          };
          keyboardNodeNudgeRef.current = nudge;
          if (collaborationOnline) {
            if (!collaborationReady || typeof onRequestNodeMoveLock !== 'function') {
              keyboardNodeNudgeRef.current = null;
              arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: 'Reconnect to the shared graph before moving nodes.', type: 'warning' });
              return;
            }
            nudge.pending = true;
            let lockRequest;
            try {
              lockRequest = onRequestNodeMoveLock(selectedIds);
            } catch (error) {
              nudge.pending = false;
              keyboardNodeNudgeRef.current = null;
              arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: error?.message || 'Could not reserve these nodes for movement.', type: 'warning' });
              return;
            }
            Promise.resolve(lockRequest).then((result) => {
              nudge.pending = false;
              if (result !== true && result?.granted !== true) {
                nudge.finished = true;
                if (keyboardNodeNudgeRef.current === nudge) keyboardNodeNudgeRef.current = null;
                if (!nudge.cancelled) arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: result?.message || 'The shared workspace did not grant these node reservations.', type: 'warning' });
                return;
              }
              nudge.lockGranted = true;
              nudge.renewTimer = window.setInterval(() => {
                Promise.resolve(onRequestNodeMoveLock?.(selectedIds)).then((renewal) => {
                  if (renewal === true || renewal?.granted === true) return;
                  loseKeyboardNudge(nudge, renewal?.message || 'The shared workspace ended the node reservation.');
                }).catch((error) => loseKeyboardNudge(nudge, error?.message || 'Could not renew the node reservation.'));
              }, 5000);
              publishKeyboardNudge(nudge);
              if (nudge.released) finishKeyboardNudge(nudge);
            }).catch((error) => {
              nudge.pending = false;
              nudge.finished = true;
              if (keyboardNodeNudgeRef.current === nudge) keyboardNodeNudgeRef.current = null;
              if (!nudge.cancelled) arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: error?.message || 'Could not reserve these nodes for movement.', type: 'warning' });
            });
          }
        }
        nudge.released = false;
        if (!nudge.keys.has(event.key)) nudge.keys.set(event.key, performance.now());
        const primary = nudge.positions.get(nudge.primaryId);
        if (!primary) return;
        const heldLongEnough = event.repeat && performance.now() - nudge.keys.get(event.key) >= 400;
        const shouldSnap = shouldSnapCanvasPosition(snapToGrid, event.shiftKey);
        const step = shouldSnap ? (heldLongEnough ? 2 : 1) : heldLongEnough ? 10 : 5;
        const gridSize = getCanvasGridPatternSize(viewportRef.current.zoom, GRID_SIZE);
        const delta = getCanvasNodeNudgeDelta(primary[arrow.axis], arrow.direction, shouldSnap, gridSize, step);
        if (!delta) return;
        for (const id of nudge.nodeIds) {
          const position = nudge.positions.get(id);
          if (!position) continue;
          nudge.positions.set(id, { ...position, [arrow.axis]: position[arrow.axis] + delta });
        }
        nudge.moved = true;
        publishKeyboardNudge(nudge);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'a' && !shortcutBlocked) {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) {
          const viewport = canvasGeometryRef.current.bounds;
          const visibleIds = [...(containerRef.current?.querySelectorAll('[data-node-card-id]') || [])]
            .filter((card) => {
              const rect = card.getBoundingClientRect();
              return viewport && !isNodeBeingMovedByOther(card.dataset.nodeCardId) && rect.right > viewport.left && rect.left < viewport.right && rect.bottom > viewport.top && rect.top < viewport.bottom;
            })
            .map((card) => card.dataset.nodeCardId);
          selectNodes(visibleIds);
          const visibleNoteIds = [...(containerRef.current?.querySelectorAll('[data-note-id]') || [])]
            .filter((card) => {
              const rect = card.getBoundingClientRect();
              return viewport && rect.right > viewport.left && rect.left < viewport.right && rect.bottom > viewport.top && rect.top < viewport.bottom;
            })
            .map((card) => card.dataset.noteId);
          const visibleArrowIds = [...(containerRef.current?.querySelectorAll('[data-arrow-id]') || [])]
            .filter((path) => {
              const rect = path.getBoundingClientRect();
              return viewport && rect.right > viewport.left && rect.left < viewport.right && rect.bottom > viewport.top && rect.top < viewport.bottom;
            })
            .map((path) => path.dataset.arrowId);
          setSelectedNoteIds(visibleNoteIds);
          setSelectedArrowIds(visibleArrowIds);
          onCollaborationAction?.({ kind: 'selection', selectedNodeIds: visibleIds, selectedNoteIds: visibleNoteIds, selectedArrowIds: visibleArrowIds });
        } else {
          const allNodeIds = nodes.filter((node) => !isNodeBeingMovedByOther(node.id)).map((node) => node.id);
          const allNoteIds = notes.map((note) => note.id);
          const allArrowIds = canvasArrows.map((arrow) => arrow.id);
          selectNodes(allNodeIds);
          setSelectedNoteIds(allNoteIds);
          setSelectedArrowIds(allArrowIds);
          onCollaborationAction?.({ kind: 'selection', selectedNodeIds: allNodeIds, selectedNoteIds: allNoteIds, selectedArrowIds: allArrowIds });
        }
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !shortcutBlocked
        && ((!isLocked && (selectedNodeIds.length || selectedNoteIds.length)) || (!canvasLocked && selectedArrowIds.length))) {
        event.preventDefault();
        deleteSelectedItems(isLocked ? [] : selectedNodeIds, isLocked ? [] : selectedNoteIds, false, selectedArrowIds);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && selectedNodeIds.length && !shortcutBlocked) {
        event.preventDefault();
        copyNodes(selectedNodeIds);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v' && clipboardRef.current && !shortcutBlocked && !isLocked) {
        event.preventDefault();
        pasteNodes();
      }
      if (!shortcutBlocked && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const key = event.key.toLowerCase();
        if (event.key === '/' && graphChatEnabled && collaborationReady && graphId && !graphChatComposerOpen && !contextMenu && !textInputPopupOpen()) {
          const bounds = canvasGeometryRef.current.bounds;
          if (!bounds) return;
          const pointer = pointerPositionRef.current;
          const inside = pointer && pointer.x >= bounds.left && pointer.x <= bounds.right && pointer.y >= bounds.top && pointer.y <= bounds.bottom;
          if (!inside && !(event.target instanceof Node && containerRef.current?.contains(event.target))) return;
          const displayScale = getCanvasDisplayScale(containerRef.current);
          const position = inside
            ? { x: Math.round(((pointer.x - bounds.left) / displayScale - pan.x) / zoom), y: Math.round(((pointer.y - bounds.top) / displayScale - pan.y) / zoom) }
            : { x: Math.round((bounds.width / displayScale / 2 - pan.x) / zoom), y: Math.round((bounds.height / displayScale / 2 - pan.y) / zoom) };
          event.preventDefault();
          event.stopPropagation();
          setGraphChatAnchor(position);
          setGraphChatDraft('');
          setGraphChatComposerOpen(true);
        } else if (shortcutMatches(event, settings.shortcuts?.addNote || DEFAULT_SHORTCUTS.addNote) && !isLocked) {
          event.preventDefault();
          const bounds = canvasGeometryRef.current.bounds;
          const pointer = pointerPositionRef.current;
          const displayScale = getCanvasDisplayScale(containerRef.current);
          const position = bounds && pointer && pointer.x >= bounds.left && pointer.x <= bounds.right && pointer.y >= bounds.top && pointer.y <= bounds.bottom
            ? { x: Math.round(((pointer.x - bounds.left) / displayScale - pan.x) / zoom), y: Math.round(((pointer.y - bounds.top) / displayScale - pan.y) / zoom) }
            : bounds ? { x: Math.round((bounds.width / displayScale / 2 - pan.x) / zoom), y: Math.round((bounds.height / displayScale / 2 - pan.y) / zoom) } : { x: 100, y: 100 };
          addNote(position);
        } else if (key === 'f' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          setContextMenu(null);
          fitView();
        } else if (key === 'g' && event.shiftKey && !isLocked) {
          const note = notes.find((item) => item.id === contextMenu?.noteId);
          const ids = contextMenu?.nodeIds?.length ? contextMenu.nodeIds : selectedNodeIds;
          if ((note && mayEditNote(note)) || (!note && ids.length)) {
            event.preventDefault();
            onRequestCreateTagGroup?.(note ? [] : ids, note ? [note.id] : undefined);
            setContextMenu(null);
          }
        }
      }
      if (event.key === 'Escape') {
        if (connectingWire) cancelConnectingWire();
        if (drawingArrow) onCollaborationAction?.({ kind: 'cursor', cursor: drawingArrow.end, mode: 'move', selectedNodeIds }, true);
        setDrawingArrow(null);
        setDraggingArrows(null);
      }
    };
    const onKeyUp = (event) => {
      const nudge = keyboardNodeNudgeRef.current;
      if (!nudge || !nudge.keys.delete(event.key)) return;
      if (!nudge.keys.size) finishKeyboardNudge(nudge);
    };
    const onWindowBlur = () => {
      const nudge = keyboardNodeNudgeRef.current;
      if (nudge) finishKeyboardNudge(nudge);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [isActive, selectedNodeId, selectedNodeIds, selectedNoteIds, selectedArrowIds, canvasArrows, connectingWire, drawingArrow, isLocked, isAbstractSemanticZoom, canvasLocked, canWriteGraphs, isStudioOpen, nodeMovePending, collaborationOnline, collaborationReady, onRequestNodeMoveLock, onReleaseNodeMoveLock, onHistoryGroupStart, onHistoryGroupEnd, onNodesChange, onNodeMoveCommit, onCollaborationAction, collaborationMotionSupported, graphId, projectId, snapToGrid, isNodeBeingMovedByOther, contextMenu, graphChatComposerOpen, canvasFindOpen, nodes, connections, onOpenPalette, cancelConnectingWire, pan, zoom, notes, onRequestCreateTagGroup, currentUser, onNotesChange, graphChatEnabled, settings.shortcuts?.addNote]);

  useEffect(() => {
    if (isActive) return;
    const nudge = keyboardNodeNudgeRef.current;
    if (nudge) finishKeyboardNudgeRef.current?.(nudge);
  }, [isActive]);
  useEffect(() => () => {
    const nudge = keyboardNodeNudgeRef.current;
    if (nudge) finishKeyboardNudgeRef.current?.(nudge);
    window.clearTimeout(minimapNudgeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!contextMenu) return undefined;
    if (isPanning) setPan(viewportRef.current.pan);
    setIsPanning(false);
    rightPanOriginRef.current = null;
    const close = (event) => {
      if (event?.type === 'pointerdown') {
        if (event.target instanceof Node && contextMenuRef.current?.contains(event.target)) return;
        contextMenuDismissedEventRef.current = event;
        window.queueMicrotask?.(() => {
          if (contextMenuDismissedEventRef.current === event) contextMenuDismissedEventRef.current = null;
        });
      }
      setContextMenu(null);
    };
    const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', onKeyDown);
    const removePageBlurListener = onPageBlur(() => setContextMenu(null));
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKeyDown);
      removePageBlurListener();
    };
  }, [contextMenu, isPanning, uiScale]);

  useEffect(() => () => {
    window.clearTimeout(shakeTimerRef.current);
    for (const timer of wireCutTimersRef.current.values()) window.clearTimeout(timer);
    wireCutTimersRef.current.clear();
  }, []);

  useLayoutEffect(() => {
    const menu = contextMenuRef.current;
    if (!contextMenu || !menu) return;
    const bounds = menu.getBoundingClientRect();
    const x = Math.max(8, Math.min(contextMenu.x, window.innerWidth - bounds.width - 8));
    const y = Math.max(8, Math.min(contextMenu.y, window.innerHeight - bounds.height - 8));
    if (x !== contextMenu.x || y !== contextMenu.y) setContextMenu((current) => current ? { ...current, x, y } : current);
  }, [contextMenu, uiScale]);

  useEffect(() => {
    if (!isActive) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;
    const cancelPendingWheelPan = () => {
      if (wheelPanFrameRef.current) window.cancelAnimationFrame(wheelPanFrameRef.current);
      wheelPanFrameRef.current = 0;
      wheelPanDeltaRef.current = { x: 0, y: 0 };
      window.clearTimeout(wheelPanTimerRef.current);
      wheelPanTimerRef.current = 0;
      wheelPanGestureActiveRef.current = false;
      setIsWheelPanning(false);
    };
    const onDockScrollClose = () => {
      if (performance.now() < Number(window.__arcDockScrollClosePanGuardUntil || 0)) {
        cancelPendingWheelPan();
      }
    };
    const releaseDockClosePanPauseOnPointerMove = () => {
      if (performance.now() < Number(window.__arcDockScrollClosePanGuardUntil || 0)) {
        window.__arcDockScrollClosePanGuardUntil = 0;
      }
    };
    window.addEventListener('arc:dock-scroll-closed-by-scroll', onDockScrollClose);
    window.addEventListener('pointermove', releaseDockClosePanPauseOnPointerMove, { passive: true });
    const onWheel = (event) => {
      const continueCanvasPan = wheelPanGestureActiveRef.current
        && !event.ctrlKey
        && !event.metaKey
        && !(settings.zoomCanvasWithScroll && !event.shiftKey);
      const menuOpen = Boolean(document.querySelector('.canvas-context-menu, .arc-dropdown.is-open'));
      if (menuOpen && !continueCanvasPan) {
        if (event.target instanceof Element && event.target.closest('.arc-dropdown')) return;
        event.preventDefault();
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const chatHistory = target?.closest('.canvas-chat-feed.is-history');
      if (chatHistory && !continueCanvasPan) {
        const canScroll = event.deltaY < 0
          ? chatHistory.scrollTop > 0
          : event.deltaY > 0 && chatHistory.scrollTop + chatHistory.clientHeight < chatHistory.scrollHeight - 1;
        if (canScroll && !event.ctrlKey && !event.metaKey && !event.shiftKey) return;
        event.preventDefault();
        return;
      }
      if (target?.closest(CANVAS_SCROLLABLE_SELECTOR) && !continueCanvasPan) {
        let scrollArea = target;
        while (scrollArea && scrollArea !== container) {
          if (scrollArea.matches?.(CANVAS_SCROLLABLE_SELECTOR)) {
            const canScrollY = event.deltaY < 0
              ? scrollArea.scrollTop > 0
              : event.deltaY > 0 && scrollArea.scrollTop + scrollArea.clientHeight < scrollArea.scrollHeight - 1;
            const canScrollX = event.deltaX < 0
              ? scrollArea.scrollLeft > 0
              : event.deltaX > 0 && scrollArea.scrollLeft + scrollArea.clientWidth < scrollArea.scrollWidth - 1;
            if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
              if (canScrollY || canScrollX) return;
              event.preventDefault();
              return;
            }
          }
          scrollArea = scrollArea.parentElement;
        }
      }
      if (textInputPopupOpen() && !continueCanvasPan) {
        event.preventDefault();
        return;
      }
      const zoomWithWheel = settings.zoomCanvasWithScroll && !event.shiftKey;
      if (selectionStartRef.current && (event.ctrlKey || event.metaKey || zoomWithWheel)) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      if (event.ctrlKey || event.metaKey || zoomWithWheel) {
        flushPendingWheelPan();
        scheduleWheelZoomPreview(event);
      } else if (performance.now() < Number(window.__arcDockScrollClosePanGuardUntil || 0)) {
        cancelPendingWheelPan();
      } else if (event.shiftKey) {
        commitWheelZoomPreview();
        wheelPanGestureActiveRef.current = true;
        const displayScale = getCanvasDisplayScale(container);
        wheelPanDeltaRef.current.x += event.deltaY / displayScale;
        if (!wheelPanFrameRef.current) wheelPanFrameRef.current = window.requestAnimationFrame(() => {
          wheelPanFrameRef.current = 0;
          const delta = wheelPanDeltaRef.current;
          wheelPanDeltaRef.current = { x: 0, y: 0 };
          const current = viewportRef.current.pan;
          const nextPan = { x: current.x - delta.x, y: current.y - delta.y };
          dismissCanvasTooltip();
          viewportRef.current = { ...viewportRef.current, pan: nextPan };
          setPan(nextPan);
          setIsWheelPanning(true);
        });
        window.clearTimeout(wheelPanTimerRef.current);
        wheelPanTimerRef.current = window.setTimeout(() => {
          wheelPanGestureActiveRef.current = false;
          setIsWheelPanning(false);
        }, 140);
      } else {
        commitWheelZoomPreview();
        wheelPanGestureActiveRef.current = true;
        const displayScale = getCanvasDisplayScale(container);
        wheelPanDeltaRef.current.x += event.deltaX / displayScale;
        wheelPanDeltaRef.current.y += event.deltaY / displayScale;
        if (!wheelPanFrameRef.current) wheelPanFrameRef.current = window.requestAnimationFrame(() => {
          wheelPanFrameRef.current = 0;
          const delta = wheelPanDeltaRef.current;
          wheelPanDeltaRef.current = { x: 0, y: 0 };
          const current = viewportRef.current.pan;
          const nextPan = { x: current.x - delta.x, y: current.y - delta.y };
          dismissCanvasTooltip();
          viewportRef.current = { ...viewportRef.current, pan: nextPan };
          setPan(nextPan);
          setIsWheelPanning(true);
        });
        window.clearTimeout(wheelPanTimerRef.current);
        wheelPanTimerRef.current = window.setTimeout(() => {
          wheelPanGestureActiveRef.current = false;
          setIsWheelPanning(false);
        }, 140);
      }
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('arc:dock-scroll-closed-by-scroll', onDockScrollClose);
      window.removeEventListener('pointermove', releaseDockClosePanPauseOnPointerMove);
      commitWheelZoomPreview();
      window.clearTimeout(wheelPanTimerRef.current);
      window.clearTimeout(wheelZoomTimerRef.current);
      wheelPanGestureActiveRef.current = false;
      if (wheelPanFrameRef.current) window.cancelAnimationFrame(wheelPanFrameRef.current);
      if (wheelZoomFrameRef.current) window.cancelAnimationFrame(wheelZoomFrameRef.current);
      wheelPanFrameRef.current = 0;
      wheelZoomFrameRef.current = 0;
      wheelPanDeltaRef.current = { x: 0, y: 0 };
      wheelZoomDeltaRef.current = 0;
      setIsWheelPanning(false);
      setIsWheelZooming(false);
    };
  }, [isActive, settings.zoomCanvasWithScroll]);

  useEffect(() => {
    const validIds = selectedNodeIds.filter((id) => nodes.some((node) => node.id === id));
    if (validIds.length !== selectedNodeIds.length) setSelectedNodeIds(validIds);
    if (selectedNodeId && !nodes.some((node) => node.id === selectedNodeId)) setSelectedNodeId(validIds[0] || null);
  }, [nodes, selectedNodeId, selectedNodeIds]);

  const definitionsByType = useMemo(() => new Map(nodeDefinitions.map((definition) => [definition.type, definition])), [nodeDefinitions]);
  useEffect(() => {
    if (!nodeDefinitionsReady) return;
    for (const type of new Set(nodes.map((node) => node.type))) {
      if ((!definitionsByType.has(type) || definitionsByType.get(type)?.loadFailed) && !warnedFailedNodeTypes.has(type)) {
        warnedFailedNodeTypes.add(type);
        console.warn(`Failed to load node "${type}".`);
      }
    }
  }, [definitionsByType, nodeDefinitionsReady, nodes]);
  const modalFieldOptions = useMemo(() => nodes.flatMap((modalNode) => {
    if (modalNode.type !== 'build_modal') return [];
    const modal = modalNode.data?.modal || {};
    return (modal.components || []).filter((field) => field.customId).map((field) => ({
      value: field.customId,
      label: `${modal.title || modal.customId || 'Popup modal'} · ${field.label || field.customId} (${field.customId})`
    }));
  }), [nodeDefinitionInputsToken]);

  const getNodeDefinition = useCallback((node, seen = new Set()) => {
    const definition = definitionsByType.get(node.type);
    if (!definition) return undefined;
    if (seen.has(node.id)) return definition;
    const nextSeen = new Set(seen).add(node.id);
    const nodeConnections = nodeConnectionsById.get(node.id) || EMPTY_NODE_CONNECTIONS;
    const resolveInputPinColor = (pin) => {
      if (!pin || (pin.type !== 'arg' && pin.type !== 'any')) return pin;
      const wire = connectionByNodePin.incoming.get(node.id)?.get(pin.id);
      if (!wire) {
        if (pin.colorType) {
          const { colorType: _, ...rest } = pin;
          return rest;
        }
        return pin;
      }
      const sourceNode = definitionNodesById.get(wire.sourceNodeId);
      const sourceDefinition = sourceNode && getNodeDefinition(sourceNode, nextSeen);
      const sourcePin = sourceDefinition?.outputs?.find((item) => item.id === wire.sourcePinId);
      const declaredType = sourcePin?.colorType || sourcePin?.type;
      const colorType = declaredType && !['arg', 'any'].includes(declaredType) ? declaredType : wire.type;
      if (colorType && colorType !== 'arg' && colorType !== 'any') {
        return { ...pin, colorType };
      }
      if (pin.colorType) {
        const { colorType: _, ...rest } = pin;
        return rest;
      }
      return pin;
    };
    const withExecInputPins = (nextDefinition) => {
      const baseInputs = nextDefinition.inputs || [];
      const existingIds = new Set(baseInputs.map((pin) => pin.id));
      const templatePins = getNodeTemplateInputPins(node, baseInputs, canvasGraphVariables, nodeConnections.incident);
      let inputs = [...baseInputs, ...templatePins.filter((pin) => !existingIds.has(pin.id))];
      inputs = inputs.map(resolveInputPinColor);
      const execPin = inputs.find((pin) => pin.type === 'exec');
      if (!execPin) return { ...nextDefinition, inputs };
      if (node.type === 'parallel') {
        const connectedIds = nodeConnections.outgoing.map((wire) => wire.sourcePinId);
        const highest = connectedIds.reduce((value, id) => Math.max(value, Number(id.match(/^branch_(\d+)_exec$/)?.[1] || (id === 'branch_a_exec' ? 1 : id === 'branch_b_exec' ? 2 : 0))), 2);
        const outputs = [...(nextDefinition.outputs || [])];
        const existingIds = new Set(outputs.map((pin) => pin.id));
        for (let index = 3; index <= Math.min(16, highest + 1); index += 1) {
          const pinId = `branch_${index}_exec`;
          if (!existingIds.has(pinId)) {
            outputs.push({ id: pinId, label: `Branch ${index}`, type: 'exec' });
            existingIds.add(pinId);
          }
        }
        return { ...nextDefinition, inputs, outputs };
      }
      if (node.type === 'parallel_join') return { ...nextDefinition, inputs };
      if (!(nextDefinition.outputs || []).some((pin) => pin.type === 'exec' && pin.id === 'exec')) return { ...nextDefinition, inputs };
      const baseId = execPin.id;
      const highestConnected = nodeConnections.incoming.reduce((highest, wire) => {
        if (wire.targetPinId === baseId) return Math.max(highest, 1);
        const match = new RegExp(`^${baseId}_(\\d+)$`).exec(wire.targetPinId);
        return match ? Math.max(highest, Number(match[1])) : highest;
      }, 0);
      const count = Math.min(16, Math.max(1, highestConnected + 1));
      const dynamicPins = Array.from({ length: count - 1 }, (_, index) => ({ ...execPin, id: `${baseId}_${index + 2}`, label: `Exec ${index + 2}` }));
      const outputs = [...(nextDefinition.outputs || [])];
      for (const pin of [execPin, ...dynamicPins]) {
        if (pin.id === baseId) continue;
        if (!outputs.some((item) => item.id === pin.id)) outputs.push({ ...pin, label: pin.label, direction: undefined });
      }
      return { ...nextDefinition, inputs: [...inputs, ...dynamicPins], outputs };
    };
    const schemaPins = resolveDynamicNodePins(definition, node, nodeConnections.incident);
    if (node.type === 'utility_wire_extender') {
      const resolvePin = (nodeId, pinId, direction, seen = new Set()) => {
        const key = `${nodeId}:${pinId}:${direction}`;
        if (seen.has(key)) return null;
        seen.add(key);
        const candidate = definitionNodesById.get(nodeId);
        if (!candidate) return null;
        if (candidate.type !== 'utility_wire_extender') {
          const base = definitionsByType.get(candidate.type);
          return (direction === 'output' ? base?.outputs : base?.inputs)?.find((pin) => pin.id === pinId) || null;
        }
        const index = pinId.match(/_(\d+)$/)?.[1] || (pinId === 'value_in' || pinId === 'value_out' ? '1' : null);
        if (!index) return null;
        const candidateConnections = nodeConnectionsById.get(candidate.id) || EMPTY_NODE_CONNECTIONS;
        const wire = direction === 'output'
          ? candidateConnections.incoming.find((item) => item.targetPinId === `value_in_${index}` || (index === '1' && item.targetPinId === 'value_in'))
          : candidateConnections.outgoing.find((item) => item.sourcePinId === `value_out_${index}` || (index === '1' && item.sourcePinId === 'value_out'));
        if (!wire) return null;
        return direction === 'output'
          ? resolvePin(wire.sourceNodeId, wire.sourcePinId, 'output', seen)
          : resolvePin(wire.targetNodeId, wire.targetPinId, 'input', seen);
      };
      const resolveExtenderPin = (pin) => {
        if (pin.type === 'exec') return pin;
        const index = pin.id.match(/_(\d+)$/)?.[1] || '1';
        const inputId = pin.id.startsWith('value_in') ? pin.id : `value_in_${index}`;
        const outputId = pin.id.startsWith('value_out') ? pin.id : `value_out_${index}`;
        const incoming = connectionByNodePin.incoming.get(node.id)?.get(inputId);
        const outgoing = connectionByNodePin.outgoing.get(node.id)?.get(outputId);
        const inferred = (incoming && resolvePin(incoming.sourceNodeId, incoming.sourcePinId, 'output'))
          || (outgoing && resolvePin(outgoing.targetNodeId, outgoing.targetPinId, 'input'));
        return inferred?.type && inferred.type !== 'any' ? { ...pin, label: inferred.label || pin.label, type: inferred.type } : pin;
      };
      const inputs = (schemaPins?.inputs || definition.inputs).map(resolveExtenderPin);
      const outputs = (schemaPins?.outputs || definition.outputs).map(resolveExtenderPin);
      return withExecInputPins({ ...definition, inputs, outputs });
    };
    const withArgumentPins = (nextDefinition) => {
      const argumentPins = nextDefinition.pluginAdapter ? [] : getNodeArgumentPins(node, nextDefinition.inputs || [], nodeConnections.incident);
      const existingIds = new Set((nextDefinition.inputs || []).map((pin) => pin.id));
      const withArguments = argumentPins.length
        ? { ...nextDefinition, inputs: [...(nextDefinition.inputs || []), ...argumentPins.filter((pin) => !existingIds.has(pin.id))] }
        : nextDefinition;
      return withExecInputPins(withArguments);
    };
    if (schemaPins) return withExecInputPins({ ...definition, ...schemaPins });
    if (node.type === 'variable_create') {
      const valueWire = connectionByNodePin.incoming.get(node.id)?.get('value');
      const sourceNode = valueWire && definitionNodesById.get(valueWire.sourceNodeId);
      const sourceDefinition = sourceNode && definitionsByType.get(sourceNode.type);
      const sourcePin = sourceDefinition?.outputs?.find((pin) => pin.id === valueWire?.sourcePinId);
      const createdSource = sourceNode?.type === 'variable_create'
        ? canvasGraphVariables.find((variable) => variable.id === `nodevar_${sourceNode.id}`)
        : sourceNode?.type === 'variable_get'
          ? canvasGraphVariables.find((variable) => variable.id === sourceNode.data?.variableId || variable.sourceNodeId === connectionByNodePin.incoming.get(sourceNode.id)?.get('variable')?.sourceNodeId)
          : null;
      let inferredType = createdSource?.type || sourcePin?.type || node.data?.valueType || 'string';
      if (sourcePin?.type === 'object' && ['data_array_create', 'data_array_append', 'data_array_concat'].includes(sourceNode?.type)) inferredType = 'array';
      if (sourceNode?.type === 'data_parse_json' && !connectionByNodePin.incoming.get(sourceNode.id)?.has('json')) {
        try { inferredType = Array.isArray(JSON.parse(sourceNode.data?.json || '')) ? 'array' : 'object'; } catch {}
      }
      const socketType = ['array', 'object'].includes(inferredType) ? 'object' : inferredType;
      const inputs = definition.inputs.map((pin) => pin.id === 'value' ? { ...pin, colorType: inferredType } : pin);
      const outputs = definition.outputs.map((pin) => pin.id === 'value' ? { ...pin, type: socketType, colorType: inferredType } : pin);
      return withExecInputPins({ ...definition, inputs, outputs });
    }
    if (node.type === 'variable_get' || node.type === 'variable_set') {
      const resolveVariable = (targetNode, seen = new Set()) => {
        if (!targetNode || seen.has(targetNode.id)) return null;
        const nextSeen = new Set(seen).add(targetNode.id);
        const referenceWire = connectionByNodePin.incoming.get(targetNode.id)?.get('variable');
        if (referenceWire) {
          const sourceNode = definitionNodesById.get(referenceWire.sourceNodeId);
          const sourceVariable = canvasGraphVariables.find((item) => item.sourceNodeId === sourceNode?.id);
          if (sourceVariable) return sourceVariable;
          if (sourceNode && ['variable_get', 'variable_set'].includes(sourceNode.type)) return resolveVariable(sourceNode, nextSeen);
        }
        return canvasGraphVariables.find((item) => item.id === targetNode.data?.variableId) || null;
      };
      const variable = resolveVariable(node);
      const pinType = ['array', 'object', 'attachment'].includes(variable?.type) ? 'object' : variable?.type || 'string';
      const pinLabel = variable?.name || 'Value';
      return node.type === 'variable_get'
        ? withArgumentPins({ ...definition, outputs: definition.outputs.map((pin) => pin.id === 'value' ? { ...pin, label: pinLabel, type: pinType, colorType: variable?.type === 'attachment' ? 'attachment' : variable?.type || pinType } : pin) })
        : withArgumentPins({ ...definition, inputs: definition.inputs.map((pin) => pin.id === 'value' ? { ...pin, label: pinLabel, type: pinType, colorType: variable?.type === 'attachment' ? 'attachment' : variable?.type || pinType, defaultValue: variable?.initialValue ?? '' } : pin) });
    }
    if (node.type === 'build_embed' && Array.isArray(node.data?.blocks)) {
      return withArgumentPins({ ...definition, inputs: embedBlockPins(getEmbedBlocks(node.data), canvasGraphVariables) });
    }
    if (node.type === 'build_embed' && Array.isArray(node.data?.fields) && node.data.fields.length) {
      const fields = node.data.fields;
      return withArgumentPins({
        ...definition,
        inputs: [...definition.inputs, ...fields.flatMap((field, index) => {
          const labels = getEmbedFieldSocketLabels(field, index, fields);
          return [
            { id: `field_${field.id}_name`, label: labels.name, type: 'string', defaultValue: field.name || '' },
            { id: `field_${field.id}_value`, label: labels.value, type: 'string', defaultValue: field.value || '' }
          ];
        })]
      });
    }
    if (node.type === 'format_text') {
      const variableNames = new Set(canvasGraphVariables.map((variable) => variable.name?.toLowerCase()).filter(Boolean));
      const placeholders = getTextTemplateSlots(node.data?.template);
      return withArgumentPins({ ...definition, inputs: placeholders.flatMap((name) => {
        const argument = /^arg(\d+)$/i.exec(name);
        return argument
          ? [{ id: `arg_${argument[1]}`, label: `arg${argument[1]}`, type: 'arg', defaultValue: '' }]
          : variableNames.has(name.toLowerCase()) ? []
            : [{ id: `slot_${name}`, label: name, type: 'arg', defaultValue: '' }];
      }) });
    }
    if (node.type === 'function_input') {
      const hasArgumentList = Array.isArray(node.data?.arguments);
      return withExecInputPins({
        ...definition,
        outputs: hasArgumentList ? [
          { id: 'exec', label: 'Exec', type: 'exec' },
          ...getFunctionInputArguments(node).map((argument, index) => ({
            id: functionArgumentPinId(argument), label: argument.name?.trim() || `Input ${index + 1}`, type: functionInputPinType(argument),
            ...(argument.valueType.endsWith('_id') || argument.valueType === 'interaction_token' ? { semanticType: argument.valueType } : {})
          }))
        ] : [
          { id: 'exec', label: 'Exec', type: 'exec' },
          { id: 'value', label: node.data?.name || 'Value', type: node.data?.valueType || 'number' }
        ]
      });
    }
    if (node.type === 'function_return') {
      const returnValues = getFunctionReturnValues(node);
      return withExecInputPins({
        ...definition,
        inputs: [
          { id: 'exec', label: 'Exec', type: 'exec' },
          ...returnValues.map((value) => ({
            id: functionReturnInputPinId(value),
            label: value.name || `Output ${value.index + 1}`,
            type: functionInputPinType(value),
            defaultValue: value.defaultValue,
            ...(value.valueType.endsWith('_id') || value.valueType === 'interaction_token' ? { semanticType: value.valueType } : {})
          }))
        ]
      });
    }
    if (node.type === 'function_call') {
      const target = functionGraphDefinitionViews.find((graph) => graph.id === node.data?.graphId);
      const params = getFunctionGraphArguments(target);
      const returnValues = getFunctionGraphReturnValues(target);
      return withExecInputPins({
        ...definition,
        inputs: [
          { id: 'exec', label: 'Exec', type: 'exec' },
          ...params.map((param) => ({ id: functionArgumentPinId(param), label: `${param.name || 'Input'}${param.optional ? ' (optional)' : ''}`, type: functionInputPinType(param), defaultValue: param.defaultValue ?? defaultForType(functionInputPinType(param)), ...(param.valueType.endsWith('_id') || param.valueType === 'interaction_token' ? { semanticType: param.valueType } : {}) }))
        ],
        outputs: [
          { id: 'exec', label: 'Exec', type: 'exec' },
          ...returnValues.map((value) => ({
            id: functionReturnOutputPinId(value),
            label: value.name || 'Result',
            type: functionInputPinType(value),
            ...(value.valueType.endsWith('_id') || value.valueType === 'interaction_token' ? { semanticType: value.valueType } : {})
          })),
          ...getFunctionGraphControlOutputs(target).map(({ id, label, type }) => ({ id, label, type }))
        ]
      });
    }
    return withArgumentPins(definition);
  }, [definitionsByType, functionGraphDefinitionViews, canvasGraphVariables, nodeDefinitionInputsToken, definitionNodesById, nodeConnectionsById, connectionByNodePin]);
  const previousNodeDefinitionsRef = useRef(new Map());
  const nodeDefinitionsById = useMemo(() => {
    const previous = previousNodeDefinitionsRef.current;
    const next = new Map();
    for (const node of nodes) {
      const definition = getNodeDefinition(node);
      const oldDefinition = previous.get(node.id);
      if (equalNodeDefinitions(oldDefinition, definition)) next.set(node.id, oldDefinition);
      else {
        next.set(node.id, definition);
        nodeWorldSizeCacheRef.current.sizes.delete(node.id);
      }
    }
    previousNodeDefinitionsRef.current = next;
    return next;
  }, [nodeDefinitionInputsToken, getNodeDefinition]);
  const breadcrumbNode = selectedNodeId ? nodes.find((node) => node.id === selectedNodeId) : null;
  const breadcrumbNodeLabel = breadcrumbNode?.label || (breadcrumbNode ? getNodeDefinition(breadcrumbNode)?.label || breadcrumbNode.type : '');

  useEffect(() => {
    if (!focusRequest || focusRequest.graphId !== graphId || handledFocusRequestRef.current === focusRequest.requestId) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const node = nodes.find((item) => item.id === focusRequest.nodeId);
      const container = containerRef.current;
      if (!node || !container) return;
      const bounds = canvasGeometryRef.current.bounds;
      const displayScale = getCanvasDisplayScale(container);
      const card = [...container.querySelectorAll('[data-node-card-id]')].find((item) => item.dataset.nodeCardId === node.id);
      const cardBounds = card?.getBoundingClientRect();
      const cachedSize = nodeWorldSizeCacheRef.current.sizes.get(node.id);
      const useMeasuredCard = cardBounds?.width && !card?.classList.contains('canvas-node-abstract');
      const width = useMeasuredCard ? cardBounds.width / displayScale / zoom : cachedSize?.width || NODE_WIDTH;
      const height = useMeasuredCard ? cardBounds.height / displayScale / zoom : cachedSize?.height || estimateNodeCardHeight(node, getNodeDefinition(node));
      const viewportWidth = bounds.width / displayScale;
      const viewportHeight = bounds.height / displayScale;
      setPan({
        x: viewportWidth / 2 - (node.x + width / 2) * zoom,
        y: viewportHeight / 2 - (node.y + height / 2) * zoom
      });
      setSelectedNodeId(node.id);
      setSelectedNodeIds([node.id]);
      handledFocusRequestRef.current = focusRequest.requestId;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusRequest, graphId, nodes, zoom, getNodeDefinition]);

  useEffect(() => {
    const nodesById = new Map(nodes.map((node) => [node.id, node]));
    let changed = false;
    const repaired = connections.map((connection) => {
      const source = nodesById.get(connection.sourceNodeId);
      const target = nodesById.get(connection.targetNodeId);
      if (source?.type !== 'data_permission_overwrites' || connection.sourcePinId !== 'overwrites' || connection.targetPinId !== 'exec' || !['action_create_channel', 'action_edit_channel'].includes(target?.type)) return connection;
      changed = true;
      return { ...connection, targetPinId: 'permission_overwrites' };
    });
    if (changed) onConnectionsChange?.(repaired);
  }, [connections, nodes, onConnectionsChange]);

  useLayoutEffect(() => {
    refreshWireLayout((revision) => revision + 1);
    refreshSocketLayout((revision) => revision + 1);
  }, [nodes, connections, nodeDefinitionsById, settings.uiScale]);

  useEffect(() => {
    if (!isActive) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;
    const refreshCanvasGeometry = () => {
      const bounds = container.getBoundingClientRect();
      if (!bounds.width && !bounds.height) return;
      const sidebar = container.parentElement?.querySelector('.project-sidebar, .graph-library-panel, .plugin-store-sidebar, .bot-settings-sidebar, .graph-variables-sidebar');
      const dock = document.querySelector('.control-dock');
      const tools = container.querySelector('.canvas-tools');
      const breadcrumbs = container.querySelector('.canvas-breadcrumbs');
      canvasGeometryRef.current = {
        bounds: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height },
        scale: measureCanvasDisplayScale(container),
        width: container.clientWidth,
        height: container.clientHeight,
        sidebar: sidebar?.getBoundingClientRect() || null,
        dock: dock?.getBoundingClientRect() || null,
        tools: tools?.getBoundingClientRect() || null,
        breadcrumbs: breadcrumbs?.getBoundingClientRect() || null
      };
      refreshWireLayout((revision) => revision + 1);
    };
    refreshCanvasGeometry();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refreshCanvasGeometry);
    observer?.observe(container);
    const appRoot = container.closest('.app-root');
    if (appRoot) observer?.observe(appRoot);
    const controlDock = document.querySelector('.control-dock');
    if (controlDock) observer?.observe(controlDock);
    const sidebar = container.parentElement?.querySelector('.project-sidebar, .graph-library-panel, .plugin-store-sidebar, .bot-settings-sidebar, .graph-variables-sidebar');
    if (sidebar) observer?.observe(sidebar);
    const tools = container.querySelector('.canvas-tools');
    if (tools) observer?.observe(tools);
    const breadcrumbs = container.querySelector('.canvas-breadcrumbs');
    if (breadcrumbs) observer?.observe(breadcrumbs);
    window.addEventListener('resize', refreshCanvasGeometry);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', refreshCanvasGeometry);
    };
  }, []);

  useEffect(() => {
    if (!isActive) return;
    const container = containerRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    if (!bounds.width && !bounds.height) return;
    const sidebar = container.parentElement?.querySelector('.project-sidebar, .graph-library-panel, .plugin-store-sidebar, .bot-settings-sidebar, .graph-variables-sidebar');
    const dock = document.querySelector('.control-dock');
    const tools = container.querySelector('.canvas-tools');
    const breadcrumbs = container.querySelector('.canvas-breadcrumbs');
    canvasGeometryRef.current = {
      bounds: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height },
      scale: measureCanvasDisplayScale(container),
      width: container.clientWidth,
      height: container.clientHeight,
      sidebar: sidebar?.getBoundingClientRect() || null,
      dock: dock?.getBoundingClientRect() || null,
      tools: tools?.getBoundingClientRect() || null,
      breadcrumbs: breadcrumbs?.getBoundingClientRect() || null
    };
    refreshWireLayout((revision) => revision + 1);
  }, [isActive]);

  const showLibraryDragPreview = useCallback((payload, clientX, clientY) => {
    const container = containerRef.current;
    if (!container) return;
    const target = document.elementFromPoint(clientX, clientY);
    if (!target || !container.contains(target)) { setLibraryDragPreview(null); return; }
    const bounds = canvasGeometryRef.current.bounds;
    const type = payload?.previewNode?.type || payload?.prefabNode?.type || payload?.nodeType || (payload?.type === 'graph-call' ? 'function_call' : payload?.type === 'embed-asset' ? 'build_embed' : payload?.type === 'modal-asset' ? 'build_modal' : payload?.type === 'components-v2-asset' ? 'build_components' : null);
    const definition = definitionsByType.get(type);
    if (!definition) { setLibraryDragPreview(null); return; }
    const targetGraph = payload.type === 'graph-call' ? callableGraphs.find((graph) => graph.id === payload.graphId) : null;
    const sourceNode = payload.previewNode || payload.prefabNode || (targetGraph ? { type, label: `Call ${targetGraph.name || 'Graph'}`, data: { graphId: targetGraph.id } } : payload.type === 'embed-asset' ? { type, label: payload.name || 'Embed', data: { blocks: payload.blocks || [], embedName: payload.name || 'Untitled embed' } } : payload.type === 'modal-asset' ? { type, label: payload.name || 'Modal', data: { modal: payload.modal || {} } } : payload.type === 'components-v2-asset' ? { type, label: payload.name || 'Components V2', data: { componentsV2: payload.componentsV2Layout || [] } } : null);
    const node = sourceNode
      ? { ...sourceNode, id: '__arc_drag_preview__', type, x: 0, y: 0, data: sourceNode.data || {} }
      : { id: '__arc_drag_preview__', type, x: 0, y: 0, data: {} };
    const displayScale = getCanvasDisplayScale(container);
    const x = ((clientX - bounds.left) / displayScale - pan.x) / zoom;
    const y = ((clientY - bounds.top) / displayScale - pan.y) / zoom;
    const preview = { node, definition: getNodeDefinition(node), x, y };
    setLibraryDragPreview(preview);
    onCollaborationAction?.({ kind: 'library-drag', cursor: { x: preview.x, y: preview.y }, nodeType: type, label: node.label || preview.definition?.label || type });
  }, [definitionsByType, callableGraphs, getNodeDefinition, onCollaborationAction, pan, zoom]);

  const updateLibraryDragPreview = (event) => {
    const activePayload = window.__arcNodeDragPayload || window.__arcGraphDragPayload || window.__arcEmbedDragPayload || window.__arcComponentsV2DragPayload || window.__arcModalDragPayload;
    const raw = readTransferData(event.dataTransfer, 'application/x-arc-node');
    const graphRaw = readTransferData(event.dataTransfer, 'application/x-arc-graph-call');
    const embedRaw = readTransferData(event.dataTransfer, 'application/x-arc-embed-asset');
    const modalRaw = readTransferData(event.dataTransfer, 'application/x-arc-modal-asset');
    const componentsV2Raw = readTransferData(event.dataTransfer, 'application/x-arc-components-v2-asset');
    const fallback = parseLibraryTransferText(readTransferData(event.dataTransfer, 'text/plain'));
    let payload = activePayload;
    if (!payload && raw) { try { payload = JSON.parse(raw); } catch {} }
    if (!payload && graphRaw) { try { payload = { type: 'graph-call', ...JSON.parse(graphRaw) }; } catch {} }
    if (!payload && embedRaw) { try { payload = JSON.parse(embedRaw); } catch {} }
    if (!payload && modalRaw) { try { payload = JSON.parse(modalRaw); } catch {} }
    if (!payload && componentsV2Raw) { try { payload = JSON.parse(componentsV2Raw); } catch {} }
    if (!payload && fallback) payload = window.__arcLibraryDragPayloads?.[fallback.token]?.payload;
    if (!payload || (!payload.previewNode?.type && !payload.nodeType && !payload.prefabNode?.type && payload.type !== 'graph-call' && payload.type !== 'embed-asset' && payload.type !== 'modal-asset' && payload.type !== 'components-v2-asset')) {
      setLibraryDragPreview(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    showLibraryDragPreview(payload, event.clientX, event.clientY);
  };

  const applyComponentsV2AssetToTarget = useCallback((payload, targetElement) => {
    const targetId = targetElement?.closest?.('[data-node-card-id]')?.getAttribute('data-node-card-id');
    const target = nodes.find((node) => node.id === targetId);
    if (!target) return false;
    const allowedMessageTypes = new Set(['action_send_message', 'action_reply_interaction', 'action_edit_message', 'action_edit_interaction_reply']);
    const layout = Array.isArray(payload?.componentsV2Layout) ? payload.componentsV2Layout : [];
    let reason = '';
    if (!layout.length) reason = 'This Components V2 asset is empty.';
    else if (target.type === 'build_components') {
      if ((target.data?.componentsV2 || []).length) reason = 'This Component Builder already has content.';
    } else if (allowedMessageTypes.has(target.type)) {
      const incoming = connections.filter((connection) => connection.targetNodeId === target.id);
      const isWired = (pinId) => incoming.some((connection) => connection.targetPinId === pinId);
      const hasEmbedContent = Array.isArray(target.data?.blocks) && target.data.blocks.length > 0;
      const hasLegacyComponents = Array.isArray(target.data?.components) && target.data.components.some((row) => row.components?.length);
      const hasV2Content = Array.isArray(target.data?.componentsV2Layout) && target.data.componentsV2Layout.length > 0;
      if (isWired('content') || String(target.data?.content || '').trim()) reason = 'Message content must be empty and unconnected.';
      else if (isWired('embed') || hasEmbedContent) reason = 'The embed must be empty and unconnected.';
      else if (isWired('components') || hasLegacyComponents || hasV2Content) reason = 'Components must be empty and unconnected.';
    } else reason = 'Drop this asset onto a Component Builder or a message action node.';

    if (reason) {
      shakeNode(target.id);
      return true;
    }
    const nextNodes = nodes.map((node) => {
      if (node.id !== target.id) return node;
      const attachmentsByName = new Map((node.data?.attachments || []).map((attachment) => [String(attachment.filename || '').toLowerCase(), attachment]));
      for (const attachment of payload.attachments || []) attachmentsByName.set(String(attachment.filename || '').toLowerCase(), attachment);
      return node.type === 'build_components'
        ? { ...node, data: { ...node.data, componentsV2: structuredCloneSafe(layout), attachments: [...attachmentsByName.values()] } }
        : { ...node, data: { ...node.data, componentsV2Enabled: true, componentsV2Layout: structuredCloneSafe(layout), attachments: [...attachmentsByName.values()] } };
    });
    onNodesChange?.(nextNodes);
    return true;
  }, [connections, nodes, onNodesChange, shakeNode]);

  const dropLibraryPayload = useCallback((payload, clientX, clientY, targetElement) => {
    const container = containerRef.current;
    if (!container || !targetElement || !container.contains(targetElement)) return;
    const bounds = canvasGeometryRef.current.bounds;
    const displayScale = getCanvasDisplayScale(container);
    const position = { x: Math.round(((clientX - bounds.left) / displayScale - pan.x) / zoom), y: Math.round(((clientY - bounds.top) / displayScale - pan.y) / zoom) };
    if (payload?.type === 'components-v2-asset') applyComponentsV2AssetToTarget(payload, targetElement);
    else if (payload?.type === 'embed-asset') {
      const targetId = targetElement.closest?.('[data-node-card-id]')?.getAttribute('data-node-card-id');
      const target = nodes.find((node) => node.id === targetId && node.type === 'build_embed');
      if (target) onNodesChange?.(nodes.map((node) => node.id === target.id ? { ...node, data: { ...node.data, blocks: structuredCloneSafe(payload.blocks || []), embedName: payload.name || 'Untitled embed' } } : node));
      else onNodeDrop?.(payload, position);
    } else if (payload?.type === 'modal-asset') {
      const targetId = targetElement.closest?.('[data-node-card-id]')?.getAttribute('data-node-card-id');
      const target = nodes.find((node) => node.id === targetId && node.type === 'build_modal');
      if (target) onNodesChange?.(nodes.map((node) => node.id === target.id ? { ...node, data: { ...node.data, modal: structuredCloneSafe(payload.modal || {}) } } : node));
      else onNodeDrop?.(payload, position);
    } else onNodeDrop?.(payload, position);
  }, [applyComponentsV2AssetToTarget, nodes, onNodesChange, onNodeDrop, pan, zoom]);

  useEffect(() => {
    if (!desktopMode || !isActive) return undefined;
    const onPointerMove = (event) => showLibraryDragPreview(event.detail?.payload, event.detail?.clientX, event.detail?.clientY);
    const onPointerDrop = (event) => {
      const { payload, clientX, clientY } = event.detail || {};
      const target = document.elementFromPoint(clientX, clientY);
      dropLibraryPayload(payload, clientX, clientY, target);
      setLibraryDragPreview(null);
    };
    window.addEventListener('arc-library-pointermove', onPointerMove);
    window.addEventListener('arc-library-pointerdrop', onPointerDrop);
    return () => {
      window.removeEventListener('arc-library-pointermove', onPointerMove);
      window.removeEventListener('arc-library-pointerdrop', onPointerDrop);
    };
  }, [desktopMode, dropLibraryPayload, showLibraryDragPreview]);

  const previousRemoteNodePositionsRef = useRef(new Map());
  const remoteNodePositionCacheRef = useRef({ graphId: '', positions: new Map() });
  const remoteNodePositionById = useMemo(() => {
    const previous = previousRemoteNodePositionsRef.current;
    const cache = remoteNodePositionCacheRef.current.graphId === graphId ? remoteNodePositionCacheRef.current.positions : new Map();
    remoteNodePositionCacheRef.current = { graphId, positions: cache };
    const positions = new Map();
    for (const peer of remoteActions) if (Array.isArray(peer.action?.nodePositions)) {
      for (const position of peer.action.nodePositions) if (position && typeof position.id === 'string') positions.set(position.id, position);
    }
    const cachedAt = Date.now();
    for (const [id, position] of positions) cache.set(id, { ...position, cachedAt });
    const localPositions = new Map(nodes.map((node) => [node.id, node]));
    for (const [id, entry] of cache) {
      const node = localPositions.get(id);
      const settled = node && Math.abs(node.x - entry.x) < 1 && Math.abs(node.y - entry.y) < 1;
      if (!node || settled || cachedAt - Number(entry.cachedAt) > 15_000) { cache.delete(id); continue; }
      if (!positions.has(id)) positions.set(id, { id, x: entry.x, y: entry.y });
    }
    const unchanged = previous.size === positions.size && [...positions].every(([id, position]) => {
      const oldPosition = previous.get(id);
      return oldPosition?.x === position.x && oldPosition?.y === position.y;
    });
    if (unchanged) return previous;
    previousRemoteNodePositionsRef.current = positions;
    return positions;
  }, [graphId, nodes, remoteActions]);

  const localNodePositionById = useMemo(() => {
    const hasPointerDrag = Boolean(draggingNode?.historyStarted || draggingNode?.deltaX || draggingNode?.deltaY);
    if (!hasPointerDrag && !keyboardNudgePreview) return null;
    const positions = new Map();
    if (hasPointerDrag) {
      const ids = new Set(draggingNode.nodeIds || [draggingNode.id]);
      const initialPositions = draggingNode.initialPositions || {};
      for (const node of nodes) {
        if (!ids.has(node.id)) continue;
        const initial = initialPositions[node.id] || node;
        positions.set(node.id, {
          x: Math.round(initial.x + (draggingNode.deltaX || 0)),
          y: Math.round(initial.y + (draggingNode.deltaY || 0))
        });
      }
    }
    if (keyboardNudgePreview) for (const [id, position] of keyboardNudgePreview) positions.set(id, position);
    return positions;
  }, [draggingNode, keyboardNudgePreview, nodes]);

  const abstractNodeScalesById = useMemo(() => getCanvasAbstractNodeScales(nodes, (nodeId) => (
    remoteNodePositionById.get(nodeId) || nodePositionById.get(nodeId)
  )), [nodes, nodePositionById, remoteNodePositionById]);

  const getSocketPosition = useCallback((nodeId, pinId, direction) => {
    const cachedPosition = socketPositionCacheRef.current.positions.get(`${nodeId}\u0000${pinId}\u0000${direction}`);
    const nodePosition = localNodePositionById?.get(nodeId) || remoteNodePositionById.get(nodeId) || nodePositionById.get(nodeId);
    if (!nodePosition) return { x: 0, y: 0 };
    if (cachedPosition) {
      return { x: nodePosition.x + cachedPosition.x, y: nodePosition.y + cachedPosition.y };
    }
    const definition = nodeDefinitionsById.get(nodeId);
    const pins = direction === 'output' ? definition?.outputs || [] : definition?.inputs || [];
    const index = Math.max(0, pins.findIndex((pin) => pin.id === pinId));
    return {
      x: nodePosition.x + (direction === 'output' ? NODE_WIDTH : 0),
      y: nodePosition.y + 72 + index * 23
    };
  }, [nodeCardIdsToken, nodeDefinitionInputsToken, socketLayoutRevision, nodeBoundsRevision, nodePositionById, nodeDefinitionsById, remoteNodePositionById, localNodePositionById]);

  const pinFromRow = useCallback((row) => row ? ({
    nodeId: row.dataset.nodeId,
    pinId: row.dataset.pinId,
    direction: row.dataset.direction,
    pinType: row.dataset.pinType
  }) : null, []);

  const isCompatiblePin = useCallback((start, candidate) => {
    if (!candidate || !start || candidate.nodeId === start.nodeId || candidate.direction === start.direction) return false;
    const output = start.direction === 'output' ? start : candidate;
    const input = start.direction === 'input' ? start : candidate;
    if (output.pinType === 'exec' || input.pinType === 'exec') return output.pinType === 'exec' && input.pinType === 'exec';
    if (output.pinType === 'arg') {
      return ['string', 'number', 'object', 'array', 'arg', 'any'].includes(input.pinType);
    }
    return output.pinType === input.pinType || output.pinType === 'any' || input.pinType === 'any' || input.pinType === 'arg' || isConvertiblePinPair(output.pinType, input.pinType);
  }, []);

  const findClosestPin = useCallback((clientX, clientY, start, maxDistance = 42) => {
    const rows = containerRef.current?.querySelectorAll('.node-pin-row') || [];
    let closest = null;
    let closestDistance = maxDistance;
    rows.forEach((row) => {
      const pin = pinFromRow(row);
      if (!isCompatiblePin(start, pin)) return;
      const socket = row.querySelector('.pin-socket');
      const bounds = socket?.getBoundingClientRect();
      if (!bounds) return;
      const x = bounds.left + bounds.width / 2;
      const y = bounds.top + bounds.height / 2;
      const distance = Math.hypot(clientX - x, clientY - y);
      if (distance <= closestDistance) {
        closestDistance = distance;
        closest = { ...pin, screenPosition: { x, y }, distance };
      }
    });
    return closest;
  }, [isCompatiblePin, pinFromRow]);

  function deleteNode(nodeId) {
    if (isAbstractSemanticZoom || isNodeBeingMovedByOther(nodeId)) return;
    const activeWire = connectingWireRef.current;
    if (activeWire?.nodeId === nodeId || activeWire?.originalConnection?.sourceNodeId === nodeId || activeWire?.originalConnection?.targetNodeId === nodeId) {
      cancelConnectingWire({ restoreOriginal: false });
    }
    if (pendingPinDragRef.current?.nodeId === nodeId) {
      pendingPinDragRef.current = null;
      setPendingPinDragNodeId(null);
    }
    pinDoubleClickRef.current = null;
    onHistoryGroupStart?.();
    onNodesChange?.(nodes.filter((node) => node.id !== nodeId));
    onConnectionsChange?.(connections.filter((connection) => connection.sourceNodeId !== nodeId && connection.targetNodeId !== nodeId));
    onHistoryGroupEnd?.();
    setSelectedNodeId((selected) => selected === nodeId ? null : selected);
    setSelectedNodeIds((selected) => selected.filter((id) => id !== nodeId));
  }

  function deleteSelectedItems(nodeIds = selectedNodeIds, noteIds = selectedNoteIds, confirmed = false, arrowIds = selectedArrowIds) {
    const uniqueNodeIds = isAbstractSemanticZoom ? [] : [...new Set(nodeIds)].filter((id) => !isNodeBeingMovedByOther(id));
    const selectedNodeIdSet = new Set(uniqueNodeIds);
    const connectedWireCount = connections.filter((connection) => selectedNodeIdSet.has(connection.sourceNodeId) || selectedNodeIdSet.has(connection.targetNodeId)).length;
    const removableNoteIds = [...new Set(noteIds)].filter((id) => {
      const note = notes.find((item) => item.id === id);
      return note && !isNoteBeingEditedByOther(id) && (!note.locked || mayEditNote(note));
    });
    const removableArrowIds = [...new Set(arrowIds)].filter((id) => {
      const arrow = canvasArrows.find((item) => item.id === id);
      return arrow && (!arrow.locked || mayManageArrow(arrow));
    });
    if (uniqueNodeIds.length > 10 && connectedWireCount > 10 && !confirmed) {
      setDeleteConfirmationIds(uniqueNodeIds);
      setDeleteConfirmationNoteIds(removableNoteIds);
      setDeleteConfirmationArrowIds(removableArrowIds);
      return;
    }
    if (!uniqueNodeIds.length && !removableNoteIds.length && !removableArrowIds.length) return;
    const removedNodeIds = new Set(uniqueNodeIds);
    const activeWire = connectingWireRef.current;
    if (activeWire && [activeWire.nodeId, activeWire.originalConnection?.sourceNodeId, activeWire.originalConnection?.targetNodeId].some((id) => removedNodeIds.has(id))) {
      cancelConnectingWire({ restoreOriginal: false });
    }
    if (pendingPinDragRef.current && removedNodeIds.has(pendingPinDragRef.current.nodeId)) {
      pendingPinDragRef.current = null;
      setPendingPinDragNodeId(null);
    }
    pinDoubleClickRef.current = null;
    if (uniqueNodeIds.length || removableNoteIds.length || removableArrowIds.some((id) => canvasArrows.find((arrow) => arrow.id === id)?.locked)) onHistoryGroupStart?.();
    if (uniqueNodeIds.length) {
      const ids = new Set(uniqueNodeIds);
      onNodesChange?.(nodes.filter((node) => !ids.has(node.id)));
      onConnectionsChange?.(connections.filter((connection) => !ids.has(connection.sourceNodeId) && !ids.has(connection.targetNodeId)));
    }
    if (removableNoteIds.length) {
      const ids = new Set(removableNoteIds);
      onNotesChange?.(notes.filter((note) => !ids.has(note.id)));
    }
    const removedLockedArrowIds = new Set(removableArrowIds.filter((id) => canvasArrows.find((arrow) => arrow.id === id)?.locked));
    if (removedLockedArrowIds.size) onArrowsChange?.(arrows.filter((arrow) => !removedLockedArrowIds.has(arrow.id)));
    for (const id of removableArrowIds.filter((arrowId) => !canvasArrows.find((arrow) => arrow.id === arrowId)?.locked)) {
      if (!onCanvasArrowAction || onCanvasArrowAction('delete', { id }) === false) removeTransientArrowLocally(id);
    }
    if (uniqueNodeIds.length || removableNoteIds.length || removedLockedArrowIds.size) onHistoryGroupEnd?.();
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
    setSelectedNoteIds([]);
    setSelectedArrowIds([]);
    setDeleteConfirmationIds(null);
    setDeleteConfirmationNoteIds([]);
    setDeleteConfirmationArrowIds([]);
    onCollaborationAction?.({ kind: 'selection', selectedNodeIds: [], selectedNoteIds: [], selectedArrowIds: [] }, true);
  }

  function disconnectSelectedNodeWires() {
    if (isAbstractSemanticZoom) return;
    const selectedIds = new Set(selectedNodeIds);
    const nextConnections = connections.filter((connection) => !selectedIds.has(connection.sourceNodeId) && !selectedIds.has(connection.targetNodeId));
    if (nextConnections.length === connections.length) return;
    onHistoryGroupStart?.();
    onConnectionsChange?.(nextConnections);
    onHistoryGroupEnd?.();
  }

  const selectNodes = (ids, primaryId = ids[ids.length - 1] || null, { preserveNotes = false, preserveArrows = false } = {}) => {
    const validIds = [...new Set(ids)].filter((id) => !isNodeBeingMovedByOther(id));
    setSelectedNodeIds(validIds);
    setSelectedNodeId(primaryId && validIds.includes(primaryId) ? primaryId : validIds[validIds.length - 1] || null);
    if (!preserveNotes) setSelectedNoteIds([]);
    if (!preserveArrows) setSelectedArrowIds([]);
    onCollaborationAction?.({ kind: 'selection', selectedNodeIds: validIds, selectedNoteIds: preserveNotes ? selectedNoteIds : [], selectedArrowIds: preserveArrows ? selectedArrowIds : [] });
  };

  const selectNotes = (noteIds, { additive = false } = {}) => {
    const validIds = [...new Set(noteIds)].filter((id) => notes.some((note) => note.id === id));
    const nextIds = additive ? [...new Set([...selectedNoteIds.filter((id) => notes.some((note) => note.id === id)), ...validIds])] : validIds;
    setSelectedNoteIds(nextIds);
    if (!additive) {
      setSelectedNodeIds([]);
      setSelectedNodeId(null);
      setSelectedArrowIds([]);
    }
    onCollaborationAction?.({ kind: 'selection', selectedNodeIds: additive ? selectedNodeIds : [], selectedNoteIds: nextIds, selectedArrowIds: additive ? selectedArrowIds : [] });
  };

  const selectCanvasArrow = (event, arrow) => {
    if (event.button !== 0) return;
    const additive = event.metaKey || event.ctrlKey;
    const nextIds = additive
      ? selectedArrowIds.includes(arrow.id) ? selectedArrowIds.filter((id) => id !== arrow.id) : [...selectedArrowIds, arrow.id]
      : [arrow.id];
    setSelectedArrowIds(nextIds);
    if (!additive) {
      setSelectedNodeIds([]);
      setSelectedNodeId(null);
      setSelectedNoteIds([]);
    }
    onCollaborationAction?.({ kind: 'selection', selectedNodeIds: additive ? selectedNodeIds : [], selectedNoteIds: additive ? selectedNoteIds : [], selectedArrowIds: nextIds });
  };

  const removeTransientArrowLocally = (id) => {
    const arrow = canvasArrows.find((item) => item.id === id);
    if (!arrow) return;
    const now = Date.now();
    setLocalTransientArrows((previous) => [...previous.filter((item) => item.id !== id), { ...arrow, removing: true, expiresAt: Math.max(arrow.expiresAt || 0, now + 220) }]);
    window.setTimeout(() => {
      setLocalTransientArrows((previous) => previous.map((item) => item.id === id ? { ...item, removing: false, hidden: true } : item));
    }, 190);
  };

  const beginArrowDrag = (event, arrow) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const additive = event.metaKey || event.ctrlKey;
    if (additive) {
      selectCanvasArrow(event, arrow);
      return;
    }
    const selectedIds = selectedArrowIds.includes(arrow.id) ? selectedArrowIds : [arrow.id];
    if (!selectedArrowIds.includes(arrow.id)) {
      setSelectedArrowIds(selectedIds);
      setSelectedNodeIds([]);
      setSelectedNodeId(null);
      setSelectedNoteIds([]);
      onCollaborationAction?.({ kind: 'selection', selectedNodeIds: [], selectedNoteIds: [], selectedArrowIds: selectedIds });
    }
    if (canvasLocked || (arrow.locked && (isLocked || !canWriteGraphs || !mayManageArrow(arrow)))) return;
    const moving = canvasArrows.filter((item) => selectedIds.includes(item.id) && mayManageArrow(item));
    setDraggingArrows({
      ids: moving.map((item) => item.id),
      initial: Object.fromEntries(moving.map((item) => [item.id, { start: item.start, end: item.end }])),
      startX: event.clientX,
      startY: event.clientY,
      startPan: viewportRef.current.pan,
      deltaX: 0,
      deltaY: 0
    });
    if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
  };

  const toggleArrowLock = (arrow) => {
    if (canvasLocked || isLocked || !canWriteGraphs || !mayManageArrow(arrow)) return;
    if (!arrow.locked) {
      if (arrows.filter((item) => item?.locked).length >= 300) return;
      if (!onCanvasArrowAction || onCanvasArrowAction('lock', { id: arrow.id }) === false) {
        if (arrow.createdById !== currentUser?.id) return;
        onArrowsChange?.([...arrows, { ...arrow, locked: true, expiresAt: null }]);
        setLocalTransientArrows((previous) => previous.filter((item) => item.id !== arrow.id));
      }
      return;
    }
    if (!onCanvasArrowAction || onCanvasArrowAction('unlock', { id: arrow.id }) === false) {
      const now = Date.now();
      onArrowsChange?.(arrows.filter((item) => item.id !== arrow.id));
      setLocalTransientArrows((previous) => [...previous, { ...arrow, locked: false, createdAt: now, expiresAt: now + 12_000 }]);
    }
  };

  const handleNoteSelectionPointerDown = (event, noteId) => {
    if (event.button !== 0) return false;
    const additive = event.metaKey || event.ctrlKey;
    const nextIds = additive
      ? selectedNoteIds.includes(noteId) ? selectedNoteIds.filter((id) => id !== noteId) : [...selectedNoteIds, noteId]
      : [noteId];
    setSelectedNoteIds(nextIds);
    if (!additive) {
      setSelectedNodeIds([]);
      setSelectedNodeId(null);
      setSelectedArrowIds([]);
    }
    onCollaborationAction?.({ kind: 'selection', selectedNodeIds: additive ? selectedNodeIds : [], selectedNoteIds: nextIds, selectedArrowIds: additive ? selectedArrowIds : [] });
    return additive;
  };

  const isCanvasBackgroundTarget = (target) => target instanceof Element
    && Boolean(containerRef.current?.contains(target))
    && !target.closest('[data-node-card-id], [data-note-id], [data-wire-id], button, input, textarea, select, .canvas-tools, .canvas-breadcrumbs, .canvas-chat-bubble');

  const selectTagGroupNodes = (groupId) => {
    const group = tagGroups.find((item) => item.id === groupId);
    if (!group) return;
    const nodeIds = (group.nodeIds || []).filter((id) => nodes.some((node) => node.id === id));
    if (nodeIds.length) selectNodes(nodeIds);
  };

  function copyNodes(nodeIds) {
    const ids = new Set(nodeIds);
    const selected = nodes.filter((node) => ids.has(node.id));
    if (!selected.length) return;
    const selectedIds = new Set(selected.map((node) => node.id));
    clipboardRef.current = {
      nodes: structuredCloneSafe(selected),
      connections: structuredCloneSafe(connections.filter((wire) => selectedIds.has(wire.sourceNodeId) && selectedIds.has(wire.targetNodeId)))
    };
  }

  function pasteNodes(source = clipboardRef.current, requestedWorldOrigin = null) {
    if (isAbstractSemanticZoom || !source) return;
    const fragment = Array.isArray(source.nodes) ? source : { nodes: [source], connections: [] };
    const bounds = canvasGeometryRef.current.bounds;
    const pointer = pointerPositionRef.current;
    let pasteOrigin = requestedWorldOrigin;
    if (!pasteOrigin && bounds && pointer && pointer.x >= bounds.left && pointer.x <= bounds.right && pointer.y >= bounds.top && pointer.y <= bounds.bottom) {
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const currentViewport = viewportRef.current;
      pasteOrigin = { x: ((pointer.x - bounds.left) / displayScale - currentViewport.pan.x) / currentViewport.zoom, y: ((pointer.y - bounds.top) / displayScale - currentViewport.pan.y) / currentViewport.zoom };
      const last = lastPastePositionRef.current;
      pasteCascadeRef.current = last && Math.hypot(pointer.x - last.x, pointer.y - last.y) < 4 ? pasteCascadeRef.current + 1 : 0;
      lastPastePositionRef.current = { ...pointer };
      pasteOrigin.x += pasteCascadeRef.current * 24;
      pasteOrigin.y += pasteCascadeRef.current * 24;
    }
    const minX = Math.min(...fragment.nodes.map((node) => Number(node.x) || 0));
    const minY = Math.min(...fragment.nodes.map((node) => Number(node.y) || 0));
    const idMap = new Map(fragment.nodes.map((node) => [node.id, `node_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`]));
    const pastedNodes = fragment.nodes.map((node) => ({
      ...structuredCloneSafe(node),
      id: idMap.get(node.id),
      x: Math.round(pasteOrigin ? pasteOrigin.x + ((Number(node.x) || 0) - minX) : (node.x || 0) + 40),
      y: Math.round(pasteOrigin ? pasteOrigin.y + ((Number(node.y) || 0) - minY) : (node.y || 0) + 40)
    }));
    const pastedConnections = (fragment.connections || []).filter((wire) => idMap.has(wire.sourceNodeId) && idMap.has(wire.targetNodeId)).map((wire) => ({
      ...structuredCloneSafe(wire), id: `wire_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      sourceNodeId: idMap.get(wire.sourceNodeId), targetNodeId: idMap.get(wire.targetNodeId)
    }));
    onNodesChange?.([...nodes, ...pastedNodes]);
    onConnectionsChange?.([...connections, ...pastedConnections]);
    selectNodes(pastedNodes.map((node) => node.id), pastedNodes[pastedNodes.length - 1]?.id);
    return pastedNodes;
  }

  function startDragClone(drag) {
    if (isAbstractSemanticZoom) return false;
    const ids = new Set(drag.nodeIds || [drag.id]);
    const selected = nodes.filter((node) => ids.has(node.id));
    if (!selected.length) return false;
    const singleton = selected.find((node) => ['function_input', 'function_return'].includes(node.type));
    if (singleton) {
      shakeNode(singleton.id);
      arcEvents.emit('toast:notify', { title: 'Function node cannot be cloned', message: `${getNodeDefinition(singleton)?.label || singleton.type} is limited to one per function graph.`, type: 'warning' });
      const nextDrag = { ...drag, altKey: false, cloneRequested: false };
      draggingNodeRef.current = nextDrag;
      setDraggingNode(nextDrag);
      return false;
    }
    const lockRequest = drag.lockRequest;
    if (lockRequest && !lockRequest.granted) {
      lockRequest.cancelled = true;
      if (pendingNodeMoveDragRef.current === lockRequest) {
        pendingNodeMoveDragRef.current = null;
        setNodeMovePending(false);
      }
    } else if (lockRequest?.granted) {
      onReleaseNodeMoveLock?.(nodeMoveLockIds(drag), graphId, projectId);
    }
    const stamp = Date.now();
    const idMap = new Map(selected.map((node) => [node.id, `node_${stamp}_${Math.random().toString(36).slice(2, 8)}`]));
    const clones = selected.map((node) => ({ ...structuredCloneSafe(node), id: idMap.get(node.id) }));
    const cloneConnections = connections.filter((wire) => idMap.has(wire.sourceNodeId) && idMap.has(wire.targetNodeId)).map((wire) => ({
      ...structuredCloneSafe(wire),
      id: `wire_${stamp}_${Math.random().toString(36).slice(2, 8)}`,
      sourceNodeId: idMap.get(wire.sourceNodeId),
      targetNodeId: idMap.get(wire.targetNodeId)
    }));
    onNodesChange?.([...nodes, ...clones]);
    if (cloneConnections.length) onConnectionsChange?.([...connections, ...cloneConnections]);
    const cloneIds = clones.map((node) => node.id);
    selectNodes(cloneIds, cloneIds[cloneIds.length - 1]);
    const clonedDrag = {
      ...drag,
      id: cloneIds[0],
      nodeIds: cloneIds,
      initialPositions: Object.fromEntries(clones.map((node) => [node.id, { x: node.x, y: node.y }])),
      initialX: clones[0].x,
      initialY: clones[0].y,
      deltaX: 0,
      deltaY: 0,
      altKey: false,
      cloneRequested: false,
      lockNodeIds: cloneIds,
      lockRequest: null,
      lockGranted: false,
      cloneOnly: false,
      cloned: true
    };
    draggingNodeRef.current = clonedDrag;
    setDraggingNode(clonedDrag);
    onCollaborationAction?.({ kind: 'node-drag', cursor: collaborationCursorRef.current, nodeIds: cloneIds }, true);
    return true;
  }

  function duplicateNode(nodeId) {
    if (isAbstractSemanticZoom || isNodeBeingMovedByOther(nodeId)) return;
    const source = nodes.find((node) => node.id === nodeId);
    if (!source) return;
    copyNodes([nodeId]);
    pasteNodes();
  }

  function shakeNode(nodeId) {
    if (!nodeId) return;
    window.clearTimeout(shakeTimerRef.current);
    setShakingNodeId(null);
    requestAnimationFrame(() => setShakingNodeId(nodeId));
    shakeTimerRef.current = window.setTimeout(() => setShakingNodeId(null), 240);
  }

  const updateNodeData = (nodeId, data, label) => {
    if (isNodeBeingMovedByOther(nodeId)) return;
    onCollaborationAction?.({ kind: 'node-edit', nodeId });
    const previousNode = nodes.find((node) => node.id === nodeId);
    const migratingFunctionInput = previousNode?.type === 'function_input' && !Array.isArray(previousNode.data?.arguments) && Array.isArray(data?.arguments);
    const nextNodes = nodes.map((node) => node.id === nodeId ? { ...node, data: { ...node.data, ...data }, ...(label !== undefined ? { label } : {}) } : node);
    const previousNodesById = nodeById;
    const nextNodesById = new Map(nextNodes.map((node) => [node.id, node]));
    const pinSignature = (node) => {
      const definition = node && getNodeDefinition(node);
      return JSON.stringify([
        (definition?.inputs || []).map((pin) => [pin.id, pin.type, pin.colorType || null]),
        (definition?.outputs || []).map((pin) => [pin.id, pin.type, pin.colorType || null])
      ]);
    };
    const changedPinNodeIds = new Set();
    for (const nextNode of nextNodes) {
      const previous = previousNodesById.get(nextNode.id);
      if (!previous || pinSignature(previous) !== pinSignature(nextNode)) changedPinNodeIds.add(nextNode.id);
    }
    const nextConnectionsSource = migratingFunctionInput && data.arguments[0]
      ? connections.map((connection) => connection.sourceNodeId === nodeId && connection.sourcePinId === 'value'
        ? { ...connection, sourcePinId: `arg_${data.arguments[0].paramId}` }
        : connection)
      : connections;
    const nextConnections = nextConnectionsSource.filter((connection) => {
      if (!changedPinNodeIds.has(connection.sourceNodeId) && !changedPinNodeIds.has(connection.targetNodeId)) return true;
      const sourceNode = nextNodesById.get(connection.sourceNodeId);
      const targetNode = nextNodesById.get(connection.targetNodeId);
      if (!sourceNode || !targetNode) return false;
      const sourcePin = getNodeDefinition(sourceNode)?.outputs?.find((pin) => pin.id === connection.sourcePinId);
      const targetPin = getNodeDefinition(targetNode)?.inputs?.find((pin) => pin.id === connection.targetPinId);
      return sourcePin && targetPin && (sourcePin.type === targetPin.type || sourcePin.type === 'arg' || targetPin.type === 'arg' || sourcePin.type === 'any' || targetPin.type === 'any' || isConvertiblePinPair(sourcePin.type, targetPin.type));
    });
    onNodesChange?.(nextNodes);
    if (nextConnections.length !== connections.length || nextConnections.some((connection, index) => connection !== connections[index])) onConnectionsChange?.(nextConnections);
  };

  const startPan = (event) => {
    if (event.target instanceof Element && event.target.closest('.canvas-chat-bubble')) return;
    const contextMenuDismissed = event.nativeEvent === contextMenuDismissedEventRef.current;
    if (contextMenuDismissed) contextMenuDismissedEventRef.current = null;
    if ((!contextMenuDismissed && (contextMenu || document.querySelector('.canvas-context-menu'))) || document.querySelector('.arc-dropdown.is-open')) return;
    const isCanvasTarget = isCanvasBackgroundTarget(event.target);
    const textPopupOpen = textInputPopupOpen();
    if (textPopupOpen && event.pointerType === 'touch' && isCanvasTarget) return;
    if (selectionStartRef.current && event.pointerType === 'touch') {
      event.preventDefault();
      return;
    }
    if (event.pointerType === 'touch' && isCanvasTarget && !textPopupOpen) {
      touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointersRef.current.size >= 2) {
        const pointers = [...touchPointersRef.current.values()].slice(-2);
        const midpoint = { x: (pointers[0].x + pointers[1].x) / 2, y: (pointers[0].y + pointers[1].y) / 2 };
        const distance = Math.max(1, Math.hypot(pointers[0].x - pointers[1].x, pointers[0].y - pointers[1].y));
        const bounds = canvasGeometryRef.current.bounds;
        const displayScale = getCanvasDisplayScale(containerRef.current);
        if (bounds) {
          const current = viewportRef.current;
          const localMidpoint = { x: (midpoint.x - bounds.left) / displayScale, y: (midpoint.y - bounds.top) / displayScale };
          touchPinchRef.current = {
            distance,
            zoom: current.zoom,
            worldPoint: { x: (localMidpoint.x - current.pan.x) / current.zoom, y: (localMidpoint.y - current.pan.y) / current.zoom }
          };
        }
        event.preventDefault();
        setIsPanning(false);
        const pending = pendingNodeMoveDragRef.current;
        if (pending) {
          pending.cancelled = true;
          pendingNodeMoveDragRef.current = null;
          setNodeMovePending(false);
        }
        if (draggingNode) onReleaseNodeMoveLock?.(nodeMoveLockIds(draggingNode), graphId, projectId);
        draggingNodeRef.current = null;
        setDraggingNode(null);
        setDraggingNote(null);
        selectionStartRef.current = null;
        setSelectionBox(null);
        for (const pointerId of touchPointersRef.current.keys()) containerRef.current?.setPointerCapture?.(pointerId);
        return;
      }
      if (touchPointersRef.current.size === 1) {
        event.preventDefault();
        setIsPanning(true);
        const displayScale = getCanvasDisplayScale(containerRef.current);
        panStartRef.current = { x: event.clientX / displayScale - pan.x, y: event.clientY / displayScale - pan.y };
        if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
        return;
      }
    }
    const rightPan = event.button === 2;
    const spacePan = event.button === 0 && spaceDownRef.current;
    if (rightPan && !isCanvasTarget) return;
    if (textPopupOpen && (rightPan || spacePan || event.button === 1)) return;
    if (settings.canvasRightClickPan && event.button === 0 && isCanvasTarget) return;
    if (rightPan || spacePan) {
      event.preventDefault();
      setIsPanning(true);
      rightPanOriginRef.current = rightPan ? { x: event.clientX, y: event.clientY } : null;
      rightPanMovedRef.current = false;
      const displayScale = getCanvasDisplayScale(containerRef.current);
      panStartRef.current = { x: event.clientX / displayScale - pan.x, y: event.clientY / displayScale - pan.y };
      if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
      return;
    }
    if (event.button === 1) {
      event.preventDefault();
      setIsPanning(true);
      const displayScale = getCanvasDisplayScale(containerRef.current);
      panStartRef.current = { x: event.clientX / displayScale - pan.x, y: event.clientY / displayScale - pan.y };
      if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
      return;
    }
    if (event.button !== 0 || !isCanvasTarget || event.altKey || altDownRef.current) return;
    if (event.button === 0 && isCanvasTarget) {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused !== document.body && focused !== document.documentElement) focused.blur();
    }
    event.preventDefault();
    if (isPanning) setPan(viewportRef.current.pan);
    setIsPanning(false);
    rightPanOriginRef.current = null;
    commitWheelZoomPreview();
    selectionStartRef.current = { x: event.clientX, y: event.clientY, additive: event.metaKey || event.ctrlKey };
    setSelectionBox({ x1: event.clientX, y1: event.clientY, x2: event.clientX, y2: event.clientY });
    if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
  };

  const activatePendingPinDrag = (event) => {
    const pending = pendingPinDragRef.current;
    if (!pending || (Number.isInteger(pending.pointerId) && pending.pointerId !== event.pointerId)
      || Math.hypot(event.clientX - pending.x, event.clientY - pending.y) < 4) return false;
    pendingPinDragRef.current = null;
    setPendingPinDragNodeId(null);
    pinDoubleClickRef.current = null;
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return false;
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const wire = {
      nodeId: pending.nodeId,
      pinId: pending.pinId,
      direction: pending.direction,
      pinType: pending.pinType,
      startPos: getSocketPosition(pending.nodeId, pending.pinId, pending.direction),
      currentPos: { x: ((event.clientX - bounds.left) / displayScale - pan.x) / zoom, y: ((event.clientY - bounds.top) / displayScale - pan.y) / zoom },
      snapTarget: null
    };
    connectingWireRef.current = wire;
    setConnectingWire(wire);
    onCollaborationAction?.({ kind: 'wire-drag', cursor: wire.currentPos, start: wire.startPos, pinType: wire.pinType, nodeId: wire.nodeId, pinId: wire.pinId, direction: wire.direction });
    return true;
  };

  const getMarqueeNodeHitIds = (screenRect, bounds, displayScale) => {
    const currentViewport = viewportRef.current;
    return nodes.filter((node) => {
      if (isNodeBeingMovedByOther(node.id)) return false;
      const position = localNodePositionById?.get(node.id) || remoteNodePositionById.get(node.id) || node;
      const fullNodeSize = nodeWorldSizeCacheRef.current.sizes.get(node.id) || {
        width: NODE_WIDTH,
        height: estimateNodeCardHeight(node, getNodeDefinition(node))
      };
      const nodeBounds = getCanvasMarqueeNodeBounds(position, fullNodeSize, currentViewport, bounds, displayScale);
      return nodeBounds && nodeBounds.right >= screenRect.left && nodeBounds.left <= screenRect.right
        && nodeBounds.bottom >= screenRect.top && nodeBounds.top <= screenRect.bottom;
    }).map((node) => node.id);
  };

  const movePointer = (event) => {
    pointerPositionRef.current = { x: event.clientX, y: event.clientY };
    if (typeof event.shiftKey === 'boolean' && event.shiftKey !== shiftDownRef.current) {
      shiftDownRef.current = event.shiftKey;
      setShiftHeld(event.shiftKey);
    }
    if (typeof event.altKey === 'boolean' && event.altKey !== altDownRef.current) {
      altDownRef.current = event.altKey;
      setAltHeld(event.altKey);
    }
    if (draggingNode?.released) return;
    if (!isAbstractSemanticZoom && wireCutDragRef.current?.active) {
      const drag = wireCutDragRef.current;
      const dx = event.clientX - drag.lastX;
      const dy = event.clientY - drag.lastY;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.min(25, Math.ceil(dist / 6)));
      for (let s = 1; s <= steps; s += 1) {
        const sx = drag.lastX + (dx * s) / steps;
        const sy = drag.lastY + (dy * s) / steps;
        const wire = findNearbyWire(sx, sy, 16);
        if (wire && !drag.cutIds.has(wire.id)) {
          drag.cutIds.add(wire.id);
          const wireGroup = [...(canvasWorldRef.current?.querySelectorAll('[data-wire-id]') || [])].find((el) => el.dataset.wireId === wire.id);
          const pathElement = wireGroup?.querySelector('.wire-hit-area') || wireGroup?.querySelector('.wire-visible');
          cutWire({ currentTarget: pathElement, clientX: sx, clientY: sy }, wire);
        }
      }
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      return;
    }
    updateHoveredWire(event);
    activatePendingPinDrag(event);
    const touchNodeGesture = touchNodeGestureRef.current;
    if (event.pointerType === 'touch' && touchNodeGesture?.pointerId === event.pointerId && touchNodeGesture.mode === 'pending' && !touchNodeGesture.started
      && Math.hypot(event.clientX - touchNodeGesture.x, event.clientY - touchNodeGesture.y) > 10) {
      window.clearTimeout(touchNodeGesture.timer);
      touchNodeGesture.mode = 'dragging';
      const node = nodes.find((item) => item.id === touchNodeGesture.nodeId);
      if (!node || isLocked) return;
      const downEvent = {
        button: 0,
        pointerId: event.pointerId,
        pointerType: 'touch',
        clientX: touchNodeGesture.x,
        clientY: touchNodeGesture.y,
        target: touchNodeGesture.target,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false
      };
      beginNodeDrag(downEvent, node);
      if (pendingNodeMoveDragRef.current) {
        const drag = draggingNodeRef.current;
        if (drag && !drag.historyStarted) onHistoryGroupStart?.();
        if (drag) {
          const displayScale = getCanvasDisplayScale(containerRef.current);
          const rawX = node.x + (event.clientX - touchNodeGesture.x) / displayScale / zoom;
          const rawY = node.y + (event.clientY - touchNodeGesture.y) / displayScale / zoom;
          const shouldSnap = shouldSnapCanvasPosition(snapToGrid, event.shiftKey || shiftDownRef.current);
          const nextX = shouldSnap ? snapCanvasPositionToGrid(rawX, viewportRef.current.zoom, GRID_SIZE) : rawX;
          const nextY = shouldSnap ? snapCanvasPositionToGrid(rawY, viewportRef.current.zoom, GRID_SIZE) : rawY;
          const nextDrag = { ...drag, historyStarted: true, deltaX: nextX - drag.initialX, deltaY: nextY - drag.initialY };
          draggingNodeRef.current = nextDrag;
          setDraggingNode(nextDrag);
        }
        return;
      }
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const deltaX = (event.clientX - touchNodeGesture.x) / displayScale / zoom;
      const deltaY = (event.clientY - touchNodeGesture.y) / displayScale / zoom;
      const shouldSnap = shouldSnapCanvasPosition(snapToGrid, event.shiftKey || shiftDownRef.current);
      const nextX = shouldSnap ? snapCanvasPositionToGrid(node.x + deltaX, viewportRef.current.zoom, GRID_SIZE) : node.x + deltaX;
      const nextY = shouldSnap ? snapCanvasPositionToGrid(node.y + deltaY, viewportRef.current.zoom, GRID_SIZE) : node.y + deltaY;
      setDraggingNode((current) => current ? { ...current, deltaX: nextX - current.initialX, deltaY: nextY - current.initialY } : current);
      return;
    }
    if (textInputPopupOpen() && touchPinchRef.current) {
      touchPinchRef.current = null;
      touchPointersRef.current.clear();
      return;
    }
    if (event.pointerType === 'touch' && touchPointersRef.current.has(event.pointerId)) {
      touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPinchRef.current && touchPointersRef.current.size >= 2) {
        const pointers = [...touchPointersRef.current.values()].slice(-2);
        const midpoint = { x: (pointers[0].x + pointers[1].x) / 2, y: (pointers[0].y + pointers[1].y) / 2 };
        const distance = Math.max(1, Math.hypot(pointers[0].x - pointers[1].x, pointers[0].y - pointers[1].y));
        const bounds = canvasGeometryRef.current.bounds;
        if (bounds) {
          event.preventDefault();
          const displayScale = getCanvasDisplayScale(containerRef.current);
          const localMidpoint = { x: (midpoint.x - bounds.left) / displayScale, y: (midpoint.y - bounds.top) / displayScale };
          const nextZoom = clamp(touchPinchRef.current.zoom * (distance / touchPinchRef.current.distance), 0.25, 2.5);
          setZoom(nextZoom);
          setPan({
            x: localMidpoint.x - touchPinchRef.current.worldPoint.x * nextZoom,
            y: localMidpoint.y - touchPinchRef.current.worldPoint.y * nextZoom
          });
        }
        return;
      }
    }
    if ((contextMenu || document.querySelector('.canvas-context-menu')) && isPanning) {
      setPan(viewportRef.current.pan);
      setIsPanning(false);
      rightPanOriginRef.current = null;
      return;
    }
    const bounds = canvasGeometryRef.current.bounds;
    if (bounds) {
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const currentViewport = viewportRef.current;
      const cursor = { x: ((event.clientX - bounds.left) / displayScale - currentViewport.pan.x) / currentViewport.zoom, y: ((event.clientY - bounds.top) / displayScale - currentViewport.pan.y) / currentViewport.zoom };
      collaborationCursorRef.current = cursor;
      if (drawingArrow) {
        const end = { x: Math.round(cursor.x), y: Math.round(cursor.y) };
        setDrawingArrow((current) => current ? { ...current, end } : current);
        onCollaborationAction?.({ kind: 'arrow-drag', cursor: end, start: drawingArrow.start });
      } else if (draggingArrows) {
        const deltaX = Math.round(((event.clientX - draggingArrows.startX) / displayScale - (currentViewport.pan.x - draggingArrows.startPan.x)) / currentViewport.zoom);
        const deltaY = Math.round(((event.clientY - draggingArrows.startY) / displayScale - (currentViewport.pan.y - draggingArrows.startPan.y)) / currentViewport.zoom);
        setDraggingArrows((current) => current ? { ...current, deltaX, deltaY } : current);
      } else if (connectingWire) onCollaborationAction?.({ kind: 'wire-drag', cursor, start: connectingWire.startPos, pinType: connectingWire.pinType, nodeId: connectingWire.nodeId, pinId: connectingWire.pinId, direction: connectingWire.direction, snapTarget: connectingWire.snapTarget ? { nodeId: connectingWire.snapTarget.nodeId, pinId: connectingWire.snapTarget.pinId } : null, selectedNodeIds });
      else if (draggingNode) {
        const currentPan = viewportRef.current.pan;
        const deltaX = ((event.clientX - draggingNode.startX) / displayScale - (currentPan.x - draggingNode.startPan.x)) / zoom;
        const deltaY = ((event.clientY - draggingNode.startY) / displayScale - (currentPan.y - draggingNode.startPan.y)) / zoom;
        let x = draggingNode.initialX + deltaX;
        let y = draggingNode.initialY + deltaY;
        const shouldSnap = shouldSnapCanvasPosition(snapToGrid, event.shiftKey || shiftDownRef.current);
        if (shouldSnap) {
          x = snapCanvasPositionToGrid(x, viewportRef.current.zoom, GRID_SIZE);
          y = snapCanvasPositionToGrid(y, viewportRef.current.zoom, GRID_SIZE);
        }
        const groupDeltaX = x - draggingNode.initialX;
        const groupDeltaY = y - draggingNode.initialY;
        const ids = draggingNode.nodeIds || [draggingNode.id];
        const initialPositions = draggingNode.initialPositions || { [draggingNode.id]: { x: draggingNode.initialX, y: draggingNode.initialY } };
        const cloneRequested = !draggingNode.cloned && !isLocked && Boolean(draggingNode.cloneRequested || draggingNode.altKey || altDownRef.current);
        const movementStarted = draggingNode.historyStarted || Math.hypot(deltaX * zoom, deltaY * zoom) >= NODE_DRAG_THRESHOLD;
        const nodePositions = collaborationMotionSupported && movementStarted && !cloneRequested ? ids.map((id) => {
          const initial = initialPositions[id] || nodes.find((node) => node.id === id) || { x: 0, y: 0 };
          return { id, x: Math.round(initial.x + groupDeltaX), y: Math.round(initial.y + groupDeltaY) };
        }) : undefined;
        if (movementStarted && !cloneRequested) onCollaborationAction?.({
          kind: 'node-drag',
          cursor,
          nodeIds: ids,
          nodePositions
        });
      }
      else if (draggingNote) {
        const deltaX = Math.round((event.clientX - draggingNote.startX) / displayScale / zoom);
        const deltaY = Math.round((event.clientY - draggingNote.startY) / displayScale / zoom);
        const ids = draggingNote.noteIds || [draggingNote.id];
        const movementStarted = draggingNote.historyStarted || Math.hypot(deltaX, deltaY) >= 2;
        const notePositions = collaborationMotionSupported && movementStarted ? ids.map((id) => {
          const initial = draggingNote.initialPositions[id] || notes.find((note) => note.id === id) || { x: 0, y: 0 };
          return { id, x: initial.x + deltaX, y: initial.y + deltaY };
        }) : undefined;
        onCollaborationAction?.({
          kind: 'note-drag',
          cursor,
          noteId: draggingNote.id,
          noteIds: ids,
          notePositions
        });
      }
      else if (selectionStartRef.current) {
        const start = selectionStartRef.current;
        const toWorld = (x, y) => ({ x: ((x - bounds.left) / displayScale - pan.x) / zoom, y: ((y - bounds.top) / displayScale - pan.y) / zoom });
        const startWorld = toWorld(start.x, start.y);
        const currentWorld = toWorld(event.clientX, event.clientY);
        const selectionRect = {
          left: Math.min(startWorld.x, currentWorld.x), top: Math.min(startWorld.y, currentWorld.y),
          right: Math.max(startWorld.x, currentWorld.x), bottom: Math.max(startWorld.y, currentWorld.y)
        };
        const screenRect = {
          left: Math.min(start.x, event.clientX), top: Math.min(start.y, event.clientY),
          right: Math.max(start.x, event.clientX), bottom: Math.max(start.y, event.clientY)
        };
        const hitIds = getMarqueeNodeHitIds(screenRect, bounds, displayScale);
        const hitNoteIds = [...(containerRef.current?.querySelectorAll('[data-note-id]') || [])].filter((card) => {
          const rect = card.getBoundingClientRect();
          return rect.right >= screenRect.left && rect.left <= screenRect.right && rect.bottom >= screenRect.top && rect.top <= screenRect.bottom;
        }).map((card) => card.dataset.noteId);
        const hitArrowIds = [...(containerRef.current?.querySelectorAll('[data-arrow-id]') || [])].filter((path) => {
          const rect = path.getBoundingClientRect();
          return rect.right >= screenRect.left && rect.left <= screenRect.right && rect.bottom >= screenRect.top && rect.top <= screenRect.bottom;
        }).map((path) => path.dataset.arrowId);
        const selected = start.additive ? [...new Set([...selectedNodeIds, ...hitIds])] : hitIds;
        const selectedNotes = start.additive ? [...new Set([...selectedNoteIds, ...hitNoteIds])] : hitNoteIds;
        const selectedArrows = start.additive ? [...new Set([...selectedArrowIds, ...hitArrowIds])] : hitArrowIds;
        onCollaborationAction?.({ kind: 'selection', cursor, mode: 'select', selectedNodeIds: selected, selectedNoteIds: selectedNotes, selectedArrowIds: selectedArrows, selectionRect });
      }
      else {
        const target = event.target instanceof Element ? event.target : null;
        const isTextField = Boolean(target?.closest('input, textarea, [contenteditable="true"], .cm-content'));
        const isWire = Boolean(target?.closest('.wire-group, .wire-visible, .wire-hit-area') || hoveredWireId);
        const revealColumnElement = target?.closest('[data-pin-column]');
        const revealNodeId = revealColumnElement?.closest('[data-node-card-id]')?.getAttribute('data-node-card-id');
        const revealColumn = revealColumnElement?.getAttribute('data-pin-column');
        const hoveredNodeId = target?.closest('[data-node-card-id]')?.getAttribute('data-node-card-id');
        const activeSocketReveal = socketRevealHoverRef.current;
        if (target?.closest('.node-pin-more') && revealNodeId && ['inputs', 'outputs'].includes(revealColumn)) {
          const nextReveal = activeSocketReveal?.nodeId === revealNodeId
            ? activeSocketReveal
            : { nodeId: revealNodeId, columns: new Set() };
          nextReveal.columns.add(revealColumn);
          socketRevealHoverRef.current = nextReveal;
        } else if (activeSocketReveal && activeSocketReveal.nodeId !== hoveredNodeId) {
          socketRevealHoverRef.current = null;
        }
        const socketReveals = socketRevealHoverRef.current
          ? [...socketRevealHoverRef.current.columns].map((column) => ({ nodeId: socketRevealHoverRef.current.nodeId, column }))
          : [];
        const mode = graphChatTypingRef.current ? 'chat-typing' : isTextField ? 'text' : isWire ? 'cut' : isPanning ? 'pan' : 'move';
        onCollaborationAction?.({ kind: 'cursor', cursor, mode, selectedNodeIds, socketReveals });
      }
    }
    if (selectionStartRef.current) {
      setSelectionBox((current) => current ? { ...current, x2: event.clientX, y2: event.clientY } : current);
      return;
    }
    if (isPanning) {
      if (rightPanOriginRef.current && Math.hypot(event.clientX - rightPanOriginRef.current.x, event.clientY - rightPanOriginRef.current.y) > 4) rightPanMovedRef.current = true;
      const displayScale = getCanvasDisplayScale(containerRef.current);
      applyPanDuringGesture({ x: event.clientX / displayScale - panStartRef.current.x, y: event.clientY / displayScale - panStartRef.current.y });
      return;
    }
    if (draggingNode) {
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const currentPan = viewportRef.current.pan;
      const deltaX = (event.clientX - draggingNode.startX) / displayScale - (currentPan.x - draggingNode.startPan.x);
      const deltaY = (event.clientY - draggingNode.startY) / displayScale - (currentPan.y - draggingNode.startPan.y);
      if (!draggingNode.historyStarted && Math.hypot(deltaX, deltaY) < NODE_DRAG_THRESHOLD) return;
      if (!draggingNode.historyStarted) {
        onHistoryGroupStart?.();
      }
      const cloneRequested = !draggingNode.cloned && !isLocked && Boolean(draggingNode.cloneRequested || draggingNode.altKey || altDownRef.current);
      const activeDrag = draggingNodeRef.current?.id === draggingNode.id ? draggingNodeRef.current : draggingNode;
      let x = activeDrag.initialX + deltaX / zoom;
      let y = activeDrag.initialY + deltaY / zoom;
      const shouldSnap = shouldSnapCanvasPosition(snapToGrid, event.shiftKey || shiftDownRef.current);
      if (shouldSnap) {
        x = snapCanvasPositionToGrid(x, viewportRef.current.zoom, GRID_SIZE);
        y = snapCanvasPositionToGrid(y, viewportRef.current.zoom, GRID_SIZE);
      }
      const groupDeltaX = x - activeDrag.initialX;
      const groupDeltaY = y - activeDrag.initialY;
      const nextDrag = {
        ...activeDrag,
        historyStarted: true,
        deltaX: groupDeltaX,
        deltaY: groupDeltaY,
        shiftKey: event.shiftKey,
        cloneRequested: activeDrag.cloneRequested
      };
      if (cloneRequested && startDragClone(nextDrag)) return;
      const currentDrag = draggingNodeRef.current?.id === nextDrag.id ? draggingNodeRef.current : nextDrag;
      if (currentDrag.cloneOnly && !currentDrag.cloned) return;
      const resolvedDrag = currentDrag === nextDrag ? nextDrag : {
        ...currentDrag,
        historyStarted: true,
        deltaX: groupDeltaX,
        deltaY: groupDeltaY,
        shiftKey: event.shiftKey
      };
      draggingNodeRef.current = resolvedDrag;
      setDraggingNode(resolvedDrag);
      return;
    }
    if (draggingNote) {
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const deltaX = (event.clientX - draggingNote.startX) / displayScale / zoom;
      const deltaY = (event.clientY - draggingNote.startY) / displayScale / zoom;
      if (!draggingNote.historyStarted && Math.hypot(deltaX, deltaY) < 2) return;
      if (!draggingNote.historyStarted) {
        onHistoryGroupStart?.();
        setDraggingNote((current) => current ? { ...current, historyStarted: true } : current);
      }
      setDraggingNote((current) => current ? { ...current, deltaX: Math.round(deltaX), deltaY: Math.round(deltaY) } : current);
      return;
    }
    if (connectingWire && containerRef.current) {
      const rect = canvasGeometryRef.current.bounds;
      const displayScale = getCanvasDisplayScale(containerRef.current);
      if (settings.progressiveSocketReveal !== false) {
        const nodeRects = [...containerRef.current.querySelectorAll('[data-node-card-id]')].flatMap((card) => {
          const inputColumn = card.querySelector('.node-pin-inputs');
          if (!inputColumn?.querySelector('.node-pin-more')) return [];
          const nodeBounds = card.getBoundingClientRect();
          if (!(nodeBounds.width > 0 && nodeBounds.height > 0)) return [];
          return [{ nodeId: card.dataset.nodeCardId, rect: nodeBounds }];
        });
        const nextIds = new Set(getNodesNearInputSockets(
          { x: event.clientX, y: event.clientY },
          nodeRects,
          connectingWire.nodeId
        ));
        setAutoRevealInputNodeIds((current) => current.size === nextIds.size
          && [...current].every((nodeId) => nextIds.has(nodeId)) ? current : nextIds);
      } else {
        setAutoRevealInputNodeIds((current) => current.size ? EMPTY_PIN_SET : current);
      }
      const snapTarget = settings.magneticSnap === false ? null : findClosestPin(event.clientX, event.clientY, connectingWire);
      const currentPos = snapTarget
        ? {
            x: ((snapTarget.screenPosition.x - rect.left) / displayScale - pan.x) / zoom,
            y: ((snapTarget.screenPosition.y - rect.top) / displayScale - pan.y) / zoom
          }
        : { x: ((event.clientX - rect.left) / displayScale - pan.x) / zoom, y: ((event.clientY - rect.top) / displayScale - pan.y) / zoom };
      setConnectingWire((current) => current ? ({
        ...current,
        currentPos,
        snapTarget
      }) : current);
    }
  };

  pointerMoveHandlerRef.current = movePointer;
  const schedulePointerMoveFrame = () => {
    if (pointerMoveFrameRef.current) return;
    pointerMoveFrameRef.current = window.requestAnimationFrame((timestamp) => {
      pointerMoveFrameRef.current = 0;
      const pending = pendingPointerMoveRef.current;
      pendingPointerMoveRef.current = null;
      if (pending) pointerMoveHandlerRef.current?.(pending);

      const activeDrag = draggingNodeRef.current;
      const activeWire = connectingWireRef.current;
      const pointer = pointerPositionRef.current;
      const container = containerRef.current;
      const shouldEdgePan = Boolean(activeDrag?.historyStarted && !activeDrag.released || selectionStartRef.current || activeWire);
      if (shouldEdgePan && pointer && container && document.visibilityState !== 'hidden') {
        const bounds = canvasGeometryRef.current.bounds;
        const edgeSize = 56;
        const speed = 760;
        const sidebar = document.querySelector('.project-sidebar, .graph-library-panel, .plugin-store-sidebar, .bot-settings-sidebar, .graph-variables-sidebar');
        const sidebarBounds = sidebar?.getBoundingClientRect();
        const visibleLeft = sidebarBounds && sidebarBounds.right > bounds.left && sidebarBounds.left <= bounds.left + edgeSize
          ? Math.min(bounds.right, sidebarBounds.right)
          : bounds.left;
        const axisVelocity = (position, size) => {
          if (position < edgeSize) return speed * Math.max(0, Math.min(1, (edgeSize - position) / edgeSize));
          if (position > size - edgeSize) return -speed * Math.max(0, Math.min(1, (position - (size - edgeSize)) / edgeSize));
          return 0;
        };
        const elapsed = autoPanFrameTimeRef.current ? Math.min(32, timestamp - autoPanFrameTimeRef.current) : 16;
        autoPanFrameTimeRef.current = timestamp;
        const displayScale = getCanvasDisplayScale(container);
        const deltaPanX = axisVelocity(pointer.x - visibleLeft, bounds.right - visibleLeft) * elapsed / 1000 / displayScale;
        const deltaPanY = axisVelocity(pointer.y - bounds.top, bounds.height) * elapsed / 1000 / displayScale;
        if (deltaPanX || deltaPanY) {
          const nextPan = { x: viewportRef.current.pan.x + deltaPanX, y: viewportRef.current.pan.y + deltaPanY };
          viewportRef.current = { ...viewportRef.current, pan: nextPan };
          setPan(nextPan);
          if (activeDrag?.historyStarted && !activeDrag.released) {
            const deltaX = ((pointer.x - activeDrag.startX) / displayScale - (nextPan.x - activeDrag.startPan.x)) / zoom;
            const deltaY = ((pointer.y - activeDrag.startY) / displayScale - (nextPan.y - activeDrag.startPan.y)) / zoom;
            const shouldSnap = shouldSnapCanvasPosition(snapToGrid, shiftDownRef.current);
            const x = shouldSnap ? snapCanvasPositionToGrid(activeDrag.initialX + deltaX, viewportRef.current.zoom, GRID_SIZE) : activeDrag.initialX + deltaX;
            const y = shouldSnap ? snapCanvasPositionToGrid(activeDrag.initialY + deltaY, viewportRef.current.zoom, GRID_SIZE) : activeDrag.initialY + deltaY;
            setDraggingNode((current) => current ? { ...current, historyStarted: true, deltaX: x - current.initialX, deltaY: y - current.initialY } : current);
          }
          if (selectionStartRef.current) {
            const anchorDeltaX = deltaPanX * displayScale;
            const anchorDeltaY = deltaPanY * displayScale;
            selectionStartRef.current = {
              ...selectionStartRef.current,
              x: selectionStartRef.current.x + anchorDeltaX,
              y: selectionStartRef.current.y + anchorDeltaY
            };
            setSelectionBox((current) => current ? {
              ...current,
              x1: current.x1 + anchorDeltaX,
              y1: current.y1 + anchorDeltaY
            } : current);
          }
          if (activeWire) {
            const point = { x: ((pointer.x - bounds.left) / displayScale - nextPan.x) / viewportRef.current.zoom, y: ((pointer.y - bounds.top) / displayScale - nextPan.y) / viewportRef.current.zoom };
            setConnectingWire((current) => current ? { ...current, currentPos: point } : current);
          }
        }
      } else autoPanFrameTimeRef.current = 0;

      if (canvasInteractionActiveRef.current) schedulePointerMoveFrame();
    });
  };
  const queuePointerMove = (event) => {
    if (event.target instanceof Element && event.target.closest('.canvas-chat-bubble')) return;
    if (event.pointerType === 'touch' && touchPinchRef.current && event.cancelable) event.preventDefault();
    pendingPointerMoveRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      target: event.target,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      preventDefault() {}
    };
    canvasInteractionActiveRef.current = true;
    schedulePointerMoveFrame();
  };

  useEffect(() => () => {
    if (pointerMoveFrameRef.current) window.cancelAnimationFrame(pointerMoveFrameRef.current);
    pointerMoveFrameRef.current = 0;
    pendingPointerMoveRef.current = null;
  }, []);

  const connectPins = (start, end, replacedConnectionId = null) => {
    if (isAbstractSemanticZoom || !isCompatiblePin(start, end)) return;
    const source = start.direction === 'output' ? start : end;
    const target = start.direction === 'input' ? start : end;
    const allowsExecFanIn = target.pinType === 'exec';
    const next = connections.filter((connection) => connection.id !== replacedConnectionId && (allowsExecFanIn || !(connection.targetNodeId === target.nodeId && connection.targetPinId === target.pinId)));
    const duplicate = next.some((connection) => connection.sourceNodeId === source.nodeId
      && connection.sourcePinId === source.pinId
      && connection.targetNodeId === target.nodeId
      && connection.targetPinId === target.pinId);
    if (duplicate) {
      if (next.length !== connections.length) onConnectionsChange?.(next);
      return;
    }
    const conversion = getConversionType(source.pinType, target.pinType);
    next.push({
      id: `wire_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceNodeId: source.nodeId,
      sourcePinId: source.pinId,
      targetNodeId: target.nodeId,
      targetPinId: target.pinId,
      type: source.pinType,
      ...(conversion ? { conversion } : {})
    });
    onConnectionsChange?.(next);
  };

  const finishPointer = (event, activeWire = connectingWire) => {
    if (drawingArrow) {
      const bounds = canvasGeometryRef.current.bounds;
      const scale = getCanvasDisplayScale(containerRef.current);
      const end = bounds ? {
        x: Math.round(((event.clientX - bounds.left) / scale - pan.x) / zoom),
        y: Math.round(((event.clientY - bounds.top) / scale - pan.y) / zoom)
      } : drawingArrow.end;
      setDrawingArrow(null);
      onCollaborationAction?.({ kind: 'cursor', cursor: end, mode: 'move', selectedNodeIds }, true);
      if (!canvasLocked && Math.hypot(end.x - drawingArrow.start.x, end.y - drawingArrow.start.y) >= 8) {
        const now = Date.now();
        const clientActionId = globalThis.crypto?.randomUUID?.() || `local-arrow-${now}-${Math.random().toString(36).slice(2)}`;
        const payload = { start: drawingArrow.start, end, clientActionId };
        setLocalTransientArrows((previous) => [...previous, {
          id: `local_arrow_${clientActionId}`,
          ...payload,
          color: currentUser?.color || getCollaboratorColor(currentUser?.id),
          createdBy: currentUser?.username || 'You',
          createdById: currentUser?.id || '',
          createdByRole: currentUser?.role || 'viewer',
          createdAt: now,
          expiresAt: now + 12_000,
          locked: false
        }]);
        onCanvasArrowAction?.('create', payload);
      }
      return;
    }
    if (draggingArrows) {
      const scale = getCanvasDisplayScale(containerRef.current);
      const deltaX = Math.round(((event.clientX - draggingArrows.startX) / scale - (pan.x - draggingArrows.startPan.x)) / zoom);
      const deltaY = Math.round(((event.clientY - draggingArrows.startY) / scale - (pan.y - draggingArrows.startPan.y)) / zoom);
      const moved = Math.hypot(deltaX, deltaY) >= 1;
      if (moved) {
        const positions = new Map(draggingArrows.ids.map((id) => {
          const initial = draggingArrows.initial[id];
          return [id, { start: { x: initial.start.x + deltaX, y: initial.start.y + deltaY }, end: { x: initial.end.x + deltaX, y: initial.end.y + deltaY } }];
        }));
        const lockedIds = new Set(draggingArrows.ids.filter((id) => arrows.some((arrow) => arrow.id === id && arrow.locked)));
        const nextArrows = arrows.map((arrow) => positions.has(arrow.id) && lockedIds.has(arrow.id)
          ? { ...arrow, ...positions.get(arrow.id) }
          : arrow);
        if (lockedIds.size) {
          onHistoryGroupStart?.();
          onArrowsChange?.(nextArrows);
          onHistoryGroupEnd?.();
        }
        const transientMoves = draggingArrows.ids.filter((id) => !lockedIds.has(id)).map((id) => ({ id, ...positions.get(id) }));
        if (transientMoves.length && (!onCanvasArrowAction || onCanvasArrowAction('move-many', { arrows: transientMoves }) === false)) {
          const fallback = new Map(transientMoves.map((arrow) => [arrow.id, arrow]));
          const sourceById = new Map(canvasArrows.map((arrow) => [arrow.id, arrow]));
          setLocalTransientArrows((previous) => [
            ...previous.filter((arrow) => !fallback.has(arrow.id)),
            ...transientMoves.flatMap((move) => {
              const source = sourceById.get(move.id);
              return source ? [{ ...source, ...move }] : [];
            })
          ]);
        }
      }
      setDraggingArrows(null);
      return;
    }
    let finalSelectedNodeIds = selectedNodeIds;
    let finalSelectedNoteIds = selectedNoteIds;
    let finalSelectedArrowIds = selectedArrowIds;
    const finishedDraggingNode = draggingNodeRef.current;
    if (finishedDraggingNode?.cloned) finalSelectedNodeIds = [...(finishedDraggingNode.nodeIds || [])];
    const finishBounds = canvasGeometryRef.current.bounds;
    const finishScale = getCanvasDisplayScale(containerRef.current);
    const finishCursor = finishBounds ? {
      x: ((event.clientX - finishBounds.left) / finishScale - pan.x) / zoom,
      y: ((event.clientY - finishBounds.top) / finishScale - pan.y) / zoom
    } : collaborationCursorRef.current;
    const finalNodeDelta = finishedDraggingNode ? {
      x: ((event.clientX - finishedDraggingNode.startX) / finishScale - (pan.x - finishedDraggingNode.startPan.x)) / zoom,
      y: ((event.clientY - finishedDraggingNode.startY) / finishScale - (pan.y - finishedDraggingNode.startPan.y)) / zoom
    } : null;
    let finalNodeX = finishedDraggingNode ? finishedDraggingNode.initialX + finalNodeDelta.x : 0;
    let finalNodeY = finishedDraggingNode ? finishedDraggingNode.initialY + finalNodeDelta.y : 0;
    if (finishedDraggingNode && shouldSnapCanvasPosition(snapToGrid, event.shiftKey || shiftDownRef.current)) {
      finalNodeX = snapCanvasPositionToGrid(finalNodeX, viewportRef.current.zoom, GRID_SIZE);
      finalNodeY = snapCanvasPositionToGrid(finalNodeY, viewportRef.current.zoom, GRID_SIZE);
    }
    const finalNodeMoveX = finishedDraggingNode ? finalNodeX - finishedDraggingNode.initialX : 0;
    const finalNodeMoveY = finishedDraggingNode ? finalNodeY - finishedDraggingNode.initialY : 0;
    const nodeMoveAuthorized = !finishedDraggingNode?.lockRequest || finishedDraggingNode.lockRequest.granted;
    const nodeMoveStarted = Boolean(finishedDraggingNode && nodeMoveAuthorized && (finishedDraggingNode.historyStarted || Math.hypot(finalNodeDelta.x * zoom, finalNodeDelta.y * zoom) >= NODE_DRAG_THRESHOLD));
    const finalNodePositions = nodeMoveStarted ? (finishedDraggingNode.nodeIds || [finishedDraggingNode.id]).map((id) => {
      const initial = finishedDraggingNode.initialPositions?.[id] || nodes.find((item) => item.id === id) || { x: 0, y: 0 };
      return { id, x: Math.round(initial.x + finalNodeMoveX), y: Math.round(initial.y + finalNodeMoveY) };
    }) : undefined;
    let finishedNodePositions = collaborationMotionSupported ? finalNodePositions : undefined;
    if (nodeMoveStarted && finalNodePositions?.length) {
      const finalPositionsById = new Map(finalNodePositions.map((position) => [position.id, position]));
      onNodesChange?.(nodes.map((node) => finalPositionsById.has(node.id) ? { ...node, ...finalPositionsById.get(node.id) } : node));
      onNodeMoveCommit?.(finalNodePositions);
    }
    const finalNoteDelta = draggingNote ? {
      x: Math.round((event.clientX - draggingNote.startX) / finishScale / zoom),
      y: Math.round((event.clientY - draggingNote.startY) / finishScale / zoom)
    } : null;
    const noteMoveStarted = Boolean(draggingNote && (draggingNote.historyStarted || Math.hypot(finalNoteDelta.x, finalNoteDelta.y) >= 2));
    const finishedNotePositions = collaborationMotionSupported && noteMoveStarted ? (draggingNote.noteIds || [draggingNote.id]).map((id) => {
      const note = notes.find((item) => item.id === id);
      if (!note) return null;
      const initial = draggingNote.initialPositions[id] || { x: note.x, y: note.y };
      return { id, x: initial.x + finalNoteDelta.x, y: initial.y + finalNoteDelta.y };
    }).filter(Boolean) : undefined;
    if (!isLocked && finishedDraggingNode) {
      const selectedIds = [...new Set(finishedDraggingNode.nodeIds || [finishedDraggingNode.id])];
      const bounds = canvasGeometryRef.current.bounds;
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const point = bounds ? {
        x: ((event.clientX - bounds.left) / displayScale - pan.x) / zoom,
        y: ((event.clientY - bounds.top) / displayScale - pan.y) / zoom
      } : null;
      const targetGroup = point && tagGroupLayouts
        .filter((group) => point.x >= group.left && point.x <= group.left + group.width && point.y >= group.top && point.y <= group.top + group.height)
        .sort((a, b) => a.width * a.height - b.width * b.height)[0];
      const finalPositionById = new Map((finalNodePositions || []).map((position) => [position.id, position]));
      const finalNodes = new Map(nodes.map((node) => [node.id, finalPositionById.has(node.id) ? { ...node, ...finalPositionById.get(node.id) } : node]));
      const cards = new Map(Array.from(containerRef.current?.querySelectorAll('[data-node-card-id]') || [], (card) => [card.dataset.nodeCardId, card]));
      const scale = getCanvasDisplayScale(containerRef.current) * zoom;
      const isInsideGroup = (nodeId, group) => {
        const node = finalNodes.get(nodeId);
        if (!node || !group) return false;
        const card = cards.get(nodeId);
        const rect = card?.classList.contains('canvas-node-abstract') ? null : card?.getBoundingClientRect();
        const cachedSize = nodeWorldSizeCacheRef.current.sizes.get(nodeId);
        const width = rect?.width && scale ? rect.width / scale : cachedSize?.width || NODE_WIDTH;
        const height = rect?.height && scale ? rect.height / scale : cachedSize?.height || estimateNodeCardHeight(node, getNodeDefinition(node));
        return node.x >= group.left && node.y >= group.top && node.x + width <= group.left + group.width && node.y + height <= group.top + group.height;
      };
      const isShiftAction = Boolean(finishedDraggingNode?.shiftKey || event.shiftKey);
      const nextGroups = tagGroups.map((group) => {
        const layout = tagGroupLayouts.find((item) => item.id === group.id);
        let nodeIds = (group.nodeIds || []).filter((id) => {
          if (!selectedIds.includes(id)) return true;
          if (isShiftAction) return isInsideGroup(id, layout);
          return true;
        });
        if (isShiftAction && targetGroup?.id === group.id) nodeIds = [...new Set([...nodeIds, ...selectedIds.filter((id) => isInsideGroup(id, layout))])];
        return nodeIds.length === (group.nodeIds || []).length && nodeIds.every((id, index) => id === group.nodeIds[index])
          ? group
          : { ...group, nodeIds };
      });
      if (nextGroups.some((group, index) => group !== tagGroups[index])) onTagGroupsChange?.(nextGroups);
    }
    const marqueeStart = selectionStartRef.current;
    if (marqueeStart) {
      const moved = selectionBox && Math.hypot(selectionBox.x2 - selectionBox.x1, selectionBox.y2 - selectionBox.y1) > 4;
      if (moved) {
        const box = { left: Math.min(selectionBox.x1, selectionBox.x2), right: Math.max(selectionBox.x1, selectionBox.x2), top: Math.min(selectionBox.y1, selectionBox.y2), bottom: Math.max(selectionBox.y1, selectionBox.y2) };
        const hitIds = finishBounds ? getMarqueeNodeHitIds(box, finishBounds, finishScale) : [];
        const hitNoteIds = [...(containerRef.current?.querySelectorAll('[data-note-id]') || [])].filter((card) => {
          const rect = card.getBoundingClientRect();
          return rect.right >= box.left && rect.left <= box.right && rect.bottom >= box.top && rect.top <= box.bottom;
        }).map((card) => card.dataset.noteId);
        const hitArrowIds = [...(containerRef.current?.querySelectorAll('[data-arrow-id]') || [])].filter((path) => {
          const rect = path.getBoundingClientRect();
          return rect.right >= box.left && rect.left <= box.right && rect.bottom >= box.top && rect.top <= box.bottom;
        }).map((path) => path.dataset.arrowId);
        const availableSelectedNodeIds = selectedNodeIds.filter((id) => !isNodeBeingMovedByOther(id));
        finalSelectedNodeIds = marqueeStart.additive ? [...new Set([...availableSelectedNodeIds, ...hitIds])] : hitIds;
        finalSelectedNoteIds = marqueeStart.additive ? [...new Set([...selectedNoteIds, ...hitNoteIds])] : hitNoteIds;
        finalSelectedArrowIds = marqueeStart.additive ? [...new Set([...selectedArrowIds, ...hitArrowIds])] : hitArrowIds;
        selectNodes(finalSelectedNodeIds, finalSelectedNodeIds[finalSelectedNodeIds.length - 1] || null, { preserveNotes: true });
        setSelectedNoteIds(finalSelectedNoteIds);
        setSelectedArrowIds(finalSelectedArrowIds);
      } else if (!marqueeStart.additive) {
        finalSelectedNodeIds = [];
        finalSelectedNoteIds = [];
        finalSelectedArrowIds = [];
        selectNodes([]);
        setSelectedNoteIds([]);
        setSelectedArrowIds([]);
      }
      selectionStartRef.current = null;
      setSelectionBox(null);
    }
    if (isPanning) setPan(viewportRef.current.pan);
    setIsPanning(false);
    draggingNodeRef.current = null;
    setDraggingNode(null);
    if (draggingNote) {
      if (noteMoveStarted) {
        if (!draggingNote.historyStarted) onHistoryGroupStart?.();
        const movingIds = new Set(draggingNote.noteIds || [draggingNote.id]);
        const deltaX = finalNoteDelta.x;
        const deltaY = finalNoteDelta.y;
        onNotesChange?.(notes.map((note) => {
          if (!movingIds.has(note.id)) return note;
          const initial = draggingNote.initialPositions[note.id] || { x: note.x, y: note.y };
          return { ...note, x: initial.x + deltaX, y: initial.y + deltaY };
        }));
      }
      setDraggingNote(null);
    }
    onHistoryGroupEnd?.();
    if (activeWire && isAbstractSemanticZoom) {
      connectingWireRef.current = null;
      setConnectingWire(null);
    } else if (activeWire?.clickToConnect) {
      setConnectingWire((current) => current ? { ...current, currentPos: finishBounds ? {
        x: ((event.clientX - finishBounds.left) / finishScale - pan.x) / zoom,
        y: ((event.clientY - finishBounds.top) / finishScale - pan.y) / zoom
      } : current.currentPos } : null);
    } else if (activeWire) {
      const snapTarget = settings.magneticSnap === false ? null : findClosestPin(event.clientX, event.clientY, activeWire, 46);
      const dropElement = document.elementFromPoint(event.clientX, event.clientY);
      const targetRow = dropElement?.closest('.node-pin-row');
      const targetCard = dropElement?.closest('[data-node-card-id]');
      const target = snapTarget || pinFromRow(targetRow);
      if (isCompatiblePin(activeWire, target)) connectPins(activeWire, target, activeWire.connectionId);
      else if (activeWire.originalConnection) onConnectionsChange?.([...connections.filter((item) => item.id !== activeWire.originalConnection.id), activeWire.originalConnection]);
      else if (targetCard?.dataset.nodeCardId) shakeNode(targetCard.dataset.nodeCardId);
      setConnectingWire(null);
      suppressWireClickUntilRef.current = Date.now() + 400;
    }
    if (finalSelectedNodeIds.length || finalSelectedNoteIds.length || finalSelectedArrowIds.length || marqueeStart) onCollaborationAction?.({ kind: 'selection', cursor: finishCursor, selectedNodeIds: finalSelectedNodeIds, selectedNoteIds: finalSelectedNoteIds, selectedArrowIds: finalSelectedArrowIds, nodePositions: finishedNodePositions, notePositions: finishedNotePositions }, true);
    else if (finishCursor) onCollaborationAction?.({ kind: 'cursor', cursor: finishCursor, mode: 'move', selectedNodeIds, nodePositions: finishedNodePositions, notePositions: finishedNotePositions }, true);
    if (finishedDraggingNode) onReleaseNodeMoveLock?.(nodeMoveLockIds(finishedDraggingNode), graphId, projectId);
  };
  finishPointerRef.current = finishPointer;

  const finishCanvasPointer = (event) => {
    if (event.target instanceof Element && event.target.closest('.canvas-chat-bubble')
      && !draggingNodeRef.current && !pendingNodeMoveDragRef.current) return;
    if (pointerMoveFrameRef.current) window.cancelAnimationFrame(pointerMoveFrameRef.current);
    pointerMoveFrameRef.current = 0;
    pendingPointerMoveRef.current = null;
    canvasInteractionActiveRef.current = false;
    movePointer(event);
    const pendingNodeDrag = pendingNodeMoveDragRef.current;
    if (pendingNodeDrag && pendingNodeDrag.pointerId !== event.pointerId) return;
    if (pendingNodeDrag && pendingNodeDrag.pointerId === event.pointerId) {
      if (!pendingNodeDrag.granted) {
        if (!draggingNodeRef.current?.historyStarted) {
          pendingNodeDrag.cancelled = true;
          pendingNodeMoveDragRef.current = null;
          setNodeMovePending(false);
          draggingNodeRef.current = null;
          setDraggingNode(null);
        } else {
          pendingNodeDrag.finalPointer = {
            clientX: event.clientX,
            clientY: event.clientY,
            pointerId: event.pointerId,
            pointerType: event.pointerType,
            altKey: event.altKey,
            shiftKey: event.shiftKey,
            target: event.target
          };
          pendingNodeDrag.drag = { ...draggingNodeRef.current, released: true };
          draggingNodeRef.current = null;
          setDraggingNode(null);
          setNodeMovePending(false);
          if (event.pointerType === 'touch' && touchNodeGestureRef.current?.pointerId === event.pointerId) {
            window.clearTimeout(touchNodeGestureRef.current.timer);
            touchNodeGestureRef.current = null;
            touchPointersRef.current.delete(event.pointerId);
          }
          return;
        }
      }
      pendingNodeMoveDragRef.current = null;
      setNodeMovePending(false);
    }
    pendingPinDragRef.current = null;
    setPendingPinDragNodeId(null);
    if (wireCutDragRef.current?.active) {
      wireCutDragRef.current = null;
      suppressWireClickUntilRef.current = Date.now() + 400;
      return;
    }
    const touchNodeGesture = touchNodeGestureRef.current;
    if (event.pointerType === 'touch' && touchNodeGesture?.pointerId === event.pointerId) {
      window.clearTimeout(touchNodeGesture.timer);
      touchNodeGestureRef.current = null;
      if (touchNodeGesture.mode === 'dragging') {
        const node = nodes.find((item) => item.id === touchNodeGesture.nodeId);
        if (node && draggingNodeRef.current) {
          const displayScale = getCanvasDisplayScale(containerRef.current);
          const rawX = node.x + (event.clientX - touchNodeGesture.x) / displayScale / zoom;
          const rawY = node.y + (event.clientY - touchNodeGesture.y) / displayScale / zoom;
          const shouldSnap = shouldSnapCanvasPosition(snapToGrid, event.shiftKey || shiftDownRef.current);
          const nextX = shouldSnap ? snapCanvasPositionToGrid(rawX, viewportRef.current.zoom, GRID_SIZE) : rawX;
          const nextY = shouldSnap ? snapCanvasPositionToGrid(rawY, viewportRef.current.zoom, GRID_SIZE) : rawY;
          const movingIds = selectedNodeIds.includes(node.id) ? selectedNodeIds : [node.id];
          const deltaX = nextX - node.x;
          const deltaY = nextY - node.y;
          const finalPositions = movingIds.map((id) => {
            const initial = nodes.find((item) => item.id === id);
            return initial ? { id, x: Math.round(initial.x + deltaX), y: Math.round(initial.y + deltaY) } : null;
          }).filter(Boolean);
          onHistoryGroupStart?.();
          const finalPositionsById = new Map(finalPositions.map((position) => [position.id, position]));
          onNodesChange?.(nodes.map((item) => finalPositionsById.has(item.id) ? { ...item, ...finalPositionsById.get(item.id) } : item));
          onHistoryGroupEnd?.();
          selectNodes(movingIds, node.id);
          onNodeMoveCommit?.(finalPositions);
          onCollaborationAction?.({ kind: 'selection', selectedNodeIds: movingIds, nodePositions: collaborationMotionSupported ? finalPositions : undefined }, true);
          onReleaseNodeMoveLock?.(nodeMoveLockIds(draggingNodeRef.current), graphId, projectId);
        }
        draggingNodeRef.current = null;
        setDraggingNode(null);
        setDraggingNote(null);
        selectionStartRef.current = null;
        setSelectionBox(null);
        canvasInteractionActiveRef.current = false;
        autoPanFrameTimeRef.current = 0;
        return;
      }
      if (!touchNodeGesture.started) {
        selectNodes([touchNodeGesture.nodeId], touchNodeGesture.nodeId);
        return;
      }
    }
    const wasPinching = event.pointerType === 'touch' && Boolean(touchPinchRef.current);
    if (event.pointerType === 'touch') touchPointersRef.current.delete(event.pointerId);
    if (wasPinching) {
      touchPinchRef.current = null;
      selectionStartRef.current = null;
      setSelectionBox(null);
      setIsPanning(false);
      if (draggingNode) onReleaseNodeMoveLock?.(nodeMoveLockIds(draggingNode), graphId, projectId);
      setDraggingNode(null);
      setDraggingNote(null);
      onHistoryGroupEnd?.();
      if (collaborationCursorRef.current) onCollaborationAction?.({ kind: 'cursor', cursor: collaborationCursorRef.current, mode: 'move', selectedNodeIds }, true);
      return;
    }
    finishPointer(event, connectingWireRef.current || connectingWire);
  };

  const startWire = (event, nodeId, pinId, direction, pinType) => {
    if (isAbstractSemanticZoom || event.button !== 0 || isLocked) return;
    event.stopPropagation();
    const position = getSocketPosition(nodeId, pinId, direction);
    const bounds = canvasGeometryRef.current.bounds;
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const pointer = { x: ((event.clientX - bounds.left) / displayScale - pan.x) / zoom, y: ((event.clientY - bounds.top) / displayScale - pan.y) / zoom };
    setConnectingWire({ nodeId, pinId, direction, pinType, startPos: position, currentPos: pointer, snapTarget: null });
      onCollaborationAction?.({ kind: 'wire-drag', cursor: pointer, start: position, pinType, nodeId, pinId, direction });
    if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
  };

  const startWireFromConnection = (event, connection, direction = 'output', moveExisting = false) => {
    if (isAbstractSemanticZoom || isLocked || !containerRef.current) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    const nodeId = direction === 'output' ? connection.sourceNodeId : connection.targetNodeId;
    const pinId = direction === 'output' ? connection.sourcePinId : connection.targetPinId;
    const node = nodeById.get(nodeId);
    const pin = direction === 'output'
      ? getNodeDefinition(node)?.outputs?.find((item) => item.id === pinId)
      : getNodeDefinition(node)?.inputs?.find((item) => item.id === pinId);
    if (!pin) return;
    const bounds = canvasGeometryRef.current.bounds;
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const pointer = { x: ((event.clientX - bounds.left) / displayScale - pan.x) / zoom, y: ((event.clientY - bounds.top) / displayScale - pan.y) / zoom };
    setConnectingWire({ nodeId, pinId, direction, pinType: pin.type, startPos: getSocketPosition(nodeId, pinId, direction), currentPos: pointer, snapTarget: null, connectionId: moveExisting ? connection.id : null, originalConnection: moveExisting ? connection : null });
    onCollaborationAction?.({ kind: 'wire-drag', cursor: pointer, start: getSocketPosition(nodeId, pinId, direction), pinType: pin.type, nodeId, pinId, direction });
    if (moveExisting) onConnectionsChange?.(connections.filter((item) => item.id !== connection.id));
    if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
  };

  const animateWireCut = (event, connection) => {
    if (reduceMotion) return;
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    const displayScale = getCanvasDisplayScale();
    const pointer = {
      x: ((event.clientX - bounds.left) / displayScale - viewportRef.current.pan.x) / viewportRef.current.zoom,
      y: ((event.clientY - bounds.top) / displayScale - viewportRef.current.pan.y) / viewportRef.current.zoom
    };
    const geometry = getWireGeometry(connection);
    const steps = 80;
    let t = 0;
    let closestDistance = Infinity;
    for (let step = 0; step <= steps; step += 1) {
      const progress = step / steps;
      const inverse = 1 - progress;
      const x = geometry.curve
        ? inverse ** 3 * geometry.start.x + 3 * inverse ** 2 * progress * (geometry.start.x + geometry.curve)
          + 3 * inverse * progress ** 2 * (geometry.end.x - geometry.curve) + progress ** 3 * geometry.end.x
        : geometry.start.x + (geometry.end.x - geometry.start.x) * progress;
      const y = geometry.curve
        ? inverse ** 3 * geometry.start.y + 3 * inverse ** 2 * progress * geometry.start.y
          + 3 * inverse * progress ** 2 * geometry.end.y + progress ** 3 * geometry.end.y
        : geometry.start.y + (geometry.end.y - geometry.start.y) * progress;
      const distance = (pointer.x - x) ** 2 + (pointer.y - y) ** 2;
      if (distance < closestDistance) {
        closestDistance = distance;
        t = progress;
      }
    }
    const sourceNode = nodeById.get(connection.sourceNodeId);
    const targetNode = nodeById.get(connection.targetNodeId);
    const sourcePin = nodeDefinitionsById.get(sourceNode?.id)?.outputs?.find((pin) => pin.id === connection.sourcePinId);
    const targetPin = nodeDefinitionsById.get(targetNode?.id)?.inputs?.find((pin) => pin.id === connection.targetPinId);
    const colorType = sourcePin?.colorType || sourcePin?.type || targetPin?.colorType || targetPin?.type || connection.type;
    const color = PinColors[colorType] || '#9299a6';
    const existingTimer = wireCutTimersRef.current.get(connection.id);
    if (existingTimer) window.clearTimeout(existingTimer);
    const duration = clamp(Number(debugMode ? rendererDebug.cutAnimationMs : 190) || 190, 80, 600);
    const animation = { id: connection.id, geometry, t, color, duration };
    setWireCutAnimations((current) => [...current.filter((item) => item.id !== connection.id), animation]);
    const timer = window.setTimeout(() => {
      if (wireCutTimersRef.current.get(connection.id) !== timer) return;
      wireCutTimersRef.current.delete(connection.id);
      setWireCutAnimations((current) => current.filter((item) => item.id !== connection.id));
    }, duration);
    wireCutTimersRef.current.set(connection.id, timer);
  };

  const startWireFromInput = (event, nodeId, pinId) => {
    const connection = connections.find((item) => item.targetNodeId === nodeId && item.targetPinId === pinId);
    if (connection) startWireFromConnection(event, connection, 'output', false);
  };

  const startWireFromOutput = (event, nodeId, pinId) => {
    const connection = connections.find((item) => item.sourceNodeId === nodeId && item.sourcePinId === pinId);
    if (connection) startWireFromConnection(event, connection, 'output', true);
  };

  const handlePinPointerDownCapture = (event) => {
    if (event.pointerType === 'touch') {
      const target = event.target instanceof Element ? event.target : null;
      const card = target?.closest('[data-node-card-id]');
      const excluded = target?.closest('button, input, textarea, select, [data-pin-id], .node-config, .canvas-tools, .canvas-breadcrumbs');
      if (card && !excluded && !isLocked && event.button === 0) {
        event.preventDefault();
        event.stopPropagation();
        const nodeId = card.dataset.nodeCardId;
        const gesture = { nodeId, pointerId: event.pointerId, x: event.clientX, y: event.clientY, target, started: false, mode: 'pending' };
        touchNodeGestureRef.current = gesture;
        if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
        window.clearTimeout(gesture.timer);
        gesture.timer = window.setTimeout(() => {
          if (touchNodeGestureRef.current !== gesture) return;
          gesture.started = true;
          selectionStartRef.current = { x: gesture.x, y: gesture.y, additive: false };
          setSelectionBox({ x1: gesture.x, y1: gesture.y, x2: gesture.x, y2: gesture.y });
          setSelectedNoteIds([]);
          setSelectedArrowIds([]);
        }, 1000);
        return;
      }
    }
    const isCardHit = Boolean(event.target instanceof Element && event.target.closest('[data-node-card-id]'));
    if (event.button === 0 && event.altKey && event.shiftKey && !canvasLocked
      && containerRef.current?.contains(event.target)
      && !isCardHit
      && !(event.target instanceof Element && event.target.closest('.canvas-tools, .canvas-breadcrumbs, .canvas-multiselect-toolbar, [data-arrow-control-id]'))) {
      const bounds = canvasGeometryRef.current.bounds;
      const displayScale = getCanvasDisplayScale(containerRef.current);
      const point = {
        x: Math.round(((event.clientX - bounds.left) / displayScale - pan.x) / zoom),
        y: Math.round(((event.clientY - bounds.top) / displayScale - pan.y) / zoom)
      };
      event.preventDefault();
      event.stopPropagation();
      setSelectedNodeIds([]);
      setSelectedNodeId(null);
      setSelectedNoteIds([]);
      setSelectedArrowIds([]);
      setDrawingArrow({ start: point, end: point });
      onCollaborationAction?.({ kind: 'arrow-drag', cursor: point, start: point });
      containerRef.current.setPointerCapture?.(event.pointerId);
      return;
    }
    if (!isAbstractSemanticZoom && event.button === 0 && (event.altKey || altDownRef.current) && !event.shiftKey && !canvasLocked
      && containerRef.current?.contains(event.target)
      && !isCardHit
      && !(event.target instanceof Element && event.target.closest('button, input, textarea, select, .node-config, [data-arrow-control-id], .canvas-tools, .canvas-breadcrumbs, .canvas-multiselect-toolbar'))) {
      const initialWire = findNearbyWire(event.clientX, event.clientY, 16);
      const cutIds = new Set();
      if (initialWire) {
        cutIds.add(initialWire.id);
        const wireGroup = [...(canvasWorldRef.current?.querySelectorAll('[data-wire-id]') || [])].find((el) => el.dataset.wireId === initialWire.id);
        const pathElement = wireGroup?.querySelector('.wire-hit-area') || wireGroup?.querySelector('.wire-visible');
        cutWire({ currentTarget: pathElement, clientX: event.clientX, clientY: event.clientY }, initialWire);
      }
      wireCutDragRef.current = {
        active: true,
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
        cutIds
      };
      if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const row = event.target instanceof Element ? event.target.closest('.node-pin-row') : null;
    if (event.button !== 0 || !row || !containerRef.current?.contains(row)) {
      pinDoubleClickRef.current = null;
      if (event.button === 0 && connectingWireRef.current?.clickToConnect && containerRef.current?.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        cancelConnectingWire();
      }
      return;
    }

    const { nodeId, pinId, direction } = row.dataset;
    if (!event.metaKey && !event.ctrlKey) selectNodes([nodeId], nodeId);
    const target = { nodeId, pinId, direction, pinType: row.dataset.pinType };
    const activeWire = connectingWireRef.current;
    if (activeWire?.clickToConnect) {
      event.preventDefault();
      event.stopPropagation();
      pinDoubleClickRef.current = null;
      if (!isLocked && isCompatiblePin(activeWire, target)) {
        connectPins(activeWire, target, activeWire.connectionId);
        setConnectingWire(null);
      } else {
        if (!isLocked && target.nodeId) shakeNode(target.nodeId);
        cancelConnectingWire();
      }
      return;
    }

    const now = performance.now();
    const previous = pinDoubleClickRef.current;
    const isDoubleClick = previous?.nodeId === nodeId && previous.pinId === pinId && previous.direction === direction
      && previous.pointerType === event.pointerType && now - previous.at <= 650 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= 18;
    pinDoubleClickRef.current = isDoubleClick ? null : { nodeId, pinId, direction, pointerType: event.pointerType, at: now, x: event.clientX, y: event.clientY };
    if (!isDoubleClick || isLocked) {
      if (direction === 'output' && !isLocked) {
        event.preventDefault();
        event.stopPropagation();
        pendingPinDragRef.current = {
          nodeId,
          pinId,
          direction,
          pinType: target.pinType,
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY
        };
        setPendingPinDragNodeId(nodeId);
        if (Number.isInteger(event.pointerId)) containerRef.current?.setPointerCapture?.(event.pointerId);
      }
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const originalConnection = direction === 'input'
      ? connections.find((connection) => connection.targetNodeId === nodeId && connection.targetPinId === pinId)
      : null;
    if (direction === 'input' && !originalConnection) return;
    const wireStart = direction === 'input' && originalConnection
      ? {
          nodeId: originalConnection.sourceNodeId,
          pinId: originalConnection.sourcePinId,
          direction: 'output',
          pinType: originalConnection.type || target.pinType
        }
      : target;
    const bounds = canvasGeometryRef.current.bounds;
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const pointer = { x: ((event.clientX - bounds.left) / displayScale - pan.x) / zoom, y: ((event.clientY - bounds.top) / displayScale - pan.y) / zoom };
    const nextWire = {
      ...wireStart,
      startPos: getSocketPosition(wireStart.nodeId, wireStart.pinId, wireStart.direction),
      currentPos: pointer,
      snapTarget: null,
      clickToConnect: true,
      connectionId: originalConnection?.id || null,
      originalConnection: originalConnection || null
    };
    connectingWireRef.current = nextWire;
    setConnectingWire(nextWire);
    onCollaborationAction?.({ kind: 'wire-drag', cursor: pointer, start: getSocketPosition(wireStart.nodeId, wireStart.pinId, wireStart.direction), pinType: wireStart.pinType, nodeId: wireStart.nodeId, pinId: wireStart.pinId, direction: wireStart.direction });
  };

  const cutWire = (event, connection) => {
    if (isAbstractSemanticZoom || isLocked) return;
    if (settings.uiSounds !== false) {
      unlockUiSounds();
      playUiSound('cut');
    }
    onConnectionsChange?.(connections.filter((item) => item.id !== connection.id));
    if (reduceMotion || debugMode && rendererDebug.wireCutAnimation === false) return;
    animateWireCut(event, connection);
  };

  const beginNodeDrag = (event, node) => {
    if (isLocked || event.button !== 0 || spaceDownRef.current || event.target.closest('button, input, textarea, select, [data-pin-id], .node-config')) return;
    if (event.metaKey || event.ctrlKey) {
      const nextIds = selectedNodeIds.includes(node.id) ? selectedNodeIds.filter((id) => id !== node.id) : [...selectedNodeIds, node.id];
      selectNodes(nextIds, nextIds.includes(node.id) ? node.id : nextIds[nextIds.length - 1] || null, { preserveNotes: true });
      return;
    }
    setSelectedNoteIds([]);
    let nextIds = selectedNodeIds;
    if (!selectedNodeIds.includes(node.id)) nextIds = [node.id];
    selectNodes(nextIds, node.id);
    const movingIds = nextIds.includes(node.id) ? nextIds : [node.id];
    if (movingIds.some(isNodeBeingMovedByOther)) return;
    const initialPositions = Object.fromEntries(nodes.filter((item) => movingIds.includes(item.id)).map((item) => [item.id, { x: item.x, y: item.y }]));
    containerRef.current?.setPointerCapture?.(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const startPan = viewportRef.current.pan;
    const altKey = !isAbstractSemanticZoom && (event.altKey || altDownRef.current);
    const shiftKey = event.shiftKey;
    const startDrag = (lockRequest = null, lockGranted = !lockRequest, lockNodeIds = movingIds, cloneOnly = false) => {
      const drag = {
        id: node.id,
        nodeIds: movingIds,
        lockNodeIds,
        initialPositions,
        startX,
        startY,
        startPan,
        initialX: node.x,
        initialY: node.y,
        historyStarted: false,
        altKey,
        shiftKey,
        lockRequest,
        lockGranted,
        cloneOnly
      };
      draggingNodeRef.current = drag;
      setDraggingNode(drag);
    };
    if (!collaborationOnline) {
      startDrag();
      return;
    }
    if (!collaborationReady || typeof onRequestNodeMoveLock !== 'function') {
      arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: 'Reconnect to the shared graph before moving nodes.', type: 'warning' });
      return;
    }
    if (altKey) {
      startDrag(null, false, [], true);
      return;
    }
    const pending = { pointerId: event.pointerId, granted: false, cancelled: false, finalPointer: null };
    let lockRequest;
    try { lockRequest = onRequestNodeMoveLock(movingIds); }
    catch (error) {
      arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: error?.message || 'Could not reserve this node for movement.', type: 'warning' });
      return;
    }
    pendingNodeMoveDragRef.current = pending;
    setNodeMovePending(true);
    startDrag(pending);
    Promise.resolve(lockRequest).then((result) => {
      const granted = result === true || result?.granted === true;
      if (!granted) {
        if (pendingNodeMoveDragRef.current === pending) {
          pendingNodeMoveDragRef.current = null;
          setNodeMovePending(false);
        }
        if (!pending.cancelled) {
          const current = draggingNodeRef.current || pending.drag;
          if (current?.lockRequest === pending) {
            if (current.historyStarted) onHistoryGroupEnd?.();
            if (draggingNodeRef.current === current) {
              draggingNodeRef.current = null;
              setDraggingNode(null);
            }
          }
          arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: result?.message || 'The shared workspace did not grant this node reservation.', type: 'warning' });
        }
        return;
      }
      if (pending.cancelled || pendingNodeMoveDragRef.current !== pending) {
        onReleaseNodeMoveLock?.(movingIds, graphId, projectId);
        return;
      }
      pending.granted = true;
      setNodeMovePending(false);
      if (pending.finalPointer && pending.drag?.lockRequest === pending) {
        draggingNodeRef.current = { ...pending.drag, lockGranted: true };
        pendingNodeMoveDragRef.current = null;
        finishPointerRef.current?.(pending.finalPointer, connectingWireRef.current || connectingWire);
        return;
      }
      const current = draggingNodeRef.current;
      if (current?.lockRequest === pending) {
        const grantedDrag = { ...current, lockGranted: true };
        draggingNodeRef.current = grantedDrag;
        setDraggingNode(grantedDrag);
        if (!grantedDrag.cloned && !isLocked && grantedDrag.cloneRequested) startDragClone(grantedDrag);
        if (pending.finalPointer) {
          pendingNodeMoveDragRef.current = null;
          finishPointerRef.current?.(pending.finalPointer, connectingWireRef.current || connectingWire);
        }
      }
    }).catch((error) => {
      if (pendingNodeMoveDragRef.current === pending) {
        pendingNodeMoveDragRef.current = null;
        setNodeMovePending(false);
      }
      if (!pending.cancelled) {
        const current = draggingNodeRef.current || pending.drag;
        if (current?.lockRequest === pending) {
          if (current.historyStarted) onHistoryGroupEnd?.();
          if (draggingNodeRef.current === current) {
            draggingNodeRef.current = null;
            setDraggingNode(null);
          }
        }
        arcEvents.emit('toast:notify', { title: 'Node movement unavailable', message: error?.message || 'Could not reserve this node for movement.', type: 'warning' });
      }
    });
  };

  const fitView = () => {
    if (textInputPopupOpen()) return;
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds || !nodes.length) { setZoom(1); setPan({ x: 22, y: 18 }); return; }
    const displayScale = getCanvasDisplayScale(containerRef.current);
    const viewWidth = bounds.width / displayScale;
    const viewHeight = bounds.height / displayScale;
    const minX = Math.min(...nodes.map((node) => node.x));
    const minY = Math.min(...nodes.map((node) => node.y));
    const cards = new Map([...(containerRef.current?.querySelectorAll('[data-node-card-id]') || [])].map((card) => [card.dataset.nodeCardId, card]));
    const nodeSize = (node) => {
      const card = cards.get(node.id);
      const bounds = card?.classList.contains('canvas-node-abstract') ? null : card?.getBoundingClientRect();
      const cachedSize = nodeWorldSizeCacheRef.current.sizes.get(node.id);
      return {
        width: bounds?.width ? bounds.width / displayScale / zoom : cachedSize?.width || NODE_WIDTH,
        height: bounds?.height ? bounds.height / displayScale / zoom : cachedSize?.height || estimateNodeCardHeight(node, getNodeDefinition(node))
      };
    };
    const maxX = Math.max(...nodes.map((node) => node.x + nodeSize(node).width));
    const maxY = Math.max(...nodes.map((node) => node.y + nodeSize(node).height));
    const nextZoom = clamp(Math.min((viewWidth - 120) / (maxX - minX + 32), (viewHeight - 120) / (maxY - minY + 32), 1.2), 0.25, 1.2);
    setZoom(nextZoom);
    setPan({ x: (viewWidth - (maxX - minX) * nextZoom) / 2 - minX * nextZoom, y: (viewHeight - (maxY - minY) * nextZoom) / 2 - minY * nextZoom });
  };

  const focusWorldPoint = useCallback((x, y) => {
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    const scale = getCanvasDisplayScale(containerRef.current);
    setPan({ x: bounds.width / scale / 2 - x * zoom, y: bounds.height / scale / 2 - y * zoom });
  }, [zoom]);

  const canvasFindResults = useMemo(() => {
    const query = canvasFindQuery.trim();
    if (!query) return { results: [], error: '' };
    let expression;
    try {
      const source = canvasFindRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expression = new RegExp(source, `gu${canvasFindCaseSensitive ? '' : 'i'}`);
    } catch (error) {
      return { results: [], error: error instanceof Error ? error.message : 'Invalid regular expression' };
    }
    const results = [];
    for (const node of nodes) {
      const definition = getNodeDefinition(node);
      const content = [
        node.id, node.label, definition?.label, definition?.category, node.type,
        ...(definition?.inputs || []).map((pin) => pin.label),
        ...(definition?.outputs || []).map((pin) => pin.label),
        JSON.stringify(node.data || {})
      ]
        .filter((value) => typeof value === 'string' && value.length)
        .join('\n');
      expression.lastIndex = 0;
      let match = expression.exec(content);
      while (match) {
        const start = match.index;
        const end = start + match[0].length;
        const isWord = (character) => Boolean(character && /[\p{L}\p{N}_]/u.test(character));
        if (!canvasFindWholeWord || (!isWord(content[start - 1]) && !isWord(content[end]))) {
          results.push(node);
          break;
        }
        if (!expression.global) break;
        if (match[0].length === 0) expression.lastIndex += 1;
        match = expression.exec(content);
      }
    }
    return { results, error: '' };
  }, [canvasFindQuery, canvasFindCaseSensitive, canvasFindWholeWord, canvasFindRegex, nodes, getNodeDefinition]);
  const canvasFindResultIds = useMemo(() => new Set(canvasFindResults.results.map((node) => node.id)), [canvasFindResults.results]);
  const canvasFindCurrentNodeId = canvasFindOpen && canvasFindQuery.trim()
    ? canvasFindResults.results[canvasFindIndex]?.id
    : undefined;

  const navigateCanvasFind = useCallback((direction) => {
    const results = canvasFindResults.results;
    if (!results.length) {
      setCanvasFindIndex(-1);
      return;
    }
    const nextIndex = canvasFindIndex < 0
      ? (direction > 0 ? 0 : results.length - 1)
      : (canvasFindIndex + direction + results.length) % results.length;
    setCanvasFindIndex(nextIndex);
    const node = results[nextIndex];
    setSelectedNodeId(node.id);
    setSelectedNodeIds([node.id]);
    setSelectedNoteIds([]);
    const size = nodeWorldSizeCacheRef.current.sizes.get(node.id);
    focusWorldPoint(node.x + (size?.width || NODE_WIDTH) / 2, node.y + (size?.height || estimateNodeCardHeight(node, getNodeDefinition(node))) / 2);
  }, [canvasFindResults, canvasFindIndex, focusWorldPoint, getNodeDefinition]);

  useEffect(() => {
    if (!canvasFindOpen) return undefined;
    const frame = window.requestAnimationFrame(() => canvasFindInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [canvasFindOpen]);

  useEffect(() => {
    if (!isActive) return undefined;
    const closeCanvasFind = () => setCanvasFindOpen(false);
    window.addEventListener('arc:canvas-find-close', closeCanvasFind);
    return () => window.removeEventListener('arc:canvas-find-close', closeCanvasFind);
  }, [isActive]);

  useEffect(() => {
    setCanvasFindIndex((current) => current >= canvasFindResults.results.length ? -1 : current);
  }, [canvasFindResults.results.length]);

  useEffect(() => {
    if (!canvasFindOpen) return undefined;
    const dismissOutside = (event) => {
      if (event.target instanceof Element && !event.target.closest('.canvas-tools')) setCanvasFindOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [canvasFindOpen]);

  useEffect(() => {
    if (!isActive) return undefined;
    const onKeyDown = (event) => {
      if (typeof event.key !== 'string') return;
      if (event.defaultPrevented) return;
      const command = event.metaKey || event.ctrlKey;
      const target = event.target;
      const isEditing = target instanceof HTMLElement && (
        target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      );
      if (canvasFindOpen && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setCanvasFindOpen(false);
        return;
      }
      const isCanvasTarget = target instanceof HTMLElement && Boolean(target.closest('.node-canvas'));
      if (command && !event.altKey && event.key.toLowerCase() === 'f' && (!isEditing || isCanvasTarget)) {
        event.preventDefault();
        if (canvasFindOpen) {
          canvasFindInputRef.current?.focus();
          canvasFindInputRef.current?.select();
          return;
        }
        setCanvasFindQuery('');
        setCanvasFindIndex(-1);
        setContextMenu(null);
        setCanvasFindOpen(true);
        return;
      }
      if (canvasFindOpen && command && !event.altKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        navigateCanvasFind(event.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, canvasFindOpen, navigateCanvasFind]);

  const handledFollowRequestRef = useRef(null);
  useEffect(() => {
    if (!followRequest || followRequest.graphId !== graphId || handledFollowRequestRef.current === followRequest.requestId) return;
    const peer = remoteActions.find((item) => item.graphId === graphId && item.userId === followRequest.userId && item.action?.cursor
      && Number.isFinite(item.action.cursor.x) && Number.isFinite(item.action.cursor.y));
    if (!peer) return;
    const frame = window.requestAnimationFrame(() => {
      if (handledFollowRequestRef.current === followRequest.requestId) return;
      focusWorldPoint(peer.action.cursor.x, peer.action.cursor.y);
      handledFollowRequestRef.current = followRequest.requestId;
      onFollowComplete?.(followRequest.requestId);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [followRequest, focusWorldPoint, graphId, onFollowComplete, remoteActions]);

  const activeCanvasNodeId = containerRef.current?.ownerDocument?.activeElement?.closest?.('[data-node-card-id]')?.dataset.nodeCardId || '';
  const semanticFullDetailNodeIds = useMemo(() => {
    const ids = new Set([
      selectedNodeId,
      activeCanvasNodeId,
      hoveredCanvasNode?.id,
      pendingPinDragNodeId,
      connectingWire?.nodeId,
      connectingWire?.snapTarget?.nodeId,
      connectingWire?.originalConnection?.sourceNodeId,
      connectingWire?.originalConnection?.targetNodeId,
      contextMenu?.nodeId,
      focusRequest?.nodeId
    ]);
    ids.delete(null);
    ids.delete(undefined);
    ids.delete('');
    return ids;
  }, [selectedNodeId, activeCanvasNodeId, hoveredCanvasNode?.id, pendingPinDragNodeId, connectingWire?.nodeId, connectingWire?.snapTarget?.nodeId, connectingWire?.originalConnection?.sourceNodeId, connectingWire?.originalConnection?.targetNodeId, contextMenu?.nodeId, focusRequest?.nodeId]);
  const isAbstractSemanticNode = useCallback(() => isAbstractSemanticZoom, [isAbstractSemanticZoom]);
  const abstractSocketOffsetsByNode = useMemo(() => {
    const result = new Map();
    for (const node of nodes) {
      const definition = nodeDefinitionsById.get(node.id);
      const directions = {};
      for (const [direction, connectionsByPin, pins] of [
        ['input', connectionByNodePin.incoming, definition?.inputs || []],
        ['output', connectionByNodePin.outgoing, definition?.outputs || []]
      ]) {
        const connectedPins = connectionsByPin.get(node.id);
        const orderedPinIds = [...new Set([
          ...pins.map((pin) => pin.id),
          ...(connectedPins?.keys() || [])
        ])];
        const pinOrder = new Map(pins.map((pin, index) => [pin.id, index]));
        orderedPinIds.sort((left, right) => (pinOrder.get(left) ?? Number.MAX_SAFE_INTEGER)
          - (pinOrder.get(right) ?? Number.MAX_SAFE_INTEGER));
        directions[direction] = new Map(orderedPinIds.map((pinId, index) => [
          pinId,
          CANVAS_SEMANTIC_ZOOM.abstractNodeHeight
            * (0.16 + 0.68 * ((index + 1) / (orderedPinIds.length + 1)))
        ]));
      }
      result.set(node.id, directions);
    }
    return result;
  }, [nodes, connectionByNodePin, nodeDefinitionsById]);
  const getAbstractSocketPosition = useCallback((nodeId, pinId, direction) => {
    const position = localNodePositionById?.get(nodeId) || remoteNodePositionById.get(nodeId) || nodePositionById.get(nodeId);
    const node = nodeById.get(nodeId);
    if (!position || !node) return getSocketPosition(nodeId, pinId, direction);
    const socket = getSocketPosition(nodeId, pinId, direction);
    const cardHeight = nodeWorldSizeCacheRef.current.sizes.get(nodeId)?.height
      || estimateNodeCardHeight(node, nodeDefinitionsById.get(nodeId));
    const socketOffset = abstractSocketOffsetsByNode.get(nodeId)?.[direction]?.get(pinId)
      ?? getSemanticSocketOffset(socket.y - position.y, cardHeight);
    const scale = abstractNodeScalesById.get(nodeId) || 1;
    return {
      x: position.x + CANVAS_SEMANTIC_ZOOM.abstractNodeInset * scale
        + (direction === 'output' ? CANVAS_SEMANTIC_ZOOM.abstractNodeWidth * scale : 0),
      y: position.y + getSemanticNodeTop() + socketOffset * scale
    };
  }, [getSocketPosition, nodeById, nodePositionById, nodeDefinitionsById, localNodePositionById, remoteNodePositionById, abstractNodeScalesById, abstractSocketOffsetsByNode, nodeBoundsRevision]);
  const getWirePreviewStart = (wire) => isAbstractSemanticZoom
    ? getCanvasAbstractWireStartPosition(wire, getAbstractSocketPosition)
    : wire.startPos || wire.start;
  const computePath = (x1, y1, x2, y2, style = wireStyle) => {
    if (style === 'straight') return `M ${x1} ${y1} L ${x2} ${y2}`;
    const curve = Math.max(Math.abs(x2 - x1) * 0.5, 52);
    return `M ${x1} ${y1} C ${x1 + curve} ${y1}, ${x2 - curve} ${y2}, ${x2} ${y2}`;
  };
  const getWireGeometry = useCallback((connection) => {
    const start = isAbstractSemanticNode(connection.sourceNodeId)
      ? getAbstractSocketPosition(connection.sourceNodeId, connection.sourcePinId, 'output')
      : getSocketPosition(connection.sourceNodeId, connection.sourcePinId, 'output');
    const end = isAbstractSemanticNode(connection.targetNodeId)
      ? getAbstractSocketPosition(connection.targetNodeId, connection.targetPinId, 'input')
      : getSocketPosition(connection.targetNodeId, connection.targetPinId, 'input');
    const geometryWireStyle = isAbstractSemanticZoom ? 'straight' : wireStyle;
    const cached = wireGeometryCacheRef.current.get(connection.id);
    if (cached && cached.start.x === start.x && cached.start.y === start.y
      && cached.end.x === end.x && cached.end.y === end.y && cached.wireStyle === geometryWireStyle) return cached;
    const path = computePath(start.x, start.y, end.x, end.y, geometryWireStyle);
    const curve = geometryWireStyle === 'straight' ? 0 : Math.max(Math.abs(end.x - start.x) * 0.5, 52);
    const split = geometryWireStyle === 'straight'
      ? (() => {
          const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
          return {
            mid,
            leftPath: `M ${start.x} ${start.y} L ${mid.x} ${mid.y}`,
            rightPath: `M ${mid.x} ${mid.y} L ${end.x} ${end.y}`
          };
        })()
      : splitCubicBezier(start.x, start.y, start.x + curve, start.y, end.x - curve, end.y, end.x, end.y);
    const conversionMarkerPadding = 8;
    const geometry = {
      start,
      end,
      path,
      mid: split.mid,
      leftPath: split.leftPath ?? split.left,
      rightPath: split.rightPath ?? split.right,
      curve,
      wireStyle: geometryWireStyle,
      bounds: {
        left: Math.min(start.x, end.x, start.x + curve, end.x - curve, split.mid.x - conversionMarkerPadding),
        top: Math.min(start.y, end.y, split.mid.y - conversionMarkerPadding),
        right: Math.max(start.x, end.x, start.x + curve, end.x - curve, split.mid.x + conversionMarkerPadding),
        bottom: Math.max(start.y, end.y, split.mid.y + conversionMarkerPadding)
      }
    };
    wireGeometryCacheRef.current.set(connection.id, geometry);
    return geometry;
  }, [getSocketPosition, getAbstractSocketPosition, isAbstractSemanticNode, isAbstractSemanticZoom, wireStyle]);
  useEffect(() => {
    const connectionIds = new Set(connections.map((connection) => connection.id));
    for (const id of wireGeometryCacheRef.current.keys()) if (!connectionIds.has(id)) wireGeometryCacheRef.current.delete(id);
  }, [connections]);
  const arrowMarkerId = `canvas-arrow-head-${String(projectId || 'default').replace(/[^a-zA-Z0-9_-]/g, '')}-${String(graphId || 'active').replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const getArrowMarkerId = (id) => `${arrowMarkerId}-${String(id).replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const openContextMenu = (event) => {
    contextMenuDismissedEventRef.current = null;
    event.preventDefault();
    event.stopPropagation();
    if (rightPanMovedRef.current) { rightPanMovedRef.current = false; rightPanOriginRef.current = null; return; }
    rightPanOriginRef.current = null;
    if (settings.canvasRightClickPan && event.button === 2 && isCanvasBackgroundTarget(event.target)) return;
    if (event.target.closest?.('.canvas-tools, .canvas-breadcrumbs')) return;
    const nodeCard = event.target.closest?.('[data-node-card-id]');
    const noteCard = event.target.closest?.('[data-note-id]');
    const arrowPath = event.target.closest?.('[data-arrow-id]');
    const arrowControl = event.target.closest?.('[data-arrow-control-id]');
    const tagGroupElement = event.target.closest?.('[data-tag-group-id]');
    const wireGroup = event.target.closest?.('[data-wire-id]');
    const indexedWire = isAbstractSemanticZoom || wireGroup || nodeCard || noteCard || arrowPath || arrowControl || tagGroupElement
      ? null
      : findNearbyWire(event.clientX, event.clientY);
    const nodeId = nodeCard?.dataset.nodeCardId || null;
    const noteId = noteCard?.dataset.noteId || null;
    const arrowId = arrowPath?.dataset.arrowId || arrowControl?.dataset.arrowControlId || null;
    const groupId = tagGroupElement?.dataset.tagGroupId || null;
    if (nodeId && !selectedNodeIds.includes(nodeId)) selectNodes([nodeId], nodeId);
    if (noteId && !selectedNoteIds.includes(noteId)) selectNotes([noteId]);
    const menuNodeIds = nodeId
      ? selectedNodeIds.includes(nodeId) ? selectedNodeIds : [nodeId]
      : selectedNodeIds;
    const menuNodeId = nodeId || (selectedNodeIds.length > 1
      ? selectedNodeIds.includes(selectedNodeId) ? selectedNodeId : selectedNodeIds.at(-1)
      : null);
    if (arrowId) {
      const nextArrowIds = selectedArrowIds.includes(arrowId) ? selectedArrowIds : [arrowId];
      if (!selectedArrowIds.includes(arrowId)) {
        setSelectedNodeIds([]);
        setSelectedNodeId(null);
        setSelectedNoteIds([]);
        setSelectedArrowIds(nextArrowIds);
      }
      onCollaborationAction?.({ kind: 'selection', selectedNodeIds: [], selectedNoteIds: [], selectedArrowIds: nextArrowIds });
    }
    setContextMenu({
      x: Math.max(8, event.clientX),
      y: Math.max(8, event.clientY),
      position: (() => {
        const bounds = canvasGeometryRef.current.bounds;
        const displayScale = getCanvasDisplayScale(containerRef.current);
        return { x: Math.round(((event.clientX - bounds.left) / displayScale - pan.x) / zoom), y: Math.round(((event.clientY - bounds.top) / displayScale - pan.y) / zoom) };
      })(),
      nodeId: menuNodeId,
      noteId,
      arrowId,
      arrowIds: arrowId ? (selectedArrowIds.includes(arrowId) ? selectedArrowIds : [arrowId]) : selectedArrowIds,
      nodeIds: menuNodeIds,
      groupId,
      wireId: isAbstractSemanticZoom ? null : wireGroup?.dataset.wireId || indexedWire?.id || null,
      node: menuNodeId ? nodes.find((node) => node.id === menuNodeId) : null
    });
  };

  const addNote = (position) => {
    if (isLocked) return;
    const now = new Date().toISOString();
    onNotesChange?.([...notes, { id: `note_${crypto.randomUUID()}`, x: position.x, y: position.y, text: '', color: '#f6d365', locked: false, createdAt: now, createdBy: currentUser?.username || 'Unknown', createdById: currentUser?.id || '', createdByRole: currentUser?.role || 'viewer', editedAt: now, editedBy: currentUser?.username || 'Unknown' }]);
    setContextMenu(null);
  };

  const updateNote = (noteId, patch) => onNotesChange?.(notes.map((note) => note.id === noteId ? { ...note, ...patch, editedAt: new Date().toISOString(), editedBy: currentUser?.username || 'Unknown' } : note));
  const isNoteBeingEditedByOther = (noteId) => {
    const lock = noteEditLocks[noteId];
    return Boolean(collaborationOnline && lock && (lock.userId !== currentUser?.id || lock.clientId !== collaborationClientId));
  };
  const gridSize = GRID_SIZE;
  const viewportZoom = viewportRef.current.zoom;
  const gridPatternSize = getCanvasGridPatternSize(viewportZoom, gridSize);
  const gridScreenSize = gridPatternSize * viewportZoom;
  const gridDotSize = Math.max(1.2, 0.7 / viewportZoom) * viewportZoom;
  const gridBackgroundX = getCanvasGridBackgroundOffset(viewportRef.current.pan.x, gridScreenSize);
  const gridBackgroundY = getCanvasGridBackgroundOffset(viewportRef.current.pan.y, gridScreenSize);
  const inputConnectionByNodePin = connectionByNodePin.incoming;
  const tagGroupLayouts = useMemo(() => tagGroups.map((group) => {
    const members = nodes.filter((node) => (group.nodeIds || []).includes(node.id));
    const noteMembers = notes.filter((note) => (group.noteIds || []).includes(note.id));
    if (!members.length && !noteMembers.length) return null;
    const isShiftHeld = Boolean(draggingNode?.shiftKey);
    const measuredNodes = members.map((node) => {
      const cachedSize = nodeWorldSizeCacheRef.current.sizes.get(node.id);
      const isDragging = draggingNode && (draggingNode.nodeIds || [draggingNode.id]).includes(node.id);
      let posX = node.x;
      let posY = node.y;
      if (isDragging) {
        if (isShiftHeld) {
          const initial = draggingNode.initialPositions?.[node.id];
          posX = initial?.x ?? node.x;
          posY = initial?.y ?? node.y;
        } else {
          posX = node.x + (draggingNode.deltaX || 0);
          posY = node.y + (draggingNode.deltaY || 0);
        }
      }
      const fallbackSize = { width: NODE_WIDTH, height: estimateNodeCardHeight(node, getNodeDefinition(node)) };
      const displaySize = getCanvasNodeDisplaySize({
        isAbstract: isAbstractSemanticZoom,
        abstractScale: abstractNodeScalesById.get(node.id),
        renderedSize: nodeWorldSizeCacheRef.current.renderedSizes.get(node.id),
        cachedSize,
        fallbackSize
      });
      return { x: posX, y: posY, width: displaySize?.width || NODE_WIDTH, height: displaySize?.height || fallbackSize.height };
    });
    const measured = measuredNodes.length ? measuredNodes : noteMembers.map((note) => ({ x: note.x, y: note.y, width: 224, height: 156 }));
    const side = 28;
    const topPadding = 42;
    const left = Math.min(...measured.map((item) => item.x)) - side;
    const top = Math.min(...measured.map((item) => item.y)) - topPadding;
    const right = Math.max(...measured.map((item) => item.x + item.width)) + side;
    const bottom = Math.max(...measured.map((item) => item.y + item.height)) + side;
    return {
      ...group,
      left,
      top,
      width: right - left,
      height: bottom - top,
      layoutNodeCount: members.length,
      layoutItemCount: members.length + noteMembers.length
    };
  }).filter(Boolean), [tagGroups, nodes, notes, wireLayoutRevision, nodeBoundsRevision, getNodeDefinition, draggingNode, isAbstractSemanticZoom, abstractNodeScalesById]);
  const nearbyTagGroups = (nodeIds) => {
    const selectedNodes = nodes.filter((node) => nodeIds.includes(node.id));
    if (!selectedNodes.length) return [];
    const nearbyLimit = NODE_WIDTH * 2.5;
    return tagGroupLayouts.map((group) => {
      const distance = Math.min(...selectedNodes.map((node) => {
        const nodeHeight = nodeWorldSizeCacheRef.current.sizes.get(node.id)?.height || estimateNodeCardHeight(node, getNodeDefinition(node));
        const dx = Math.max(group.left - (node.x + NODE_WIDTH), 0, node.x - (group.left + group.width));
        const dy = Math.max(group.top - (node.y + nodeHeight), 0, node.y - (group.top + group.height));
        return Math.hypot(dx, dy);
      }));
      return { group, distance };
    }).filter(({ distance }) => distance <= nearbyLimit)
      .sort((a, b) => a.distance - b.distance || a.group.name.localeCompare(b.group.name))
      .slice(0, 10)
      .map(({ group }) => group);
  };
  const tagGroupContainsNote = (group, note) => {
    if (!(group.noteIds || []).includes(note.id)) return false;
    const layout = tagGroupLayouts.find((item) => item.id === group.id);
    if (!layout) return false;
    const hasNodeMembers = nodes.some((node) => (group.nodeIds || []).includes(node.id));
    if (!hasNodeMembers) return true;
    const centerX = note.x + 112;
    const centerY = note.y + 78;
    return centerX >= layout.left && centerX <= layout.left + layout.width
      && centerY >= layout.top && centerY <= layout.top + layout.height;
  };
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const bounds = canvasGeometryRef.current.bounds;
    if (!bounds) return;
    const displayScale = getCanvasDisplayScale(container);
    const centerX = (bounds.width / displayScale / 2 - pan.x) / zoom;
    const centerY = (bounds.height / displayScale / 2 - pan.y) / zoom;
    const section = tagGroupLayouts
      .filter((group) => centerX >= group.left && centerX <= group.left + group.width && centerY >= group.top && centerY <= group.top + group.height)
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];
    setViewportSectionId((current) => current === (section?.id || null) ? current : section?.id || null);
  }, [pan, zoom, tagGroupLayouts, wireLayoutRevision]);
  const previousConnectedInputIdsRef = useRef(new Map());
  const connectedInputIds = useMemo(() => {
    const previous = previousConnectedInputIdsRef.current;
    const byNode = new Map();
    for (const connection of connections) {
      if (!byNode.has(connection.targetNodeId)) byNode.set(connection.targetNodeId, new Set());
      byNode.get(connection.targetNodeId).add(connection.targetPinId);
    }
    for (const [nodeId, pins] of byNode) {
      const oldPins = previous.get(nodeId);
      if (oldPins && oldPins.size === pins.size && [...pins].every((pinId) => oldPins.has(pinId))) byNode.set(nodeId, oldPins);
    }
    previousConnectedInputIdsRef.current = byNode;
    return byNode;
  }, [connections]);
  const { baseConnections, elevatedConnections, relatedNodeIds } = useMemo(() => {
    if (!selectedNodeIds.length) return { baseConnections: connections, elevatedConnections: [], relatedNodeIds: new Set() };
    const selectedIds = new Set(selectedNodeIds);
    const relatedIds = new Set(selectedNodeIds);
    const base = [];
    const elevated = [];
    for (const connection of connections) {
      if (selectedIds.has(connection.sourceNodeId) || selectedIds.has(connection.targetNodeId)) {
        elevated.push(connection);
        relatedIds.add(connection.sourceNodeId);
        relatedIds.add(connection.targetNodeId);
      } else {
        base.push(connection);
      }
    }
    return { baseConnections: base, elevatedConnections: elevated, relatedNodeIds: relatedIds };
  }, [connections, selectedNodeIds]);
const previewOutput = (node, outputId, seen = new Set()) => {
  if (!node || seen.has(node.id) || seen.size > 24) return undefined;
  const nextSeen = new Set(seen).add(node.id);
  const data = node.data || {};
  if (node.type.startsWith('event_') || node.type === 'function_input' || node.type === 'function_call') return undefined;
  if (node.type === 'value_text' || node.type === 'value_number' || node.type === 'value_boolean') return data.value ?? (node.type === 'value_boolean');
  if (node.type === 'variable_get') return canvasGraphVariables.find((item) => item.id === data.variableId)?.initialValue;
  const definition = getNodeDefinition(node);
  const input = (id, fallback) => {
    const wire = inputConnectionByNodePin.get(node.id)?.get(id);
    if (wire) return previewOutput(nodeById.get(wire.sourceNodeId), wire.sourcePinId, nextSeen);
    return data[id] ?? fallback;
  };
  if (node.type.startsWith('math_')) {
    const a = Number(input('a', 0)); const b = Number(input('b', 0)); const value = Number(input('value', 0));
    const listValues = (definition.inputs || []).filter((pin) => ['a', 'b', 'c', 'd'].includes(pin.id) || /^value_\d+$/.test(pin.id)).map((pin) => Number(input(pin.id, 0)) || 0);
    const operations = { math_add: listValues.reduce((sum, item) => sum + item, 0), math_subtract: listValues.slice(1).reduce((total, item) => total - item, listValues[0] || 0), math_sum: listValues.reduce((sum, item) => sum + item, 0), math_average: listValues.length ? listValues.reduce((sum, item) => sum + item, 0) / listValues.length : 0, math_multiply: a * b, math_divide: b ? a / b : 0, math_modulo: b ? a % b : 0, math_power: a ** b, math_min: Math.min(a, b), math_max: Math.max(a, b), math_abs: Math.abs(value), math_sqrt: value >= 0 ? Math.sqrt(value) : 0, math_round: Number(value.toFixed(Math.max(0, Math.min(12, Number(data.precision) || 0)))), math_floor: Math.floor(value), math_ceil: Math.ceil(value), math_sin: Math.sin(value), math_cos: Math.cos(value), math_tan: Math.tan(value), math_asin: Math.asin(value), math_acos: Math.acos(value), math_atan: Math.atan(value), math_log: value > 0 ? Math.log(value) : 0, math_log10: value > 0 ? Math.log10(value) : 0, math_exp: Math.exp(value), math_sign: Math.sign(value), math_clamp: Math.min(Number(input('max', 1)), Math.max(Number(input('min', 0)), value)), math_lerp: Number(input('a', 0)) + (Number(input('b', 1)) - Number(input('a', 0))) * Number(input('t', 0.5)), math_compare: ({ less_than: a < b, less_or_equal: a <= b, equal: a === b, not_equal: a !== b, greater_or_equal: a >= b, greater_than: a > b }[data.operation || 'less_than']) };
    if (node.type === 'math_constant') return ({ pi: Math.PI, tau: Math.PI * 2, e: Math.E, golden_ratio: (1 + Math.sqrt(5)) / 2, sqrt_two: Math.SQRT2 }[data.constant || 'pi']);
    const result = operations[node.type];
    return Number.isFinite(result) ? result : undefined;
  }
  if (node.type === 'logic_not') return !input('value', false);
  if (node.type === 'logic_and') return Boolean(input('a', false)) && Boolean(input('b', false));
  if (node.type === 'logic_or') return Boolean(input('a', false)) || Boolean(input('b', false));
  if (node.type === 'logic_xor') return Boolean(input('a', false)) !== Boolean(input('b', false));
  if (node.type === 'data_text_uppercase') return String(input('text', '')).toLocaleUpperCase();
  if (node.type === 'data_text_lowercase') return String(input('text', '')).toLocaleLowerCase();
  if (node.type === 'data_text_trim') return String(input('text', '')).trim();
  if (node.type === 'data_check_value') {
    const value = input('value', undefined); const fallback = input('fallback', '');
    const state = value === undefined ? 'missing' : value === null ? 'null' : typeof value === 'string' && !value.trim() ? 'empty' : 'value';
    return ({ value: state === 'value' ? value : fallback, state, is_missing: state === 'missing', is_null: state === 'null', is_empty: state === 'empty', has_value: state === 'value' })[outputId];
  }
  if (node.type === 'data_array_get') {
    const array = input('array', []); const index = Math.trunc(Number(input('index', 0))); const found = Array.isArray(array) && index >= 0 && index < array.length;
    return ({ value: found ? array[index] : null, found })[outputId];
  }
  if (node.type === 'data_object_get' || node.type === 'data_get_value_by_path') {
    const source = input(node.type === 'data_object_get' ? 'object' : 'value', {});
    const path = node.type === 'data_object_get' ? String(input('key', '')) : String(input('path', ''));
    if (node.type === 'data_object_get') {
      const exists = Boolean(path) && source != null && Object.hasOwn(Object(source), path);
      return ({ value: exists ? source[path] : null, exists })[outputId];
    }
    const keys = path.match(/(?:^|\.)([A-Za-z_$][A-Za-z0-9_$-]*)|\[(?:([0-9]+)|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\]/g);
    let current = source; let exists = Boolean(path);
    if (!keys || keys.join('').replace(/^\./, '') !== path.replace(/^\./, '')) exists = false;
    for (const token of keys || []) {
      const key = /\[(\d+)\]/.exec(token)?.[1] ?? /\["((?:\\.|[^"\\])*)"\]/.exec(token)?.[1] ?? /\['((?:\\.|[^'\\])*)'\]/.exec(token)?.[1] ?? token.replace(/^\./, '');
      if (['__proto__', 'prototype', 'constructor'].includes(key) || current == null || !Object.hasOwn(Object(current), key)) { exists = false; break; }
      current = current[key];
    }
    const fallback = input('fallback', '');
    return ({ value: exists ? current : fallback, exists })[outputId];
  }
  if (node.type === 'data_find_array_item' || node.type === 'data_filter_array') {
    const array = input('array', []); const items = Array.isArray(array) ? array : []; const path = String(input('path', '') || ''); const wanted = input('value', '');
    const select = (item) => {
      if (!path) return { exists: true, value: item };
      const tokens = path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean); let value = item;
      for (const key of tokens) { if (['__proto__', 'prototype', 'constructor'].includes(key) || value == null || !Object.hasOwn(Object(value), key)) return { exists: false, value: undefined }; value = value[key]; }
      return { exists: true, value };
    };
    if (node.type === 'data_find_array_item') { const index = items.findIndex((item) => { const found = select(item); return found.exists && Object.is(found.value, wanted); }); return ({ item: index >= 0 ? items[index] : null, index, found: index >= 0 })[outputId]; }
    const operator = String(input('operator', 'equals')); const filtered = items.filter((item) => { const actual = select(item); const value = actual.value; if (operator === 'exists') return actual.exists; if (!actual.exists) return false; if (operator === 'not_equals') return !Object.is(value, wanted); if (operator === 'contains') return typeof value === 'string' ? value.includes(String(wanted)) : Array.isArray(value) && value.some((entry) => Object.is(entry, wanted)); if (operator === 'starts_with') return typeof value === 'string' && value.startsWith(String(wanted)); if (operator === 'ends_with') return typeof value === 'string' && value.endsWith(String(wanted)); if (operator === 'greater_than') return value > wanted; if (operator === 'greater_or_equal') return value >= wanted; if (operator === 'less_than') return value < wanted; if (operator === 'less_or_equal') return value <= wanted; if (operator === 'is_empty') return value == null || value === '' || Array.isArray(value) && !value.length || typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length; return Object.is(value, wanted); }); return ({ array: filtered, count: filtered.length })[outputId];
  }
  if (definition?.inputs?.some((pin) => pin.id === outputId)) return undefined;
  return undefined;
};

  const nodeSpatialIndex = useMemo(() => createCanvasSpatialIndex(nodes, (node) => {
    return {
      left: node.x,
      top: node.y,
      right: node.x + NODE_WIDTH,
      bottom: node.y + Math.max(SPATIAL_NODE_HEIGHT, estimateCulledNodeHeight(node, nodeDefinitionsById.get(node.id)))
    };
  }), [nodes, nodeDefinitionInputsToken, nodeDefinitionsById]);
  const visibleCanvasNodeIds = useMemo(() => {
    const queryInputs = [nodes, nodeById, nodeSpatialIndex, nodeDefinitionsById, remoteNodePositionById, localNodePositionById, remoteActions, selectedNodeIds, draggingNode?.id, draggingNode?.nodeIds, connectingWire?.nodeId, connectingWire?.snapTarget?.nodeId, connectingWire?.originalConnection, contextMenu?.nodeId, contextMenu?.nodeIds, activeCanvasNodeId, focusRequest?.requestId, focusRequest?.nodeId, wireLayoutRevision, nodeBoundsRevision, graphId, projectId, isWheelZooming, debugMode, rendererDebug.nodeCullThreshold, rendererDebug.nodeCullOverscan, rendererDebug.zoomCullBuffer];
    const previousQueryInputs = visibleNodeQueryInputsRef.current;
    const nodeCullThreshold = debugMode && Number.isFinite(Number(rendererDebug.nodeCullThreshold))
      ? clamp(Number(rendererDebug.nodeCullThreshold), 0, 2000)
      : LARGE_GRAPH_NODE_LIMIT;
    if (nodes.length <= nodeCullThreshold) {
      visibleNodeIdsCacheRef.current = null;
      visibleNodeCullBoundsRef.current = null;
      visibleNodeQueryInputsRef.current = queryInputs;
      return null;
    }
    const container = containerRef.current;
    if (!container && typeof window === 'undefined') {
      visibleNodeIdsCacheRef.current = null;
      visibleNodeCullBoundsRef.current = null;
      visibleNodeQueryInputsRef.current = queryInputs;
      return null;
    }
    const bounds = canvasGeometryRef.current.bounds;
    const displayScale = getCanvasDisplayScale();
    const viewWidth = (bounds?.width || window.innerWidth) / displayScale;
    const viewHeight = (bounds?.height || window.innerHeight) / displayScale;
    if (!(viewWidth > 0 && viewHeight > 0 && zoom > 0)) {
      visibleNodeIdsCacheRef.current = null;
      visibleNodeCullBoundsRef.current = null;
      visibleNodeQueryInputsRef.current = queryInputs;
      return null;
    }
    const normalOverscan = debugMode && Number(rendererDebug.nodeCullOverscan) > 0
      ? clamp(Number(rendererDebug.nodeCullOverscan), 0, 5000)
      : Math.max(NODE_CULL_OVERSCAN_MIN, Math.min(NODE_CULL_OVERSCAN_MAX, Math.max(viewWidth, viewHeight) * 0.68));
    const zoomCullBuffer = debugMode ? clamp(Number(rendererDebug.zoomCullBuffer ?? ZOOM_CULL_BUFFER), 0, 3000) : ZOOM_CULL_BUFFER;
    const { visibleOverscan, zoomBuffer } = getCanvasCullInsets(normalOverscan, zoom, isWheelZooming, zoomCullBuffer);
    const visibleBounds = {
      left: -pan.x / zoom - visibleOverscan,
      top: -pan.y / zoom - visibleOverscan,
      right: (viewWidth - pan.x) / zoom + visibleOverscan,
      bottom: (viewHeight - pan.y) / zoom + visibleOverscan
    };
    const sameQueryInputs = previousQueryInputs
      && queryInputs.length === previousQueryInputs.length
      && queryInputs.every((value, index) => value === previousQueryInputs[index]);
    if (sameQueryInputs && visibleNodeIdsCacheRef.current
      && boundsContain(visibleNodeCullBoundsRef.current, visibleBounds)) return visibleNodeIdsCacheRef.current;
    visibleNodeQueryInputsRef.current = queryInputs;
    const overscan = visibleOverscan + zoomBuffer;
    const left = -pan.x / zoom - overscan;
    const top = -pan.y / zoom - overscan;
    const right = (viewWidth - pan.x) / zoom + overscan;
    const bottom = (viewHeight - pan.y) / zoom + overscan;
    visibleNodeCullBoundsRef.current = { left, top, right, bottom };
    const pinnedIds = new Set([
      ...selectedNodeIds,
      ...(draggingNode?.nodeIds || []),
      draggingNode?.id,
      ...(contextMenu?.nodeIds || []),
      contextMenu?.nodeId,
      connectingWire?.nodeId,
      connectingWire?.snapTarget?.nodeId,
      connectingWire?.originalConnection?.sourceNodeId,
      connectingWire?.originalConnection?.targetNodeId,
      activeCanvasNodeId,
      focusRequest?.requestId !== handledFocusRequestRef.current ? focusRequest?.nodeId : null
    ].filter((id) => typeof id === 'string' && id));
    for (const peer of remoteActions) {
      const action = peer.action;
      if (!action) continue;
      if (Array.isArray(action.selectedNodeIds)) for (const id of action.selectedNodeIds) if (typeof id === 'string') pinnedIds.add(id);
      if (action.kind === 'node-drag') {
        for (const id of action.nodeIds || []) if (typeof id === 'string') pinnedIds.add(id);
        for (const position of action.nodePositions || []) if (typeof position?.id === 'string') pinnedIds.add(position.id);
      }
      if (action.kind === 'node-edit' && typeof action.nodeId === 'string') pinnedIds.add(action.nodeId);
      if (action.kind === 'wire-drag') {
        if (typeof action.nodeId === 'string') pinnedIds.add(action.nodeId);
        if (typeof action.snapTarget?.nodeId === 'string') pinnedIds.add(action.snapTarget.nodeId);
      }
    }
    const next = new Set();
    const nearbyNodes = new Set(nodeSpatialIndex.query({ left, top, right, bottom }));
    for (const id of pinnedIds) {
      const node = nodeById.get(id);
      if (node) nearbyNodes.add(node);
    }
    for (const node of nearbyNodes) {
      if (pinnedIds.has(node.id)) {
        next.add(node.id);
        continue;
      }
      const position = localNodePositionById?.get(node.id) || remoteNodePositionById.get(node.id) || node;
      const size = nodeWorldSizeCacheRef.current.sizes.get(node.id);
      const width = size?.width || NODE_WIDTH;
      const height = Math.max(size?.height || 0, estimateCulledNodeHeight(node, nodeDefinitionsById.get(node.id)));
      if (position.x + width >= left && position.x <= right && position.y + height >= top && position.y <= bottom) next.add(node.id);
    }
    const previous = visibleNodeIdsCacheRef.current;
    if (previous && previous.size === next.size && [...next].every((id) => previous.has(id))) return previous;
    visibleNodeIdsCacheRef.current = next;
    return next;
  }, [nodes, nodeById, nodeSpatialIndex, nodeDefinitionsById, remoteNodePositionById, localNodePositionById, remoteActions, selectedNodeIds, pan, zoom, draggingNode?.id, draggingNode?.nodeIds, connectingWire?.nodeId, connectingWire?.snapTarget?.nodeId, connectingWire?.originalConnection, contextMenu?.nodeId, contextMenu?.nodeIds, activeCanvasNodeId, focusRequest?.requestId, focusRequest?.nodeId, wireLayoutRevision, nodeBoundsRevision, graphId, projectId, isWheelZooming, debugMode, rendererDebug.nodeCullThreshold, rendererDebug.nodeCullOverscan, rendererDebug.zoomCullBuffer]);

  const renderedCanvasNodes = useMemo(() => {
    if (!visibleCanvasNodeIds) return nodes;
    return [...visibleCanvasNodeIds]
      .map((id) => nodeById.get(id))
      .filter(Boolean)
      .sort((left, right) => nodeOrderById.get(left.id) - nodeOrderById.get(right.id));
  }, [nodes, nodeById, nodeOrderById, visibleCanvasNodeIds]);
  const onScreenCanvasNodeCount = useMemo(() => {
    const viewportWidth = canvasGeometryRef.current.width;
    const viewportHeight = canvasGeometryRef.current.height;
    if (!(zoom > 0 && viewportWidth > 0 && viewportHeight > 0)) return 0;
    const viewport = {
      left: -pan.x / zoom,
      top: -pan.y / zoom,
      right: (viewportWidth - pan.x) / zoom,
      bottom: (viewportHeight - pan.y) / zoom
    };
    let count = 0;
    for (const node of renderedCanvasNodes) {
      const position = localNodePositionById?.get(node.id) || remoteNodePositionById.get(node.id) || node;
      const size = nodeWorldSizeCacheRef.current.sizes.get(node.id);
      const width = size?.width || NODE_WIDTH;
      const height = size?.height || estimateNodeCardHeight(node, nodeDefinitionsById.get(node.id));
      if (position.x < viewport.right && position.x + width > viewport.left
        && position.y < viewport.bottom && position.y + height > viewport.top) count += 1;
    }
    return count;
  }, [renderedCanvasNodes, localNodePositionById, remoteNodePositionById, nodeDefinitionsById, nodeBoundsRevision, wireLayoutRevision, pan.x, pan.y, zoom]);
  const overlapDeferralThreshold = canvasQualityMode === 'fast' || performanceReduced ? 50 : 100;
  const shouldDeferNodeEditors = onScreenCanvasNodeCount > overlapDeferralThreshold;
  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const canvasNodeOcclusion = useMemo(() => {
    const entries = renderedCanvasNodes.map((node) => {
      const position = localNodePositionById?.get(node.id) || remoteNodePositionById.get(node.id) || node;
      const size = nodeWorldSizeCacheRef.current.sizes.get(node.id);
      const definition = nodeDefinitionsById.get(node.id);
      return {
        id: node.id,
        order: nodeOrderById.get(node.id),
        depth: connectingWire?.nodeId === node.id ? 18
          : selectedNodeIdSet.has(node.id) ? 16
            : hoveredCanvasNode?.id === node.id ? hoveredCanvasNode.depth || 15
              : relatedNodeIds.has(node.id) ? 14 : 2,
        bounds: {
          left: position.x,
          top: position.y,
          right: position.x + (size?.width || NODE_WIDTH),
          bottom: position.y + (size?.height || estimateNodeCardHeight(node, definition))
        }
      };
    });
    const overlappingIds = new Set();
    const deferredEditorIds = new Set();
    const index = createCanvasSpatialIndex(entries, (entry) => entry.bounds);
    for (const entry of entries) {
      const coveringBounds = [];
      for (const candidate of index.query(entry.bounds)) {
        if (candidate.id === entry.id) continue;
        if (candidate.bounds.left < entry.bounds.right && candidate.bounds.right > entry.bounds.left
          && candidate.bounds.top < entry.bounds.bottom && candidate.bounds.bottom > entry.bounds.top) {
          overlappingIds.add(entry.id);
          overlappingIds.add(candidate.id);
          if (candidate.depth > entry.depth || candidate.depth === entry.depth && candidate.order > entry.order) coveringBounds.push(candidate.bounds);
        }
      }
      if (shouldDeferNodeEditors && coveredAreaRatio(entry.bounds, coveringBounds) >= 0.65) deferredEditorIds.add(entry.id);
    }
    return { overlappingIds, deferredEditorIds };
  }, [renderedCanvasNodes, nodeOrderById, localNodePositionById, remoteNodePositionById, nodeDefinitionsById, nodeBoundsRevision, connectingWire?.nodeId, selectedNodeIdSet, hoveredCanvasNode?.id, hoveredCanvasNode?.depth, relatedNodeIds, shouldDeferNodeEditors]);
  const overlappingCanvasNodeIds = canvasNodeOcclusion.overlappingIds;
  const deferredNodeEditorIds = useMemo(() => new Set([...canvasNodeOcclusion.deferredEditorIds].filter((id) => {
    if (selectedNodeIdSet.has(id) || hoveredCanvasNode?.id === id || connectingWire?.nodeId === id
      || activeCanvasNodeId === id || canvasFindResultIds.has(id) || contextMenu?.nodeId === id
      || contextMenu?.nodeIds?.includes(id) || (draggingNode?.nodeIds || [draggingNode?.id]).includes(id)) return false;
    return true;
  })), [canvasNodeOcclusion.deferredEditorIds, selectedNodeIdSet, hoveredCanvasNode?.id, connectingWire?.nodeId, activeCanvasNodeId, canvasFindResultIds, contextMenu?.nodeId, contextMenu?.nodeIds, draggingNode?.id, draggingNode?.nodeIds]);
  overlappingCanvasNodeIdsRef.current = overlappingCanvasNodeIds;
  const previousTemplatePreviewsRef = useRef(new Map());
  const templatePreviewValuesByNode = useMemo(() => {
    const previous = previousTemplatePreviewsRef.current;
    const next = new Map();
    for (const node of renderedCanvasNodes) {
      const values = {};
      for (const wire of nodeConnectionsById.get(node.id)?.incoming || EMPTY_NODE_CONNECTIONS.incoming) {
        const value = previewOutput(nodeById.get(wire.sourceNodeId), wire.sourcePinId);
        if (value !== undefined) values[wire.targetPinId] = value;
      }
      const keys = Object.keys(values);
      const oldValues = previous.get(node.id);
      const canReuse = oldValues && keys.length === Object.keys(oldValues).length
        && keys.every((key) => Object.hasOwn(oldValues, key) && Object.is(oldValues[key], values[key]));
      next.set(node.id, canReuse ? oldValues : keys.length ? values : EMPTY_TEMPLATE_PREVIEW_VALUES);
    }
    previousTemplatePreviewsRef.current = next;
    return next;
  }, [renderedCanvasNodes, nodeDefinitionInputsToken, nodeConnectionsById, inputConnectionByNodePin, canvasGraphVariables, getNodeDefinition, nodeById]);
  const activePulseNodeIdSet = useMemo(() => new Set(activePulseNodeIds), [activePulseNodeIds]);

  useEffect(() => {
    refreshWireLayout((revision) => revision + 1);
  }, [visibleCanvasNodeIds]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const affectedCards = new Set();
      for (const entry of entries) {
        const target = entry.target;
        if (target.matches('[data-node-card-id]:not(.canvas-node-abstract)')) affectedCards.add(target);
      }
      const sizes = nodeWorldSizeCacheRef.current.sizes;
      const renderedSizes = nodeWorldSizeCacheRef.current.renderedSizes;
      const measurementScale = getCanvasDisplayScale() * zoomRef.current;
      let nodeBoundsChanged = false;
      let renderedSizeChanged = false;
      let socketPositionsChanged = false;
      const positions = socketPositionCacheRef.current.positions;
      for (const card of affectedCards) {
        const nodeId = card.dataset.nodeCardId;
        if (!nodeByIdRef.current.has(nodeId)) continue;
        const cardBounds = card.getBoundingClientRect();
        if (!(cardBounds.width > 0 && cardBounds.height > 0)) continue;
        const nextSize = {
          width: Math.round(cardBounds.width / measurementScale * 100) / 100,
          height: Math.round(cardBounds.height / measurementScale * 100) / 100
        };
        const previousRenderedSize = renderedSizes.get(nodeId);
        if (!previousRenderedSize || Math.abs(previousRenderedSize.width - nextSize.width) > 0.5 || Math.abs(previousRenderedSize.height - nextSize.height) > 0.5) {
          renderedSizes.set(nodeId, nextSize);
          renderedSizeChanged = true;
        }
        if (!card.parentElement?.classList.contains('is-semantic-compact')) {
          const previousSize = sizes.get(nodeId);
          if (!previousSize || Math.abs(previousSize.width - nextSize.width) > 0.5 || Math.abs(previousSize.height - nextSize.height) > 0.5) {
            sizes.set(nodeId, nextSize);
            nodeBoundsChanged = true;
          }
        }
        for (const row of card.querySelectorAll('.node-pin-row')) {
          const { nodeId: rowNodeId, pinId, direction } = row.dataset;
          const socket = row.querySelector('.pin-socket');
          if (!rowNodeId || !pinId || !direction || !socket) continue;
          const socketBounds = socket.getBoundingClientRect();
          const scale = cardBounds.width / NODE_WIDTH;
          positions.set(`${rowNodeId}\u0000${pinId}\u0000${direction}`, {
            x: (socketBounds.left + socketBounds.width / 2 - cardBounds.left) / scale,
            y: (socketBounds.top + socketBounds.height / 2 - cardBounds.top) / scale
          });
          socketPositionsChanged = true;
        }
      }
      if (nodeBoundsChanged) refreshNodeBounds((revision) => revision + 1);
      if (socketPositionsChanged) refreshSocketLayout((revision) => revision + 1);
      if (nodeBoundsChanged || renderedSizeChanged || socketPositionsChanged) refreshWireLayout((revision) => revision + 1);
    });
    const observedElements = new Set();
    const observeTree = (node) => {
      if (!(node instanceof Element)) return;
      if (node.matches('[data-node-card-id]:not(.canvas-node-abstract)') && !observedElements.has(node)) {
        observedElements.add(node);
        observer.observe(node);
      }
      node.querySelectorAll('[data-node-card-id]:not(.canvas-node-abstract)').forEach((element) => {
        if (observedElements.has(element)) return;
        observedElements.add(element);
        observer.observe(element);
      });
    };
    const unobserveTree = (node) => {
      if (!(node instanceof Element)) return;
      if (node.matches('[data-node-card-id]:not(.canvas-node-abstract)') && observedElements.delete(node)) observer.unobserve(node);
      node.querySelectorAll('[data-node-card-id]:not(.canvas-node-abstract)').forEach((element) => {
        if (observedElements.delete(element)) observer.unobserve(element);
      });
    };
    observeTree(container);
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach(observeTree);
        record.removedNodes.forEach(unobserveTree);
      }
    });
    mutations?.observe(container, { childList: true, subtree: true });
    return () => {
      mutations?.disconnect();
      observer.disconnect();
      observedElements.clear();
    };
  }, [isActive]);

  const remoteNodeVisualStateById = useMemo(() => {
    const states = new Map();
    const getState = (id) => {
      let state = states.get(id);
      if (!state) { state = {}; states.set(id, state); }
      return state;
    };
    for (const peer of remoteActions) {
      const action = peer.action || {};
      for (const id of action.selectedNodeIds || []) {
        const state = getState(id);
        state.selection ||= peer;
      }
      if (action.kind === 'node-edit' && action.nodeId) getState(action.nodeId).owner ||= peer;
      if (action.kind === 'node-drag') {
        for (const id of action.nodeIds || []) {
          const state = getState(id);
          state.owner ||= peer;
          state.dragging = true;
        }
      }
      if (Array.isArray(action.nodePositions)) for (const position of action.nodePositions) {
        if (!position || typeof position.id !== 'string') continue;
        const state = getState(position.id);
        state.owner ||= peer;
        state.position = position;
      }
    }
    for (const state of states.values()) if (!state.owner) state.owner = state.selection;
    return states;
  }, [remoteActions]);
  const remoteSocketRevealByNode = useMemo(() => getRemoteSocketRevealByNode(remoteActions), [remoteActions]);
  const canvasNodeActionsRef = useRef({});
  canvasNodeActionsRef.current = {
    selectNodes, deleteNode, updateNodeData, startWire, startWireFromInput, startWireFromOutput,
    onSocketRevealHover: (nodeId, column) => {
      const cursor = collaborationCursorRef.current;
      if (cursor) {
        const active = socketRevealHoverRef.current;
        const nextReveal = active?.nodeId === nodeId ? active : { nodeId, columns: new Set() };
        nextReveal.columns.add(column);
        socketRevealHoverRef.current = nextReveal;
        const socketReveals = [...nextReveal.columns].map((activeColumn) => ({ nodeId, column: activeColumn }));
        onCollaborationAction?.({ kind: 'cursor', cursor, mode: 'move', selectedNodeIds, socketReveals }, true);
      }
    },
    onSocketRevealLeave: (nodeId) => {
      if (socketRevealHoverRef.current?.nodeId !== nodeId) return;
      socketRevealHoverRef.current = null;
      const cursor = collaborationCursorRef.current;
      if (cursor) onCollaborationAction?.({ kind: 'cursor', cursor, mode: 'move', selectedNodeIds, socketReveals: [] }, true);
    },
    onOpenVariables, onOpenEmbedStudio, onOpenTextStudio, onOpenPermissionStudio,
    onOpenSlashCommandStudio, onOpenModalStudio, onOpenFunctionGraph, callableGraphs
  };
  const canvasNodeHandlers = useMemo(() => ({
    onSelect: (id, event) => {
      if (!event?.metaKey && !event?.ctrlKey) canvasNodeActionsRef.current.selectNodes?.([id], id);
    },
    onDelete: (id) => canvasNodeActionsRef.current.deleteNode?.(id),
    onNodeDataChange: (id, data, label) => canvasNodeActionsRef.current.updateNodeData?.(id, data, label),
    onPinStartConnect: (...args) => canvasNodeActionsRef.current.startWire?.(...args),
    onSocketRevealHover: (...args) => canvasNodeActionsRef.current.onSocketRevealHover?.(...args),
    onSocketRevealLeave: (...args) => canvasNodeActionsRef.current.onSocketRevealLeave?.(...args),
    onOpenVariables: (...args) => canvasNodeActionsRef.current.onOpenVariables?.(...args),
    onOpenEmbedStudio: (...args) => canvasNodeActionsRef.current.onOpenEmbedStudio?.(...args),
    onOpenTextStudio: (...args) => canvasNodeActionsRef.current.onOpenTextStudio?.(...args),
    onOpenPermissionStudio: (...args) => canvasNodeActionsRef.current.onOpenPermissionStudio?.(...args),
    onOpenSlashCommandStudio: (...args) => canvasNodeActionsRef.current.onOpenSlashCommandStudio?.(...args),
    onOpenModalStudio: (...args) => canvasNodeActionsRef.current.onOpenModalStudio?.(...args),
    onOpenFunctionGraph: (graph) => {
      const latestGraph = canvasNodeActionsRef.current.callableGraphs?.find((item) => item.id === graph?.id) || graph;
      return canvasNodeActionsRef.current.onOpenFunctionGraph?.(latestGraph);
    }
  }), []);

  const renderWire = (connection, isSelectedNodeWire, isPrimarySelectedWire = false) => {
    if (connectingWire?.clickToConnect && connectingWire.direction === 'output' && connectingWire.originalConnection?.id === connection.id) return null;
    const { start, end, path, mid, leftPath, rightPath } = getWireGeometry(connection);
    const sourceNode = nodeById.get(connection.sourceNodeId);
    const targetNode = nodeById.get(connection.targetNodeId);
    const outputValue = shiftHeld ? previewOutput(sourceNode, connection.sourcePinId) : undefined;
    let outputPreview = '';
    if (shiftHeld) {
      try { outputPreview = outputValue === undefined ? 'Preview unavailable · requires runtime data or an unsupported node' : `Value · ${typeof outputValue === 'string' ? outputValue : JSON.stringify(outputValue)}`; } catch { outputPreview = 'Preview unavailable'; }
      if (outputPreview.length > 180) outputPreview = `${outputPreview.slice(0, 177)}…`;
    }
    const sourcePin = nodeDefinitionsById.get(sourceNode?.id)?.outputs?.find((pin) => pin.id === connection.sourcePinId);
    const targetPin = nodeDefinitionsById.get(targetNode?.id)?.inputs?.find((pin) => pin.id === connection.targetPinId);
    const sourceType = sourcePin?.colorType || sourcePin?.type;
    const targetType = targetPin?.colorType || targetPin?.type;
    const wireType = sourceType || connection.type || targetType;
    const wireColorForType = (type) => {
      const fallback = PinColors[type] || '#9299a6';
      return type === 'exec' || settings.themePinWireColors === false
        ? fallback
        : `var(--pin-${type}, ${fallback})`;
    };
    const pinColor = wireColorForType(wireType);
    const conversion = connection.conversion || getConversionType(sourceType, targetType);
    const needsConversion = Boolean(conversion);
    const active = activePulseNodeSet.has(connection.sourceNodeId) && activePulseNodeSet.has(connection.targetNodeId);
    const simulationKey = `${connection.sourceNodeId}:${connection.sourcePinId}->${connection.targetNodeId}:${connection.targetPinId}`;
    const onSimulationPath = simulationWireKeys.has(simulationKey);
    const isCurrentSimulationWire = latestSimulationStep?.incomingWire && `${latestSimulationStep.incomingWire.sourceNodeId}:${latestSimulationStep.incomingWire.sourcePinId}->${latestSimulationStep.incomingWire.targetNodeId}:${latestSimulationStep.incomingWire.targetPinId}` === simulationKey;
    const fanoutKey = `${connection.sourceNodeId}:${connection.sourcePinId}`;
    const fanout = wireFanout.counts.get(fanoutKey) || 1;
    const fanoutOrder = wireFanout.orders.get(connection.id) || 0;
    const shade = fanout > 1 ? (fanoutOrder % 2 === 0 ? -12 : 5) : 0;
    const wireOpacity = isAbstractSemanticZoom
      ? Math.min(fanout > 1 ? FANOUT_WIRE_OPACITIES[fanoutOrder % FANOUT_WIRE_OPACITIES.length] : singleWireOpacity, 0.64)
      : fanout > 1 ? FANOUT_WIRE_OPACITIES[fanoutOrder % FANOUT_WIRE_OPACITIES.length] : singleWireOpacity;
    const baseColor = shade ? shadeWireColor(pinColor, shade) : pinColor;
    const sourceColor = needsConversion ? shadeWireColor(wireColorForType(sourceType), shade) : baseColor;
    const targetColor = needsConversion ? shadeWireColor(wireColorForType(targetType), shade) : baseColor;
    const wireTooltip = onSimulationPath ? `Simulation path${isCurrentSimulationWire ? ' · current wire' : ''}${latestSimulationStep?.sincePreviousNodeMs != null && isCurrentSimulationWire ? ` · ${latestSimulationStep.sincePreviousNodeMs.toFixed(2)} ms since previous node` : ''}` : undefined;
    const visibleWire = needsConversion && !isAbstractSemanticZoom ? (
      <>
        <path d={leftPath} className={`wire-visible ${active && wirePulse && !isAbstractSemanticZoom ? 'wire-visible-active' : ''} ${isSelectedNodeWire ? 'wire-connected-selected' : ''}`} data-tooltip={wireTooltip} style={{ '--wire-color': sourceColor }} />
        <path d={rightPath} className={`wire-visible ${active && wirePulse && !isAbstractSemanticZoom ? 'wire-visible-active' : ''} ${isSelectedNodeWire ? 'wire-connected-selected' : ''}`} data-tooltip={wireTooltip} style={{ '--wire-color': targetColor }} />
        <g transform={`translate(${mid.x}, ${mid.y})`} className="wire-conversion" style={{ pointerEvents: 'none', color: 'var(--text-secondary)' }} aria-hidden="true">
          <rect x="-7" y="-4" width="14" height="8" rx="4" />
          <Link2 x="-3.5" y="-3.5" size="7" stroke="currentColor" strokeWidth="1.5" />
        </g>
      </>
    ) : (
      <path d={path} className={`wire-visible ${active && wirePulse && !isAbstractSemanticZoom ? 'wire-visible-active' : ''} ${isSelectedNodeWire ? 'wire-connected-selected' : ''}`} data-tooltip={wireTooltip} style={{ '--wire-color': baseColor }} />
    );
    return (
      <g key={connection.id} className={`wire-group ${fanout > 1 ? 'is-fanout' : ''} ${denseWiring ? 'is-dense' : ''} ${isLocked ? 'is-locked' : ''} ${isSelectedNodeWire ? 'is-connected-selected' : ''} ${isPrimarySelectedWire ? 'is-primary-selection' : ''} ${onSimulationPath ? 'is-simulation-path' : ''} ${isCurrentSimulationWire ? 'is-simulation-current' : ''}`} data-wire-id={connection.id} style={{ '--wire-opacity': wireOpacity }}>
        <path d={path} className={`wire-hit-area${wireSpatialIndex && hoveredWireId === connection.id ? ' is-indexed-hit-target' : ''}`} data-tooltip={shiftHeld ? outputPreview : undefined} aria-label={isAbstractSemanticZoom ? 'Graph connection' : settings.requireModifierToCutWires ? `Click or drag with ${shortcutPlatform === 'macos' ? 'Option' : 'Alt'} to disconnect, or click to reroute` : (settings.doubleClickWireToCut ? 'Single click to reroute, double click to disconnect' : 'Single click to disconnect, double click to reroute')} onClick={(event) => {
          if (isAbstractSemanticZoom) return;
          if (Date.now() < suppressWireClickUntilRef.current) return;
          const altOrOptionHeld = Boolean(event.altKey || altDownRef.current);
          if (settings.requireModifierToCutWires && !altOrOptionHeld) {
            startWireFromConnection(event, connection, 'output');
            return;
          }
          if (altOrOptionHeld) {
            if (wirePendingClickRef.current) {
              window.clearTimeout(wirePendingClickRef.current.timer);
              wirePendingClickRef.current = null;
            }
            cutWire(event, connection);
            return;
          }
          if (settings.doubleClickWireToCut) {
            if (wirePendingClickRef.current?.connectionId === connection.id || event.detail >= 2) {
              if (wirePendingClickRef.current) {
                window.clearTimeout(wirePendingClickRef.current.timer);
                wirePendingClickRef.current = null;
              }
              setConnectingWire(null);
              cutWire(event, connection);
              return;
            }
            const eventPayload = {
              clientX: event.clientX,
              clientY: event.clientY,
              pointerId: event.pointerId,
              currentTarget: event.currentTarget
            };
            const timer = window.setTimeout(() => {
              wirePendingClickRef.current = null;
              startWireFromConnection(eventPayload, connection, 'output');
            }, 220);
            wirePendingClickRef.current = { connectionId: connection.id, timer };
            return;
          }
          if (wirePendingClickRef.current?.connectionId === connection.id || event.detail >= 2) {
            if (wirePendingClickRef.current) {
              window.clearTimeout(wirePendingClickRef.current.timer);
              wirePendingClickRef.current = null;
            }
            startWireFromConnection(event, connection, 'output');
            return;
          }
          const eventPayload = {
            clientX: event.clientX,
            clientY: event.clientY,
            pointerId: event.pointerId,
            currentTarget: event.currentTarget
          };
          const timer = window.setTimeout(() => {
            wirePendingClickRef.current = null;
            cutWire(eventPayload, connection);
          }, 220);
          wirePendingClickRef.current = { connectionId: connection.id, timer };
        }} onDoubleClick={(event) => {
          if (isAbstractSemanticZoom || isLocked) return;
          if (Date.now() < suppressWireClickUntilRef.current) return;
          const altOrOptionHeld = Boolean(event.altKey || altDownRef.current);
          if (settings.requireModifierToCutWires && !altOrOptionHeld) return;
          event.preventDefault();
          event.stopPropagation();
          if (wirePendingClickRef.current) {
            window.clearTimeout(wirePendingClickRef.current.timer);
            wirePendingClickRef.current = null;
          }
          if (settings.doubleClickWireToCut || altOrOptionHeld) {
            setConnectingWire(null);
            cutWire(event, connection);
          } else {
            setWireCutAnimations((current) => current.filter((item) => item.id !== connection.id));
            startWireFromConnection(event, connection, 'output');
          }
        }} />
        {visibleWire}
      </g>
    );
  };
  const canvasGeometry = canvasGeometryRef.current;
  const canvasWidth = canvasGeometry.width;
  const canvasHeight = canvasGeometry.height;
  const canvasBounds = canvasGeometry.bounds;
  const canvasDisplayScale = canvasGeometry.scale || 1;
  const wireViewportWidth = canvasWidth || (typeof window !== 'undefined' ? window.innerWidth / canvasDisplayScale : 0);
  const wireViewportHeight = canvasHeight || (typeof window !== 'undefined' ? window.innerHeight / canvasDisplayScale : 0);
  const wireSpatialIndex = useMemo(() => {
    if (connections.length <= wireIndexThreshold) return null;
    return createCanvasSpatialIndex(connections, (connection) => {
      const source = nodeById.get(connection.sourceNodeId);
      const target = nodeById.get(connection.targetNodeId);
      if (!source || !target) return null;
      const sourcePin = nodeDefinitionsById.get(source.id)?.outputs?.find((pin) => pin.id === connection.sourcePinId);
      const targetPin = nodeDefinitionsById.get(target.id)?.inputs?.find((pin) => pin.id === connection.targetPinId);
      const sourceIndex = Math.max(0, (nodeDefinitionsById.get(source.id)?.outputs || []).indexOf(sourcePin));
      const targetIndex = Math.max(0, (nodeDefinitionsById.get(target.id)?.inputs || []).indexOf(targetPin));
      const sourceOffset = socketPositionCacheRef.current.positions.get(`${source.id}\u0000${connection.sourcePinId}\u0000output`);
      const targetOffset = socketPositionCacheRef.current.positions.get(`${target.id}\u0000${connection.targetPinId}\u0000input`);
      const getIndexedSocket = (node, direction, offset, index, pinId) => {
        const socketY = offset?.y ?? 72 + index * 23;
        if (isAbstractSemanticNode(node.id)) {
          const cardHeight = nodeWorldSizeCacheRef.current.sizes.get(node.id)?.height
            || estimateNodeCardHeight(node, nodeDefinitionsById.get(node.id));
          const abstractOffset = abstractSocketOffsetsByNode.get(node.id)?.[direction]?.get(pinId)
            ?? getSemanticSocketOffset(socketY, cardHeight);
          const scale = abstractNodeScalesById.get(node.id) || 1;
          return {
            x: node.x + CANVAS_SEMANTIC_ZOOM.abstractNodeInset * scale
              + (direction === 'output' ? CANVAS_SEMANTIC_ZOOM.abstractNodeWidth * scale : 0),
            y: node.y + getSemanticNodeTop() + abstractOffset * scale
          };
        }
        return {
          x: node.x + (offset?.x ?? (direction === 'output' ? NODE_WIDTH : 0)),
          y: node.y + socketY
        };
      };
      const start = getIndexedSocket(source, 'output', sourceOffset, sourceIndex, connection.sourcePinId);
      const end = getIndexedSocket(target, 'input', targetOffset, targetIndex, connection.targetPinId);
      const curve = isAbstractSemanticZoom || wireStyle === 'straight' ? 0 : Math.max(Math.abs(end.x - start.x) * 0.5, 52);
      return {
        left: Math.min(start.x, end.x, start.x + curve, end.x - curve) - 32,
        top: Math.min(start.y, end.y) - 32,
        right: Math.max(start.x, end.x, start.x + curve, end.x - curve) + 32,
        bottom: Math.max(start.y, end.y) + 32
      };
    });
  }, [connections, nodeById, nodeDefinitionInputsToken, nodeDefinitionsById, wireStyle, wireIndexThreshold, socketLayoutRevision, nodeBoundsRevision, isAbstractSemanticZoom, isAbstractSemanticNode, abstractNodeScalesById, abstractSocketOffsetsByNode]);
  const visibleWireIds = useMemo(() => {
    const queryInputs = [connections, wireSpatialIndex, wireIndexThreshold, nodeConnectionsById, selectedNodeIds, localNodePositionById, remoteNodePositionById, connectingWire, getWireGeometry, wireStyle, isAbstractSemanticZoom, semanticFullDetailNodeIds, wireViewportWidth, wireViewportHeight, isWheelZooming, debugMode, rendererDebug.wireCullOverscan, rendererDebug.zoomCullBuffer];
    const previousQueryInputs = visibleWireQueryInputsRef.current;
    if (connections.length <= wireIndexThreshold || !(wireViewportWidth > 0 && wireViewportHeight > 0 && zoom > 0)) {
      visibleWireIdsCacheRef.current = null;
      visibleWireCullBoundsRef.current = null;
      visibleWireQueryInputsRef.current = queryInputs;
      return null;
    }
    const normalOverscan = debugMode && Number(rendererDebug.wireCullOverscan) > 0
      ? clamp(Number(rendererDebug.wireCullOverscan), 0, 5000)
      : Math.max(600, Math.min(1400, Math.max(wireViewportWidth, wireViewportHeight) * 0.4));
    const zoomCullBuffer = debugMode ? clamp(Number(rendererDebug.zoomCullBuffer ?? ZOOM_CULL_BUFFER), 0, 3000) : ZOOM_CULL_BUFFER;
    const { visibleOverscan, zoomBuffer } = getCanvasCullInsets(normalOverscan, zoom, isWheelZooming, zoomCullBuffer);
    const visibleBounds = {
      left: -pan.x / zoom - visibleOverscan,
      top: -pan.y / zoom - visibleOverscan,
      right: (wireViewportWidth - pan.x) / zoom + visibleOverscan,
      bottom: (wireViewportHeight - pan.y) / zoom + visibleOverscan
    };
    const sameQueryInputs = previousQueryInputs
      && queryInputs.length === previousQueryInputs.length
      && queryInputs.every((value, index) => value === previousQueryInputs[index]);
    if (sameQueryInputs && visibleWireIdsCacheRef.current
      && boundsContain(visibleWireCullBoundsRef.current, visibleBounds)) return visibleWireIdsCacheRef.current;
    visibleWireQueryInputsRef.current = queryInputs;
    const overscan = visibleOverscan + zoomBuffer;
    const bounds = {
      left: -pan.x / zoom - overscan,
      top: -pan.y / zoom - overscan,
      right: (wireViewportWidth - pan.x) / zoom + overscan,
      bottom: (wireViewportHeight - pan.y) / zoom + overscan
    };
    visibleWireCullBoundsRef.current = bounds;
    const padding = 16 / zoom;
    const next = new Set();
    const candidates = new Set(wireSpatialIndex?.query(bounds) || connections);
    const dynamicNodeIds = new Set([
      ...selectedNodeIds,
      ...(localNodePositionById?.keys() || []),
      ...remoteNodePositionById.keys(),
      connectingWire?.nodeId,
      connectingWire?.snapTarget?.nodeId,
      connectingWire?.originalConnection?.sourceNodeId,
      connectingWire?.originalConnection?.targetNodeId
    ].filter(Boolean));
    for (const nodeId of dynamicNodeIds) {
      for (const connection of nodeConnectionsById.get(nodeId)?.incident || EMPTY_NODE_CONNECTIONS.incident) candidates.add(connection);
    }
    for (const connection of candidates) {
      const wireBounds = getWireGeometry(connection).bounds;
      if (wireBounds.right + padding >= bounds.left && wireBounds.left - padding <= bounds.right
        && wireBounds.bottom + padding >= bounds.top && wireBounds.top - padding <= bounds.bottom) next.add(connection.id);
    }
    const previous = visibleWireIdsCacheRef.current;
    if (previous && previous.size === next.size && [...next].every((id) => previous.has(id))) return previous;
    visibleWireIdsCacheRef.current = next;
    return next;
  }, [connections, wireSpatialIndex, wireIndexThreshold, nodeConnectionsById, selectedNodeIds, localNodePositionById, remoteNodePositionById, connectingWire, getWireGeometry, pan, zoom, wireStyle, wireViewportWidth, wireViewportHeight, isWheelZooming, debugMode, rendererDebug.wireCullOverscan, rendererDebug.zoomCullBuffer]);
  const visibleConnections = useMemo(() => {
    if (!visibleWireIds) return connections;
    return [...visibleWireIds]
      .map((id) => connections[wireFanout.indices.get(id)])
      .filter(Boolean)
      .sort((left, right) => wireFanout.indices.get(left.id) - wireFanout.indices.get(right.id));
  }, [connections, visibleWireIds, wireFanout.indices]);
  const elevatedConnectionIds = useMemo(() => new Set(elevatedConnections.map((wire) => wire.id)), [elevatedConnections]);
  const visibleBaseConnections = useMemo(() => visibleConnections.filter((wire) => !elevatedConnectionIds.has(wire.id)), [visibleConnections, elevatedConnectionIds]);
  const visibleElevatedConnections = useMemo(() => visibleConnections.filter((wire) => elevatedConnectionIds.has(wire.id)), [visibleConnections, elevatedConnectionIds]);
  const findNearbyWire = (clientX, clientY, customHitRadius) => {
    const bounds = canvasGeometryRef.current.bounds;
    const container = containerRef.current;
    if (!bounds || !container || !(zoom > 0)) return null;
    const displayScale = getCanvasDisplayScale(container);
    const point = {
      x: ((clientX - bounds.left) / displayScale - pan.x) / zoom,
      y: ((clientY - bounds.top) / displayScale - pan.y) / zoom
    };
    const hitRadius = (customHitRadius ?? 10) / (displayScale * zoom);
    const candidates = new Set(wireSpatialIndex ? wireSpatialIndex.query({
      left: point.x - hitRadius,
      top: point.y - hitRadius,
      right: point.x + hitRadius,
      bottom: point.y + hitRadius
    }) : connections);
    for (const nodeId of [...(localNodePositionById?.keys() || []), ...remoteNodePositionById.keys()]) {
      for (const connection of nodeConnectionsById.get(nodeId)?.incident || EMPTY_NODE_CONNECTIONS.incident) candidates.add(connection);
    }
    let closest = null;
    let closestDistance = hitRadius * hitRadius;
    const segmentDistanceSquared = (point, start, end) => {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared)) : 0;
      return (point.x - (start.x + t * dx)) ** 2 + (point.y - (start.y + t * dy)) ** 2;
    };
    for (const connection of candidates) {
      const geometry = getWireGeometry(connection);
      const wireBounds = geometry.bounds;
      if (point.x < wireBounds.left - hitRadius || point.x > wireBounds.right + hitRadius
        || point.y < wireBounds.top - hitRadius || point.y > wireBounds.bottom + hitRadius) continue;
      let previous = geometry.start;
      const steps = wireStyle === 'straight' ? 1 : Math.min(48, Math.max(12, Math.ceil((Math.abs(geometry.end.x - geometry.start.x) + Math.abs(geometry.end.y - geometry.start.y)) / 240)));
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const inverse = 1 - t;
        const current = wireStyle === 'straight'
          ? geometry.end
          : {
              x: inverse ** 3 * geometry.start.x + 3 * inverse ** 2 * t * (geometry.start.x + geometry.curve)
                + 3 * inverse * t ** 2 * (geometry.end.x - geometry.curve) + t ** 3 * geometry.end.x,
              y: inverse ** 3 * geometry.start.y + 3 * inverse ** 2 * t * geometry.start.y
                + 3 * inverse * t ** 2 * geometry.end.y + t ** 3 * geometry.end.y
            };
        const distance = segmentDistanceSquared(point, previous, current);
        if (distance < closestDistance) {
          closest = connection;
          closestDistance = distance;
        }
        previous = current;
      }
    }
    return closest;
  };
  const updateHoveredWire = (event) => {
    if (isAbstractSemanticZoom) {
      setHoveredWireId((current) => current === null ? current : null);
      return;
    }
    if (connectingWire || draggingNode?.historyStarted || draggingNote || isPanning || selectionBox) {
      setHoveredWireId((current) => current === null ? current : null);
      return;
    }
    if (!wireSpatialIndex) {
      setHoveredWireId((current) => current === null ? current : null);
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-node-card-id], [data-note-id], [data-tag-group-id], [data-arrow-control-id], .canvas-note-timeline, .canvas-tools, .canvas-breadcrumbs, .canvas-chat-bubble')) {
      setHoveredWireId((current) => current === null ? current : null);
      return;
    }
    const nearest = findNearbyWire(event.clientX, event.clientY);
    setHoveredWireId((current) => current === (nearest?.id || null) ? current : nearest?.id || null);
  };
  const handleIndexedWireClick = (event) => {
    if (isAbstractSemanticZoom) return;
    if (Date.now() < suppressWireClickUntilRef.current) return;
    if (!wireSpatialIndex || event.target instanceof Element && event.target.closest('[data-wire-id], [data-node-card-id], [data-note-id], [data-tag-group-id], [data-arrow-id], [data-arrow-control-id], .canvas-note-timeline, .canvas-minimap, button, input, textarea, select, .canvas-tools, .canvas-breadcrumbs, .canvas-chat-bubble')) return;
    const connection = findNearbyWire(event.clientX, event.clientY);
    if (!connection) return;
    if (isLocked) return;
    const wireGroup = [...(canvasWorldRef.current?.querySelectorAll('[data-wire-id]') || [])].find((element) => element.dataset.wireId === connection.id);
    const pathElement = wireGroup?.querySelector('.wire-hit-area') || wireGroup?.querySelector('.wire-visible')
      || null;
    if (!pathElement) return;
    const altOrOptionHeld = Boolean(event.altKey || altDownRef.current);
    if (settings.requireModifierToCutWires && !altOrOptionHeld) {
      startWireFromConnection(event, connection, 'output');
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (altOrOptionHeld) {
      if (wirePendingClickRef.current) {
        window.clearTimeout(wirePendingClickRef.current.timer);
        wirePendingClickRef.current = null;
      }
      cutWire({ currentTarget: pathElement, clientX: event.clientX, clientY: event.clientY }, connection);
      return;
    }
    if (settings.doubleClickWireToCut) {
      if (wirePendingClickRef.current?.connectionId === connection.id || event.detail >= 2) {
        if (wirePendingClickRef.current) {
          window.clearTimeout(wirePendingClickRef.current.timer);
          wirePendingClickRef.current = null;
        }
        setConnectingWire(null);
        cutWire({ currentTarget: pathElement, clientX: event.clientX, clientY: event.clientY }, connection);
      } else {
        const eventPayload = {
          clientX: event.clientX,
          clientY: event.clientY,
          pointerId: event.pointerId,
          currentTarget: pathElement
        };
        const timer = window.setTimeout(() => {
          wirePendingClickRef.current = null;
          startWireFromConnection(eventPayload, connection, 'output');
        }, 220);
        wirePendingClickRef.current = { connectionId: connection.id, timer };
      }
    } else {
      if (wirePendingClickRef.current?.connectionId === connection.id || event.detail >= 2) {
        if (wirePendingClickRef.current) {
          window.clearTimeout(wirePendingClickRef.current.timer);
          wirePendingClickRef.current = null;
        }
        setWireCutAnimations((current) => current.filter((item) => item.id !== connection.id));
        startWireFromConnection(event, connection, 'output');
      } else {
        const eventPayload = {
          clientX: event.clientX,
          clientY: event.clientY,
          pointerId: event.pointerId,
          currentTarget: pathElement
        };
        const timer = window.setTimeout(() => {
          wirePendingClickRef.current = null;
          cutWire(eventPayload, connection);
        }, 220);
        wirePendingClickRef.current = { connectionId: connection.id, timer };
      }
    }
  };
  const effectiveCanvasQuality = canvasQualityMode === 'auto' ? autoCanvasQuality : canvasQualityMode;
  const minimapNodeSizes = useMemo(() => new Map(nodes.map((node) => {
    const measured = nodeWorldSizeCacheRef.current.sizes.get(node.id);
    return [node.id, measured || { width: NODE_WIDTH, height: estimateNodeCardHeight(node, nodeDefinitionsById.get(node.id)) }];
  })), [nodeBoundsRevision, nodeDefinitionsById, nodes]);
  const connectingWirePreviewPath = connectingWire ? (() => {
    const start = getWirePreviewStart(connectingWire);
    const style = isAbstractSemanticZoom ? 'straight' : wireStyle;
    return connectingWire.direction === 'output'
      ? computePath(start.x, start.y, connectingWire.currentPos.x, connectingWire.currentPos.y, style)
      : computePath(connectingWire.currentPos.x, connectingWire.currentPos.y, start.x, start.y, style);
  })() : '';
  const toolbarSelectedNodeIds = new Set(selectedNodeIds);
  const selectedWireCount = connections.reduce((count, connection) => count + Number(toolbarSelectedNodeIds.has(connection.sourceNodeId) || toolbarSelectedNodeIds.has(connection.targetNodeId)), 0);
  const selectedNodeMoveLocked = selectedNodeIds.some(isNodeBeingMovedByOther);
  const canvasDebugContext = debugMode ? {
    totalNodes: nodes.length,
    renderedNodes: renderedCanvasNodes.length,
    onScreenNodes: onScreenCanvasNodeCount,
    overlapDeferralThreshold,
    totalWires: connections.length,
    visibleWires: visibleConnections.length,
    width: Math.round(canvasWidth),
    height: Math.round(canvasHeight),
    zoom,
    pan: { x: Math.round(pan.x), y: Math.round(pan.y) },
    pixelRatio: Math.min(2, window.devicePixelRatio || 1),
    quality: effectiveCanvasQuality,
    wireIndexEnabled: Boolean(wireSpatialIndex),
    wireIndexThreshold,
    nodeCullThreshold: debugMode && Number.isFinite(Number(rendererDebug.nodeCullThreshold))
      ? clamp(Number(rendererDebug.nodeCullThreshold), 0, 2000)
      : LARGE_GRAPH_NODE_LIMIT,
    nodeCullOverscan: debugMode && Number(rendererDebug.nodeCullOverscan) > 0
      ? clamp(Number(rendererDebug.nodeCullOverscan), 0, 5000)
      : Math.round(Math.max(NODE_CULL_OVERSCAN_MIN, Math.min(NODE_CULL_OVERSCAN_MAX, Math.max(canvasWidth, canvasHeight) * 0.68))),
    wireCullOverscan: debugMode && Number(rendererDebug.wireCullOverscan) > 0
      ? clamp(Number(rendererDebug.wireCullOverscan), 0, 5000)
      : Math.round(Math.max(600, Math.min(1400, Math.max(canvasWidth, canvasHeight) * 0.4))),
    selectedNodes: selectedNodeIds.length,
    deferredNodeEditors: deferredNodeEditorIds.size,
    activeAnimations: wireCutAnimations.length + (wirePulse ? activePulseNodeIdSet.size : 0),
    nodeCullBounds: visibleNodeCullBoundsRef.current ? { ...visibleNodeCullBoundsRef.current } : null,
    wireCullBounds: visibleWireCullBoundsRef.current ? { ...visibleWireCullBoundsRef.current } : null,
    viewportBounds: zoom > 0 ? {
      left: Math.round(-pan.x / zoom),
      top: Math.round(-pan.y / zoom),
      right: Math.round((canvasWidth - pan.x) / zoom),
      bottom: Math.round((canvasHeight - pan.y) / zoom)
    } : null,
    memoryMegabytes: Number.isFinite(performance.memory?.usedJSHeapSize) ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null
  } : null;
  useEffect(() => {
    if (!debugMode || !isActive) return;
    arcEvents.emit('canvas:debug-context', canvasDebugContext);
  }, [debugMode, isActive, nodes.length, renderedCanvasNodes.length, onScreenCanvasNodeCount, overlapDeferralThreshold, deferredNodeEditorIds.size, hoveredCanvasNode?.id, connectingWire?.nodeId, connections.length, visibleConnections.length, canvasWidth, canvasHeight, zoom, pan.x, pan.y, effectiveCanvasQuality, wireIndexThreshold, wireSpatialIndex, selectedNodeIds.length, wireCutAnimations.length, wirePulse, activePulseNodeIdSet, rendererDebug.nodeCullOverscan, rendererDebug.nodeCullThreshold, rendererDebug.wireCullOverscan, rendererDebug.zoomCullBuffer]);
  const visibleCanvas = { left: 0, top: 0, right: canvasWidth, bottom: canvasHeight };
  if (canvasGeometry.sidebar && canvasBounds) {
    const sidebarBounds = canvasGeometry.sidebar;
    if (sidebarBounds.left <= canvasBounds.left + 1 && sidebarBounds.right > canvasBounds.left) {
      visibleCanvas.left = Math.min(canvasWidth, Math.max(visibleCanvas.left, (sidebarBounds.right - canvasBounds.left) / canvasDisplayScale));
    }
  }
  const dockBounds = canvasGeometry.dock;
  if (dockBounds && canvasBounds && dockBounds.left < canvasBounds.right && dockBounds.right > canvasBounds.left && dockBounds.top < canvasBounds.bottom) {
    visibleCanvas.bottom = Math.max(0, Math.min(canvasHeight, (dockBounds.top - canvasBounds.top) / canvasDisplayScale));
  }
  const safeMargin = Math.min(16, Math.max(1, (visibleCanvas.right - visibleCanvas.left) / 3), Math.max(1, (visibleCanvas.bottom - visibleCanvas.top) / 3));
  const safeLeft = Math.min(visibleCanvas.right, visibleCanvas.left + safeMargin);
  const safeRight = Math.max(safeLeft, visibleCanvas.right - safeMargin);
  const safeTop = Math.min(visibleCanvas.bottom, visibleCanvas.top + safeMargin);
  const safeBottom = Math.max(safeTop, visibleCanvas.bottom - safeMargin);
  const getCanvasOverlayObstacle = (bounds) => bounds && canvasBounds ? {
    left: (bounds.left - canvasBounds.left) / canvasDisplayScale - 10,
    top: (bounds.top - canvasBounds.top) / canvasDisplayScale - 10,
    right: (bounds.right - canvasBounds.left) / canvasDisplayScale + 10,
    bottom: (bounds.bottom - canvasBounds.top) / canvasDisplayScale + 10
  } : null;
  const canvasOverlayObstacles = [getCanvasOverlayObstacle(canvasGeometry.tools), getCanvasOverlayObstacle(canvasGeometry.breadcrumbs)].filter(Boolean);
  const remoteCursorViews = remoteActions.filter((peer) => peer.action?.cursor).map((peer) => {
    const cursor = peer.action.cursor;
    const screenX = pan.x + cursor.x * zoom;
    const screenY = pan.y + cursor.y * zoom;
    const offscreen = canvasWidth > 0 && canvasHeight > 0 && (screenX < safeLeft || screenX > safeRight || screenY < safeTop || screenY > safeBottom);
    if (!offscreen) return { peer, offscreen: false };
    const centerX = (safeLeft + safeRight) / 2;
    const centerY = (safeTop + safeBottom) / 2;
    const dx = screenX - centerX;
    const dy = screenY - centerY;
    const availableX = Math.max(1, (safeRight - safeLeft) / 2);
    const availableY = Math.max(1, (safeBottom - safeTop) / 2);
    const xScale = dx ? availableX / Math.abs(dx) : Infinity;
    const yScale = dy ? availableY / Math.abs(dy) : Infinity;
    const scale = Math.min(xScale, yScale);
    let left = centerX + dx * scale - 10;
    let top = centerY + dy * scale - 10;
    let edge = xScale <= yScale ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom');
    ({ left, top, edge } = avoidCanvasOverlayObstacles({ left, top, edge }, canvasOverlayObstacles, {
      left: safeLeft - 10,
      right: safeRight - 10,
      top: safeTop - 10,
      bottom: safeBottom - 10
    }));
    return {
      peer,
      offscreen: true,
      left,
      top,
      angle: Math.atan2(dy, dx) * 180 / Math.PI,
      edge
    };
  });
  const minimapCollaborators = remoteCursorViews.map(({ peer }) => {
    const cursor = peer.action.cursor;
    const idle = peer.action.kind === 'idle' || peer.action.cursorIdle;
    return {
      userId: peer.userId,
      username: peer.username,
      x: cursor.x,
      y: cursor.y,
      avatar: peer.avatar,
      color: idle ? '#858c98' : /^#[\da-f]{6}$/i.test(peer.color || '') ? peer.color : getCollaboratorColor(peer.userId)
    };
  }).filter((peer) => Number.isFinite(peer.x) && Number.isFinite(peer.y));

  const displayedGraphChatMessages = graphChatComposerOpen
    ? graphChatHistory.filter((bubble) => bubble.projectId === projectId).slice(-60)
    : liveGraphChatMessages.filter((bubble) => bubble.projectId === projectId
      && (settings.keepChatMessagesVisible !== false || bubble.removeAt > graphChatClock)).slice(-5);
  const hasOlderCompactChatMessages = !graphChatComposerOpen
    && liveGraphChatMessages.filter((bubble) => bubble.projectId === projectId
      && (settings.keepChatMessagesVisible !== false || bubble.removeAt > graphChatClock)).length > displayedGraphChatMessages.length;

  useLayoutEffect(() => {
    const pending = pendingGraphChatDraftScrollRef.current;
    if (!pending) return;
    pendingGraphChatDraftScrollRef.current = null;
    const feed = graphChatFeedRef.current;
    if (!feed) return;
    feed.scrollTop = pending.followBottom
      ? feed.scrollHeight
      : Math.min(pending.scrollTop, feed.scrollHeight - feed.clientHeight);
    graphChatHistoryAtBottomRef.current = pending.followBottom;
    setGraphChatHasHiddenAbove(chatHasHiddenMessagesAbove(feed, graphChatComposerOpen, hasOlderCompactChatMessages));
    setGraphChatHasHiddenBelow(graphChatComposerOpen && feed.scrollTop + feed.clientHeight < feed.scrollHeight - 1);
  }, [graphChatDraft, graphChatComposerOpen, hasOlderCompactChatMessages]);

  useLayoutEffect(() => {
    const feed = graphChatFeedRef.current;
    if (!feed) {
      setGraphChatHasHiddenAbove(false);
      setGraphChatHasHiddenBelow(false);
      return undefined;
    }
    const updateHiddenAbove = () => {
      const hasHiddenAbove = chatHasHiddenMessagesAbove(feed, graphChatComposerOpen, hasOlderCompactChatMessages);
      setGraphChatHasHiddenAbove((current) => current === hasHiddenAbove ? current : hasHiddenAbove);
      const hasHiddenBelow = graphChatComposerOpen && feed.scrollTop + feed.clientHeight < feed.scrollHeight - 1;
      setGraphChatHasHiddenBelow((current) => current === hasHiddenBelow ? current : hasHiddenBelow);
    };
    updateHiddenAbove();
    const resizeObserver = new ResizeObserver(updateHiddenAbove);
    resizeObserver.observe(feed);
    for (const message of feed.children) resizeObserver.observe(message);
    const mutationObserver = new MutationObserver(updateHiddenAbove);
    mutationObserver.observe(feed, { childList: true, subtree: true, characterData: true });
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [displayedGraphChatMessages.length, displayedGraphChatMessages[displayedGraphChatMessages.length - 1]?.id, graphChatComposerOpen, hasOlderCompactChatMessages]);

  return (
    <div
      ref={containerRef}
      className={`node-canvas ${isPanning ? 'is-panning' : ''} ${isWheelPanning ? 'is-wheel-panning' : ''} ${isWheelZooming ? 'is-wheel-zooming' : ''} ${isPanning || isWheelPanning || isWheelZooming ? 'is-navigating-camera' : ''} ${draggingNode?.historyStarted && !draggingNode.released ? 'is-dragging-node' : ''} ${nodeMovePending && draggingNode?.historyStarted && !draggingNode.released ? 'is-node-move-pending' : ''} ${connectingWire ? 'is-connecting-wire' : ''} ${connectingWire?.clickToConnect ? 'is-click-connecting' : ''} ${graphChatComposerOpen ? 'has-graph-chat-composer' : ''} ${!isAbstractSemanticZoom && (altHeld || altDownRef.current) && !isLocked && !isPanning && !connectingWire && !drawingArrow && !(draggingNode?.historyStarted && !draggingNode.released) ? 'is-cutting-wires' : ''}`}
      style={{ display: isActive ? undefined : 'none' }}
      data-canvas-active={isActive ? 'true' : 'false'}
      data-performance={performanceReduced ? 'reduced' : 'normal'}
      data-canvas-quality={effectiveCanvasQuality}
      data-semantic-zoom={semanticZoomLevel}
      data-theme-node-outline={settings.themeColorNodeOutlines === true ? 'true' : undefined}
      onFocusCapture={(event) => {
        const target = event.target;
        setNodeEditorFocused(target instanceof Element && Boolean(target.closest('[data-node-card-id]')));
      }}
      onBlurCapture={(event) => {
        const target = event.relatedTarget;
        setNodeEditorFocused(target instanceof Element && Boolean(target.closest('[data-node-card-id]')));
      }}
      data-theme-pin-wire-colors={settings.themePinWireColors !== false ? 'true' : undefined}
      data-canvas-locked={isLocked ? 'true' : 'false'}
      data-hovered-wire={hoveredWireId ? 'true' : undefined}
      data-pin-descriptions={settings.pinDescriptionsAlways || shiftHeld ? 'true' : undefined}
      data-cut-require-modifier={settings.requireModifierToCutWires ? 'true' : undefined}
      onPointerDownCapture={handlePinPointerDownCapture}
      onPointerDown={startPan}
      onPointerMove={queuePointerMove}
      onClickCapture={handleIndexedWireClick}
      onClick={(event) => {
        if (settings.canvasRightClickPan && event.button === 0 && event.detail === 1 && isCanvasBackgroundTarget(event.target)) {
          openContextMenu(event);
          return;
        }
        if (event.detail !== 3 || event.target.closest?.('button, input, textarea, select, [data-node-card-id], [data-note-id], [data-wire-id], [data-arrow-id], [data-arrow-control-id]')) return;
        const bounds = canvasGeometryRef.current.bounds;
        if (!bounds) return;
        const displayScale = getCanvasDisplayScale(containerRef.current);
        const point = { x: ((event.clientX - bounds.left) / displayScale - pan.x) / zoom, y: ((event.clientY - bounds.top) / displayScale - pan.y) / zoom };
        const group = [...tagGroupLayouts].reverse().find((item) => point.x >= item.left && point.x <= item.left + item.width && point.y >= item.top && point.y <= item.top + item.height);
        if (group) {
          event.preventDefault();
          selectTagGroupNodes(group.id);
        }
      }}
      onPointerUp={finishCanvasPointer}
      onPointerCancel={() => {
        setHoveredCanvasNode(null);
        if (pointerMoveFrameRef.current) window.cancelAnimationFrame(pointerMoveFrameRef.current);
        pointerMoveFrameRef.current = 0; pendingPointerMoveRef.current = null; canvasInteractionActiveRef.current = false;
        const pendingNodeDrag = pendingNodeMoveDragRef.current;
        if (pendingNodeDrag) {
          pendingNodeDrag.cancelled = true;
          pendingNodeMoveDragRef.current = null;
          setNodeMovePending(false);
        }
        if (draggingNode) onReleaseNodeMoveLock?.(nodeMoveLockIds(draggingNode), graphId, projectId);
        draggingNodeRef.current = null;
        pendingPinDragRef.current = null;
        setPendingPinDragNodeId(null);
        if (wireCutDragRef.current?.active) {
          wireCutDragRef.current = null;
          suppressWireClickUntilRef.current = Date.now() + 400;
        }
        window.clearTimeout(touchNodeGestureRef.current?.timer);
        touchNodeGestureRef.current = null;
        touchPointersRef.current.clear(); touchPinchRef.current = null;
        if (isPanning) setPan(viewportRef.current.pan);
        setIsPanning(false);
        const nodePositions = collaborationMotionSupported && draggingNode ? (draggingNode.nodeIds || [draggingNode.id]).map((id) => { const node = nodes.find((item) => item.id === id); return node ? { id, x: node.x, y: node.y } : null; }).filter(Boolean) : undefined;
        if (collaborationCursorRef.current) onCollaborationAction?.({ kind: 'cursor', cursor: collaborationCursorRef.current, mode: 'move', selectedNodeIds, nodePositions }, true);
        draggingNodeRef.current = null;
        setDraggingNode(null); setDraggingNote(null); selectionStartRef.current = null; setSelectionBox(null); rightPanOriginRef.current = null; rightPanMovedRef.current = false; cancelConnectingWire(); onHistoryGroupEnd?.();
        if (drawingArrow && !collaborationCursorRef.current) onCollaborationAction?.({ kind: 'cursor', cursor: drawingArrow.end, mode: 'move', selectedNodeIds }, true);
        setDrawingArrow(null); setDraggingArrows(null);
      }}
      onContextMenu={openContextMenu}
      onDragOver={updateLibraryDragPreview}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setLibraryDragPreview(null); }}
      onDrop={(event) => {
        const graphRaw = readTransferData(event.dataTransfer, 'application/x-arc-graph-call');
        const raw = readTransferData(event.dataTransfer, 'application/x-arc-node');
        const embedRaw = readTransferData(event.dataTransfer, 'application/x-arc-embed-asset');
        const modalRaw = readTransferData(event.dataTransfer, 'application/x-arc-modal-asset');
        const componentsV2Raw = readTransferData(event.dataTransfer, 'application/x-arc-components-v2-asset');
        const fallback = parseLibraryTransferText(readTransferData(event.dataTransfer, 'text/plain'));
        let nodePayload = window.__arcNodeDragPayload;
        let graphPayload = window.__arcGraphDragPayload;
        let embedPayload = window.__arcEmbedDragPayload;
        let modalPayload = window.__arcModalDragPayload;
        let componentsV2Payload = window.__arcComponentsV2DragPayload;
        if (raw) { try { nodePayload = JSON.parse(raw); } catch {} }
        if (graphRaw) { try { graphPayload = JSON.parse(graphRaw); } catch {} }
        if (embedRaw) { try { embedPayload = JSON.parse(embedRaw); } catch {} }
        if (modalRaw) { try { modalPayload = JSON.parse(modalRaw); } catch {} }
        if (componentsV2Raw) { try { componentsV2Payload = JSON.parse(componentsV2Raw); } catch {} }
        if (componentsV2Payload?.id && window.__arcComponentsV2DragPayload?.id === componentsV2Payload.id) {
          componentsV2Payload = { ...componentsV2Payload, attachments: window.__arcComponentsV2DragPayload.attachments || [] };
        }
        const fallbackPayload = fallback && window.__arcLibraryDragPayloads?.[fallback.token]?.payload;
        if (!nodePayload && !graphPayload && !embedPayload && !modalPayload && !componentsV2Payload && fallbackPayload) {
          if (fallback.mimeType === 'application/x-arc-node') nodePayload = fallbackPayload;
          else if (fallback.mimeType === 'application/x-arc-graph-call') graphPayload = fallbackPayload;
          else if (fallback.mimeType === 'application/x-arc-embed-asset') embedPayload = fallbackPayload;
          else if (fallback.mimeType === 'application/x-arc-modal-asset') modalPayload = fallbackPayload;
          else if (fallback.mimeType === 'application/x-arc-components-v2-asset') componentsV2Payload = fallbackPayload;
        }
        setLibraryDragPreview(null);
        if (collaborationCursorRef.current) onCollaborationAction?.({ kind: 'cursor', cursor: collaborationCursorRef.current, mode: 'move', selectedNodeIds }, true);
        window.__arcNodeDragPayload = null;
        window.__arcGraphDragPayload = null;
        window.__arcEmbedDragPayload = null;
        window.__arcModalDragPayload = null;
        window.__arcComponentsV2DragPayload = null;
        if (!nodePayload && !graphPayload && !embedPayload && !modalPayload && !componentsV2Payload) return;
        event.preventDefault();
        event.stopPropagation();
        const bounds = canvasGeometryRef.current.bounds;
        const displayScale = getCanvasDisplayScale(containerRef.current);
        try {
          const position = { x: Math.round(((event.clientX - bounds.left) / displayScale - pan.x) / zoom), y: Math.round(((event.clientY - bounds.top) / displayScale - pan.y) / zoom) };
          if (componentsV2Payload) {
            applyComponentsV2AssetToTarget(componentsV2Payload, event.target);
          } else if (embedPayload) {
            const targetId = event.target instanceof Element ? event.target.closest('[data-node-card-id]')?.getAttribute('data-node-card-id') : null;
            const target = nodes.find((node) => node.id === targetId && node.type === 'build_embed');
            if (target) {
              onNodesChange?.(nodes.map((node) => node.id === target.id ? { ...node, data: { ...node.data, blocks: structuredCloneSafe(embedPayload.blocks || []), embedName: embedPayload.name || 'Untitled embed' } } : node));
            } else {
              onNodeDrop?.(embedPayload, position);
            }
          } else if (modalPayload) {
            const targetId = event.target instanceof Element ? event.target.closest('[data-node-card-id]')?.getAttribute('data-node-card-id') : null;
            const target = nodes.find((node) => node.id === targetId && node.type === 'build_modal');
            if (target) {
              onNodesChange?.(nodes.map((node) => node.id === target.id ? { ...node, data: { ...node.data, modal: structuredCloneSafe(modalPayload.modal || {}) } } : node));
            } else {
              onNodeDrop?.(modalPayload, position);
            }
          } else {
            onNodeDrop?.(graphPayload ? { type: 'graph-call', ...graphPayload } : nodePayload, position);
          }
        } catch {}
      }}
    >
      {selectedNodeIds.length > 1 && !connectingWire && <div className="canvas-multiselect-toolbar" role="toolbar" aria-label="Selection actions" onPointerDown={(event) => event.stopPropagation()}>
        <span role="status" aria-live="polite">{selectedNodeIds.length} selected</span>
        {!isAbstractSemanticZoom && <>
          <button type="button" aria-label={`Disconnect ${selectedWireCount} connected wires`} title={`Disconnect wires${selectedWireCount ? ` (${selectedWireCount})` : ''}`} disabled={!selectedWireCount || selectedNodeMoveLocked || isLocked || canvasLocked || !canWriteGraphs} onClick={disconnectSelectedNodeWires}><Scissors size={15} /></button>
          <button type="button" aria-label={`Delete ${selectedNodeIds.length} selected nodes`} title="Delete selected nodes" disabled={selectedNodeMoveLocked || isLocked || canvasLocked || !canWriteGraphs} onClick={() => deleteSelectedItems(selectedNodeIds, [], false, [])}><Trash2 size={15} /></button>
        </>}
        <button type="button" aria-label="Clear node selection" title="Clear selection" onClick={() => selectNodes([])}><X size={15} /></button>
      </div>}
      {connectingWire?.clickToConnect && <div className="wire-connect-hint">Click or tap a matching socket to connect <kbd>Esc</kbd></div>}

      <div className={`canvas-surface ${settings.showGrid === false ? 'is-grid-hidden' : ''}`} aria-hidden="true" style={{ '--grid-size': `${gridScreenSize}px`, '--grid-dot-size': `${gridDotSize}px`, '--grid-dot-gap': '0.2px', '--grid-x': `${gridBackgroundX}px`, '--grid-y': `${gridBackgroundY}px` }} />
      <div ref={canvasWorldRef} className="canvas-world" style={{ transform: `translate3d(${viewportRef.current.pan.x}px, ${viewportRef.current.pan.y}px, 0) scale(${viewportRef.current.zoom})` }}>
        {tagGroupLayouts.map((group) => <div key={group.id} className="canvas-tag-group" aria-hidden="true" style={{ left: group.left, top: group.top, width: group.width, height: group.height, '--tag-group-color': group.color }} />)}
        {remoteActions.filter((peer) => peer.action?.kind === 'selection' && peer.action.selectionRect).map((peer) => {
          const rect = peer.action.selectionRect;
          return <div key={`remote-selection-box-${peer.userId}`} className="canvas-remote-selection-box" style={{ left: rect.left, top: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top, '--collaborator-color': peer.color }}><span>{peer.username}</span></div>;
        })}
        <svg className={`wire-layer wire-layer-base${wireSpatialIndex ? ' wire-layer-indexed' : ''}`} width="20000" height="20000" aria-label="Graph connections">
          {visibleBaseConnections.map((connection) => renderWire(connection, false))}
        </svg>
        <svg className="canvas-arrow-layer" width="20000" height="20000" aria-label="Canvas arrows">
          <defs>
            {canvasArrows.map((arrow) => <marker key={arrow.id} id={getArrowMarkerId(arrow.id)} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={arrow.color || getCollaboratorColor(arrow.createdById)} />
            </marker>)}
            {remoteActions.filter((peer) => peer.action?.kind === 'arrow-drag' && peer.action.start && peer.action.cursor)
              .map((peer) => <marker key={`remote-${peer.userId}`} id={`${arrowMarkerId}-remote-${String(peer.userId).replace(/[^a-zA-Z0-9_-]/g, '')}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={peer.color} />
              </marker>)}
            <marker id={`${arrowMarkerId}-preview`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={currentUser?.color || getCollaboratorColor(currentUser?.id)} />
            </marker>
          </defs>
          {canvasArrows.map((arrow) => {
            const drag = draggingArrows?.ids.includes(arrow.id) ? draggingArrows : null;
            const initial = drag?.initial[arrow.id];
            const offsetX = initial ? drag.deltaX || 0 : 0;
            const offsetY = initial ? drag.deltaY || 0 : 0;
            const start = { x: (initial?.start.x ?? arrow.start.x) + offsetX, y: (initial?.start.y ?? arrow.start.y) + offsetY };
            const end = { x: (initial?.end.x ?? arrow.end.x) + offsetX, y: (initial?.end.y ?? arrow.end.y) + offsetY };
            const selected = selectedArrowIds.includes(arrow.id);
            const remotelySelected = remoteActions.some((peer) => peer.action?.kind === 'selection' && peer.action.selectedArrowIds?.includes(arrow.id));
            const remaining = Math.max(0, (arrow.expiresAt || Infinity) - arrowClock);
            const opacity = arrow.locked ? 1 : Math.min(1, remaining / 2000);
            const path = `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
            return <g key={arrow.id} className={`canvas-arrow ${arrow.locked ? 'is-locked' : 'is-transient'} ${selected ? 'is-selected' : ''} ${remotelySelected ? 'is-collaborator-selected' : ''} ${arrow.removing ? 'is-removing' : ''}`} style={{ '--arrow-color': arrow.color || getCollaboratorColor(arrow.createdById), opacity: reduceMotion && arrow.removing ? 0 : opacity }}>
              {selected && <path d={path} className="canvas-arrow-selection-outline" />}
              <path d={path} className="canvas-arrow-visible" markerEnd={`url(#${getArrowMarkerId(arrow.id)})`} />
              <path
                d={path}
                className="canvas-arrow-hit-area"
                data-arrow-id={arrow.id}
                onPointerDown={arrow.removing ? undefined : (event) => beginArrowDrag(event, arrow)}
                onContextMenu={arrow.removing ? undefined : openContextMenu}
              />
              {selected && <text x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 10} className="canvas-arrow-author" textAnchor="middle">{arrow.createdBy || 'Unknown'}</text>}
              {selected && <g className="canvas-arrow-endpoints" pointerEvents="none"><circle cx={start.x} cy={start.y} r="3" /><circle cx={end.x} cy={end.y} r="3" /></g>}
            </g>;
          })}
          {drawingArrow && <path d={`M ${drawingArrow.start.x} ${drawingArrow.start.y} L ${drawingArrow.end.x} ${drawingArrow.end.y}`} className="canvas-arrow-visible canvas-arrow-preview" style={{ '--arrow-color': currentUser?.color || getCollaboratorColor(currentUser?.id) }} markerEnd={`url(#${arrowMarkerId}-preview)`} />}
          {remoteActions.filter((peer) => peer.action?.kind === 'arrow-drag' && peer.action.start && peer.action.cursor)
            .map((peer) => <path key={`remote-arrow-${peer.userId}`} d={`M ${peer.action.start.x} ${peer.action.start.y} L ${peer.action.cursor.x} ${peer.action.cursor.y}`} className="canvas-arrow-visible canvas-arrow-preview" style={{ '--arrow-color': peer.color }} markerEnd={`url(#${arrowMarkerId}-remote-${String(peer.userId).replace(/[^a-zA-Z0-9_-]/g, '')})`} />)}
        </svg>
        {canvasArrows.filter((arrow) => selectedArrowIds.includes(arrow.id)).map((arrow) => {
          const drag = draggingArrows?.ids.includes(arrow.id) ? draggingArrows : null;
          const initial = drag?.initial[arrow.id];
          const end = {
            x: (initial?.end.x ?? arrow.end.x) + (drag?.deltaX || 0),
            y: (initial?.end.y ?? arrow.end.y) + (drag?.deltaY || 0)
          };
          const manageable = !canvasLocked && !isLocked && canWriteGraphs && mayManageArrow(arrow)
            && (arrow.locked || (arrows.filter((item) => item?.locked).length < 300
              && (collaborationReady || arrow.createdById === currentUser?.id)));
          const lockTitle = !arrow.locked && arrows.filter((item) => item?.locked).length >= 300
            ? 'This graph already has the maximum of 300 saved arrows'
            : arrow.locked ? 'Unlock arrow and let it fade' : 'Keep arrow permanently';
          return <div key={`arrow-controls-${arrow.id}`} className="canvas-arrow-controls" data-arrow-control-id={arrow.id} style={{ left: end.x + 10, top: end.y - 13 }}>
            <button type="button" title={lockTitle} aria-label={lockTitle} disabled={!manageable} onPointerDown={(event) => event.stopPropagation()} onClick={() => toggleArrowLock(arrow)}>{arrow.locked ? <LockKeyhole size={12} /> : <LockOpen size={12} />}</button>
            <button type="button" title="Delete arrow" aria-label="Delete arrow" disabled={canvasLocked || (arrow.locked && (isLocked || !canWriteGraphs || !mayManageArrow(arrow)))} onPointerDown={(event) => event.stopPropagation()} onClick={() => deleteSelectedItems([], [], false, [arrow.id])}><X size={12} /></button>
          </div>;
        })}
        {renderedCanvasNodes.map((node) => {
          const remoteVisual = remoteNodeVisualStateById.get(node.id) || EMPTY_REMOTE_NODE_STATE;
          const remoteSelection = remoteVisual.selection;
          const remoteOwner = remoteVisual.owner;
          const isSelected = selectedNodeIdSet.has(node.id);
          const isWireSource = connectingWire?.nodeId === node.id;
          const isWireRelated = relatedNodeIds.has(node.id) && !isSelected;
          const isFindMatch = canvasFindResultIds.has(node.id);
          const isFindCurrent = isFindMatch && canvasFindCurrentNodeId === node.id;
          const definition = nodeDefinitionsById.get(node.id);
          const templatePreviewValues = templatePreviewValuesByNode.get(node.id) || EMPTY_TEMPLATE_PREVIEW_VALUES;
          const remoteSocketReveal = remoteSocketRevealByNode.get(node.id) || EMPTY_SOCKET_REVEAL;
          const remotePosition = remoteNodePositionById.get(node.id);
          const nodeMoveLock = nodeMoveLocks[node.id];
          const nodeMoveLocked = isNodeBeingMovedByOther(node.id);
          const localPosition = localNodePositionById?.get(node.id);
          const displayPosition = localPosition || remotePosition || node;
          const nodeLoadFailed = nodeDefinitionsReady && (node.pluginUnavailable || !definition || definition.loadFailed);
          const isAbstractNode = isAbstractSemanticNode(node.id);
          const connectedInputPinIds = connectedInputIds.get(node.id) || EMPTY_PIN_SET;
          const connectedOutputPinIds = connectionByNodePin.outgoing.get(node.id) || EMPTY_PIN_SET;
          const loadFailureReason = node.pluginId
            ? node.pluginUnavailable
              ? `${node.pluginName || node.pluginId} is not installed or available from a trusted source.`
              : `${node.pluginName || node.pluginId} is installed, but this node is not supported by this ARC Studio version.`
            : 'This node type is not supported by this ARC Studio version or its plugin is not installed.';
          const semanticCardHeight = nodeWorldSizeCacheRef.current.sizes.get(node.id)?.height || estimateNodeCardHeight(node, definition);
          const semanticPins = (connectedPinIds, direction) => {
            const offsets = abstractSocketOffsetsByNode.get(node.id)?.[direction];
            const pins = direction === 'input' ? definition?.inputs : definition?.outputs;
            const pinIds = getCanvasAbstractPinIds(pins || [], connectedPinIds);
            const pinSize = Math.max(4, Math.min(
              28,
              CANVAS_SEMANTIC_ZOOM.abstractNodeHeight * 0.68 / (pinIds.length + 1) * 0.9
            ));
            return pinIds.map((pinId) => {
              const pin = pins?.find((item) => item.id === pinId);
              return {
                id: pinId,
                offset: offsets?.get(pinId) ?? CANVAS_SEMANTIC_ZOOM.abstractNodeHeight / 2,
                size: pinSize,
                connected: connectedPinIds.has(pinId),
                color: PinColors[pin?.colorType || pin?.type] || '#9299a6'
              };
            });
          };
          const deferNodeConfig = deferredNodeEditorIds.has(node.id)
            || isCompactSemanticZoom && !semanticFullDetailNodeIds.has(node.id);
          return (
            <div
              className={`node-position ${semanticZoomLevel === 'compact' ? 'is-semantic-compact' : ''} ${isWireSource ? 'is-wire-source' : ''} ${draggingNode && (draggingNode.nodeIds || [draggingNode.id]).includes(node.id) && draggingNode.historyStarted && !draggingNode.released ? 'is-node-dragging' : ''} ${shakingNodeId === node.id ? 'is-shaking' : ''} ${isSelected ? 'is-selected' : ''} ${isFindMatch ? 'is-canvas-find-match' : ''} ${isFindCurrent ? 'is-canvas-find-current' : ''} ${remoteOwner || nodeMoveLocked ? 'is-collaborator-active' : ''} ${remoteVisual.dragging ? 'is-collaborator-dragging' : ''} ${nodeMoveLocked ? 'is-node-move-locked' : ''} ${remotePosition ? 'is-remote-moving' : ''} ${remoteSelection ? 'is-collaborator-selected' : ''} ${nodeLoadFailed ? 'is-node-load-failed' : ''}`}
              key={node.id}
              style={{ transform: `translate3d(${displayPosition.x}px, ${displayPosition.y}px, 0)`, zIndex: isWireSource ? 18 : isSelected ? 16 : isWireRelated ? 14 : hoveredCanvasNode?.id === node.id ? hoveredCanvasNode.depth : undefined, '--collaborator-color': remoteOwner?.color || nodeMoveLock?.color }}
              inert={nodeMoveLocked ? '' : undefined}
              title={nodeMoveLocked ? `${nodeMoveLock?.username || 'A collaborator'} is moving this node` : undefined}
              onPointerDownCapture={nodeMoveLocked ? (event) => { event.preventDefault(); event.stopPropagation(); } : undefined}
              onClickCapture={nodeMoveLocked ? (event) => { event.preventDefault(); event.stopPropagation(); } : undefined}
              onContextMenuCapture={nodeMoveLocked ? (event) => { event.preventDefault(); event.stopPropagation(); } : undefined}
              onPointerDown={nodeLoadFailed ? undefined : (event) => beginNodeDrag(event, node)}
            >
              {isAbstractNode ? (
                <CanvasAbstractNode
                  node={node}
                  definition={definition}
                  zoom={zoomRef.current}
                  scale={abstractNodeScalesById.get(node.id) || 1}
                  inputPins={semanticPins(connectedInputPinIds, 'input')}
                  outputPins={semanticPins(connectedOutputPinIds, 'output')}
                  selected={isSelected}
                  illuminated={activePulseNodeIdSet.has(node.id)}
                  loadFailed={nodeLoadFailed}
                  callableGraphs={callableGraphs}
                  onSelect={canvasNodeHandlers.onSelect}
                  onOpenFunctionGraph={canvasNodeHandlers.onOpenFunctionGraph}
                />
              ) : (
                <CanvasNode
                  node={node}
                  definition={definition}
                  loadFailed={nodeLoadFailed}
                  loadFailureReason={loadFailureReason}
                  authToken={authToken}
                  connectedInputIds={connectedInputPinIds}
                  connectedOutputIds={connectedOutputPinIds}
                  pinRevealEnabled={settings.progressiveSocketReveal !== false}
                  compactNodes={settings.compactNodes === true || isCompactSemanticZoom}
                  manageOcclusion
                  deferConfig={deferNodeConfig}
                  semanticCompact={semanticZoomLevel === 'compact'}
                  isCanvasNavigating={deferNodeConfig && (isPanning || isWheelPanning || isWheelZooming)}
                  reservedHeight={semanticZoomLevel !== 'compact' && deferredNodeEditorIds.has(node.id) ? semanticCardHeight : 0}
                  onCanvasNodeHover={onCanvasNodeHover}
                  isNodeDragging={Boolean(draggingNode && (draggingNode.nodeIds || [draggingNode.id]).includes(node.id) && draggingNode.historyStarted && !draggingNode.released)}
                  isConnectingWire={Boolean(connectingWire?.nodeId === node.id || pendingPinDragNodeId === node.id)}
                  connectingPin={connectingWire?.nodeId === node.id ? connectingWire : pendingPinDragNodeId === node.id ? pendingPinDragRef.current : null}
                  autoRevealInputs={autoRevealInputNodeIds.has(node.id) || remoteSocketReveal.inputs}
                  autoRevealOutputs={remoteSocketReveal.outputs}
                  incomingConnections={connectionByNodePin.incoming.get(node.id)}
                  nodeById={nodeById}
                  nodeDefinitionsById={nodeDefinitionsById}
                  componentsV2SourceConnected={Boolean(connectionByNodePin.incoming.get(node.id)?.get('components') && ['build_components', 'modify_components_v2'].includes(nodeById.get(connectionByNodePin.incoming.get(node.id).get('components').sourceNodeId)?.type))}
                  graphVariables={canvasGraphVariables}
                  eventTemplatePaths={eventTemplatePaths}
                  templatePreviewValues={templatePreviewValues}
                  modalFieldOptions={modalFieldOptions}
                  appEmojis={appEmojis}
                  mediaAssets={mediaAssets}
                  onUploadMedia={onUploadMedia}
                  onLoadMediaContent={onLoadMediaContent}
                  callableGraphs={callableGraphs}
                  snappedPin={connectingWire?.snapTarget?.nodeId === node.id ? connectingWire.snapTarget : null}
                  selected={isSelected}
                  illuminated={activePulseNodeIdSet.has(node.id)}
                  simulationMetric={simulationMetricsByNode.get(node.id)}
                  simulationActive={Boolean(simulationOverlay?.running && latestSimulationStep?.nodeId === node.id)}
                  isLocked={isLocked}
                  findOptions={canvasFindOpen && canvasFindQuery.trim() ? {
                    query: canvasFindQuery,
                    matchCase: canvasFindCaseSensitive,
                    wholeWord: canvasFindWholeWord,
                    regex: canvasFindRegex
                  } : null}
                  isFindCurrent={isFindCurrent}
                  {...canvasNodeHandlers}
                />
              )}
            </div>
          );
        })}

        <svg className={`wire-layer wire-layer-selected${wireSpatialIndex ? ' wire-layer-indexed' : ''}${connectingWire ? ' wire-layer-connecting' : ''}`} width="20000" height="20000" aria-label="Elevated connections">
          {visibleElevatedConnections.map((connection) => renderWire(connection, true, true))}
          {wireCutAnimations.map((animation) => <g key={`cut-${animation.id}`} className="wire-cut-expansion" style={{ '--wire-color': animation.color }}>
            <path d={wireRangePath(animation.geometry, 0, animation.t, true)} pathLength="1" style={{ '--wire-cut-duration': `${animation.duration}ms` }} />
            <path d={wireRangePath(animation.geometry, animation.t, 1)} pathLength="1" style={{ '--wire-cut-duration': `${animation.duration}ms` }} />
          </g>)}
          {connectingWire && <path
            d={connectingWirePreviewPath}
            className={`wire-preview${connectingWire.originalConnection ? ' wire-preview-reroute' : ''}${isAbstractSemanticZoom ? ' is-abstract' : ''}`} style={{ '--wire-color': PinColors[connectingWire.pinType] || '#9299a6' }} />}
          {remoteActions.filter((peer) => peer.action?.kind === 'wire-drag' && peer.action.start && peer.action.cursor).map((peer) => <RemoteWirePreview
            key={`remote-wire-${peer.userId}`}
            peer={peer}
            start={getWirePreviewStart(peer.action)}
            computePath={computePath}
            abstract={isAbstractSemanticZoom}
          />)}
        </svg>
        {notes.map((note) => {
          const noteDragInitial = draggingNote?.noteIds?.includes(note.id) ? draggingNote.initialPositions[note.id] : null;
          const activePosition = noteDragInitial ? { x: noteDragInitial.x + (draggingNote.deltaX || 0), y: noteDragInitial.y + (draggingNote.deltaY || 0) } : note;
          const mayEdit = mayEditNote(note) && !isLocked;
          const noteLock = noteEditLocks[note.id];
          const ownsNoteLock = Boolean(noteLock && noteLock.userId === currentUser?.id && noteLock.clientId === collaborationClientId);
          const lockHeldByOther = isNoteBeingEditedByOther(note.id);
          const canEditText = mayEdit && (!collaborationOnline || ownsNoteLock);
          const remotePosition = remoteActions.find((peer) => peer.action?.notePositions?.some((position) => position.id === note.id))?.action.notePositions.find((position) => position.id === note.id);
          const remoteOwner = remoteActions.find((peer) => peer.action?.kind === 'note-drag' && (peer.action.noteId === note.id || peer.action.noteIds?.includes(note.id))
            || peer.action?.notePositions?.some((position) => position.id === note.id));
          const headerLabel = lockHeldByOther ? 'Note'
            : focusedNoteId === note.id && collaborationOnline && mayEdit
              ? !collaborationReady ? 'Connecting…' : ownsNoteLock ? 'Editing' : 'Waiting for edit access…'
              : 'Note';
          const displayPosition = noteDragInitial ? activePosition : remotePosition || activePosition;
          return <article key={note.id} data-note-id={note.id} className={`canvas-note-card ${note.locked ? 'is-locked' : ''} ${selectedNoteIds.includes(note.id) ? 'is-selected' : ''} ${remoteOwner || lockHeldByOther ? 'is-collaborator-active' : ''} ${remoteActions.some((peer) => peer.action?.kind === 'note-drag' && (peer.action.noteId === note.id || peer.action.noteIds?.includes(note.id))) ? 'is-collaborator-dragging' : ''} ${remotePosition ? 'is-remote-moving' : ''} ${remoteActions.some((peer) => peer.action?.selectedNoteIds?.includes(note.id)) ? 'is-collaborator-selected' : ''}`} style={{ left: displayPosition.x, top: displayPosition.y, '--note-color': note.color || '#f6d365', '--collaborator-color': remoteOwner?.color || noteLock?.color || '#b794f4' }} onPointerDown={(event) => { event.stopPropagation(); if (!(event.target instanceof Element) || !event.target.closest('.canvas-note-header')) handleNoteSelectionPointerDown(event, note.id); }} onContextMenu={(event) => { event.stopPropagation(); openContextMenu(event); }}>
            <header className="canvas-note-header" onPointerDown={(event) => {
              if (event.button !== 0 || event.target instanceof Element && event.target.closest('button') || !mayEdit || lockHeldByOther) return;
              if (event.metaKey || event.ctrlKey) { event.stopPropagation(); handleNoteSelectionPointerDown(event, note.id); return; }
              if (!selectedNoteIds.includes(note.id)) handleNoteSelectionPointerDown(event, note.id);
              event.preventDefault(); event.stopPropagation();
              const movingNotes = (selectedNoteIds.includes(note.id) ? notes.filter((item) => selectedNoteIds.includes(item.id)) : [note])
                .filter((item) => mayEditNote(item) && !isNoteBeingEditedByOther(item.id));
              const initialPositions = Object.fromEntries(movingNotes.map((item) => [item.id, { x: item.x, y: item.y }]));
              setDraggingNote({ id: note.id, noteIds: movingNotes.map((item) => item.id), initialPositions, startX: event.clientX, startY: event.clientY, deltaX: 0, deltaY: 0, historyStarted: false });
              containerRef.current?.setPointerCapture?.(event.pointerId);
            }}>
              <span>{headerLabel}</span>
              {noteLock && Number.isFinite(noteLock.expiresAt) && (() => {
                const seconds = Math.max(0, Math.ceil((noteLock.expiresAt - noteLockClock) / 1000));
                const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
                const owner = noteLock.username || 'A collaborator';
                return <span className={`canvas-note-lock-timer${seconds <= 5 ? ' is-expiring' : ''}`} title={`${owner} · lock ${time}`} aria-label={`${owner} is editing this note, lock ${time}`} onPointerDown={(event) => event.stopPropagation()}>{time}</span>;
              })()}
              <span className="canvas-note-actions">
                <button type="button" title={note.locked ? 'Unlock note' : 'Lock note'} disabled={!mayEdit || lockHeldByOther} onClick={(event) => { event.stopPropagation(); updateNote(note.id, { locked: !note.locked }); }} aria-label={note.locked ? 'Unlock note' : 'Lock note'}>{note.locked ? <LockKeyhole size={12} /> : <LockOpen size={12} />}</button>
                <button type="button" title="Delete note" disabled={!mayEdit || lockHeldByOther} onClick={(event) => { event.stopPropagation(); onNotesChange?.(notes.filter((item) => item.id !== note.id)); }} aria-label="Delete note">×</button>
              </span>
            </header>
            <DiscordTextField as="textarea" aria-label="Graph note" value={note.text || ''} readOnly={!canEditText} placeholder="Add a note…" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={4000} discordAutocomplete appEmojis={appEmojis} onKeyDown={(event) => event.stopPropagation()} onFocus={() => { focusedNoteRef.current = { roomKey: collaborationRoomKey, noteId: note.id }; noteEditHistoryRef.current = { noteId: note.id, historyStarted: false }; setFocusedNote(focusedNoteRef.current); }} onBlur={() => { if (focusedNoteRef.current?.roomKey === collaborationRoomKey && focusedNoteRef.current.noteId === note.id) focusedNoteRef.current = null; if (noteEditHistoryRef.current?.noteId === note.id) { if (noteEditHistoryRef.current.historyStarted) onHistoryGroupEnd?.(); noteEditHistoryRef.current = null; } setFocusedNote((current) => current?.roomKey === collaborationRoomKey && current.noteId === note.id ? null : current); if (ownsNoteLock) onReleaseNoteEditLock?.(note.id); }} onChange={(event) => { if (canEditText) { if (noteEditHistoryRef.current?.noteId === note.id && !noteEditHistoryRef.current.historyStarted) { onHistoryGroupStart?.(); noteEditHistoryRef.current.historyStarted = true; } updateNote(note.id, { text: event.target.value }); } }} />
            <div className="canvas-note-colors" aria-label="Note color">
              {['#f6d365', '#fca5a5', '#93c5fd', '#86efac', '#c4b5fd', '#f0abfc'].map((color) => <button key={color} type="button" aria-label={`Set note color ${color}`} title="Change note color" disabled={!mayEdit || lockHeldByOther} className={note.color === color ? 'is-selected' : ''} style={{ '--note-color': color }} onClick={() => updateNote(note.id, { color })} />)}
            </div>
            <footer title={`Created by ${note.createdBy || 'Unknown'} · ${new Date(note.createdAt).toLocaleString()}${note.editedBy ? ` · Edited by ${note.editedBy} · ${new Date(note.editedAt).toLocaleString()}` : ''}`}>
              <span>By {note.createdBy || 'Unknown'}</span>{note.editedAt && note.editedAt !== note.createdAt && <span>Edited {note.editedBy || ''}</span>}
            </footer>
          </article>;
        })}
        <div className="canvas-tag-group-label-layer" aria-label="Canvas sections">
          {tagGroupLayouts.map((group) => <div key={group.id} className={`canvas-tag-group-label-anchor ${shouldCenterCanvasTagGroupLabel({ zoom, nodeCount: group.layoutNodeCount, itemCount: group.layoutItemCount, width: group.width, height: group.height }) ? 'is-centered' : ''} ${isAbstractSemanticZoom && group.nodeIds?.some((id) => selectedNodeIdSet.has(id)) ? 'has-selected-node' : ''}`} data-tag-group-id={group.id} style={{ left: group.left, top: group.top, width: group.width, height: group.height, '--tag-group-color': group.color, '--tag-label-size': `${Math.max(11, 12 / zoom)}px`, '--tag-label-max-width': isAbstractSemanticZoom ? '95%' : undefined }}>
            <button type="button" className="canvas-tag-group-label" data-tag-group-id={group.id} title="Triple-click to select nodes in this section" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); if (event.detail === 3) selectTagGroupNodes(group.id); }}>{group.name}</button>
          </div>)}
        </div>
        <div className="canvas-collaborator-cursors" aria-hidden="true">
          {remoteCursorViews.filter((item) => !item.offscreen).map(({ peer }) => <RemoteCollaborationCursor key={`remote-cursor-${peer.userId}`} peer={peer} scale={getCanvasCollaboratorCursorScale(zoom, semanticZoomLevel)} />)}
        </div>
        {remoteActions.filter((peer) => peer.action?.kind === 'library-drag' && peer.action.cursor).map((peer) => {
          const definition = definitionsByType.get(peer.action.nodeType);
          if (!definition) return null;
          const node = { id: `remote-preview-${peer.userId}`, type: peer.action.nodeType, label: peer.action.label || definition.label, data: {}, x: 0, y: 0 };
          return <div key={`remote-library-preview-${peer.userId}`} className="node-position node-drag-preview is-remote" style={{ transform: `translate3d(${peer.action.cursor.x}px, ${peer.action.cursor.y}px, 0)`, '--collaborator-color': peer.color }} aria-hidden="true"><CanvasNode node={node} definition={definition} connectedInputIds={EMPTY_PIN_SET} pinRevealEnabled={false} compactNodes={settings.compactNodes === true} graphVariables={canvasGraphVariables} callableGraphs={callableGraphs} appEmojis={appEmojis} /></div>;
        })}
        {libraryDragPreview && <div className="node-position node-drag-preview" style={{ transform: `translate3d(${libraryDragPreview.x}px, ${libraryDragPreview.y}px, 0)` }} aria-hidden="true">
          <CanvasNode node={libraryDragPreview.node} definition={libraryDragPreview.definition} connectedInputIds={EMPTY_PIN_SET} pinRevealEnabled={false} compactNodes={settings.compactNodes === true} graphVariables={canvasGraphVariables} callableGraphs={callableGraphs} appEmojis={appEmojis} />
        </div>}
        <div className="canvas-chat-bubble-layer" aria-live="polite">
          {graphChatEnabled && settings.disableChatBubbles !== true && graphChatBubbles.filter((bubble) => bubble.projectId === projectId && bubble.graphId === graphId && bubble.expiresAt > Date.now()).map((bubble) => <GraphChatBubble
            key={bubble.clientActionId || bubble.id}
            bubble={bubble}
            isOwn={bubble.userId === currentUser?.id}
            zoom={zoom}
            displayScale={getCanvasDisplayScale(containerRef.current)}
            onMove={onMoveGraphChatBubble}
          />)}
        </div>
        {debugMode && (rendererDebug.showNodeBounds || rendererDebug.showWireBounds || rendererDebug.showCullBounds || rendererDebug.showViewportBounds || rendererDebug.showWireHitAreas) && <svg className="canvas-debug-overlay" width="20000" height="20000" aria-hidden="true">
          {rendererDebug.showViewportBounds && canvasDebugContext.viewportBounds && <rect className="debug-viewport-bounds" x={canvasDebugContext.viewportBounds.left} y={canvasDebugContext.viewportBounds.top} width={canvasDebugContext.viewportBounds.right - canvasDebugContext.viewportBounds.left} height={canvasDebugContext.viewportBounds.bottom - canvasDebugContext.viewportBounds.top} />}
          {rendererDebug.showCullBounds && visibleNodeCullBoundsRef.current && <rect className="debug-node-cull-bounds" x={visibleNodeCullBoundsRef.current.left} y={visibleNodeCullBoundsRef.current.top} width={visibleNodeCullBoundsRef.current.right - visibleNodeCullBoundsRef.current.left} height={visibleNodeCullBoundsRef.current.bottom - visibleNodeCullBoundsRef.current.top} />}
          {rendererDebug.showCullBounds && visibleWireCullBoundsRef.current && <rect className="debug-wire-cull-bounds" x={visibleWireCullBoundsRef.current.left} y={visibleWireCullBoundsRef.current.top} width={visibleWireCullBoundsRef.current.right - visibleWireCullBoundsRef.current.left} height={visibleWireCullBoundsRef.current.bottom - visibleWireCullBoundsRef.current.top} />}
          {rendererDebug.showNodeBounds && renderedCanvasNodes.map((node) => {
            const position = localNodePositionById?.get(node.id) || remoteNodePositionById.get(node.id) || node;
            const size = nodeWorldSizeCacheRef.current.sizes.get(node.id);
            return <rect key={`debug-node-${node.id}`} className="debug-node-bounds" x={position.x} y={position.y} width={size?.width || NODE_WIDTH} height={size?.height || estimateNodeCardHeight(node, nodeDefinitionsById.get(node.id))} />;
          })}
          {rendererDebug.showWireBounds && visibleConnections.map((connection) => {
            const bounds = getWireGeometry(connection).bounds;
            return <rect key={`debug-wire-${connection.id}`} className="debug-wire-bounds" x={bounds.left} y={bounds.top} width={bounds.right - bounds.left} height={bounds.bottom - bounds.top} />;
          })}
          {rendererDebug.showWireHitAreas && visibleConnections.map((connection) => {
            const geometry = getWireGeometry(connection);
            const sourceNode = nodeById.get(connection.sourceNodeId);
            const targetNode = nodeById.get(connection.targetNodeId);
            const sourcePin = nodeDefinitionsById.get(sourceNode?.id)?.outputs?.find((pin) => pin.id === connection.sourcePinId);
            const targetPin = nodeDefinitionsById.get(targetNode?.id)?.inputs?.find((pin) => pin.id === connection.targetPinId);
            const needsConversion = Boolean(connection.conversion || getConversionType(sourcePin?.colorType || sourcePin?.type, targetPin?.colorType || targetPin?.type));
            return needsConversion
              ? <g key={`debug-hit-${connection.id}`} className="debug-wire-hit-area"><path d={geometry.leftPath} /><path d={geometry.rightPath} /></g>
              : <path key={`debug-hit-${connection.id}`} className="debug-wire-hit-area" d={geometry.path} />;
          })}
        </svg>}
      </div>

      {graphChatEnabled && <div ref={graphChatOverlayRef} className={`canvas-chat-overlay${graphChatComposerOpen ? ' is-composing' : ''}${graphChatHovered ? ' is-hovered' : ''}`}>
        {(graphChatComposerOpen || displayedGraphChatMessages.length > 0) && <div ref={graphChatFeedRef} className={`canvas-chat-feed${graphChatComposerOpen ? ' is-history' : ''}${graphChatHasHiddenAbove ? ' has-hidden-above' : ''}${graphChatHasHiddenBelow ? ' has-hidden-below' : ''}`} aria-live="polite" aria-label={graphChatComposerOpen ? 'Chat history for this session' : 'Recent collaborator messages'} onScroll={(event) => { const feed = event.currentTarget; graphChatHistoryAtBottomRef.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 48; setGraphChatHasHiddenAbove(chatHasHiddenMessagesAbove(feed, graphChatComposerOpen, hasOlderCompactChatMessages)); setGraphChatHasHiddenBelow(graphChatComposerOpen && feed.scrollTop + feed.clientHeight < feed.scrollHeight - 1); }}>
          {displayedGraphChatMessages.map((bubble) => {
            const isHistory = graphChatComposerOpen;
            const keepVisible = settings.keepChatMessagesVisible !== false;
            const isDimmed = keepVisible ? false : !isHistory && !graphChatHovered && graphChatClock >= bubble.dimAt;
            const isFading = keepVisible ? false : !isHistory && !graphChatHovered && graphChatClock >= bubble.fadeAt;
            const isOwnMessage = Boolean(bubble.userId && bubble.userId === currentUser?.id);
            const sender = isOwnMessage ? currentUser?.username || bubble.username : bubble.username;
            const location = isOwnMessage ? 'You' : bubble.graphName || 'Current graph';
            return <div className={`canvas-chat-feed-message${isHistory ? ' is-history' : ' is-live'}${isDimmed || bubble.failed ? ' is-dimmed' : ''}${isFading ? ' is-fading' : ''}${bubble.failed ? ' is-failed' : ''}`} key={`feed-${bubble.clientActionId || bubble.id}`} style={{ '--collaborator-color': bubble.failed ? 'var(--muted)' : bubble.color }}>
              <span><strong>{chatDisplayName(sender)}</strong><i title={location}> · {location}</i>{bubble.failed && (<span className="canvas-chat-feed-not-sent"> Not sent</span>)}</span>
              <div>{renderGraphChatContent(bubble.content)}</div>
            </div>;
          })}
          {graphChatComposerOpen && !displayedGraphChatMessages.length && <div className="canvas-chat-history-empty">No chat history in this session yet.</div>}
        </div>}
        {graphChatComposerOpen && <form
          className="canvas-chat-composer"
          aria-label="Message graph collaborators"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            const content = graphChatDraft.trim();
            if (!content) {
              clearGraphChatTyping();
              setGraphChatComposerOpen(false);
              setGraphChatDraft('');
              setGraphChatAnchor(null);
              return;
            }
            if (!graphChatAnchor) return;
            if (onSendGraphChat?.(content, graphChatAnchor) === false) return;
            clearGraphChatTyping();
            setGraphChatComposerOpen(false);
            setGraphChatDraft('');
            setGraphChatAnchor(null);
          }}
        >
          <DiscordTextField
            ref={graphChatInputRef}
            aria-label="Canvas message"
            placeholder="Send message to users in graph..."
            value={graphChatDraft}
            rows={1}
            onFocus={() => reportGraphChatCursorMode('move')}
            onBlur={clearGraphChatTyping}
            onChange={(event) => {
              const nextDraft = Array.from(event.target.value).slice(0, 200).join('');
              const feed = graphChatFeedRef.current;
              if (feed) pendingGraphChatDraftScrollRef.current = {
                scrollTop: feed.scrollTop,
                followBottom: graphChatHistoryAtBottomRef.current
              };
              updateGraphChatTyping(nextDraft);
              setGraphChatDraft(nextDraft);
              event.currentTarget.style.height = '25px';
              event.currentTarget.style.height = `${Math.min(70, Math.max(25, event.currentTarget.scrollHeight))}px`;
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape' || (event.key === 'Backspace' && !graphChatDraft)) {
                event.preventDefault();
                clearGraphChatTyping();
                setGraphChatComposerOpen(false);
                setGraphChatDraft('');
                setGraphChatAnchor(null);
              } else if (event.key === 'Enter' && !event.shiftKey) {
                if (document.querySelector('.discord-emoji-suggestions .discord-emoji-suggestion')) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            as="textarea"
            discordAutocomplete
            appEmojis={appEmojis}
          />
          {Array.from(graphChatDraft || '').length >= 150 && (
            <div className="canvas-chat-char-count" style={{ '--chat-count-progress': `${Math.min(100, Math.round(Array.from(graphChatDraft || '').length / 200 * 100))}%` }}>
              <span>{Array.from(graphChatDraft || '').length} / 200</span>
              {Array.from(graphChatDraft || '').length >= 200 && <span className="canvas-chat-char-limit">!</span>}
            </div>
          )}
        </form>}
      </div>}

      {minimapEnabled && graphId && <CanvasMinimap
        visible={minimapVisible}
        active={isActive}
        deferRedraw={deferMinimapRedraw}
        zoomedIn={zoomRef.current >= 0.8}
        dimmed={zoomRef.current > 0.41 && Boolean(nodeEditorFocused || isStudioOpen || connectingWire || pendingPinDragNodeId
          || draggingNode?.historyStarted && !draggingNode.released || draggingNote || draggingArrows
          || drawingArrow || focusedNote || selectionBox || altHeld && !isLocked)}
        nodes={nodes}
        connections={connections}
        nodeDefinitionsById={nodeDefinitionsById}
        nodeSizes={minimapNodeSizes}
        pan={pan}
        zoom={zoom}
        viewportWidth={canvasWidth}
        viewportHeight={canvasHeight}
        collaborators={minimapCollaborators}
        quality={effectiveCanvasQuality}
        wireStyle={settings.wireStyle}
        onNavigate={({ x, y }) => {
          const nextPan = { x: canvasWidth / 2 - x * zoom, y: canvasHeight / 2 - y * zoom };
          viewportRef.current = { pan: nextPan, zoom };
          setPan(nextPan);
        }}
      />}

      <div className="canvas-collaborator-offscreen-layer" aria-live="polite">
        {remoteCursorViews.filter((item) => item.offscreen).map(({ peer, left, top, angle, edge }) => <div key={`remote-offscreen-${peer.userId}`} className={`canvas-collaborator-offscreen is-edge-${edge} ${peer.action.kind === 'idle' || peer.action.cursorIdle ? 'is-idle' : ''}`} tabIndex={0} title={`${peer.username} is outside your view`} aria-label={`${peer.username} is outside your canvas view`} style={{ left, top, '--collaborator-color': peer.action.kind === 'idle' || peer.action.cursorIdle ? '#858c98' : peer.color, '--collaborator-angle': `${angle}deg` }}><i aria-hidden="true" /><span>{peer.username}</span></div>)}
      </div>

      <div className="canvas-collaborator-navigation-layer" aria-live="polite">
        {remoteActions.filter((peer) => peer.action?.kind === 'navigation').map((peer) => <div key={`remote-navigation-${peer.userId}`} className="canvas-collaborator-navigation" tabIndex={0} title={`${peer.username} · ${peer.action.label || 'Navigating menus'}`} aria-label={`${peer.username}: ${peer.action.label || 'Navigating menus'}`} style={{ '--collaborator-color': peer.color }}><i /><b>{String(peer.username || '?').slice(0, 1).toUpperCase()}</b><span>{peer.username} · {peer.action.label || 'Navigating menus'}</span></div>)}
      </div>

      {selectionBox && (() => {
        const bounds = canvasGeometryRef.current.bounds;
        if (!bounds) return null;
        const displayScale = getCanvasDisplayScale(containerRef.current);
        return <div className="canvas-selection-box" aria-hidden="true" style={{ left: (Math.min(selectionBox.x1, selectionBox.x2) - bounds.left) / displayScale, top: (Math.min(selectionBox.y1, selectionBox.y2) - bounds.top) / displayScale, width: Math.abs(selectionBox.x2 - selectionBox.x1) / displayScale, height: Math.abs(selectionBox.y2 - selectionBox.y1) / displayScale }} />;
      })()}

      <nav className="canvas-breadcrumbs" aria-label="Graph path">
        <button className="breadcrumb-library" onClick={onOpenLibrary} aria-label={`Open ${projectName || 'Library'}`} title={projectName || 'Library'}><FolderTree size={13} /><span>{projectName || 'Library'}</span></button><span>/</span>
        <span className="breadcrumb-graph"><FileCode2 size={13} />{graphName}</span>
        {viewportSectionId && tagGroups.find((group) => group.id === viewportSectionId) && <><span>/</span><span className="breadcrumb-section"><i style={{ '--tag-group-color': tagGroups.find((group) => group.id === viewportSectionId)?.color || '#5865f2' }} />{tagGroups.find((group) => group.id === viewportSectionId)?.name}</span></>}
        {breadcrumbNode && <><span>/</span><span className="breadcrumb-node" title={breadcrumbNodeLabel} aria-label={`Selected node: ${breadcrumbNodeLabel}`}>{breadcrumbNodeLabel}</span></>}
      </nav>

      {nodes.length === 0 && <div className="canvas-empty-hint"><span className="empty-hint-glyph"><Plus size={17} /></span><span>Build a graph</span><button disabled={isLocked} onClick={() => onOpenPalette?.()}>Add first node <span className="context-shortcut" aria-label="Shift plus A"><kbd>Shift</kbd><kbd>A</kbd></span></button></div>}

      <div className={`canvas-tools ${canvasFindOpen ? 'is-finding' : ''}`} aria-label={canvasFindOpen ? 'Find on canvas' : 'Canvas controls'}>
        <div className="canvas-toolset" aria-hidden={canvasFindOpen}>
          <button tabIndex={canvasFindOpen ? -1 : 0} className="canvas-tool-button" onClick={() => { if (!textInputPopupOpen()) zoomAtViewportCenter(zoomRef.current / 1.15); }} title="Zoom out" aria-label="Zoom out"><Minus size={15} /></button>
          <button tabIndex={canvasFindOpen ? -1 : 0} className="canvas-zoom-readout" onClick={() => { if (textInputPopupOpen()) return; flushPendingWheelPan(); commitWheelZoomPreview(); const resetPan = { x: 22, y: 18 }; zoomRef.current = 1; viewportRef.current = { pan: resetPan, zoom: 1 }; setZoom(1); setPan(resetPan); }} title="Reset zoom">{Math.round(zoom * 100)}%</button>
          <button tabIndex={canvasFindOpen ? -1 : 0} className="canvas-tool-button" onClick={() => { if (!textInputPopupOpen()) zoomAtViewportCenter(zoomRef.current * 1.15); }} title="Zoom in" aria-label="Zoom in"><Plus size={15} /></button>
          <span className="canvas-tool-divider" />
          <button tabIndex={canvasFindOpen ? -1 : 0} className="canvas-tool-button" onClick={fitView} title="Frame graph" aria-label="Frame graph"><Maximize size={15} /></button>
          <button tabIndex={canvasFindOpen ? -1 : 0} className="canvas-tool-button canvas-find-toggle" onClick={() => { setCanvasFindQuery(''); setCanvasFindIndex(-1); setCanvasFindOpen(true); }} title="Find on canvas (⌘F)" aria-label="Find on canvas"><Search size={15} /></button>
        </div>
        <div className="canvas-find-controls" aria-hidden={!canvasFindOpen}>
          <label className="canvas-find-input"><Search size={14} /><input ref={canvasFindInputRef} value={canvasFindQuery} onChange={(event) => { setCanvasFindQuery(event.target.value); setCanvasFindIndex(-1); }} onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); navigateCanvasFind(event.shiftKey ? -1 : 1); }
            if (event.key === 'Escape') { event.preventDefault(); setCanvasFindOpen(false); }
          }} placeholder="Find on canvas" aria-label="Find nodes on canvas" tabIndex={canvasFindOpen ? 0 : -1} /></label>
          {Boolean(canvasFindQuery.trim()) && <span className="canvas-find-count" role="status">{canvasFindResults.error ? 'Invalid pattern' : canvasFindResults.results.length ? `${canvasFindIndex < 0 ? 0 : canvasFindIndex + 1} of ${canvasFindResults.results.length}` : 'No results'}</span>}
          <button type="button" className="canvas-find-button" onClick={() => navigateCanvasFind(-1)} title="Previous result (⌘⇧G)" aria-label="Previous canvas result" tabIndex={canvasFindOpen ? 0 : -1}><ChevronUp size={15} /></button>
          <button type="button" className="canvas-find-button" onClick={() => navigateCanvasFind(1)} title="Next result (⌘G)" aria-label="Next canvas result" tabIndex={canvasFindOpen ? 0 : -1}><ChevronDown size={15} /></button>
          <label className="canvas-find-option" title="Match case"><input type="checkbox" checked={canvasFindCaseSensitive} onChange={(event) => { setCanvasFindCaseSensitive(event.target.checked); setCanvasFindIndex(-1); }} tabIndex={canvasFindOpen ? 0 : -1} /> Aa</label>
          <label className="canvas-find-option" title="Match whole word"><input type="checkbox" checked={canvasFindWholeWord} onChange={(event) => { setCanvasFindWholeWord(event.target.checked); setCanvasFindIndex(-1); }} tabIndex={canvasFindOpen ? 0 : -1} /> ab</label>
          <label className="canvas-find-option" title="Use regular expression"><input type="checkbox" checked={canvasFindRegex} onChange={(event) => { setCanvasFindRegex(event.target.checked); setCanvasFindIndex(-1); }} tabIndex={canvasFindOpen ? 0 : -1} /> .*</label>
          <button type="button" className="canvas-find-button canvas-find-close" onClick={() => setCanvasFindOpen(false)} title="Close find (Esc)" aria-label="Close canvas find" tabIndex={canvasFindOpen ? 0 : -1}><X size={14} /></button>
        </div>
      </div>
      {settings.showCanvasTimeline !== false && !!(tagGroupLayouts.length || notes.length) && <aside className={`canvas-note-timeline${simulationOverlay ? ' has-simulation' : ''}`} aria-label="Graph sections and notes">
        <header>Sections &amp; notes</header>
        <div className="canvas-timeline-list">
          {tagGroupLayouts.map((group) => {
            const groupNotes = notes.filter((note) => tagGroupContainsNote(group, note));
            return <section className="canvas-timeline-section" key={group.id}>
              <button type="button" className="canvas-timeline-entry is-section" title={group.name} onClick={() => focusWorldPoint(group.left + group.width / 2, group.top + group.height / 2)}><i style={{ '--timeline-color': group.color || '#5865f2' }} /><span>{group.name}</span></button>
              {groupNotes.map((note) => <button key={note.id} type="button" className="canvas-timeline-entry is-note" title={`${note.createdBy || 'Unknown'} · ${note.text || 'Empty note'}`} onClick={() => focusWorldPoint(note.x + 112, note.y + 78)}><i style={{ '--timeline-color': note.color || group.color || '#f6d365' }} /><span>{String(note.text || 'Empty note').split('\n')[0].slice(0, 48) || 'Empty note'}</span></button>)}
            </section>;
          })}
          {notes.filter((note) => !tagGroupLayouts.some((group) => tagGroupContainsNote(group, note))).map((note, index) => <button key={note.id} type="button" className="canvas-timeline-entry is-note" title={`${note.createdBy || 'Unknown'} · ${note.text || 'Empty note'}`} onClick={() => focusWorldPoint(note.x + 112, note.y + 78)}><i style={{ '--timeline-color': note.color || '#f6d365' }} /><span>{String(note.text || `Note ${index + 1}`).split('\n')[0].slice(0, 48) || `Note ${index + 1}`}</span></button>)}
        </div>
      </aside>}
      {debugStep && <div className="canvas-debug-controls" role="group" aria-label="Paused graph debugging">
        <span><i />Paused · {debugStep.label || 'Node'}</span>
        <button onClick={() => onDebugAction?.('step')} title="Run the next node" aria-label="Step to next node"><StepForward size={14} />Step</button>
        <button onClick={() => onDebugAction?.('continue')} title="Continue until the next pause or completion" aria-label="Continue debug run"><FastForward size={14} />Continue</button>
      </div>}
      {simulationOverlay && <div className={`canvas-simulation-status ${simulationOverlay.running ? 'is-running' : ''}`} role="status" aria-live="polite">
        <i />
        <span>{simulationOverlay.running ? 'Simulation running' : 'Simulation complete'}</span>
        <b>{simulationOverlay.nodeTimings?.length || 0} steps</b>
        <b>{formatSimulationTime(simulationOverlay.elapsedMs)}</b>
        <button type="button" onClick={onClearSimulationOverlay} aria-label="Clear simulation results" title="Clear simulation results">×</button>
      </div>}
      {contextMenu && createPortal(<div ref={contextMenuRef} className="canvas-context-menu" role="menu" style={{ left: contextMenu.x, top: contextMenu.y, transform: `scale(${uiScale})`, transformOrigin: 'top left' }} onPointerDown={(event) => event.stopPropagation()}>
        {contextMenu.arrowId ? (() => {
          const arrow = canvasArrows.find((item) => item.id === contextMenu.arrowId);
          if (!arrow) return null;
          const manageable = !canvasLocked && !isLocked && canWriteGraphs && mayManageArrow(arrow)
            && (arrow.locked || (arrows.filter((item) => item?.locked).length < 300
              && (collaborationReady || arrow.createdById === currentUser?.id)));
          const ids = contextMenu.arrowIds?.length ? contextMenu.arrowIds : [arrow.id];
          return <>
            <button role="menuitem" title={!arrow.locked && arrows.filter((item) => item?.locked).length >= 300 ? 'This graph already has the maximum of 300 saved arrows' : undefined} disabled={!manageable} onClick={() => { toggleArrowLock(arrow); setContextMenu(null); }}>{arrow.locked ? 'Unlock arrow' : 'Keep arrow permanently'}</button>
            <button role="menuitem" className="is-danger" disabled={canvasLocked || ids.some((id) => { const item = canvasArrows.find((candidate) => candidate.id === id); return item?.locked && (isLocked || !canWriteGraphs || !mayManageArrow(item)); })} onClick={() => { deleteSelectedItems([], [], false, ids); setContextMenu(null); }}><Trash2 size={14} />Delete arrow{ids.length > 1 ? ` (${ids.length})` : ''}</button>
          </>;
        })() : contextMenu.noteId ? (() => {
          const note = notes.find((item) => item.id === contextMenu.noteId);
          return note ? <>
            <button role="menuitem" disabled={isLocked || (note.locked && !mayEditNote(note))} onClick={() => { onRequestCreateTagGroup?.([], [note.id]); setContextMenu(null); }}>Create color section… <span className="context-shortcut"><kbd>Shift</kbd><kbd>G</kbd></span></button>
            {tagGroups.map((group) => {
              const hasNote = (group.noteIds || []).includes(note.id);
              return <button key={group.id} role="menuitem" disabled={isLocked || (note.locked && !mayEditNote(note))} onClick={() => { onTagGroupsChange?.(tagGroups.map((item) => item.id === group.id ? { ...item, noteIds: hasNote ? (item.noteIds || []).filter((id) => id !== note.id) : [...(item.noteIds || []), note.id] } : item)); setContextMenu(null); }}>{hasNote ? 'Remove from' : 'Add to'} {group.name}</button>;
            })}
            <button role="menuitem" className="is-danger" disabled={isLocked || isNoteBeingEditedByOther(note.id) || (note.locked && !mayEditNote(note))} onClick={() => { onNotesChange?.(notes.filter((item) => item.id !== note.id)); setContextMenu(null); }}><Trash2 size={14} />Delete note</button>
          </> : null;
        })() : contextMenu.groupId ? (() => {
          const group = tagGroups.find((item) => item.id === contextMenu.groupId);
          return group ? <>
            <button role="menuitem" disabled={isLocked} onClick={() => { onRequestEditTagGroup?.(group); setContextMenu(null); }}>Edit section</button>
            <button role="menuitem" className="is-danger" disabled={isLocked} onClick={() => { onTagGroupsChange?.(tagGroups.filter((item) => item.id !== group.id)); setContextMenu(null); }}><Trash2 size={14} />Delete section</button>
          </> : null;
        })() : contextMenu.wireId && !isAbstractSemanticZoom ? <button role="menuitem" disabled={isLocked} onClick={() => { onConnectionsChange?.(connections.filter((wire) => wire.id !== contextMenu.wireId)); setContextMenu(null); }}>Disconnect wire</button> : contextMenu.nodeId ? <>
          {!isAbstractSemanticZoom && (() => {
            const ids = contextMenu.nodeIds?.length ? contextMenu.nodeIds : [contextMenu.nodeId];
            const connected = connections.filter((wire) => ids.includes(wire.sourceNodeId) || ids.includes(wire.targetNodeId));
            return <button role="menuitem" disabled={isLocked || ids.some(isNodeBeingMovedByOther) || !connected.length} onClick={() => { const selected = new Set(ids); onConnectionsChange?.(connections.filter((wire) => !selected.has(wire.sourceNodeId) && !selected.has(wire.targetNodeId))); setContextMenu(null); }}>Disconnect all sockets{ids.length > 1 ? ` (${connected.length})` : ''}</button>;
          })()}
          <button role="menuitem" onClick={() => { copyNodes(contextMenu.nodeIds?.length ? contextMenu.nodeIds : [contextMenu.nodeId]); setContextMenu(null); }}>Copy {contextMenu.nodeIds?.length > 1 ? `${contextMenu.nodeIds.length} nodes` : 'node'} <span className="context-shortcut"><kbd>{shortcutModifier}</kbd><kbd>C</kbd></span></button>
          <button role="menuitem" disabled={isLocked || isNodeBeingMovedByOther(contextMenu.nodeId)} onClick={() => { onRenameNode?.(nodes.find((node) => node.id === contextMenu.nodeId)); setContextMenu(null); }}>Rename node {(settings.shortcuts?.renameNode ?? DEFAULT_SHORTCUTS.renameNode) && <span className="context-shortcut" data-shortcut={settings.shortcuts?.renameNode ?? DEFAULT_SHORTCUTS.renameNode}><kbd>{formatShortcut(settings.shortcuts?.renameNode ?? DEFAULT_SHORTCUTS.renameNode, shortcutPlatform)}</kbd></span>}<span className="context-shortcut"><kbd>F11</kbd></span></button>
          {(() => {
            const targetIds = contextMenu.nodeIds?.length ? contextMenu.nodeIds : [contextMenu.nodeId];
            const currentWarnings = validationWarningItems.filter((item) => targetIds.includes(item.nodeId));
            const ignoredWarnings = ignoredWarningItems.filter((item) => targetIds.includes(item.nodeId));
            if (!currentWarnings.length && !ignoredWarnings.length) return null;
            return <ContextMenuSubmenu
              label="Graph warnings"
              separatorAfter
              keepOpenOnSelect={currentWarnings.length + ignoredWarnings.length > 2}
              scrollable
              onClose={() => setContextMenu(null)}
              uiScale={uiScale}
            >
              <GraphWarningsMenu
                currentWarnings={currentWarnings}
                ignoredWarnings={ignoredWarnings}
                onSetGraphWarningIgnored={onSetGraphWarningIgnored}
              />
            </ContextMenuSubmenu>;
          })()}
          <button role="menuitem" disabled={isLocked || contextMenu.nodeIds?.some(isNodeBeingMovedByOther)} onClick={() => { onRequestCreateTagGroup?.(contextMenu.nodeIds); setContextMenu(null); }}>Create color section… <span className="context-shortcut"><kbd>Shift</kbd><kbd>G</kbd></span></button>
          {(() => {
            const selectedIds = (contextMenu.nodeIds?.length ? contextMenu.nodeIds : [contextMenu.nodeId]).filter((id) => nodes.some((node) => node.id === id));
            return nearbyTagGroups(selectedIds).map((group) => {
            const groupNodeIds = group.nodeIds || [];
            const removeSelected = selectedIds.length > 0 && selectedIds.every((id) => groupNodeIds.includes(id));
            const actionLabel = selectedIds.length > 1 ? `${removeSelected ? 'Remove selected from' : 'Add selected to'}` : `${removeSelected ? 'Remove from' : 'Add to'}`;
            return <button key={group.id} role="menuitem" disabled={isLocked || selectedIds.some(isNodeBeingMovedByOther)} onClick={() => { onTagGroupsChange?.(tagGroups.map((item) => item.id === group.id ? { ...item, nodeIds: removeSelected ? groupNodeIds.filter((id) => !selectedIds.includes(id)) : [...new Set([...groupNodeIds, ...selectedIds])] } : item)); setContextMenu(null); }}>{actionLabel} {group.name}</button>;
            });
          })()}
          <button role="menuitem" disabled={isLocked || isNodeBeingMovedByOther(contextMenu.nodeId)} onClick={() => { onSaveNodePrefab?.(contextMenu.node); setContextMenu(null); }}>Save as node prefab</button>
          {!isAbstractSemanticZoom && <button role="menuitem" disabled={isLocked || isNodeBeingMovedByOther(contextMenu.nodeId)} onClick={() => { duplicateNode(contextMenu.nodeId); setContextMenu(null); }}>Duplicate node</button>}
          {!isAbstractSemanticZoom && (contextMenu.nodeIds?.length > 1
            ? <button role="menuitem" className="is-danger" disabled={isLocked || canvasLocked || !canWriteGraphs || contextMenu.nodeIds.some(isNodeBeingMovedByOther)} onClick={() => { deleteSelectedItems(contextMenu.nodeIds, [], false, []); setContextMenu(null); }}><Trash2 size={14} />Delete selected nodes ({contextMenu.nodeIds.length}) <span className="context-shortcut"><kbd>Delete</kbd></span></button>
            : <button role="menuitem" className="is-danger" disabled={isLocked || isNodeBeingMovedByOther(contextMenu.nodeId)} onClick={() => { deleteNode(contextMenu.nodeId); setContextMenu(null); }}><Trash2 size={14} />Delete node <span className="context-shortcut"><kbd>Delete</kbd></span></button>)}
        </> : <>
          <button role="menuitem" disabled={isLocked} onClick={() => { onOpenPalette?.(contextMenu.position); setContextMenu(null); }}>Add node <span className="context-shortcut" aria-label="Shift plus A"><kbd>Shift</kbd><kbd>A</kbd></span></button>
          <button role="menuitem" disabled={isLocked} onClick={() => addNote(contextMenu.position)}>Add note {(settings.shortcuts?.addNote ?? DEFAULT_SHORTCUTS.addNote) && <span className="context-shortcut" data-shortcut={settings.shortcuts?.addNote ?? DEFAULT_SHORTCUTS.addNote}><kbd>{formatShortcut(settings.shortcuts?.addNote ?? DEFAULT_SHORTCUTS.addNote, shortcutPlatform)}</kbd></span>}</button>
          {nodes.length > 0 && <button role="menuitem" disabled={isLocked} onClick={() => { onRequestCreateTagGroup?.(contextMenu.nodeIds); setContextMenu(null); }}>Create color section… {contextMenu.nodeIds?.length > 0 && <span className="context-shortcut"><kbd>Shift</kbd><kbd>G</kbd></span>}</button>}
          {(() => {
            const selectedIds = (contextMenu.nodeIds || []).filter((id) => nodes.some((node) => node.id === id));
            if (!selectedIds.length) return null;
            return nearbyTagGroups(selectedIds).filter((group) => selectedIds.some((id) => (group.nodeIds || []).includes(id))).map((group) => {
              const groupNodeIds = group.nodeIds || [];
              const removeIds = selectedIds.filter((id) => groupNodeIds.includes(id));
              return <button key={`remove-selected-${group.id}`} role="menuitem" disabled={isLocked} onClick={() => { onTagGroupsChange?.(tagGroups.map((item) => item.id === group.id ? { ...item, nodeIds: groupNodeIds.filter((id) => !removeIds.includes(id)) } : item)); setContextMenu(null); }}>Remove {removeIds.length > 1 ? 'selected from' : 'from'} {group.name}</button>;
            });
          })()}
          {!isAbstractSemanticZoom && <button role="menuitem" disabled={!clipboardRef.current || isLocked} onClick={() => { pasteNodes(); setContextMenu(null); }}>Paste {clipboardRef.current?.nodes?.length > 1 ? `${clipboardRef.current.nodes.length} nodes` : 'node'} <span className="context-shortcut"><kbd>{shortcutModifier}</kbd><kbd>V</kbd></span></button>}
          <button role="menuitem" onClick={() => { fitView(); setContextMenu(null); }}>Frame graph <span className="context-shortcut"><kbd>F</kbd></span></button>
        </>}
      </div>, document.body)}
      <Modal
        isOpen={Boolean(deleteConfirmationIds)}
        onClose={() => { setDeleteConfirmationIds(null); setDeleteConfirmationNoteIds([]); setDeleteConfirmationArrowIds([]); }}
        onConfirm={() => deleteSelectedItems(deleteConfirmationIds || [], deleteConfirmationNoteIds, true, deleteConfirmationArrowIds)}
        title="Delete selected items?"
        subtitle={`This will delete ${deleteConfirmationIds?.length || 0} nodes${deleteConfirmationNoteIds.length ? ` and ${deleteConfirmationNoteIds.length} notes` : ''}${deleteConfirmationArrowIds.length ? ` and ${deleteConfirmationArrowIds.length} arrows` : ''} and their connections.`}
        footer={<><Button variant="secondary" onClick={() => { setDeleteConfirmationIds(null); setDeleteConfirmationNoteIds([]); setDeleteConfirmationArrowIds([]); }}>Cancel</Button><Button variant="danger" onClick={() => deleteSelectedItems(deleteConfirmationIds || [], deleteConfirmationNoteIds, true, deleteConfirmationArrowIds)}>Delete selected</Button></>}
      >
        <p className="close-graph-copy">This action cannot be undone.</p>
      </Modal>
    </div>
  );
}

function isTextTarget(target) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || Boolean(target.closest('.arc-dropdown')));
}

function shadeWireColor(color, amount) {
  if (!amount) return color;
  const colorWeight = amount < 0 ? 100 + amount : 100 - amount;
  const shade = amount < 0 ? 'black' : 'white';
  return `color-mix(in srgb, ${color} ${colorWeight}%, ${shade})`;
}

function clamp(value, minimum, maximum) { return Math.max(minimum, Math.min(maximum, value)); }

function estimateNodeHeight(definition) {
  const rows = Math.max(definition?.inputs?.length || 0, definition?.outputs?.length || 0);
  return 48 + rows * 23 + 28;
}

function estimateNodeCardHeight(node, definition) {
  const pinHeight = estimateNodeHeight(definition);
  let configHeight = 120;
  if (node?.type === 'value_number' || node?.type === 'value_boolean' || node?.type?.startsWith('math_')) configHeight = 64;
  else if (node?.type === 'variable_create') configHeight = 320;
  else if (node?.type === 'format_text') configHeight = 180;
  else if (node?.type === 'build_embed') configHeight = 370;
  else if (node?.type === 'build_modal') configHeight = 82;
  else if (node?.type === 'data_permission_overwrites') configHeight = 78;
  else if (node?.type === 'action_web_fetch') configHeight = 470;
  else if (node?.type === 'action_web_retry') configHeight = 590;
  else if (node?.type === 'action_http_download') configHeight = 320;
  else if (node?.type === 'action_send_message' || node?.type === 'action_edit_message') configHeight = 490;
  else if (['action_create_thread', 'action_start_thread_from_message'].includes(node?.type)) configHeight = 320;
  else if (node?.type === 'branch_switch') configHeight = 150;
  else if (definition?.pluginAdapter) configHeight = 120 + (definition.inputs || []).filter((pin) => pin.type !== 'exec').length * 42;
  return pinHeight + configHeight;
}

function estimateCulledNodeHeight(node, definition) {
  return Math.max(720, estimateNodeCardHeight(node, definition) + 220);
}

function structuredCloneSafe(value) {
  return JSON.parse(JSON.stringify(value));
}

function readTransferData(dataTransfer, type) {
  try { return dataTransfer.getData(type); } catch { return ''; }
}

function parseLibraryTransferText(value) {
  const prefix = 'arc-studio:';
  if (!String(value || '').startsWith(prefix)) return null;
  const payloadStart = value.indexOf(':', prefix.length);
  if (payloadStart < 0) return null;
  return { mimeType: value.slice(prefix.length, payloadStart), token: value.slice(payloadStart + 1) };
}

function defaultForType(type) {
  if (type === 'number') return 0;
  if (type === 'boolean') return false;
  if (type === 'object') return {};
  return '';
}
