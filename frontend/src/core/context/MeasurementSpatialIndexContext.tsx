import React, { createContext, useContext, useMemo } from 'react';
import type { Measurement } from '@app-types/measurement';
import type { Point } from '@app-types/image';
import { SnapCandidate } from '@core/types/snap';
import { intersectAxisWithSegment } from '@core/utils/geometry';

interface SpatialIndex {
  queryNear: (p: Point, radius: number) => SnapCandidate[];
}

const MeasurementSpatialIndexContext = createContext<SpatialIndex | null>(null);

// — simplistic implementation; to be replaced with quadtree optimisation —
function buildIndex(measurements: Measurement[]): SpatialIndex {
  // Flatten vertices & segments for naive search
  const vertexCandidates: SnapCandidate[] = [];
  const segmentRecords: { p1: Point; p2: Point; measurementId: string; idx: number }[] = [];

  measurements.forEach(m => {
    if (m.measurement_type === 'interval_region') return;
    m.points.forEach((pt, i) => {
      vertexCandidates.push({ canvasPoint: pt, kind: 'vertex', measurementId: m.id, segmentIndex: i });
    });
    for (let i = 0; i < m.points.length - 1; i++) {
      segmentRecords.push({ p1: m.points[i], p2: m.points[i + 1], measurementId: m.id, idx: i });
    }
  });

  const queryNear = (p: Point, radius: number): SnapCandidate[] => {
    const radiusSq = radius * radius;
    const results: SnapCandidate[] = [];

    vertexCandidates.forEach(c => {
      const dx = c.canvasPoint.x - p.x;
      const dy = c.canvasPoint.y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= radiusSq) results.push({ ...c, distanceScreenSq: d2 });
    });

    // midpoints & projections simple approximate — TBD
    segmentRecords.forEach(seg => {
      // midpoint candidate
      const mid = { x: (seg.p1.x + seg.p2.x) / 2, y: (seg.p1.y + seg.p2.y) / 2 };
      const dx = mid.x - p.x;
      const dy = mid.y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= radiusSq) {
        results.push({ canvasPoint: mid, kind: 'midpoint', measurementId: seg.measurementId, segmentIndex: seg.idx, distanceScreenSq: d2 });
      }
    });

    return results;
  };

  return { queryNear };
}

interface ProviderProps {
  measurements: Measurement[];
  children: React.ReactNode;
}

export const MeasurementSpatialIndexProvider: React.FC<ProviderProps> = ({ measurements, children }) => {
  const index = useMemo(() => buildIndex(measurements), [measurements]);
  return <MeasurementSpatialIndexContext.Provider value={index}>{children}</MeasurementSpatialIndexContext.Provider>;
};

export const useSpatialIndex = (): SpatialIndex => {
  const ctx = useContext(MeasurementSpatialIndexContext);
  if (!ctx) throw new Error('useSpatialIndex must be used inside MeasurementSpatialIndexProvider');
  return ctx;
}; 