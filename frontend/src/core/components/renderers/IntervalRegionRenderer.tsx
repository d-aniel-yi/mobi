import React from 'react';
import { Measurement } from '@app-types/measurement';
import { Point } from '@app-types/image';
import { BaseFigure, FigureProps } from '@core/components/measurements/figures/BaseFigure';
import MeasurementLabelRenderer from '@core/components/measurements/MeasurementLabelRenderer'; // Import the shared label renderer
// import { simplifyPointsLOD } from '@core/utils/geometry'; // Assuming an LOD util exists or will be created

// No separate props interface needed if FigureProps is sufficient
// interface IntervalRegionRendererProps extends FigureProps {}

class IntervalRegionRenderer extends BaseFigure {
  constructor(props: FigureProps) {
    super(props);
  }

  // Provide empty implementations for abstract methods from BaseFigure
  // if they are not directly used by this renderer's main render() output.
  renderSegments(): React.ReactNode {
    return null; // IntervalRegion is a single polygon, not distinct segments
  }

  renderLabel(): React.ReactNode {
    // The main label (average distance) is rendered within the main render() method.
    // This can be null if BaseFigure doesn't expect a separate label from this method for all types.
    return null;
  }

  // Override renderPoints to prevent interactive vertices for IntervalRegion
  protected renderPoints(): React.ReactNode {
    return null;
  }

  render(): React.ReactNode {
    const measurement = this.measurement;
    const scale = this.scale;
    const isSelected = this.isSelected; // Still useful if we want other selection effects
    const color = this.color; 
    const calibration = this.calibration; // Get calibration from props

    if (!measurement.points || measurement.points.length < 3) {
      return null;
    }

    const displayPoints = measurement.points as Point[];
    const svgPoints = displayPoints.map(p => `${p.x},${p.y}`).join(' ');
    
    const defaultBlue = '#007bff';
    const baseFillColor = `${defaultBlue}33`; // Lighter base fill (e.g., 20% opacity)
    const stripeColor = `${defaultBlue}`; // Fully opaque stripes
    const patternId = `stripes-${measurement.id}`;

    // Calculate bounding box of the region
    const xs = displayPoints.map(p => p.x);
    const ys = displayPoints.map(p => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const bboxWidth = maxX - minX;
    const bboxHeight = maxY - minY;

    const MIN_STRIPE_SIZE = 2; // Minimum stripe width/height in pixels
    let numStripes = 100;
    let patternWidth = 10, patternHeight = 10;
    let lineProps = { x1: 0, y1: 0, x2: 0, y2: 0 };
    const direction = measurement.figure_metadata?.interval_parameters?.direction;
    if (direction === 'vertical') {
      numStripes = Math.min(100, Math.floor(bboxWidth / MIN_STRIPE_SIZE));
      numStripes = Math.max(1, numStripes); // At least 1 stripe
      patternWidth = bboxWidth / numStripes;
      patternHeight = bboxHeight;
      lineProps = { x1: patternWidth / 2, y1: 0, x2: patternWidth / 2, y2: patternHeight };
    } else { // horizontal or fallback
      numStripes = Math.min(100, Math.floor(bboxHeight / MIN_STRIPE_SIZE));
      numStripes = Math.max(1, numStripes);
      patternWidth = bboxWidth;
      patternHeight = bboxHeight / numStripes;
      lineProps = { x1: 0, y1: patternHeight / 2, x2: patternWidth, y2: patternHeight / 2 };
    }

    // Stroke is effectively removed for IntervalRegion
    const strokeColor = 'none';
    const strokeWidth = 0;

    // Determine anchor point for the label
    const anchorPoint = displayPoints.length > 0 ? displayPoints[0] : { x: 0, y: 0 };

    return (
      <g style={{ pointerEvents: 'none' }}>
        <defs>
          <pattern id={patternId} patternUnits="userSpaceOnUse" width={patternWidth} height={patternHeight}>
            <rect width={patternWidth} height={patternHeight} fill={baseFillColor} />
            <line {...lineProps} stroke={stripeColor} strokeWidth={2} />
          </pattern>
        </defs>
        <polygon
          points={svgPoints}
          fill={`url(#${patternId})`}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
        {displayPoints.length > 0 && (
          <MeasurementLabelRenderer
            key={`${measurement.id}-label`}
            {...this.getLabelRendererProps(anchorPoint)}
          />
        )}
      </g>
    );
  }
}

export default IntervalRegionRenderer;