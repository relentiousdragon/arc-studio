import React from 'react';
import { CANVAS_SEMANTIC_ZOOM, getCanvasAbstractNodeLabel } from '../../core/canvasSemanticZoom.js';
//
export function CanvasAbstractNode({
  node,
  definition,
  zoom = 0.25,
  scale = 1,
  inputPins = [],
  outputPins = [],
  selected = false,
  illuminated = false,
  loadFailed = false,
  callableGraphs = [],
  onSelect,
  onOpenFunctionGraph
}) {
  const label = node.label || definition?.label || node.type || 'Node';
  const compactLabel = getCanvasAbstractNodeLabel(label);
  const nodeScale = Number(scale) || 1;
  const labelSize = Math.min(
    42,
    Math.max(12, (compactLabel.length > 17 ? 7 : compactLabel.length > 12 ? 8 : 9)
      * nodeScale / Math.max(0.2, Number(zoom) || 0.2))
  );
  const style = {
    '--node-accent': definition?.color || '#778196',
    '--semantic-node-top': '0px',
    '--semantic-node-left': `${CANVAS_SEMANTIC_ZOOM.abstractNodeInset * nodeScale}px`,
    '--semantic-node-width': `${CANVAS_SEMANTIC_ZOOM.abstractNodeWidth * nodeScale}px`,
    '--semantic-node-height': `${CANVAS_SEMANTIC_ZOOM.abstractNodeHeight * nodeScale}px`,
    '--semantic-node-header-height': `${CANVAS_SEMANTIC_ZOOM.abstractNodeHeaderHeight * nodeScale}px`,
    '--semantic-node-label-size': `${labelSize}px`
  };
  const getPinStyle = (pin) => ({
    top: `${pin.offset * nodeScale}px`,
    '--pin-color': pin.color,
    '--pin-size': `${Math.max(4, (Number(pin.size) || 28) * nodeScale)}px`,
    '--pin-offset': `${Math.max(2, (Number(pin.size) || 28) * nodeScale / 2)}px`
  });

  return (
    <div
      className={`canvas-node-abstract ${selected ? 'is-selected' : ''} ${illuminated ? 'is-illuminated' : ''} ${loadFailed ? 'is-load-failed' : ''}`}
      data-node-card-id={node.id}
      role="button"
      tabIndex={-1}
      title={label}
      aria-label={`${label} node`}
      style={style}
      onClick={(event) => {
        event.stopPropagation();
        onSelect?.(node.id, event);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (loadFailed || node.type !== 'function_call') return;
        const target = callableGraphs.find((graph) => graph.id === node.data?.graphId && graph.graphType === 'function');
        if (target) onOpenFunctionGraph?.(target);
      }}
    >
      <span className="canvas-node-abstract__header" aria-hidden="true" />
      <span className="canvas-node-abstract__label" aria-hidden="true"><span>{compactLabel}</span></span>
      {inputPins.map((pin) => (
        <span key={`input-${pin.id}`} className={`canvas-node-abstract__port is-input${pin.connected ? ' is-connected' : ''}`} style={getPinStyle(pin)} aria-hidden="true" />
      ))}
      {outputPins.map((pin) => (
        <span key={`output-${pin.id}`} className={`canvas-node-abstract__port is-output${pin.connected ? ' is-connected' : ''}`} style={getPinStyle(pin)} aria-hidden="true" />
      ))}
    </div>
  );
}
