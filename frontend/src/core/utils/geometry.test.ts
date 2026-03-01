import { Point } from '@app-types/image';
import { Measurement, MeasurementType } from '@app-types/measurement';
import { BoundingBox, getMeasurementBoundingBox, doRectanglesIntersect, isPointInRectangle } from '@core/utils/geometry';

// Helper to create a basic measurement object for testing
const createMockMeasurement = (type: MeasurementType, points: Point[], id: string = 'test-id', radius?: number): Measurement => ({
  id,
  image_id: 'img-1',
  user_id: 'user-1',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  measurement_type: type,
  points,
  value: 10,
  // Dummy value
  unit: 'px',
  // Dummy unit
  color: 'red',
  radius: radius,
  // Add other fields as necessary based on Measurement interface, possibly null or default values
  label: null,
  control_points: null
});
describe('Geometry Utilities', () => {
  describe('getMeasurementBoundingBox', () => {
    it('should return correct bounding box for distance/path/polygon', () => {
      const points: Point[] = [{
        x: 10,
        y: 20
      }, {
        x: 50,
        y: 60
      }, {
        x: 30,
        y: 40
      }];
      const measurement = createMockMeasurement('path', points);
      const expectedBox: BoundingBox = {
        minX: 10,
        minY: 20,
        maxX: 50,
        maxY: 60
      };
      expect(getMeasurementBoundingBox(measurement)).toEqual(expectedBox);
    });
    it('should return correct bounding box for a single point measurement (e.g., count)', () => {
      const points: Point[] = [{
        x: 25,
        y: 35
      }];
      const measurement = createMockMeasurement('count', points);
      // For a single point, min and max are the same
      const expectedBox: BoundingBox = {
        minX: 25,
        minY: 35,
        maxX: 25,
        maxY: 35
      };
      expect(getMeasurementBoundingBox(measurement)).toEqual(expectedBox);
    });
    it('should return correct bounding box for diameter measurement (center + radius)', () => {
      const center: Point = {
        x: 100,
        y: 150
      };
      const radius = 30;
      // Note: For diameter, often only center point and radius are relevant for BBox
      const measurement = createMockMeasurement('diameter', [center], 'diameter-1', radius);
      const expectedBox: BoundingBox = {
        minX: 70,
        minY: 120,
        maxX: 130,
        maxY: 180
      };
      expect(getMeasurementBoundingBox(measurement)).toEqual(expectedBox);
    });
    it('should return correct bounding box for angle', () => {
      const points: Point[] = [{
        x: 0,
        y: 0
      }, {
        x: 10,
        y: 10
      }, {
        x: 20,
        y: 0
      }];
      const measurement = createMockMeasurement('angle', points);
      const expectedBox: BoundingBox = {
        minX: 0,
        minY: 0,
        maxX: 20,
        maxY: 10
      };
      expect(getMeasurementBoundingBox(measurement)).toEqual(expectedBox);
    });
    it('should handle measurements with no points', () => {
      const measurement = createMockMeasurement('distance', []);
      const expectedBox: BoundingBox = {
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0
      };
      expect(getMeasurementBoundingBox(measurement)).toEqual(expectedBox);
    });
    it('should handle null or undefined measurement input', () => {
      const expectedBox: BoundingBox = {
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0
      };
      // @ts-expect-error Testing invalid input
      expect(getMeasurementBoundingBox(null)).toEqual(expectedBox);
      // @ts-expect-error Testing invalid input
      expect(getMeasurementBoundingBox(undefined)).toEqual(expectedBox);
    });
  });
  describe('doRectanglesIntersect', () => {
    const rectA: BoundingBox = {
      minX: 10,
      minY: 10,
      maxX: 30,
      maxY: 30
    };
    it('should return true for intersecting rectangles', () => {
      const rectB: BoundingBox = {
        minX: 20,
        minY: 20,
        maxX: 40,
        maxY: 40
      };
      expect(doRectanglesIntersect(rectA, rectB)).toBe(true);
    });
    it('should return true for one rectangle inside another', () => {
      const rectB: BoundingBox = {
        minX: 15,
        minY: 15,
        maxX: 25,
        maxY: 25
      };
      expect(doRectanglesIntersect(rectA, rectB)).toBe(true);
      expect(doRectanglesIntersect(rectB, rectA)).toBe(true); // Commutative
    });
    it('should return true for rectangles touching at an edge', () => {
      const rectB: BoundingBox = {
        minX: 30,
        minY: 10,
        maxX: 50,
        maxY: 30
      };
      expect(doRectanglesIntersect(rectA, rectB)).toBe(true);
    });
    it('should return true for rectangles touching at a corner', () => {
      const rectB: BoundingBox = {
        minX: 30,
        minY: 30,
        maxX: 50,
        maxY: 50
      };
      expect(doRectanglesIntersect(rectA, rectB)).toBe(true);
    });
    it('should return false for non-intersecting rectangles', () => {
      const rectB: BoundingBox = {
        minX: 40,
        minY: 40,
        maxX: 60,
        maxY: 60
      };
      expect(doRectanglesIntersect(rectA, rectB)).toBe(false);
    });
    it('should return false for non-intersecting rectangles side-by-side but not touching', () => {
      const rectB: BoundingBox = {
        minX: 31,
        minY: 10,
        maxX: 50,
        maxY: 30
      };
      expect(doRectanglesIntersect(rectA, rectB)).toBe(false);
    });
  });
  describe('isPointInRectangle', () => {
    const rect: BoundingBox = {
      minX: 10,
      minY: 20,
      maxX: 40,
      maxY: 50
    };
    it('should return true for a point inside the rectangle', () => {
      const point: Point = {
        x: 25,
        y: 35
      };
      expect(isPointInRectangle(point, rect)).toBe(true);
    });
    it('should return true for a point on the edge', () => {
      const point: Point = {
        x: 10,
        y: 35
      }; // Left edge
      expect(isPointInRectangle(point, rect)).toBe(true);
      const point2: Point = {
        x: 25,
        y: 50
      }; // Top edge
      expect(isPointInRectangle(point2, rect)).toBe(true);
    });
    it('should return true for a point on a corner', () => {
      const point: Point = {
        x: 40,
        y: 20
      }; // Bottom-right corner
      expect(isPointInRectangle(point, rect)).toBe(true);
    });
    it('should return false for a point outside the rectangle', () => {
      const point: Point = {
        x: 5,
        y: 35
      }; // Left
      expect(isPointInRectangle(point, rect)).toBe(false);
      const point2: Point = {
        x: 50,
        y: 35
      }; // Right
      expect(isPointInRectangle(point2, rect)).toBe(false);
      const point3: Point = {
        x: 25,
        y: 15
      }; // Below
      expect(isPointInRectangle(point3, rect)).toBe(false);
      const point4: Point = {
        x: 25,
        y: 55
      }; // Above
      expect(isPointInRectangle(point4, rect)).toBe(false);
    });
  });
});