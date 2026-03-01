import React from 'react';
import { BaseFigure } from '@core/components/measurements/figures/BaseFigure';
import { Point } from '@app-types/image';

// Scale bar styling constants
const SCALE_BAR_HEIGHT = 20; // Height of the vertical bars
// const SCALE_BAR_COLOR = '#000000'; // A distinct color for scale bars - Replaced
const CALIBRATION_LINE_COLOR = '#DEB887'; // Using BurlyWood as a placeholder for Manila

class CalibrationFigure extends BaseFigure {
  protected renderSegments(): React.ReactNode {
    const {
      points
    } = this.measurement;

    // Distance measurement requires exactly 2 points
    if (points.length < 2) return null;
    const [p1, p2] = points;
    const lineProps = {
      ...this.getCommonLineProps(),
      // stroke is now handled by getCommonLineProps, ensure no dash array
      strokeDasharray: 'none', 
    };

    // Calculate perpendicular direction for vertical bars
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const length = Math.sqrt(dx * dx + dy * dy);

    // If length is 0, we can't calculate perpendicular
    if (length === 0) return null;

    // Normalize to get unit vector
    const ux = dx / length;
    const uy = dy / length;

    // Perpendicular unit vector (rotate 90 degrees)
    const px = -uy;
    const py = ux;

    // Calculate scaled bar height based on current scale
    const barHeight = SCALE_BAR_HEIGHT / this.scale;
    return <>
        {/* Horizontal line for scale bar */}
        <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} {...lineProps} />
        
        {/* Vertical bar at start point */}
        <line x1={p1.x - px * barHeight / 2} y1={p1.y - py * barHeight / 2} x2={p1.x + px * barHeight / 2} y2={p1.y + py * barHeight / 2} {...lineProps} />
        
        {/* Vertical bar at end point */}
        <line x1={p2.x - px * barHeight / 2} y1={p2.y - py * barHeight / 2} x2={p2.x + px * barHeight / 2} y2={p2.y + py * barHeight / 2} {...lineProps} />
      </>;
  }
  protected renderLabel(): React.ReactNode | null {
    const {
      points,
      id
    } = this.measurement;
    if (points.length < 2) return null;

    // Calculate distance in pixels between the two points
    const pixelLength = Math.sqrt(Math.pow(points[1].x - points[0].x, 2) + Math.pow(points[1].y - points[0].y, 2));

    // Calculate midpoint for label placement
    const midPoint: Point = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2
    };

    // For calibration, always show pixel length
    const scaledFontSize = Math.max(8, 14 / this.scale);
    const opacity = this.isActiveMeasurement ? 0.7 : 1.0;
    return <text x={midPoint.x + 10 / this.scale} y={midPoint.y} fontSize={scaledFontSize} fill="#000000" textAnchor="start" dominantBaseline="middle" style={{
      paintOrder: 'stroke',
      stroke: '#FFFFFF',
      strokeWidth: 2 / this.scale,
      strokeLinecap: 'butt',
      strokeLinejoin: 'miter',
      pointerEvents: 'none',
      opacity: opacity
    }}>
        {`${pixelLength.toFixed(2)} px`}
      </text>;
  }

  // Override to use scale bar specific color
  protected getCommonLineProps() {
    const baseProps = super.getCommonLineProps();
    return {
      ...baseProps,
      stroke: CALIBRATION_LINE_COLOR, // Use the new color
      strokeDasharray: 'none', // Ensure solid line
      strokeWidth: 2.5 // Slightly thicker for better visibility
    };
  }

  // Override renderPoints to hide points for calibration lines
  protected renderPoints(): React.ReactNode {
    // Return empty fragment to hide points
    return <></>;
  }
}
export default CalibrationFigure;