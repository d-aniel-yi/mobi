import React from 'react';
import { Measurement, Calibration, RenderableMeasurementData, MeasurementType } from '@app-types/measurement';
import { Point } from '@app-types/image';
import MeasurementPointRenderer from '@core/components/measurements/MeasurementPointRenderer';

// Define visual constants
export const UNSELECTED_COLOR = '#E6C656'; // Manila folder yellow
export const SELECTED_COLOR = '#FF0000'; // Red
export const HOVER_GLOW_COLOR = 'rgba(255, 255, 255, 0.3)'; // White glow with transparency
export const HOVER_GLOW_WIDTH = 4; // Width of glow effect

export interface FigureProps {
  measurement: RenderableMeasurementData;
  scale: number;
  isSelected: boolean;
  isPointSelected: (pointIndex: number) => boolean;
  isPointHovered: (pointIndex: number) => boolean;
  isActiveMeasurement?: boolean;
  isCalibrationLine?: boolean;
  calibration: Calibration | null;
  cursorStyle?: string;
  isFigureHovered?: boolean; // Track when any part of the figure is hovered
  
  // Label interaction props
  onLabelDragStart?: (measurementId: string, offsetX: number, offsetY: number) => void;
  onLabelDrag?: (measurementId: string, offsetX: number, offsetY: number) => void;
  onLabelDragEnd?: (measurementId: string, offsetX: number, offsetY: number) => void;
  isLabelBeingDragged?: boolean;
  areLabelsGloballyVisible?: boolean;
  isSelectToolActive?: boolean;
  
  // Distance edge snap props
  distanceEdgeSnapRadius?: number;
}

const ALWAYS_SHOW_POINTS_TYPES: MeasurementType[] = [];

export abstract class BaseFigure {
  protected measurement: Measurement;
  protected scale: number;
  protected isSelected: boolean;
  protected isPointSelected: (pointIndex: number) => boolean;
  protected isPointHovered: (pointIndex: number) => boolean;
  protected isActiveMeasurement: boolean;
  protected isCalibrationLine: boolean;
  protected calibration: Calibration | null;
  protected color: string;
  protected cursorStyle: string;
  protected isFigureHovered: boolean;
  
  // Label-related props
  protected onLabelDragStart?: (measurementId: string, offsetX: number, offsetY: number) => void;
  protected onLabelDrag?: (measurementId: string, offsetX: number, offsetY: number) => void;
  protected onLabelDragEnd?: (measurementId: string, offsetX: number, offsetY: number) => void;
  protected isLabelBeingDragged?: boolean;
  protected areLabelsGloballyVisible?: boolean;
  protected isSelectToolActive?: boolean;
  
  // Distance edge snap props
  protected distanceEdgeSnapRadius?: number;
  
  constructor(props: FigureProps) {
    this.measurement = props.measurement as Measurement;
    this.scale = props.scale;
    this.isSelected = props.isSelected;
    this.isPointSelected = props.isPointSelected;
    this.isPointHovered = props.isPointHovered;
    this.isActiveMeasurement = props.isActiveMeasurement || false;
    this.isCalibrationLine = props.isCalibrationLine || false;
    this.calibration = props.calibration;
    this.cursorStyle = props.cursorStyle || 'default';
    this.isFigureHovered = props.isFigureHovered || false;
    
    // Initialize label-related props
    this.onLabelDragStart = props.onLabelDragStart;
    this.onLabelDrag = props.onLabelDrag;
    this.onLabelDragEnd = props.onLabelDragEnd;
    this.isLabelBeingDragged = props.isLabelBeingDragged;
    this.areLabelsGloballyVisible = props.areLabelsGloballyVisible;
    this.isSelectToolActive = props.isSelectToolActive;
    this.distanceEdgeSnapRadius = props.distanceEdgeSnapRadius;

    // Determine color based on selection/hover/active state
    if (this.isActiveMeasurement) {
      this.color = props.measurement.color || '#FFA500';
    } else if (this.isSelected) {
      this.color = SELECTED_COLOR;
    } else {
      this.color = (props.measurement.label_class_id && props.measurement.color)
        ? props.measurement.color
        : UNSELECTED_COLOR;
    }
  }

  // Common rendering methods
  protected renderPoints(): React.ReactNode {
    // Don't render individual points if control_points exist (indicates edge-optimized path/polygon)
    if (this.measurement.control_points && this.measurement.control_points.length > 0) {
      return null;
    }

    // If the measurement is being actively drawn, always show points.
    if (this.isActiveMeasurement) {
      return this.measurement.points.map((point, index) => (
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

    const measurementType = this.measurement.measurement_type;

    // Check if the type is one that should hide points by default
    if (!ALWAYS_SHOW_POINTS_TYPES.includes(measurementType)) {
      // For these types, only show points if selected or hovered
      if (!this.isSelected && !this.isFigureHovered) {
        // Additional check for individual point selection/hover, though less likely to be true if figure isn't selected/hovered.
        // This covers cases where a point might be programmatically marked as selected/hovered
        // without the parent figure necessarily being so.
        const isAnyPointIndividuallyActive = this.measurement.points.some(
          (_point, index) => this.isPointSelected(index) || this.isPointHovered(index)
        );
        if (!isAnyPointIndividuallyActive) {
          return null; // Hide points by default if not selected or hovered
        }
      }
    }

    // Default behavior: render points if type is in ALWAYS_SHOW_POINTS_TYPES
    // or if the measurement is selected/hovered (for other types)
    return this.measurement.points.map((point, index) => (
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
  protected getStrokeWidth(): number {
    return this.isSelected ? 3 : 2;
  }
  protected getStrokeDashArray(): string {
    // Dash if active drawing OR if it's explicitly a preview shape (e.g., rectangle preview)
    return this.isActiveMeasurement || this.measurement.figure_metadata?.isPreview ? "5,5" : "none";
  }
  protected getCommonLineProps() {
    const baseStrokeWidth = this.isSelected ? 3 : 2;

    // Use a wider stroke when hovering to prevent disappearing lines and provide visual feedback
    const strokeWidth = this.isFigureHovered && !this.isSelected ? baseStrokeWidth + 1 : baseStrokeWidth;
    const baseProps = {
      stroke: this.color,
      strokeWidth: strokeWidth,
      strokeDasharray: this.getStrokeDashArray(),
      strokeLinecap: "round" as const,
      strokeLinejoin: "round" as const,
      className: '',
      style: {
        vectorEffect: 'non-scaling-stroke' as const,
        pointerEvents: 'stroke' as const,
        cursor: this.cursorStyle
      }
    };

    // Temporarily remove the filter to see if it's causing the issue
    // We'll use increased stroke width instead for hover feedback
    return baseProps;
  }
  protected getCommonFillProps() {
    const opacity = this.isSelected ? 0.25 : 0.15; // More opaque when selected

    // Increase opacity slightly when hovered for visual feedback
    const hoverOpacity = this.isFigureHovered && !this.isSelected ? 0.2 : opacity;
    const baseProps = {
      fill: `${this.color}`,
      fillOpacity: hoverOpacity,
      stroke: 'none',
      className: '',
      style: {
        pointerEvents: 'fill' as const,
        // Make the fill area interactive
        cursor: this.cursorStyle
      }
    };

    // Temporarily remove the filter to see if it's causing the issue
    return baseProps;
  }

  // Abstract methods that must be implemented by derived classes
  protected abstract renderSegments(): React.ReactNode;
  protected abstract renderLabel(): React.ReactNode | null;
  protected renderFill(): React.ReactNode | null {
    return null; // Default implementation (no fill)
  }

  // Main render method
  public render(): React.ReactNode {
    return <g>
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
        {this.renderPoints()}
        {this.renderLabel()}
      </g>;
  }

  // Helper method to pass common label props
  protected getLabelRendererProps(anchorPoint: Point) {
    // Ensure this.measurement is treated as RenderableMeasurementData to access hideLabelDuringPlacement
    const renderableMeasurement = this.measurement as RenderableMeasurementData;
    return {
      measurement: this.measurement, // Pass the original measurement object
      scale: this.scale,
      anchorPoint,
      isActiveMeasurement: this.isActiveMeasurement,
      calibration: this.calibration,
      onDragStart: this.onLabelDragStart,
      onDrag: this.onLabelDrag,
      onDragEnd: this.onLabelDragEnd,
      isSelectToolActive: this.isSelectToolActive,
      areLabelsGloballyVisible: this.areLabelsGloballyVisible,
      hideLabelDuringPlacement: renderableMeasurement.hideLabelDuringPlacement // Pass the flag
    };
  }
}