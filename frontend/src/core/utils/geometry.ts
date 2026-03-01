import { Point } from '@app-types/image';
import { Measurement } from '@app-types/measurement';
import simplify from 'simplify-js';

/**
 * Represents an axis-aligned bounding box.
 */
export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Calculates the Euclidean distance between two points.
 * @param p1 - The first point.
 * @param p2 - The second point.
 * @returns The distance between the two points.
 */
export function calculateDistance(p1: Point, p2: Point): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// Helper function for squared distance (avoids sqrt)
function distSq(p1: Point, p2: Point): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return dx * dx + dy * dy;
}

/**
 * Calculates the squared distance from a point to a line segment.
 * @param p - The point.
 * @param a - The start point of the segment.
 * @param b - The end point of the segment.
 * @returns The squared distance from the point to the segment.
 */
export function distSqPointSegment(p: Point, a: Point, b: Point): number {
  const lengthSq = distSq(a, b);
  if (lengthSq === 0) return distSq(p, a); // Segment is a point

  // Calculate the projection parameter t = dot(p-a, b-a) / |b-a|^2
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / lengthSq;
  const tClamped = Math.max(0, Math.min(1, t)); // Clamp t to [0, 1]

  // Calculate the closest point on the infinite line
  const projectionX = a.x + tClamped * (b.x - a.x);
  const projectionY = a.y + tClamped * (b.y - a.y);

  // Return the squared distance from p to the closest point on the segment
  return distSq(p, {
    x: projectionX,
    y: projectionY
  });
}

/**
 * Finds the closest point on a line segment to a given point.
 * @param p - The point.
 * @param a - The start point of the segment.
 * @param b - The end point of the segment.
 * @returns The point on the segment [a, b] closest to p.
 */
export function closestPointOnSegment(p: Point, a: Point, b: Point): Point {
  const lengthSq = distSq(a, b);
  if (lengthSq === 0) return a; // Segment is a point, return a (or b)

  // Calculate the projection parameter t = dot(p-a, b-a) / |b-a|^2
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / lengthSq;
  const tClamped = Math.max(0, Math.min(1, t)); // Clamp t to [0, 1]

  // Calculate the closest point on the segment
  const closestX = a.x + tClamped * (b.x - a.x);
  const closestY = a.y + tClamped * (b.y - a.y);
  return {
    x: closestX,
    y: closestY
  };
}

/**
 * Calculates the bounding box for a given measurement.
 * @param measurement - The measurement object.
 * @returns The bounding box encompassing the measurement.
 */
export function getMeasurementBoundingBox(measurement: Measurement): BoundingBox {
  // Explicitly handle null or undefined measurement input first
  if (!measurement) {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0
    };
  }
  if (!measurement.points || measurement.points.length === 0) {
    // Handle measurements with no points or invalid input
    // Diameter check moved inside here as it needs points (even if just one)
    if (measurement.measurement_type === 'diameter' && measurement.radius && measurement.points && measurement.points.length === 1) {
      // Diameter might only have center point + radius
      const center = measurement.points[0];
      const radius = measurement.radius;
      return {
        minX: center.x - radius,
        minY: center.y - radius,
        maxX: center.x + radius,
        maxY: center.y + radius
      };
    }
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0
    }; // Default for no points
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  if (measurement.measurement_type === 'diameter' && measurement.radius && measurement.points.length >= 1) {
    // Handle diameter case specifically if points[0] is center and radius exists
    const center = measurement.points[0];
    const radius = measurement.radius;
    return {
      minX: center.x - radius,
      minY: center.y - radius,
      maxX: center.x + radius,
      maxY: center.y + radius
    };
  } else {
    // General case: iterate through points
    for (const point of measurement.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }

  // Handle cases where iteration didn't change defaults (e.g., single point measurement like 'count')
  if (minX === Infinity || minY === Infinity || maxX === -Infinity || maxY === -Infinity) {
    if (measurement.points.length === 1) {
      const p = measurement.points[0];
      return {
        minX: p.x,
        minY: p.y,
        maxX: p.x,
        maxY: p.y
      };
    }
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0
    }; // Fallback if something went wrong
  }
  return {
    minX,
    minY,
    maxX,
    maxY
  };
}

/**
 * Checks if two axis-aligned bounding boxes intersect.
 * @param rect1 - The first bounding box.
 * @param rect2 - The second bounding box.
 * @returns True if the rectangles intersect or touch, false otherwise.
 */
export function doRectanglesIntersect(rect1: BoundingBox, rect2: BoundingBox): boolean {
  return rect1.minX <= rect2.maxX && rect1.maxX >= rect2.minX && rect1.minY <= rect2.maxY && rect1.maxY >= rect2.minY;
}

/**
 * Checks if a point is inside a bounding box.
 * @param point - The point to check.
 * @param rect - The bounding box.
 * @returns True if the point is inside or on the boundary of the rectangle, false otherwise.
 */
export function isPointInRectangle(point: Point, rect: BoundingBox): boolean {
  return point.x >= rect.minX && point.x <= rect.maxX && point.y >= rect.minY && point.y <= rect.maxY;
}

// --- New Geometry Functions Start ---

/**
 * Helper function to determine orientation of ordered triplet (p, q, r).
 * 0 --> p, q and r are collinear
 * 1 --> Clockwise
 * 2 --> Counterclockwise
 */
function orientation(p: Point, q: Point, r: Point): number {
    const val = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
    if (val === 0) return 0; // Collinear
    return (val > 0) ? 1 : 2; // Clockwise or Counterclockwise
}

/**
 * Helper function to check if point q lies on segment pr.
 */
function onSegment(p: Point, q: Point, r: Point): boolean {
    return (q.x <= Math.max(p.x, r.x) && q.x >= Math.min(p.x, r.x) &&
            q.y <= Math.max(p.y, r.y) && q.y >= Math.min(p.y, r.y));
}

/**
 * Checks if line segment 'p1q1' and 'p2q2' intersect.
 * @param p1 Start point of first segment.
 * @param q1 End point of first segment.
 * @param p2 Start point of second segment.
 * @param q2 End point of second segment.
 * @returns True if the segments intersect, false otherwise.
 */
export function doLineSegmentsIntersect(p1: Point, q1: Point, p2: Point, q2: Point): boolean {
    // Find the four orientations needed for general and special cases
    const o1 = orientation(p1, q1, p2);
    const o2 = orientation(p1, q1, q2);
    const o3 = orientation(p2, q2, p1);
    const o4 = orientation(p2, q2, q1);

    // General case
    if (o1 !== o2 && o3 !== o4) {
        return true;
    }

    // Special Cases for collinearity
    // p1, q1 and p2 are collinear and p2 lies on segment p1q1
    if (o1 === 0 && onSegment(p1, p2, q1)) return true;
    // p1, q1 and q2 are collinear and q2 lies on segment p1q1
    if (o2 === 0 && onSegment(p1, q2, q1)) return true;
    // p2, q2 and p1 are collinear and p1 lies on segment p2q2
    if (o3 === 0 && onSegment(p2, p1, q2)) return true;
    // p2, q2 and q1 are collinear and q1 lies on segment p2q2
    if (o4 === 0 && onSegment(p2, q1, q2)) return true;

    return false; // Doesn't intersect
}


/**
 * Checks if a point is inside a polygon using the ray casting algorithm.
 * Handles convex and non-convex polygons.
 * @param point The point to check.
 * @param polygonPoints An array of points defining the polygon vertices in order.
 * @returns True if the point is inside the polygon, false otherwise.
 */
export function isPointInPolygon(point: Point, polygonPoints: Point[]): boolean {
    let isInside = false;
    const n = polygonPoints.length;
    if (n < 3) {
        // A polygon must have at least 3 vertices
        return false;
    }

    for (let i = 0, j = n - 1; i < n; j = i++) {
        const pi = polygonPoints[i];
        const pj = polygonPoints[j];

        // Check if the point is exactly on a vertex
        if ((pi.x === point.x && pi.y === point.y)) {
            return true; // Point is a vertex
        }

        // Check if the point is on a horizontal segment (special case)
         if (pi.y === pj.y && pi.y === point.y && point.x > Math.min(pi.x, pj.x) && point.x < Math.max(pi.x, pj.x)) {
             return true; // Point is on a horizontal segment
         }

        // Check if the point is on a vertical segment (special case)
         if (pi.x === pj.x && pi.x === point.x && point.y > Math.min(pi.y, pj.y) && point.y < Math.max(pi.y, pj.y)) {
             return true; // Point is on a vertical segment
         }

        // Standard ray casting check
        const intersect = ((pi.y > point.y) !== (pj.y > point.y)) &&
                          (point.x < (pj.x - pi.x) * (point.y - pi.y) / (pj.y - pi.y) + pi.x);

        if (intersect) {
            isInside = !isInside;
        }
    }

    return isInside;
}

/**
 * Checks if a polygon intersects with an axis-aligned rectangle.
 * Intersection means either a polygon edge crosses a rectangle edge,
 * or the polygon entirely contains the rectangle, or the rectangle
 * entirely contains the polygon.
 * @param polygonPoints An array of points defining the polygon vertices in order.
 * @param rect The axis-aligned bounding box.
 * @returns True if they intersect, false otherwise.
 */
export function doesPolygonIntersectRectangle(polygonPoints: Point[], rect: BoundingBox): boolean {
    const n = polygonPoints.length;
    if (n < 1) return false; // Need at least one point for a degenerate polygon/path

    const rectPoints: Point[] = [
        { x: rect.minX, y: rect.minY }, // Bottom-left
        { x: rect.maxX, y: rect.minY }, // Bottom-right
        { x: rect.maxX, y: rect.maxY }, // Top-right
        { x: rect.minX, y: rect.maxY }  // Top-left
    ];

    // 1. Check if any polygon vertex is inside the rectangle
    for (const polyPoint of polygonPoints) {
        if (isPointInRectangle(polyPoint, rect)) {
            return true;
        }
    }

    // 2. Check if any rectangle vertex is inside the polygon
    // (Handles cases where the polygon contains the rectangle)
    for (const rectPoint of rectPoints) {
        if (isPointInPolygon(rectPoint, polygonPoints)) {
            return true;
        }
    }

    // 3. Check if any polygon edge intersects with any rectangle edge
    for (let i = 0; i < n; i++) {
        const p1 = polygonPoints[i];
        const p2 = polygonPoints[(i + 1) % n]; // Wrap around for the last edge

        for (let j = 0; j < 4; j++) {
            const r1 = rectPoints[j];
            const r2 = rectPoints[(j + 1) % 4]; // Wrap around for the last edge

            if (doLineSegmentsIntersect(p1, p2, r1, r2)) {
                return true;
            }
        }
    }

    // 4. If no intersections found and polygon is not contained/doesn't contain rect vertex,
    //    they don't intersect.
    return false;
}

// === VECTOR-BASED ORTHO-LOCK HELPERS (Phase 1) ===

/** A 2-D unit vector. */
export interface UnitVector { x: number; y: number }

/**
 * Projects `point` onto the infinite line defined by (`lineStart` → `lineEnd`).
 * @returns The projected point.
 */
export function projectPointToLine(point: Point, lineStart: Point, lineEnd: Point): Point {
  const vx = lineEnd.x - lineStart.x;
  const vy = lineEnd.y - lineStart.y;
  const lengthSq = vx * vx + vy * vy;
  if (lengthSq === 0) return { ...lineStart }; // lineStart === lineEnd – treat as point
  const t = ((point.x - lineStart.x) * vx + (point.y - lineStart.y) * vy) / lengthSq;
  return {
    x: lineStart.x + t * vx,
    y: lineStart.y + t * vy,
  };
}

/**
 * Calculates the constrained point when ortho-locking is active.
 * @param startPoint   The fixed reference point (e.g. first click).
 * @param endPoint     The user's current cursor (or snap) point.
 * @param axes         Array of *unit* axis vectors to lock against.
 */
export function getLockedAnglePoint(
  startPoint: Point,
  endPoint: Point,
  axes: UnitVector[],
): Point {
  if (axes.length === 0) return { ...endPoint }; // no lock
  const dx = endPoint.x - startPoint.x;
  const dy = endPoint.y - startPoint.y;
  // Zero-length move – nothing to lock
  if (dx === 0 && dy === 0) return { ...endPoint };

  // Choose axis with maximum |dot(product)|
  let bestAxis = axes[0];
  let bestDot = Math.abs(dx * axes[0].x + dy * axes[0].y);
  for (let i = 1; i < axes.length; i++) {
    const dot = Math.abs(dx * axes[i].x + dy * axes[i].y);
    if (dot > bestDot) {
      bestDot = dot;
      bestAxis = axes[i];
    }
  }
  // Project onto chosen axis (through startPoint)
  const scalar = dx * bestAxis.x + dy * bestAxis.y; // dot(start→end, axis)
  return {
    x: startPoint.x + scalar * bestAxis.x,
    y: startPoint.y + scalar * bestAxis.y,
  };
}

/**
 * Authoritative helper combining projection + snapping.
 * (Snapping must be performed outside – this function is pure.)
 */
export function calculateConstrainedPoint(
  startPoint: Point,
  endPoint: Point,
  axes: UnitVector[],
): Point {
  return getLockedAnglePoint(startPoint, endPoint, axes);
}

/** Cardinal X/Y axis unit vectors – used as default lock set. */
export const CARDINAL_AXES: UnitVector[] = [
  { x: 1, y: 0 },  // 0°  (east)
  { x: 0, y: 1 },  // 90° (south) – screen coords Y downwards
  { x: -1, y: 0 }, // 180°
  { x: 0, y: -1 }, // 270°
];

// Override legacy helper by delegating to the new vector-based implementation.
export const getLockedAxisPoint = (startPoint: Point, endPoint: Point): Point =>
  calculateConstrainedPoint(startPoint, endPoint, CARDINAL_AXES);

export interface ArcParams {
  arcP1: Point;
  arcP3: Point;
  largeArcFlag: 0 | 1;
  sweepFlag: 0 | 1;
}

/**
 * Calculates parameters required to draw an SVG arc for an angle defined by three points.
 * The arc is part of a circle centered at the vertex.
 * @param p1 First point defining the first segment (vertex -> p1).
 * @param vertex The common point of the two segments (angle's vertex).
 * @param p3 Second point defining the second segment (vertex -> p3).
 * @param radius The desired radius of the arc.
 * @returns An object containing arcP1, arcP3, largeArcFlag, and sweepFlag, or null if calculation is not possible.
 */
export const calculateArcParams = (p1: Point, vertex: Point, p3: Point, radius: number): ArcParams | null => {
  // Vectors from vertex to p1 and p3
  const v1 = { x: p1.x - vertex.x, y: p1.y - vertex.y };
  const v2 = { x: p3.x - vertex.x, y: p3.y - vertex.y };

  // Magnitudes of vectors
  const magV1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
  const magV2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);

  if (magV1 === 0 || magV2 === 0 || radius <= 0) {
    return null; // Cannot draw arc if segments have no length or radius is non-positive
  }

  // Normalize vectors
  const normV1 = { x: v1.x / magV1, y: v1.y / magV1 };
  const normV2 = { x: v2.x / magV2, y: v2.y / magV2 };

  // Points on the segments at ARC_RADIUS distance from the vertex
  const arcP1 = { x: vertex.x + normV1.x * radius, y: vertex.y + normV1.y * radius };
  const arcP3 = { x: vertex.x + normV2.x * radius, y: vertex.y + normV2.y * radius };

  // Determine sweep-flag using the sign of the Z component of the cross product (v1 x v2)
  // crossProduct = v1.x * v2.y - v1.y * v2.x
  // Positive crossProduct -> counter-clockwise angle from v1 to v2, sweepFlag = 1 for SVG
  // Negative crossProduct -> clockwise angle, sweepFlag = 0 for SVG
  const crossProduct = v1.x * v2.y - v1.y * v2.x;
  const sweepFlag = crossProduct > 0 ? 1 : 0;

  // Calculate the angle between vectors for large-arc-flag
  // cosAngle = (v1 . v2) / (|v1| * |v2|)
  const dotProduct = v1.x * v2.x + v1.y * v2.y;
  let cosAngle = dotProduct / (magV1 * magV2);

  // Clamp cosAngle to [-1, 1] due to potential floating-point inaccuracies
  cosAngle = Math.max(-1, Math.min(1, cosAngle));
  const angleRad = Math.acos(cosAngle);

  // largeArcFlag is 1 if angle > 180 degrees (PI radians), 0 otherwise
  const largeArcFlag = angleRad > Math.PI ? 1 : 0;
  
  // If crossProduct is zero, points are collinear.
  // If they are collinear and point in opposite directions (angleRad approx PI),
  // an arc might still be desired (e.g. a semi-circle).
  // However, if they are collinear and point in the same direction (angleRad approx 0),
  // an arc doesn't make sense.
  // For simplicity, if crossProduct is very near zero, we can assume no visible arc.
  // A more robust solution might consider if magV1 and magV2 are sufficiently large.
  if (Math.abs(crossProduct) < 1e-6 && angleRad < 1e-6) { // Check for collinear and same direction
      return null;
  }


  return { arcP1, arcP3, largeArcFlag, sweepFlag };
};

/**
 * Calculates the angle formed by three points (p1-p2-p3).
 * The angle is calculated at the vertex p2.
 * @param p1 First point (defines the first vector p2->p1).
 * @param p2 Second point (the vertex).
 * @param p3 Third point (defines the second vector p2->p3).
 * @returns The angle in degrees (0-180).
 */
export const calculateAngle = (p1: Point, p2: Point, p3: Point): number => {
  const v1x = p1.x - p2.x;
  const v1y = p1.y - p2.y;
  const v2x = p3.x - p2.x;
  const v2y = p3.y - p2.y;
  const dotProduct = v1x * v2x + v1y * v2y;
  const magnitude1 = Math.sqrt(v1x * v1x + v1y * v1y);
  const magnitude2 = Math.sqrt(v2x * v2x + v2y * v2y);
  if (magnitude1 === 0 || magnitude2 === 0) {
    return 0; // Avoid division by zero if points coincide
  }
  const cosTheta = dotProduct / (magnitude1 * magnitude2);

  // Clamp cosTheta to [-1, 1] due to potential floating-point inaccuracies
  const clampedCosTheta = Math.max(-1, Math.min(1, cosTheta));
  const angleRad = Math.acos(clampedCosTheta);
  const angleDeg = angleRad * (180 / Math.PI);
  return angleDeg;
};

/**
 * Calculates the area of a polygon using the Shoelace formula.
 * @param points An array of points representing the polygon vertices in order.
 * @returns The area of the polygon in pixel units.
 */
export const calculatePolygonArea = (points: Point[]): number => {
  let area = 0;
  const n = points.length;
  if (n < 3) {
    return 0; // A polygon needs at least 3 vertices
  }
  for (let i = 0; i < n; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % n]; // Wrap around for the last vertex
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(area) / 2;
};

// --- Path Interpolation Helpers --- 

/**
 * Finds the Y coordinate on a polyline (path) for a given X coordinate.
 * Returns null if targetX is outside the path's x-range or path is invalid.
 */
export function findYOnPathAtX(pathPoints: Point[], targetX: number): number | null {
  if (!pathPoints || pathPoints.length < 2) return null;
  for (let i = 0; i < pathPoints.length - 1; i++) {
    const p1 = pathPoints[i];
    const p2 = pathPoints[i + 1];
    const startX = Math.min(p1.x, p2.x);
    const endX = Math.max(p1.x, p2.x);
    const tolerance = 1e-6;
    if (targetX >= startX - tolerance && targetX <= endX + tolerance) {
      if (Math.abs(p1.x - p2.x) < tolerance) return (p1.y + p2.y) / 2;
      const t = (targetX - p1.x) / (p2.x - p1.x);
      return p1.y + t * (p2.y - p1.y);
    }
  }
  return null;
}

/**
 * Finds the X coordinate on a polyline (path) for a given Y coordinate.
 * Returns null if targetY is outside the path's y-range or path is invalid.
 */
export function findXOnPathAtY(pathPoints: Point[], targetY: number): number | null {
  if (!pathPoints || pathPoints.length < 2) return null;
  for (let i = 0; i < pathPoints.length - 1; i++) {
    const p1 = pathPoints[i];
    const p2 = pathPoints[i + 1];
    const startY = Math.min(p1.y, p2.y);
    const endY = Math.max(p1.y, p2.y);
    const tolerance = 1e-6;
    if (targetY >= startY - tolerance && targetY <= endY + tolerance) {
      if (Math.abs(p1.y - p2.y) < tolerance) return (p1.x + p2.x) / 2; // Handle horizontal segment
      const t = (targetY - p1.y) / (p2.y - p1.y);
      return p1.x + t * (p2.x - p1.x);
    }
  }
  return null;
}

// --- Path Simplification Helper --- 

/**
 * Simplifies a path using the Ramer-Douglas-Peucker algorithm.
 * @param points The array of points ({x, y}) to simplify.
 * @param epsilon The tolerance for simplification. Higher values mean more simplification.
 * @param ensureClosed If true, ensures the simplified path starts and ends at the same point (for polygons).
 * @returns A new array containing the simplified points.
 */
export const simplifyPoints = (points: Point[], epsilon: number, ensureClosed: boolean = false): Point[] => {
  if (!points || points.length <= 2) {
    return points; // Cannot simplify or not enough points
  }
  // Ensure points are in {x, y} format for simplify-js
  const pointsToSimplify = points.map(p => ({
    x: p.x,
    y: p.y
  }));
  // Apply RDP simplification (use highQuality = true)
  const simplified = simplify(pointsToSimplify, epsilon, true); 

  // Ensure closure for polygons if needed
  if (ensureClosed && simplified.length > 0 && (simplified[0].x !== simplified[simplified.length - 1].x || simplified[0].y !== simplified[simplified.length - 1].y)) {
    simplified.push(simplified[0]); // Add first point to the end
  }
  return simplified;
};

// Add other geometry-related utility functions here if needed
// e.g., calculateAngle, calculateArea

// New utility function
// interface CalculateInteractivePointPositionArgs {
//   orthoReferencePoint: Point;
//   mouseTargetPosition: Point;
//   potentialSnapPoint: Point | null;
//   isOrthoLockActive: boolean;
// }

// Updated utility function signature and logic as per refined_snapping_logic.md
interface CalculateRefinedPositionArgs {
  orthoReferencePoint: Point;
  rawMousePoint: Point;
  initialSnapPoint: Point | null; // Result of FN_snap(rawMousePoint)
  isOrthoLockActive: boolean;
  performRefinedSnap: (pointToSnapFrom: Point) => Point | null; // Function to call FN_snap for refinement
  /**
   * Candidate axis unit vectors to constrain movement to. If omitted, the four
   * cardinal axes (0°, 90°, 180°, 270°) will be used.
   */
  lockAxes?: UnitVector[];
  // snapRadius: number; // snapRadius is implicitly handled by performRefinedSnap and initialSnapPoint generation
}

// Small utility to build the perpendicular unit-vector (rotated +90° CCW)
export const perpendicularUnit = (v: UnitVector): UnitVector => ({ x: -v.y, y: v.x });

export function calculateInteractivePointPosition({
  orthoReferencePoint,
  rawMousePoint,
  initialSnapPoint,
  isOrthoLockActive,
  performRefinedSnap,
  lockAxes,
}: CalculateRefinedPositionArgs): Point {
  const axesToUse = lockAxes && lockAxes.length > 0 ? lockAxes : CARDINAL_AXES;

  if (!isOrthoLockActive) {
    return initialSnapPoint || rawMousePoint;
  }

  // Ortho Lock is ON
  const targetForFirstProjection = initialSnapPoint || rawMousePoint;
  const P_on_ortho_axis_intermediate = calculateConstrainedPoint(
    orthoReferencePoint,
    targetForFirstProjection,
    axesToUse,
  );

  // Perform a new snap search centered around P_on_ortho_axis_intermediate
  const refinedSnapPoint = performRefinedSnap(P_on_ortho_axis_intermediate);

  const targetForFinalProjection = refinedSnapPoint || P_on_ortho_axis_intermediate;
  return calculateConstrainedPoint(orthoReferencePoint, targetForFinalProjection, axesToUse);
}

export type RectangleHandleType = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft' | 'topCenter' | 'rightCenter' | 'bottomCenter' | 'leftCenter';

// Calculates new rectangle points after a resize operation
export const resizeRectangle = (
  currentPoints: Point[], // Should be [topLeft, topRight, bottomRight, bottomLeft]
  handleType: RectangleHandleType,
  newHandlePosition: Point, // The new canvas coordinates of the dragged handle
  // For corner drags, the fixedCorner is the one diagonally opposite to the dragged handle.
  // For edge drags, this can be null or ignored.
  fixedCorner?: Point | null 
): Point[] => {
  if (currentPoints.length !== 4) {
    console.error("resizeRectangle: currentPoints must have 4 points.");
    return currentPoints;
  }

  let [v0, v1, v2, v3] = currentPoints.map(p => ({ ...p })); // Clone points: topLeft, topRight, bottomRight, bottomLeft

  switch (handleType) {
    case 'topLeft':
      v0 = { ...newHandlePosition };
      // If fixedCorner (v2 - bottomRight) is provided, it dictates the extent.
      v1 = { x: fixedCorner ? fixedCorner.x : v1.x, y: v0.y }; 
      v3 = { x: v0.x, y: fixedCorner ? fixedCorner.y : v3.y }; 
      v2 = { x: v1.x, y: v3.y };
      break;
    case 'topRight':
      v1 = { ...newHandlePosition };
      // fixedCorner is v3 (bottomLeft)
      v0 = { x: fixedCorner ? fixedCorner.x : v0.x, y: v1.y };
      v2 = { x: v1.x, y: fixedCorner ? fixedCorner.y : v2.y };
      v3 = { x: v0.x, y: v2.y };
      break;
    case 'bottomRight':
      v2 = { ...newHandlePosition };
      // fixedCorner is v0 (topLeft)
      v1 = { x: v2.x, y: fixedCorner ? fixedCorner.y : v1.y };
      v3 = { x: fixedCorner ? fixedCorner.x : v3.x, y: v2.y };
      v0 = { x: v3.x, y: v1.y };
      break;
    case 'bottomLeft':
      v3 = { ...newHandlePosition };
      // fixedCorner is v1 (topRight)
      v0 = { x: v3.x, y: fixedCorner ? fixedCorner.y : v0.y };
      v2 = { x: fixedCorner ? fixedCorner.x : v2.x, y: v3.y };
      v1 = { x: v2.x, y: v0.y };
      break;
    case 'topCenter':
      v0.y = newHandlePosition.y;
      v1.y = newHandlePosition.y;
      break;
    case 'bottomCenter':
      v2.y = newHandlePosition.y;
      v3.y = newHandlePosition.y;
      break;
    case 'leftCenter':
      v0.x = newHandlePosition.x;
      v3.x = newHandlePosition.x;
      break;
    case 'rightCenter':
      v1.x = newHandlePosition.x;
      v2.x = newHandlePosition.x;
      break;
  }
  
  // Normalize points to ensure v0 is top-left and v2 is bottom-right
  // This handles cases where dragging might invert the rectangle.
  const allX = [v0.x, v1.x, v2.x, v3.x];
  const allY = [v0.y, v1.y, v2.y, v3.y];
  const minX = Math.min(...allX);
  const minY = Math.min(...allY);
  const maxX = Math.max(...allX);
  const maxY = Math.max(...allY);

  return [
    { x: minX, y: minY },         // New TopLeft
    { x: maxX, y: minY },         // New TopRight
    { x: maxX, y: maxY },         // New BottomRight
    { x: minX, y: maxY },         // New BottomLeft
  ];
};

// === Axis / Segment intersection helper ===

/**
 * Returns the exact intersection between an infinite horizontal/vertical axis and a finite segment, if it exists.
 *   axis:   'horizontal' uses constant y = axisValue
 *           'vertical'   uses constant x = axisValue
 * If the segment does not cross the axis within its endpoints, returns null.
 */
export function intersectAxisWithSegment(
  axis: 'horizontal' | 'vertical',
  axisValue: number,
  p1: Point,
  p2: Point,
  tolerance = 1e-6,
): Point | null {
  if (axis === 'horizontal') {
    // Check if y = axisValue lies between p1.y and p2.y (inclusive)
    const minY = Math.min(p1.y, p2.y) - tolerance;
    const maxY = Math.max(p1.y, p2.y) + tolerance;
    if (axisValue < minY || axisValue > maxY) return null;
    // If segment is (near) horizontal, treat as no intersection (parallel)
    const dy = p2.y - p1.y;
    if (Math.abs(dy) < tolerance) return null;
    const t = (axisValue - p1.y) / dy; // parameter along the segment [0,1]
    if (t < -tolerance || t > 1 + tolerance) return null;
    return {
      x: p1.x + t * (p2.x - p1.x),
      y: axisValue,
    };
  } else { // vertical axis
    const minX = Math.min(p1.x, p2.x) - tolerance;
    const maxX = Math.max(p1.x, p2.x) + tolerance;
    if (axisValue < minX || axisValue > maxX) return null;
    const dx = p2.x - p1.x;
    if (Math.abs(dx) < tolerance) return null; // parallel
    const t = (axisValue - p1.x) / dx;
    if (t < -tolerance || t > 1 + tolerance) return null;
    return {
      x: axisValue,
      y: p1.y + t * (p2.y - p1.y),
    };
  }
}