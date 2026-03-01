import { Point } from '@app-types/image';

/**
 * Converts screen coordinates (relative to the container) to canvas/image coordinates.
 * @param screenPoint The point in screen coordinates.
 * @param position The current translation {x, y} of the canvas.
 * @param scale The current scale factor of the canvas.
 * @returns The point in canvas/image coordinates.
 */
export const convertScreenToCanvasPoint = (screenPoint: {
  x: number;
  y: number;
}, position: {
  x: number;
  y: number;
}, scale: number): Point => {
  const canvasX = (screenPoint.x - position.x) / scale;
  const canvasY = (screenPoint.y - position.y) / scale;
  return {
    x: canvasX,
    y: canvasY
  };
};

/**
 * Converts canvas/image coordinates to screen coordinates (relative to the container).
 * @param canvasPoint The point in canvas/image coordinates.
 * @param position The current translation {x, y} of the canvas.
 * @param scale The current scale factor of the canvas.
 * @returns The point in screen coordinates.
 */
export const convertCanvasToScreenPoint = (canvasPoint: Point, position: {
  x: number;
  y: number;
}, scale: number): Point => {
  const screenX = canvasPoint.x * scale + position.x;
  const screenY = canvasPoint.y * scale + position.y;
  return {
    x: screenX,
    y: screenY
  };
};