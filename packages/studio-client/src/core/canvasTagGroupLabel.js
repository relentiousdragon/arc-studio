const CENTERED_LABEL_ZOOM_THRESHOLD = 0.48;
const CENTERED_LABEL_MIN_WIDTH = 140;
const CENTERED_LABEL_MIN_HEIGHT = 80;
//
export function shouldCenterCanvasTagGroupLabel({ zoom, nodeCount, itemCount, width, height }) {
  return zoom < CENTERED_LABEL_ZOOM_THRESHOLD
    && nodeCount !== 1
    && itemCount > 1
    && width * zoom >= CENTERED_LABEL_MIN_WIDTH
    && height * zoom >= CENTERED_LABEL_MIN_HEIGHT;
}
