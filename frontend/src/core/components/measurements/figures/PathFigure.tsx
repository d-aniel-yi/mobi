import React from 'react';
import { BaseFigure } from '@core/components/measurements/figures/BaseFigure';
import MeasurementLabelRenderer from '@core/components/measurements/MeasurementLabelRenderer';
import { Point } from '@app-types/image';
class PathFigure extends BaseFigure {

  private isEdgeOptimized(): boolean {
      return !!this.measurement.control_points && this.measurement.control_points.length > 0;
  }

  protected renderSegments(): React.ReactNode {
    const {
      points
    } = this.measurement;

    // Need at least 2 points to draw a path
    if (points.length < 2) return null;
    const lineProps = this.getCommonLineProps();

    // Disable pointer events on the segments if it's edge-optimized
    const extraStyle = this.isEdgeOptimized() ? { pointerEvents: 'none' as const } : {};

    // Create segments between consecutive points
    const segments = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      segments.push(<line key={`segment-${i}`} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} {...lineProps} style={{...lineProps.style, ...extraStyle}} />);
    }
    return <>{segments}</>;
  }

  // Override renderPoints to hide points for edge_path using control_points check
  protected renderPoints(): React.ReactNode {
    if (this.isEdgeOptimized()) {
      return null; // Don't render points for edge paths
    }
    // For standard paths, use the default point rendering
    return super.renderPoints();
  }
  protected renderLabel(): React.ReactNode | null {
    const {
      points,
      value,
      id
    } = this.measurement;

    // Only render label if we have at least 2 points and a value
    if (points.length < 2 || value == null) return null;

    // Anchor the label near the midpoint of the last segment
    const lastIndex = points.length - 1;
    const p1 = points[lastIndex - 1];
    const p2 = points[lastIndex];
    const midPointLastSegment: Point = {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2
    };
    // Use the helper method to get common label props
    const labelProps = this.getLabelRendererProps(midPointLastSegment);
    return <MeasurementLabelRenderer key={`${id}-label`} {...labelProps} />;
  }
}
export default PathFigure;