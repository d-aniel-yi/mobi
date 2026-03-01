import { recalculateMeasurementValue, PointBasedMeasurementInput } from './measurementUtils';
import { Point } from '@app-types/image';

// Mock geometry functions used by recalculateMeasurementValue
// These mocks allow us to control the raw values returned for distance, angle, area
// and focus the tests on the logic within recalculateMeasurementValue itself (scaling, unit assignment, precision).
jest.mock('@core/utils/geometry', () => ({
  calculateDistance: jest.fn((p1: Point, p2: Point) => {
    // Simple mock: Euclidean distance, or a fixed value if points are specific
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
  }),
  calculateAngle: jest.fn(() => 90.0), // Default mock angle
  calculatePolygonArea: jest.fn(() => 100.0), // Default mock area
}));

describe('measurementUtils', () => {
  describe('recalculateMeasurementValue', () => {
    // Reset mocks before each test to ensure test isolation
    beforeEach(() => {
      jest.clearAllMocks();
      // Default mock implementations that can be overridden per test if needed
      (require('@core/utils/geometry').calculateDistance as jest.Mock).mockImplementation((p1: Point, p2: Point) => {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        return Math.sqrt(dx*dx + dy*dy);
      });
      (require('@core/utils/geometry').calculateAngle as jest.Mock).mockReturnValue(90.0);
      (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(100.0);
    });

    const noCalibration = null;
    const mockCalibration = { pixelsPerUnit: 10, unit: 'mm' };

    // --- Test Cases without Calibration --- 
    describe('without calibration', () => {
      it('should calculate distance correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 30, y: 40 }], // distance = 50
          measurement_type: 'distance',
        };
        // (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(50);
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 50, unit: 'px' });
        expect(require('@core/utils/geometry').calculateDistance).toHaveBeenCalledWith(input.points[0], input.points[1]);
      });

      it('should calculate path length correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], // 10 + 10 = 20
          measurement_type: 'path',
        };
        const { calculateDistance } = require('@core/utils/geometry');
        (calculateDistance as jest.Mock).mockImplementation((p1, p2) => {
            if (p1.x === 0 && p2.x === 10) return 10; // First segment
            if (p1.x === 10 && p2.y === 10) return 10; // Second segment
            return 0;
        });
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 20, unit: 'px' });
        expect(calculateDistance).toHaveBeenCalledTimes(2);
      });

      it('should calculate angle correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
          measurement_type: 'angle',
        };
        (require('@core/utils/geometry').calculateAngle as jest.Mock).mockReturnValue(45.123);
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 45.1, unit: '°' }); // Precision 1 for angle
        expect(require('@core/utils/geometry').calculateAngle).toHaveBeenCalledWith(input.points[0], input.points[1], input.points[2]);
      });

      it('should calculate polygon area correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }],
          measurement_type: 'polygon',
        };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(500.7);
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 501, unit: 'px²' }); // Precision 0 for px²
        expect(require('@core/utils/geometry').calculatePolygonArea).toHaveBeenCalledWith(input.points);
      });

      it('should calculate area (treated as polygon) correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }],
          measurement_type: 'area',
        };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(200);
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 200, unit: 'px²' });
        expect(require('@core/utils/geometry').calculatePolygonArea).toHaveBeenCalledWith(input.points);
      });

      it('should calculate rectangle area (using polygon area) correctly', () => {
        const input: PointBasedMeasurementInput = {
            points: [{x:0,y:0}, {x:10,y:0}, {x:10,y:10}, {x:0,y:10}],
            measurement_type: 'rectangle',
        };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(100);
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 100, unit: 'px²' });
        expect(require('@core/utils/geometry').calculatePolygonArea).toHaveBeenCalledWith(input.points);
      });

      it('should calculate diameter correctly from 2 points', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], // distance = 5, diameter = 10
          measurement_type: 'diameter',
        };
        (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(5);
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 10, unit: 'px' });
        expect(require('@core/utils/geometry').calculateDistance).toHaveBeenCalledWith(input.points[0], input.points[1]);
      });

      it('should calculate edge_path length correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], // 10 + 10 = 20
          measurement_type: 'edge_path',
        };
        const { calculateDistance } = require('@core/utils/geometry');
        (calculateDistance as jest.Mock).mockImplementation((p1, p2) => {
            if (p1.x === 0 && p2.x === 10) return 10; // First segment
            if (p1.x === 10 && p2.y === 10) return 10; // Second segment
            return 0;
        });
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 20, unit: 'px' });
        expect(calculateDistance).toHaveBeenCalledTimes(2);
      });

      // Insufficient points cases
      test.each([
        ['distance', [{x:0,y:0}], 0, 'px'],
        ['distance', [], 0, 'px'],
        ['path', [{x:0,y:0}], 0, 'px'],
        ['path', [], 0, 'px'],
        ['angle', [{x:0,y:0}, {x:1,y:1}], 0, '°'],
        ['angle', [], 0, '°'],
        ['polygon', [{x:0,y:0}, {x:1,y:1}], 0, 'px²'],
        ['polygon', [], 0, 'px²'],
        ['area', [{x:0,y:0}, {x:1,y:1}], 0, 'px²'],
        ['area', [], 0, 'px²'],
        ['rectangle', [{x:0,y:0}, {x:1,y:1}, {x:2,y:2}], 0, 'px²'], // Needs 4 for polygon area
        ['rectangle', [], 0, 'px²'],
        ['diameter', [{x:0,y:0}], 0, 'px'], // Needs 2 for calculation from points
        ['diameter', [], 0, 'px'],
      ])('should return 0 for %s with insufficient/no points', (type, points, expectedValue, expectedUnit) => {
        const input: PointBasedMeasurementInput = {
          points: points as Point[],
          measurement_type: type as any,
        };
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: expectedValue, unit: expectedUnit });
      });

      it('should use input value and unit for angle if points are missing and value exists', () => {
        const input: PointBasedMeasurementInput = {
          points: [],
          measurement_type: 'angle',
          value: 45.67,
          unit: 'deg' // Custom unit
        };
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 45.7, unit: 'deg' }); // Precision 1 for angle
      });

      it('should default to 0 for angle if points are missing and no input value', () => {
        const input: PointBasedMeasurementInput = {
          points: [],
          measurement_type: 'angle',
        };
        const result = recalculateMeasurementValue(input, noCalibration);
        expect(result).toEqual({ value: 0, unit: '°' });
      });
    });

    // --- Test Cases with Calibration ---
    describe('with calibration', () => {
      const cal = { pixelsPerUnit: 10, unit: 'mm' };

      it('should scale distance correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], // 100px
          measurement_type: 'distance',
        };
        // (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(100);
        const result = recalculateMeasurementValue(input, cal);
        expect(result).toEqual({ value: 10.00, unit: 'mm' }); // 100px / 10px/mm = 10mm, precision 2
      });

      it('should scale path length correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }], // 50px + 50px = 100px
          measurement_type: 'path',
        };
        const { calculateDistance } = require('@core/utils/geometry');
        (calculateDistance as jest.Mock).mockReturnValue(50);
        const result = recalculateMeasurementValue(input, cal);
        expect(result).toEqual({ value: 10.00, unit: 'mm' }); // 100px / 10px/mm = 10mm
      });

      it('should NOT scale angle', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
          measurement_type: 'angle',
        };
        (require('@core/utils/geometry').calculateAngle as jest.Mock).mockReturnValue(33.333);
        const result = recalculateMeasurementValue(input, cal);
        expect(result).toEqual({ value: 33.3, unit: '°' }); // Precision 1
      });

      it('should scale polygon area correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }], // area e.g. 50px²
          measurement_type: 'polygon',
        };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(5000); // 5000 px²
        const result = recalculateMeasurementValue(input, cal);
        // 5000px² / (10px/mm * 10px/mm) = 5000 / 100 = 50 mm²
        expect(result).toEqual({ value: 50.00, unit: 'mm²' });
      });

      it('should scale rectangle area correctly', () => {
        const input: PointBasedMeasurementInput = {
            points: [{x:0,y:0}, {x:100,y:0}, {x:100,y:100}, {x:0,y:100}],
            measurement_type: 'rectangle',
        };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(10000); // 10000 px²
        const result = recalculateMeasurementValue(input, cal);
        // 10000px² / (10px/mm)² = 10000 / 100 = 100 mm²
        expect(result).toEqual({ value: 100.00, unit: 'mm²' });
      });

      it('should scale diameter correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 25, y: 0 }], // distance = 25px, diameter = 50px
          measurement_type: 'diameter',
        };
        (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(25);
        const result = recalculateMeasurementValue(input, cal);
        expect(result).toEqual({ value: 5.00, unit: 'mm' }); // 50px / 10px/mm = 5mm
      });

      it('should not scale if calibration pixelsPerUnit is 0', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
          measurement_type: 'distance',
        };
        // (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(100);
        const result = recalculateMeasurementValue(input, { pixelsPerUnit: 0, unit: 'mm' });
        expect(result).toEqual({ value: 100, unit: 'px' }); // Stays as pixels, precision 0
      });

       it('should not scale area if calibration pixelsPerUnit is 0', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }],
          measurement_type: 'polygon',
        };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(50);
        const result = recalculateMeasurementValue(input, { pixelsPerUnit: 0, unit: 'mm' });
        expect(result).toEqual({ value: 50, unit: 'px²' }); // Stays as pixels, precision 0
      });

      it('should scale edge_path length correctly', () => {
        const input: PointBasedMeasurementInput = {
          points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }], // 50px + 50px = 100px
          measurement_type: 'edge_path',
        };
        const { calculateDistance } = require('@core/utils/geometry');
        (calculateDistance as jest.Mock).mockReturnValue(50);
        const result = recalculateMeasurementValue(input, cal);
        expect(result).toEqual({ value: 10.00, unit: 'mm' }); // 100px / 10px/mm = 10mm
      });
    });

    // --- Test Cases for Precision ---
    describe('value precision', () => {
      it('should have 0 decimal places for px units', () => {
        const input: PointBasedMeasurementInput = { points: [{x:0,y:0},{x:10.333,y:0}], measurement_type: 'distance' };
        // (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(10.333);
        expect(recalculateMeasurementValue(input, noCalibration).value).toBe(10);
      });

      it('should have 0 decimal places for px² units', () => {
        const input: PointBasedMeasurementInput = { points: [{x:0,y:0},{x:10,y:0},{x:0,y:10}], measurement_type: 'polygon' };
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(50.789);
        expect(recalculateMeasurementValue(input, noCalibration).value).toBe(51);
      });

      it('should have 1 decimal place for angle (degrees)', () => {
        const input: PointBasedMeasurementInput = { points: [{x:0,y:0},{x:10,y:0},{x:10,y:10}], measurement_type: 'angle' };
        (require('@core/utils/geometry').calculateAngle as jest.Mock).mockReturnValue(45.6789);
        expect(recalculateMeasurementValue(input, noCalibration).value).toBe(45.7);
      });

      it('should have 2 decimal places for calibrated units', () => {
        const input: PointBasedMeasurementInput = { points: [{x:0,y:0},{x:105,y:0}], measurement_type: 'distance' }; // 105px
        // (require('@core/utils/geometry').calculateDistance as jest.Mock).mockReturnValue(105);
        // 105px / 10px/mm = 10.5mm
        expect(recalculateMeasurementValue(input, mockCalibration).value).toBe(10.50);
      });

      it('should have 2 decimal places for calibrated area units', () => {
        const input: PointBasedMeasurementInput = { points: [{x:0,y:0},{x:10,y:0},{x:0,y:10}], measurement_type: 'polygon' }; 
        (require('@core/utils/geometry').calculatePolygonArea as jest.Mock).mockReturnValue(5678); // 5678 px²
        // 5678 / (10*10) = 56.78 mm²
        expect(recalculateMeasurementValue(input, mockCalibration).value).toBe(56.78);
      });
    });
  });
}); 