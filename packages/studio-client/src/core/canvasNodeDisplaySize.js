import { CANVAS_SEMANTIC_ZOOM } from './canvasSemanticZoom.js';
//
export function getCanvasNodeDisplaySize({ isAbstract = false, abstractScale = 1, renderedSize, cachedSize, fallbackSize }) {
  if (isAbstract) {
    const scale = Number.isFinite(abstractScale) && abstractScale > 0 ? abstractScale : 1;
    return {
      width: CANVAS_SEMANTIC_ZOOM.abstractNodeWidth * scale,
      height: CANVAS_SEMANTIC_ZOOM.abstractNodeHeight * scale
    };
  }
  return renderedSize || cachedSize || fallbackSize;
}
