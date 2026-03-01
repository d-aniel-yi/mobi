import React from 'react';
import { BaseFigure, FigureProps } from '@core/components/measurements/figures/BaseFigure';
import DistanceFigure from '@core/components/measurements/figures/DistanceFigure';
import AngleFigure from '@core/components/measurements/figures/AngleFigure';
import PathFigure from '@core/components/measurements/figures/PathFigure';
import PolygonFigure from '@core/components/measurements/figures/PolygonFigure';
import IntervalRegionRenderer from '@core/components/renderers/IntervalRegionRenderer';
import { useToolContext } from '@core/components/layout/Layout';

// Forward declare CalibrationFigure - we'll load it dynamically to avoid circular deps
let CalibrationFigure: any;

// Try to import CalibrationFigure - handle gracefully if not available yet
try {
  CalibrationFigure = require('./CalibrationFigure').default;
} catch (e) {
  console.warn('CalibrationFigure not available, using DistanceFigure as fallback');
  CalibrationFigure = DistanceFigure;
}
export class FigureFactory {
  static createFigure(props: FigureProps): BaseFigure {
    // For calibration tool or when isCalibrationLine is true, use CalibrationFigure
    if (props.measurement.measurement_type === 'calibrate' || props.isCalibrationLine) {
      return new CalibrationFigure(props);
    }
    switch (props.measurement.measurement_type) {
      case 'distance':
        return new DistanceFigure(props);
      case 'angle':
        return new AngleFigure(props);
      case 'path':
      case 'edge_path':
        return new PathFigure(props);
      case 'polygon':
        return new PolygonFigure(props);
      case 'rectangle':
        return new PolygonFigure(props);
      case 'interval_region':
        return new IntervalRegionRenderer(props);
      default:
        if (props.measurement.measurement_type) {
          console.warn(`Unknown measurement type: ${props.measurement.measurement_type}`);
        } else {
          console.warn(`Measurement type is missing for ID: ${props.measurement.id}`);
        }
        // Default to distance figure as fallback
        return new DistanceFigure(props);
    }
  }
}

// React component wrapper that uses the Figure classes
const FigureRenderer: React.FC<FigureProps> = props => {
  const { distanceEdgeSnapRadius } = useToolContext();
  
  const propsWithRadius: FigureProps = {
    ...props,
    distanceEdgeSnapRadius
  };
  
  const figure = FigureFactory.createFigure(propsWithRadius);
  return <>{figure.render()}</>;
};
export default FigureRenderer;