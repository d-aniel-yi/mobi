import { Point } from '@app-types/image';
import {
  projectPointToLine,
  getLockedAnglePoint,
  calculateConstrainedPoint,
  CARDINAL_AXES,
  UnitVector,
} from './geometry';

describe('Vector-based ortho-lock helpers', () => {
  describe('projectPointToLine', () => {
    it('projects onto a horizontal line', () => {
      const p: Point = { x: 10, y: 20 };
      const a: Point = { x: 0, y: 0 };
      const b: Point = { x: 10, y: 0 };
      const proj = projectPointToLine(p, a, b);
      expect(proj.y).toBeCloseTo(0);
      expect(proj.x).toBeCloseTo(10);
    });
    it('projects onto a vertical line', () => {
      const p: Point = { x: 10, y: 20 };
      const a: Point = { x: 0, y: 0 };
      const b: Point = { x: 0, y: 10 };
      const proj = projectPointToLine(p, a, b);
      expect(proj.x).toBeCloseTo(0);
      expect(proj.y).toBeCloseTo(20);
    });
    it('projects onto a 45° line', () => {
      const p: Point = { x: 5, y: 10 };
      const a: Point = { x: 0, y: 0 };
      const b: Point = { x: 10, y: 10 };
      const proj = projectPointToLine(p, a, b);
      // projection expected on line y=x between 0..10; input p is above line
      expect(proj.x).toBeCloseTo(7.5, 1);
      expect(proj.y).toBeCloseTo(7.5, 1);
    });
  });

  describe('getLockedAnglePoint & calculateConstrainedPoint', () => {
    const start: Point = { x: 0, y: 0 };

    it('locks to horizontal axis when dx >> dy', () => {
      const end: Point = { x: 10, y: 2 };
      const locked = getLockedAnglePoint(start, end, CARDINAL_AXES);
      expect(locked.y).toBeCloseTo(0);
      expect(locked.x).toBeCloseTo(10);
    });

    it('locks to vertical axis when dy >> dx', () => {
      const end: Point = { x: 2, y: 10 };
      const locked = calculateConstrainedPoint(start, end, CARDINAL_AXES);
      expect(locked.x).toBeCloseTo(0);
      expect(locked.y).toBeCloseTo(10);
    });

    it('is idempotent (locking twice yields same point)', () => {
      const end: Point = { x: 8, y: 1 };
      const once = calculateConstrainedPoint(start, end, CARDINAL_AXES);
      const twice = calculateConstrainedPoint(start, once, CARDINAL_AXES);
      expect(twice).toEqual(once);
    });

    it('returns endPoint when axes list empty', () => {
      const end: Point = { x: 3, y: 4 };
      const locked = calculateConstrainedPoint(start, end, [] as UnitVector[]);
      expect(locked).toEqual(end);
    });
  });
}); 