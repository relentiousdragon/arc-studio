import React, { useEffect, useRef, useState } from 'react';
import { apiUrl } from '../../core/api.js';
import { PinColors } from '../nodes/nodeDefinitions.js';

const MAP_WIDTH = 230;
const MAP_HEIGHT = 132;
const MAP_PADDING = 10;
//
function qualityScale(quality) {
  if (quality === 'quality') return 2;
  if (quality === 'optimal') return 1.5;
  return 1;
}

function scheduleIdle(callback) {
  if (typeof window.requestIdleCallback === 'function') {
    return { idle: true, id: window.requestIdleCallback(callback, { timeout: 100 }) };
  }
  return { idle: false, id: window.setTimeout(() => callback({ timeRemaining: () => 4, didTimeout: true }), 16) };
}

function cancelIdle(task) {
  if (!task) return;
  if (task.idle && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(task.id);
  else window.clearTimeout(task.id);
}

function createMapLayout(nodes, connections, nodeDefinitionsById, nodeSizes) {
  const items = [];
  const byId = new Map();
  for (const node of nodes) {
    if (!Number.isFinite(node?.x) || !Number.isFinite(node?.y)) continue;
    const definition = nodeDefinitionsById.get(node.id);
    const size = nodeSizes.get(node.id) || { width: 248, height: 100 };
    const item = {
      id: node.id,
      x: node.x,
      y: node.y,
      width: Math.max(1, Number(size.width) || 248),
      height: Math.max(1, Number(size.height) || 100),
      color: /^#[\da-f]{6}$/i.test(definition?.color || '') ? definition.color : '#778196',
      inputPins: definition?.inputs || [],
      outputPins: definition?.outputs || [],
      inputPinRows: new Map((definition?.inputs || []).map((pin, index, pins) => [pin.id, (index + 1) / (pins.length + 1)])),
      outputPinRows: new Map((definition?.outputs || []).map((pin, index, pins) => [pin.id, (index + 1) / (pins.length + 1)]))
    };
    items.push(item);
    byId.set(item.id, item);
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.x);
    minY = Math.min(minY, item.y);
    maxX = Math.max(maxX, item.x + item.width);
    maxY = Math.max(maxY, item.y + item.height);
  }
  if (!items.length) {
    minX = 0;
    minY = 0;
    maxX = 1000;
    maxY = 700;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const paddingX = Math.max(100, spanX * 0.08);
  const paddingY = Math.max(100, spanY * 0.08);
  minX -= paddingX;
  minY -= paddingY;
  maxX += paddingX;
  maxY += paddingY;
  const scale = Math.min((MAP_WIDTH - MAP_PADDING * 2) / (maxX - minX), (MAP_HEIGHT - MAP_PADDING * 2) / (maxY - minY));
  const offsetX = (MAP_WIDTH - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = (MAP_HEIGHT - (maxY - minY) * scale) / 2 - minY * scale;
  return { items, byId, connections, minX, minY, maxX, maxY, scale, offsetX, offsetY };
}

function mapPoint(layout, point) {
  return {
    x: point.x * layout.scale + layout.offsetX,
    y: point.y * layout.scale + layout.offsetY
  };
}

function pinPosition(item, rows, pinId) {
  const row = rows.get(pinId) ?? 0.5;
  return item.y + item.height * Math.min(0.9, Math.max(0.1, row));
}

function wireColor(connection, layout) {
  const source = layout.byId.get(connection.sourceNodeId);
  const pin = source?.outputPins.find((item) => item.id === connection.sourcePinId);
  const type = pin?.colorType || pin?.type || 'arg';
  const color = PinColors[type];
  return color && !color.startsWith('var(') ? color : type === 'exec' ? '#aab2c0' : '#9299a6';
}

function drawWire(context, connection, layout, wireStyle) {
  const source = layout.byId.get(connection?.sourceNodeId);
  const target = layout.byId.get(connection?.targetNodeId);
  if (!source || !target) return;
  const start = mapPoint(layout, { x: source.x + source.width, y: pinPosition(source, source.outputPinRows, connection.sourcePinId) });
  const end = mapPoint(layout, { x: target.x, y: pinPosition(target, target.inputPinRows, connection.targetPinId) });
  context.beginPath();
  context.moveTo(start.x, start.y);
  if (wireStyle === 'straight') context.lineTo(end.x, end.y);
  else {
    const curve = Math.max(4, Math.abs(end.x - start.x) * 0.42);
    context.bezierCurveTo(start.x + curve, start.y, end.x - curve, end.y, end.x, end.y);
  }
  context.strokeStyle = wireColor(connection, layout);
  context.globalAlpha = 0.78;
  context.lineWidth = 0.9;
  context.stroke();
}

function drawNode(context, item, layout) {
  const point = mapPoint(layout, item);
  const width = Math.max(1.5, item.width * layout.scale);
  const height = Math.max(1.5, item.height * layout.scale);
  context.globalAlpha = 0.3;
  context.fillStyle = item.color;
  context.fillRect(point.x, point.y, width, height);
  context.globalAlpha = 0.9;
  context.fillStyle = item.color;
  context.fillRect(point.x, point.y, width, Math.min(height, Math.max(1.5, 3 * layout.scale)));
  context.globalAlpha = 0.55;
  context.lineWidth = 0.7;
  context.strokeStyle = item.color;
  context.strokeRect(point.x, point.y, width, height);
}

function drawViewport(context, layout, pan, zoom, viewportWidth, viewportHeight, accent) {
  const left = layout.offsetX + (-pan.x / zoom) * layout.scale;
  const top = layout.offsetY + (-pan.y / zoom) * layout.scale;
  const width = Math.max(1, (viewportWidth / zoom) * layout.scale);
  const height = Math.max(1, (viewportHeight / zoom) * layout.scale);
  const clipped = {
    left: Math.max(MAP_PADDING, left),
    top: Math.max(MAP_PADDING, top),
    right: Math.min(MAP_WIDTH - MAP_PADDING, left + width),
    bottom: Math.min(MAP_HEIGHT - MAP_PADDING, top + height)
  };
  layout.viewportRect = clipped;
  if (clipped.right <= clipped.left || clipped.bottom <= clipped.top) return;
  context.globalAlpha = 0.18;
  context.fillStyle = accent;
  context.fillRect(clipped.left, clipped.top, clipped.right - clipped.left, clipped.bottom - clipped.top);
  context.globalAlpha = 0.95;
  context.strokeStyle = accent;
  context.lineWidth = 1.5;
  context.strokeRect(clipped.left, clipped.top, clipped.right - clipped.left, clipped.bottom - clipped.top);
}

function activityAvatarUrl(path) {
  if (typeof path !== 'string' || !/^\/api\/activity-avatars\/[A-Za-z0-9_-]{1,128}\.png\?/.test(path)) return '';
  return apiUrl(path);
}

function drawCollaboratorFallback(context, peer, point) {
  context.beginPath();
  context.arc(point.x, point.y, 5, 0, Math.PI * 2);
  context.globalAlpha = 0.95;
  context.fillStyle = peer.color;
  context.fill();
  context.lineWidth = 1.5;
  context.strokeStyle = '#171a20';
  context.stroke();
  context.globalAlpha = 1;
  context.fillStyle = '#fff';
  context.font = '600 6px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(Array.from(String(peer.username || '?'))[0].toUpperCase(), point.x, point.y + 0.25);
}

function drawCollaborators(context, layout, collaborators, avatarImages) {
  for (const peer of collaborators) {
    if (!Number.isFinite(peer.x) || !Number.isFinite(peer.y)) continue;
    const point = mapPoint(layout, peer);
    point.x = Math.min(MAP_WIDTH - MAP_PADDING, Math.max(MAP_PADDING, point.x));
    point.y = Math.min(MAP_HEIGHT - MAP_PADDING, Math.max(MAP_PADDING, point.y));
    const image = avatarImages.get(activityAvatarUrl(peer.avatar));
    if (image?.complete && image.naturalWidth > 0) {
      context.drawImage(image, point.x - 6, point.y - 6, 12, 12);
      context.beginPath();
      context.arc(point.x, point.y, 6, 0, Math.PI * 2);
      context.lineWidth = 1;
      context.strokeStyle = '#171a20';
      context.stroke();
    } else {
      drawCollaboratorFallback(context, peer, point);
    }
  }
}
// you look lost, i can fix that
export function CanvasMinimap({
  visible,
  active,
  dimmed,
  deferRedraw = false,
  zoomedIn = false,
  nodes,
  connections,
  nodeDefinitionsById,
  nodeSizes,
  pan,
  zoom,
  viewportWidth,
  viewportHeight,
  collaborators,
  quality,
  wireStyle,
  onNavigate
}) {
  const canvasRef = useRef(null);
  const imageRef = useRef(null);
  const avatarImagesRef = useRef(new Map());
  const layoutRef = useRef(null);
  const dragRef = useRef(null);
  const deferredDrawRef = useRef(false);
  const [renderRevision, setRenderRevision] = useState(0);
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [rendering, setRendering] = useState(false);
  const pixelScale = qualityScale(quality);
  const avatarSourceKey = [...new Set(collaborators.map((peer) => activityAvatarUrl(peer.avatar)).filter(Boolean))].join('\n');

  useEffect(() => {
    const urls = avatarSourceKey ? avatarSourceKey.split('\n') : [];
    const retainedUrls = new Set(urls);
    const avatarImages = avatarImagesRef.current;
    for (const url of avatarImages.keys()) {
      if (!retainedUrls.has(url)) avatarImages.delete(url);
    }
    for (const url of urls) {
      if (avatarImages.has(url)) continue;
      const image = new Image();
      avatarImages.set(url, image);
      image.onload = () => {
        if (avatarImages.get(url) === image) setAvatarRevision((revision) => revision + 1);
      };
      image.src = url;
    }
  }, [avatarSourceKey]);

  useEffect(() => {
    if (deferRedraw) {
      deferredDrawRef.current = true;
      setRendering(false);
      return undefined;
    }
    if (!visible || !active) return undefined;
    const debounceDelay = deferredDrawRef.current ? 0 : 220;
    deferredDrawRef.current = false;
    let cancelled = false;
    let debounceTimer = 0;
    let idleTask = null;
    debounceTimer = window.setTimeout(() => {
      if (cancelled) return;
      setRendering(true);
      const layout = createMapLayout(nodes, connections, nodeDefinitionsById, nodeSizes);
      const image = document.createElement('canvas');
      image.width = Math.round(MAP_WIDTH * pixelScale);
      image.height = Math.round(MAP_HEIGHT * pixelScale);
      const context = image.getContext('2d');
      if (!context) {
        setRendering(false);
        return;
      }
      context.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
      let wireIndex = 0;
      let nodeIndex = 0;
      const drawBatch = (deadline) => {
        if (cancelled) return;
        const startedAt = performance.now();
        let drawn = 0;
        while (wireIndex < connections.length && drawn < 240
          && (drawn === 0 || deadline.didTimeout || deadline.timeRemaining() > 1 && performance.now() - startedAt < 6)) {
          drawWire(context, connections[wireIndex], layout, wireStyle);
          wireIndex += 1;
          drawn += 1;
        }
        while (wireIndex >= connections.length && nodeIndex < layout.items.length && drawn < 360
          && (drawn === 0 || deadline.didTimeout || deadline.timeRemaining() > 1 && performance.now() - startedAt < 6)) {
          drawNode(context, layout.items[nodeIndex], layout);
          nodeIndex += 1;
          drawn += 1;
        }
        if (wireIndex < connections.length || nodeIndex < layout.items.length) {
          idleTask = scheduleIdle(drawBatch);
          return;
        }
        imageRef.current = image;
        layoutRef.current = layout;
        setRendering(false);
        setRenderRevision((revision) => revision + 1);
      };
      idleTask = scheduleIdle(drawBatch);
    }, debounceDelay);
    return () => {
      cancelled = true;
      window.clearTimeout(debounceTimer);
      cancelIdle(idleTask);
    };
  }, [active, connections, deferRedraw, nodeDefinitionsById, nodeSizes, nodes, pixelScale, visible, wireStyle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible || !active) return undefined;
    canvas.width = Math.round(MAP_WIDTH * pixelScale);
    canvas.height = Math.round(MAP_HEIGHT * pixelScale);
    const frame = window.requestAnimationFrame(() => {
      const context = canvas.getContext('2d');
      const layout = layoutRef.current;
      if (!context || !layout) return;
      context.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
      context.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      if (imageRef.current) context.drawImage(imageRef.current, 0, 0, MAP_WIDTH, MAP_HEIGHT);
      const accent = getComputedStyle(canvas).getPropertyValue('--accent').trim() || '#b794f4';
      drawCollaborators(context, layout, collaborators, avatarImagesRef.current);
      drawViewport(context, layout, pan, Math.max(0.01, zoom), viewportWidth, viewportHeight, accent);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, avatarRevision, collaborators, pan.x, pan.y, pixelScale, quality, renderRevision, viewportHeight, viewportWidth, visible, zoom]);

  const eventPoint = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) / Math.max(1, bounds.width) * MAP_WIDTH,
      y: (event.clientY - bounds.top) / Math.max(1, bounds.height) * MAP_HEIGHT
    };
  };

  const navigateFromPoint = (point) => {
    const layout = layoutRef.current;
    if (!layout || !onNavigate) return;
    onNavigate({
      x: (point.x - layout.offsetX) / layout.scale,
      y: (point.y - layout.offsetY) / layout.scale
    });
  };

  const handlePointerDown = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.button !== 0) return;
    const point = eventPoint(event);
    const layout = layoutRef.current;
    if (!layout) return;
    const viewport = layout?.viewportRect;
    const isInsideViewport = Boolean(viewport
      && point.x >= viewport.left - 4 && point.x <= viewport.right + 4
      && point.y >= viewport.top - 4 && point.y <= viewport.bottom + 4);
    const center = isInsideViewport
      ? {
        x: (-pan.x + viewportWidth / 2) / Math.max(0.01, zoom),
        y: (-pan.y + viewportHeight / 2) / Math.max(0.01, zoom)
      }
      : {
        x: (point.x - layout.offsetX) / layout.scale,
        y: (point.y - layout.offsetY) / layout.scale
      };
    if (!isInsideViewport) onNavigate?.(center);
    dragRef.current = { pointerId: event.pointerId, point, moved: false, center, centerOnClick: isInsideViewport, scale: layout.scale };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const point = eventPoint(event);
    if (!drag.moved && Math.hypot(point.x - drag.point.x, point.y - drag.point.y) < 3) return;
    drag.moved = true;
    onNavigate?.({
      x: drag.center.x + (point.x - drag.point.x) / drag.scale,
      y: drag.center.y + (point.y - drag.point.y) / drag.scale
    });
  };

  const finishPointer = (event) => {
    event.stopPropagation();
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.moved && drag.centerOnClick) navigateFromPoint(drag.point);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handleKeyDown = (event) => {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const amount = Math.max(100, Math.min(viewportWidth, viewportHeight) / Math.max(0.01, zoom) * 0.2);
    const center = {
      x: (-pan.x + viewportWidth / 2) / Math.max(0.01, zoom),
      y: (-pan.y + viewportHeight / 2) / Math.max(0.01, zoom)
    };
    onNavigate?.({
      x: center.x + (event.key === 'ArrowLeft' ? -amount : event.key === 'ArrowRight' ? amount : 0),
      y: center.y + (event.key === 'ArrowUp' ? -amount : event.key === 'ArrowDown' ? amount : 0)
    });
  };

  const shown = visible && active;
  return <div className={`canvas-minimap${shown ? ' is-visible' : ''}${dimmed ? ' is-dimmed' : ''}${zoomedIn ? ' is-zoomed-in' : ''}${rendering ? ' is-rendering' : ''}`} role="group" aria-label="Graph minimap">
    <canvas
      ref={canvasRef}
      className="canvas-minimap-image"
      aria-label="Graph overview. Click to center the view, or drag anywhere to pan."
      role="img"
      tabIndex={0}
      title="Click to center the view. Drag anywhere to pan."
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onKeyDown={handleKeyDown}
    />
    {rendering && !imageRef.current && <span className="canvas-minimap-loading" role="status">Preparing map…</span>}
  </div>;
}
