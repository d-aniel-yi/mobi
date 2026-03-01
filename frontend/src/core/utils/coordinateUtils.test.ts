import { Point } from '@app-types/image';
import { convertScreenToCanvasPoint, convertCanvasToScreenPoint } from './coordinateUtils';

describe('coordinateUtils', () => {
  describe('convertScreenToCanvasPoint', () => {
    it('should correctly convert screen to canvas coordinates with no scale or translation', () => {
      const screenPoint = { x: 100, y: 50 };
      const position = { x: 0, y: 0 };
      const scale = 1;
      const expectedCanvasPoint: Point = { x: 100, y: 50 };
      expect(convertScreenToCanvasPoint(screenPoint, position, scale)).toEqual(expectedCanvasPoint);
    });

    it('should correctly convert screen to canvas coordinates with scale', () => {
      const screenPoint = { x: 200, y: 100 };
      const position = { x: 0, y: 0 };
      const scale = 2;
      const expectedCanvasPoint: Point = { x: 100, y: 50 };
      expect(convertScreenToCanvasPoint(screenPoint, position, scale)).toEqual(expectedCanvasPoint);
    });

    it('should correctly convert screen to canvas coordinates with translation', () => {
      const screenPoint = { x: 110, y: 60 };
      const position = { x: 10, y: 10 };
      const scale = 1;
      const expectedCanvasPoint: Point = { x: 100, y: 50 };
      expect(convertScreenToCanvasPoint(screenPoint, position, scale)).toEqual(expectedCanvasPoint);
    });

    it('should correctly convert screen to canvas coordinates with scale and translation', () => {
      const screenPoint = { x: 220, y: 120 }; // (220 - 20) / 2 = 100; (120 - 20) / 2 = 50
      const position = { x: 20, y: 20 };
      const scale = 2;
      const expectedCanvasPoint: Point = { x: 100, y: 50 };
      expect(convertScreenToCanvasPoint(screenPoint, position, scale)).toEqual(expectedCanvasPoint);
    });

    it('should handle zero scale gracefully (or as expected, e.g., throw error or return Infinity)', () => {
      // Depending on desired behavior for scale = 0. Division by zero will result in Infinity.
      const screenPoint = { x: 100, y: 50 };
      const position = { x: 0, y: 0 };
      const scale = 0;
      const result = convertScreenToCanvasPoint(screenPoint, position, scale);
      expect(result.x).toBe(Infinity); // Or -Infinity if screenPoint.x < position.x
      expect(result.y).toBe(Infinity); // Or -Infinity if screenPoint.y < position.y

      const screenPointNegative = { x: -100, y: -50 };
      const resultNegative = convertScreenToCanvasPoint(screenPointNegative, position, scale);
      expect(resultNegative.x).toBe(-Infinity);
      expect(resultNegative.y).toBe(-Infinity);

      const screenPointMixed = { x: 0, y: 0 }; // 0/0 is NaN for position 0,0
      const positionNonZero = {x: 10, y:10};
      const resultMixed = convertScreenToCanvasPoint(screenPointMixed, positionNonZero, scale);
      expect(resultMixed.x).toBe(-Infinity);
      expect(resultMixed.y).toBe(-Infinity);
    });
  });

  describe('convertCanvasToScreenPoint', () => {
    it('should correctly convert canvas to screen coordinates with no scale or translation', () => {
      const canvasPoint: Point = { x: 100, y: 50 };
      const position = { x: 0, y: 0 };
      const scale = 1;
      const expectedScreenPoint: Point = { x: 100, y: 50 };
      expect(convertCanvasToScreenPoint(canvasPoint, position, scale)).toEqual(expectedScreenPoint);
    });

    it('should correctly convert canvas to screen coordinates with scale', () => {
      const canvasPoint: Point = { x: 100, y: 50 };
      const position = { x: 0, y: 0 };
      const scale = 2;
      const expectedScreenPoint: Point = { x: 200, y: 100 };
      expect(convertCanvasToScreenPoint(canvasPoint, position, scale)).toEqual(expectedScreenPoint);
    });

    it('should correctly convert canvas to screen coordinates with translation', () => {
      const canvasPoint: Point = { x: 100, y: 50 };
      const position = { x: 10, y: 10 };
      const scale = 1;
      const expectedScreenPoint: Point = { x: 110, y: 60 };
      expect(convertCanvasToScreenPoint(canvasPoint, position, scale)).toEqual(expectedScreenPoint);
    });

    it('should correctly convert canvas to screen coordinates with scale and translation', () => {
      const canvasPoint: Point = { x: 100, y: 50 };
      const position = { x: 20, y: 20 };
      const scale = 2;
      const expectedScreenPoint: Point = { x: 220, y: 120 }; // 100 * 2 + 20 = 220; 50 * 2 + 20 = 120
      expect(convertCanvasToScreenPoint(canvasPoint, position, scale)).toEqual(expectedScreenPoint);
    });

    it('should correctly convert canvas to screen coordinates with zero scale', () => {
      const canvasPoint: Point = { x: 100, y: 50 };
      const position = { x: 10, y: 20 };
      const scale = 0;
      const expectedScreenPoint: Point = { x: 10, y: 20 }; // 100 * 0 + 10 = 10; 50 * 0 + 20 = 20
      expect(convertCanvasToScreenPoint(canvasPoint, position, scale)).toEqual(expectedScreenPoint);
    });
  });
}); 