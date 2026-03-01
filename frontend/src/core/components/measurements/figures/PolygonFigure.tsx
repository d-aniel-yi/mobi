import React from 'react';
import { BaseFigure } from '@core/components/measurements/figures/BaseFigure';
import MeasurementLabelRenderer from '@core/components/measurements/MeasurementLabelRenderer';
import { Point } from '@app-types/image';
import styles from '@core/components/measurements/figures/PolygonFigure.module.css';
import clsx from 'clsx';
import HandleRenderer from './HandleRenderer';

// Helper function to calculate centroid of polygon
const calculateCentroid = (points: Point[]): Point => {
  if (points.length === 0) return {
    x: 0,
    y: 0
  };
  let sumX = 0;
  let sumY = 0;
  points.forEach(point => {
    sumX += point.x;
    sumY += point.y;
  });
  return {
    x: sumX / points.length,
    y: sumY / points.length
  };
};
class PolygonFigure extends BaseFigure {

  private isEdgeOptimized(): boolean {
      return !!this.measurement.control_points && this.measurement.control_points.length > 0;
  }

  protected renderSegments(): React.ReactNode {
    const {
      points
    } = this.measurement;
    const n = points.length;

    // Need at least 2 points to start drawing
    if (n < 2) return null;
    const lineProps = this.getCommonLineProps();
    const pointsString = points.map(p => `${p.x},${p.y}`).join(' ');

    // No direct style modification for strokeDasharray here, rely on BaseFigure

    // Conditionally apply the edgeOptimizedShape class
    const shapeClassName = clsx(lineProps.className, {
      [styles.edgeOptimizedShape]: this.isEdgeOptimized(),
    });

    // If it's a preview, or a completed polygon (not active and n > 2), render as <polygon> to ensure it is closed.
    // Otherwise (e.g., active drawing of a polygon with only 2 points), render as <polyline>.
    if (this.measurement.figure_metadata?.isPreview || (!this.isActiveMeasurement && n > 2)) {
      return <polygon points={pointsString} fill="none" {...lineProps} className={shapeClassName} />;
    } else {
      return <polyline points={pointsString} fill="none" {...lineProps} className={shapeClassName} />;
    }
  }
  protected renderFill(): React.ReactNode | null {
    const {
      points
    } = this.measurement;

    // Only render fill for completed polygons with 3+ points
    if (points.length < 3 || this.isActiveMeasurement) return null;
    const pointsString = points.map(p => `${p.x},${p.y}`).join(' ');
    const fillProps = this.getCommonFillProps();

    // Conditionally apply the edgeOptimizedShape class
    const shapeClassName = clsx(fillProps.className, {
      [styles.edgeOptimizedShape]: this.isEdgeOptimized(),
    });

    return <polygon points={pointsString} {...fillProps} className={shapeClassName} style={fillProps.style}/>;
  }

  // Override renderPoints to explicitly prevent handles for edge polygons 
  // and render resize handles for selected rectangles.
  protected renderPoints(): React.ReactNode {
      if (this.isEdgeOptimized()) {
          return null; // Don't render points/handles for edge polygons
      }
      if (this.measurement.measurement_type === 'rectangle') {
          if (!this.isSelected || this.measurement.points.length !== 4) {
              return null; // Only show handles for selected rectangles with 4 points
          }
          const points = this.measurement.points;
          const [v0, v1, v2, v3] = points; // topLeft, topRight, bottomRight, bottomLeft

          const handles: Point[] = [
              v0, v1, v2, v3, // Corners
              { x: (v0.x + v1.x) / 2, y: v0.y }, // Top-mid
              { x: (v1.x + v2.x) / 2, y: v1.y }, // Right-mid (should be v1.x, (v1.y + v2.y) / 2)
              { x: (v2.x + v3.x) / 2, y: v2.y }, // Bottom-mid
              { x: (v3.x + v0.x) / 2, y: v3.y }  // Left-mid (should be v0.x, (v0.y + v3.y) / 2)
          ];
          // Correcting mid-point calculations for vertical edges:
          handles[5] = { x: v1.x, y: (v1.y + v2.y) / 2 }; // Right-mid
          handles[7] = { x: v0.x, y: (v0.y + v3.y) / 2 }; // Left-mid

          return handles.map((handlePoint, index) => (
              <HandleRenderer 
                  key={`rect-handle-${this.measurement.id}-${index}`} 
                  point={handlePoint} 
                  scale={this.scale} 
              />
          ));
      }
      // For standard polygons, use the default point rendering
      return super.renderPoints();
  }

  protected renderLabel(): React.ReactNode | null {
    const {
      points,
      value,
      id
    } = this.measurement;

    // Only render label if we have a value 
    if (value == null) return null;

    // For active measurement with < 3 points, anchor to last point
    // For completed polygon, use centroid
    const anchor = points.length >= 3 ? calculateCentroid(points) : (points.length > 0 ? points[points.length - 1] : { x: 0, y: 0 });
    if (!anchor && points.length === 0) return null; // Should not happen if value is present, but safeguard

    // Use the helper method to get common label props
    const labelProps = this.getLabelRendererProps(anchor);
    return <MeasurementLabelRenderer key={`${id}-label`} {...labelProps} />;
  }
}
export default PolygonFigure;