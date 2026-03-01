import React from 'react';
import { BaseFigure } from '@core/components/measurements/figures/BaseFigure';
import MeasurementLabelRenderer from '@core/components/measurements/MeasurementLabelRenderer';
import { Point } from '@app-types/image';
import MeasurementPointRenderer from '@core/components/measurements/MeasurementPointRenderer';

class DistanceFigure extends BaseFigure {
  protected renderSegments(): React.ReactNode {
    const { points } = this.measurement;

    if (points.length < 2) return null;

    const lineProps = this.getCommonLineProps();
    const [p1, p2] = points;

    return <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} {...lineProps} />;
  }

  protected renderPoints(): React.ReactNode {
    const { tool_mode, points } = this.measurement;

    // For the snapped tool, we must render the 'points' array directly to bypass the
    // BaseFigure's logic that hides points when 'control_points' exist.
    if (tool_mode === 'distance_edge_snap') {
      return points.map((point, index) => (
        <MeasurementPointRenderer
          key={`${this.measurement.id}-point-${index}`}
          point={point}
          scale={this.scale}
          color={this.color}
          isSelected={this.isPointSelected(index)}
          isHovered={this.isPointHovered(index)}
        />
      ));
    }

    // For all other distance tools, the default behavior is correct.
    return super.renderPoints();
  }

  protected renderLabel(): React.ReactNode | null {
    const {
      points,
      value,
      id
    } = this.measurement;
    if (points.length < 2 || value == null) return null;

    // Calculate midpoint for label placement
    const midPoint: Point = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2
    };
    
    // Use the helper method to get common label props
    const labelProps = this.getLabelRendererProps(midPoint);
    return <MeasurementLabelRenderer key={`${id}-label`} {...labelProps} />;
  }

  protected renderRangeIndicators(): React.ReactNode | null {
    const { tool_mode, points } = this.measurement;

    // Only show range indicators for distance_edge_snap measurements
    if (tool_mode !== 'distance_edge_snap' || points.length < 2) return null;

    // Only show when the measurement is selected, hovered, or being actively drawn
    if (!this.isSelected && !this.isFigureHovered && !this.isActiveMeasurement) return null;

    const searchRadius = this.distanceEdgeSnapRadius || 20;
    const [p1, p2] = points;
    
    // Calculate the main line direction vector
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    
    if (length === 0) return null;
    
    // Unit vectors: along the line and perpendicular to it
    const ux = dx / length;  // Unit vector along line
    const uy = dy / length;
    const perpUx = -uy;      // Perpendicular unit vector
    const perpUy = ux;
    
    // Corridor width (adaptive based on search radius)
    const corridorWidth = Math.max(2, Math.min(8, searchRadius / 3));
    
    const renderCorridorLines = (point: typeof p1, index: number) => {
      // Points for the perpendicular line at this endpoint
      const lineStart = {
        x: point.x + perpUx * corridorWidth,
        y: point.y + perpUy * corridorWidth
      };
      const lineEnd = {
        x: point.x - perpUx * corridorWidth,
        y: point.y - perpUy * corridorWidth
      };
      
      // Points showing search distance along the line
      const searchStart = {
        x: point.x - ux * searchRadius,
        y: point.y - uy * searchRadius
      };
      const searchEnd = {
        x: point.x + ux * searchRadius,
        y: point.y + uy * searchRadius
      };
      
      return (
        <g key={`corridor-${index}`}>
          {/* Perpendicular line showing corridor width at endpoint */}
          <line
            x1={lineStart.x}
            y1={lineStart.y}
            x2={lineEnd.x}
            y2={lineEnd.y}
            stroke="rgba(0, 120, 255, 1)"
            strokeWidth={2.5 / this.scale}
            opacity={1}
          />
          
          {/* Search range start marker */}
          <line
            x1={searchStart.x + perpUx * corridorWidth}
            y1={searchStart.y + perpUy * corridorWidth}
            x2={searchStart.x - perpUx * corridorWidth}
            y2={searchStart.y - perpUy * corridorWidth}
            stroke="rgba(0, 120, 255, 0.9)"
            strokeWidth={2 / this.scale}
            strokeDasharray={`${4 / this.scale} ${2 / this.scale}`}
            opacity={0.9}
          />
          
          {/* Search range end marker */}
          <line
            x1={searchEnd.x + perpUx * corridorWidth}
            y1={searchEnd.y + perpUy * corridorWidth}
            x2={searchEnd.x - perpUx * corridorWidth}
            y2={searchEnd.y - perpUy * corridorWidth}
            stroke="rgba(0, 120, 255, 0.9)"
            strokeWidth={2 / this.scale}
            strokeDasharray={`${4 / this.scale} ${2 / this.scale}`}
            opacity={0.9}
          />
        </g>
      );
    };
    
    return (
      <>
        {/* Render corridor indicators for each endpoint */}
        {points.map((point, index) => renderCorridorLines(point, index))}
      </>
    );
  }

  public render(): React.ReactNode {
    return (
      <g>
        <defs>
          {/* Create a glow filter that works better for thin lines */}
          <filter id="hoverGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feColorMatrix type="matrix" values="0 0 0 0 1   0 0 0 0 1   0 0 0 0 1   0 0 0 0.5 0" result="white" />
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>
        {this.renderFill()}
        {this.renderSegments()}
        {this.renderRangeIndicators()}
        {this.renderPoints()}
        {this.renderLabel()}
      </g>
    );
  }
}
export default DistanceFigure;
