import React from 'react';
import { BaseFigure } from '@core/components/measurements/figures/BaseFigure';
import MeasurementLabelRenderer from '@core/components/measurements/MeasurementLabelRenderer';
import { Point } from '@app-types/image';
import MeasurementPointRenderer from '@core/components/measurements/MeasurementPointRenderer';
import { calculateDistance } from '@core/utils/geometry';
class DiameterFigure extends BaseFigure {
  // Helper method to get the radius for drawing (always in pixels)
  private getRadius(): number | undefined {
    const {
      points,
      value
    } = this.measurement;
    const isDrawingPhase = this.isActiveMeasurement && (!points || points.length < 2);

    // 1. Prioritize points if available (most reliable for pixel geometry)
    if (points && points.length >= 2) {
      // Distance between points[0] (center) and points[1] (edge/temp) IS the pixel radius
      return calculateDistance(points[0], points[1]);
    }

    // 2. Use value / 2 as a fallback IF points are missing BUT value exists
    // (This assumes 'value' might be pixel diameter in some edge cases, though 
    // for saved measurements it's typically calibrated)
    if (value !== undefined && !isNaN(value) && value > 0) {
      // Warning: Using value/2 might be inaccurate if 'value' is calibrated
      if (!isDrawingPhase) {
        console.warn("DiameterFigure.getRadius(): Using value/2 as fallback. Ensure 'value' represents pixel diameter if points are missing.");
      }
      return value / 2;
    }

    // 3. Final Fallback
    if (!isDrawingPhase) {
      console.warn('DiameterFigure.getRadius(): Could not determine radius from points or value!');
    }
    return 50; // Default fallback pixel radius
  }
  protected renderSegments(): React.ReactNode {
    const {
      points
    } = this.measurement;
    const radius = this.getRadius();

    // Diameter-specific data: center point (points[0]) and radius
    if (!points || points.length < 1) {
      // Only log warnings for non-active measurements
      if (!this.isActiveMeasurement) {
        console.warn("DiameterFigure: Missing center point", this.measurement);
      }
      return null;
    }
    if (radius === undefined || isNaN(radius) || radius <= 0) {
      // Only log warnings for non-active measurements
      if (!this.isActiveMeasurement) {
        console.warn("DiameterFigure: Invalid radius", this.measurement);
      }

      // Render a small circle as fallback to avoid empty measurements
      const centerPoint = points[0];
      const lineProps = this.getCommonLineProps();
      return <circle cx={centerPoint.x} cy={centerPoint.y} r={50} // Default fallback radius
      fill="none" {...lineProps} strokeDasharray="5,5" // Dashed line to indicate it's a fallback
      />;
    }
    const centerPoint = points[0];
    const lineProps = this.getCommonLineProps();

    // Render the circle outline
    return <circle cx={centerPoint.x} cy={centerPoint.y} r={radius} fill="none" {...lineProps} />;
  }
  protected renderFill(): React.ReactNode | null {
    // If this is active measurement, no fill
    if (this.isActiveMeasurement) return null;
    const {
      points,
      color
    } = this.measurement;
    const radius = this.getRadius();
    if (!points || points.length < 1 || radius === undefined) return null;
    const centerPoint = points[0];
    const fillColor = `${color}20`; // Very light fill

    return <circle cx={centerPoint.x} cy={centerPoint.y} r={radius} fill={fillColor} stroke="none" style={{
      pointerEvents: 'fill'
    }} />;
  }
  protected renderPoints(): React.ReactNode {
    // Only show center point for diameter
    const {
      points
    } = this.measurement;
    if (!points || points.length < 1) return null;
    const centerPoint = points[0];
    return <MeasurementPointRenderer key={`${this.measurement.id}-center`} point={centerPoint} scale={this.scale} color={this.color} isSelected={this.isPointSelected(0)} isHovered={this.isPointHovered(0)} />;
  }
  protected renderLabel(): React.ReactNode | null {
    const {
      points,
      value,
      id
    } = this.measurement;
    const radius = this.getRadius();

    // Missing points
    if (!points || points.length < 1) {
      return null;
    }

    // Handle missing or invalid value/radius
    if (value === undefined || value === null || isNaN(value)) {
      // Only log warnings for non-active measurements
      if (!this.isActiveMeasurement) {
        console.warn("DiameterFigure: No valid value for label");
      }

      // Create a placeholder label
      const labelValue = radius !== undefined ? radius * 2 : 0;
      const centerPoint = points[0];
      const labelAnchor: Point = {
        x: centerPoint.x + 50,
        // Use default offset
        y: centerPoint.y
      };

      // Create a copy of measurement with fixed value
      const fixedMeasurement = {
        ...this.measurement,
        value: labelValue,
        unit: 'px'
      };
      return <MeasurementLabelRenderer key={`${id}-label`} measurement={fixedMeasurement} scale={this.scale} anchorPoint={labelAnchor} isActiveMeasurement={this.isActiveMeasurement} calibration={this.calibration} />;
    }
    const centerPoint = points[0];

    // Place label slightly to the right of center
    const effectiveRadius = radius || 50; // Use default if radius is undefined
    const labelAnchor: Point = {
      x: centerPoint.x + effectiveRadius * 0.5,
      y: centerPoint.y
    };
    return <MeasurementLabelRenderer key={`${id}-label`} measurement={this.measurement} scale={this.scale} anchorPoint={labelAnchor} isActiveMeasurement={this.isActiveMeasurement} calibration={this.calibration} />;
  }
}
export default DiameterFigure;