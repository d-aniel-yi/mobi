/*
 * Common types for snapping logic.
 */
import type { Point } from '@app-types/image';

export type SnapKind = 'vertex' | 'midpoint' | 'projection' | 'axisIntersect';

export interface SnapCandidate {
  canvasPoint: Point;
  kind: SnapKind;
  measurementId?: string;
  segmentIndex?: number;
  distanceScreenSq?: number; // optional helper for prioritisation
}

export interface AxisLockInfo {
  dir: 'horizontal' | 'vertical';
  value: number; // constant x or y value in canvas coords
} 