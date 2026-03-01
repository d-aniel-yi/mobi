import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Measurement, Calibration } from '@app-types/measurement';
import { Point } from '@app-types/image';
import styles from '@core/components/measurements/MeasurementLabelRenderer.module.css';
import clsx from 'clsx';
import { recalculateMeasurementValue, PointBasedMeasurementInput } from '@core/utils/measurementUtils';
import { getDisplayLabel } from '@core/utils/labelUtils';

// Type declaration for styles to include the interactive class
interface StylesType {
  measurementLabel: string;
  active: string;
  interactive: string;
}

// Cast the imported styles to the proper type
const typedStyles = styles as StylesType;

// Consistent visual parameters for labels
const BASE_FONT_SIZE = 12;
const OUTLINE_WIDTH = 2;
const TEXT_COLOR = '#FFFFFF';  // White text for better readability on dark background
const CONNECTOR_COLOR = '#000000';  // Black for connector line
const BACKGROUND_COLOR = 'rgba(0, 0, 0, 0.7)';  // Semi-transparent black background
const BACKGROUND_PADDING = 4;  // Padding around text in background box
const BACKGROUND_BORDER_RADIUS = 3;  // Rounded corners for background box
const CONNECTOR_WIDTH = 1;  // Width of connector line
const OFFSET_X = 10;
const OFFSET_Y = 0;
const MIN_VISUAL_SIZE = 1; // Deprecated for scaling; keep for potential future safeguards

interface MeasurementLabelRendererProps {
  measurement: Measurement;
  scale: number;
  anchorPoint: Point;  // The default anchor point relative to the figure
  isActiveMeasurement?: boolean;
  calibration: Calibration | null;
  onDragStart?: (measurementId: string, offsetX: number, offsetY: number) => void;
  onDrag?: (measurementId: string, offsetX: number, offsetY: number) => void;
  onDragEnd?: (measurementId: string, offsetX: number, offsetY: number) => void;
  isSelectToolActive?: boolean;
  areLabelsGloballyVisible?: boolean;  // Global visibility toggle override
  hideLabelDuringPlacement?: boolean; // Added prop
}

const MeasurementLabelRenderer: React.FC<MeasurementLabelRendererProps> = ({
  measurement,
  scale,
  anchorPoint,
  isActiveMeasurement = false,
  calibration,
  onDragStart,
  onDrag,
  onDragEnd,
  isSelectToolActive = false,
  areLabelsGloballyVisible = true,
  hideLabelDuringPlacement = false // Added prop with default
}) => {
  const labelId = measurement.label || measurement.id; // Use label or ID for logging

  // --- START OF HOOKS MOVED TO TOP ---
  const textRef = useRef<SVGTextElement>(null);
  const isDragging = useRef<boolean>(false);
  const startDragPos = useRef<Point>({ x: 0, y: 0 });
  const startLabelOffset = useRef<Point | undefined>(measurement.labelOffset);
  
  const [localLabelOffset, setLocalLabelOffset] = useState<Point | undefined>(measurement.labelOffset);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging.current || !onDrag) return;
    
    const deltaX = (e.clientX - startDragPos.current.x) / scale;
    const deltaY = (e.clientY - startDragPos.current.y) / scale;
    
    const startOffset = startLabelOffset.current || { x: 0, y: 0 };
    const newOffset = {
      x: startOffset.x + deltaX,
      y: startOffset.y + deltaY
    };
    
    console.log(`[MLR ${labelId}] handleMouseMove: LocalOffset (before set):`, localLabelOffset, `Calculated newOffset:`, newOffset);
    setLocalLabelOffset(newOffset);
    
    onDrag(
      measurement.id,
      newOffset.x,
      newOffset.y
    );
  }, [scale, onDrag, labelId, measurement.id]);

  const handleMouseUp = useCallback((e: MouseEvent) => {
    if (!isDragging.current || !onDragEnd) return;
    
    isDragging.current = false;
    
    const deltaX = (e.clientX - startDragPos.current.x) / scale;
    const deltaY = (e.clientY - startDragPos.current.y) / scale;
    
    const startOffset = startLabelOffset.current || { x: 0, y: 0 };
    const finalOffset = {
      x: startOffset.x + deltaX,
      y: startOffset.y + deltaY
    };
    
    console.log(`[MLR ${labelId}] handleMouseUp: LocalOffset (at start of mouseUp):`, localLabelOffset);
    console.log(`[MLR ${labelId}] handleMouseUp: Final offset to dispatch:`, finalOffset);
    
    onDragEnd(
      measurement.id,
      finalOffset.x,
      finalOffset.y
    );
    
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  }, [scale, onDragEnd, labelId, measurement.id, handleMouseMove]);
  
  // Clean up event listeners on unmount
  useEffect(() => {
    const currentMouseMove = handleMouseMove;
    const currentMouseUp = handleMouseUp;

    return () => {
      window.removeEventListener('mousemove', currentMouseMove);
      window.removeEventListener('mouseup', currentMouseUp);
    };
  }, []);
  // --- END OF HOOKS MOVED TO TOP ---

  // If label should be hidden due to active placement, return null immediately
  if (hideLabelDuringPlacement) {
    return null;
  }

  // Check if this label should be visible
  const isLabelVisible = areLabelsGloballyVisible && 
    (measurement.isLabelVisible !== false); // Default to true if undefined

  // If label should be hidden, don't render anything
  // This is now safe as all hooks are called before this point.
  if (!isLabelVisible) {
    return null;
  }

  // Use recalculateMeasurementValue to get current display value and unit
  const { value: liveDisplayValue, unit: liveDisplayUnit } = recalculateMeasurementValue(
    {
      points: measurement.points,
      measurement_type: measurement.measurement_type,
      // We pass the stored value and unit as well, in case recalculateMeasurementValue
      // needs them for specific types like 'angle' or as a fallback,
      // though the modified util prioritizes recalculation from points.
      value: measurement.value, 
      unit: measurement.unit
    },
    calibration
  );

  // Ensure we have a value to display
  if (liveDisplayValue == null || isNaN(liveDisplayValue)) {
    return null;
  }

  // Calculate display label - use class name if available, otherwise use measurement label
  const labelText = getDisplayLabel(measurement);
  // Precision should now be based on the liveDisplayUnit
  const precision = liveDisplayUnit === '°' ? 1 : (liveDisplayUnit === 'px' || liveDisplayUnit === 'px²' ? 0 : 2);
  const valueText = `${liveDisplayValue.toFixed(precision)} ${liveDisplayUnit}`;

  // For rectangle figures, hide the value and only show the label
  const shouldHideValue = measurement.measurement_type === 'rectangle';
  
  // Two-line label: line 1 = label, line 2 = value+unit (unless hidden for rectangles)
  // If label is empty, just show valueText on line 2 (unless it's a rectangle)
  const hasLabel = !!labelText;
  const line1 = hasLabel ? labelText : '';
  const line2 = shouldHideValue ? '' : valueText;

  // For centering, always render two lines, but if no label, line1 is empty
  // Estimate width for each line
  const getTextWidth = (text: string, fontSize: number): number => {
    return text.length * fontSize * 0.6;
  };

  // Calculate visual properties in image coordinate space (will scale with zoom via parent group)
  const fontSize = BASE_FONT_SIZE;
  const outlineWidth = OUTLINE_WIDTH;
  const offsetX = OFFSET_X;
  const offsetY = OFFSET_Y;
  const backgroundPadding = BACKGROUND_PADDING;
  const borderRadius = BACKGROUND_BORDER_RADIUS;
  const connectorWidth = CONNECTOR_WIDTH;

  // Calculate final positions in image coordinate space
  const effectiveOffset = localLabelOffset || { x: 0, y: 0 };
  const textX = anchorPoint.x + offsetX + (effectiveOffset.x || 0);
  const textY = anchorPoint.y + offsetY + (effectiveOffset.y || 0);

  // Estimate width for each line using scaled font size
  const line1Width = getTextWidth(line1, fontSize);
  const line2Width = getTextWidth(line2, fontSize);
  const maxLineWidth = Math.max(line1Width, line2Width);
  // Use normal padding on the left, but only half padding on the right
  const rectWidth = maxLineWidth + backgroundPadding * 1.5;
  // Adjust height based on whether we have one or two lines
  const hasSecondLine = !!line2;
  const rectHeight = hasSecondLine 
    ? (fontSize * 2) + (backgroundPadding * 3) // 2 lines + extra padding
    : fontSize + (backgroundPadding * 3); // 1 line + more padding for single line

  // For left-justified text, set textAnchor to 'start' and align background to the left of textX
  const rectX = textX - backgroundPadding;
  const rectY = textY - rectHeight / 2;

  // For two lines, the first line is above the anchor, the second is below
  // We'll use <tspan> with dy for vertical spacing

  // Determine if connector line should be visible
  const isCustomPositioned = measurement.isLabelCustomPositioned === true;
  
  // Calculate the four corners of the background rectangle (image coordinates)
  const corners = [
    { x: rectX, y: rectY }, // top-left
    { x: rectX + rectWidth, y: rectY }, // top-right
    { x: rectX, y: rectY + rectHeight }, // bottom-left
    { x: rectX + rectWidth, y: rectY + rectHeight } // bottom-right
  ];

  // Find the corner closest to the anchor point
  let minDist = Infinity;
  let closestCorner = corners[0];
  for (const corner of corners) {
    const dx = anchorPoint.x - corner.x;
    const dy = anchorPoint.y - corner.y;
    const dist = dx * dx + dy * dy;
    if (dist < minDist) {
      minDist = dist;
      closestCorner = corner;
    }
  }

  // Calculate the center of the label's background box
  const labelBoxCenterX = rectX + rectWidth / 2;
  const labelBoxCenterY = rectY + rectHeight / 2;

  // Determine the connection point (connectorX2, connectorY2) on the label's background box edge
  let connectorX2 = labelBoxCenterX;
  let connectorY2 = labelBoxCenterY;

  if (isCustomPositioned) {
    connectorX2 = closestCorner.x;
    connectorY2 = closestCorner.y;
  }

  // Combine base class and active class conditionally
  const labelClasses = clsx(typedStyles.measurementLabel, {
    [typedStyles.active]: isActiveMeasurement,
    [typedStyles.interactive]: isSelectToolActive // New class for when label is draggable
  });

  // Style object for CSS variables
  // Keep outline visually thin and constant on screen by inversely scaling with zoom
  const outlineWidthScreenPx = 0.75; // desired on-screen thickness in px
  const dynamicStyles: React.CSSProperties = {
    '--label-outline-width': `${outlineWidthScreenPx / Math.max(0.0001, scale)}px`,
    '--color-text-outline': '#000000',
    cursor: isSelectToolActive ? 'move' : 'default' // Show move cursor when draggable
  } as React.CSSProperties;

  // Event handlers for dragging the label
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isSelectToolActive || !onDragStart) return;
    
    e.stopPropagation(); // Prevent event from bubbling to parent elements
    e.preventDefault();
    
    isDragging.current = true;
    startDragPos.current = { x: e.clientX, y: e.clientY };
    startLabelOffset.current = localLabelOffset || { x: 0, y: 0 }; // Capture current offset at drag start
    
    // Essential logs for handleMouseDown
    const initialPropOffset = measurement.labelOffset || { x: 0, y: 0 };
    console.log(`[MLR ${labelId}] handleMouseDown: PropOffset:`, measurement.labelOffset, `LocalOffset (before drag start):`, localLabelOffset);
    // Assuming startDragAnchorOffset (or similar ref) is set here based on initialPropOffset
    // startDragAnchorOffset.current = initialPropOffset;
    // And localLabelOffset is also set to initialPropOffset
    // setLocalLabelOffset(initialPropOffset); 
    console.log(`[MLR ${labelId}] handleMouseDown: Setting drag start ref and localOffset to:`, initialPropOffset); 
    
    // Call parent component's drag start handler, passing initial screen coordinates of the click
    onDragStart(
      measurement.id,
      e.clientX, // Pass raw screen X
      e.clientY  // Pass raw screen Y
    );

    // Add temporary window event listeners for mouse move and up
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Note: handleMouseMove and handleMouseUp are already defined above with useCallback

  return (
    <g className={`measurement-label-container ${isCustomPositioned ? 'custom-positioned' : ''}`}>
      {/* Background rectangle */}
      <rect
        x={rectX}
        y={rectY}
        width={rectWidth}
        height={rectHeight}
        rx={borderRadius}
        ry={borderRadius}
        fill={BACKGROUND_COLOR}
        pointerEvents={isSelectToolActive ? 'all' : 'none'}
        onMouseDown={handleMouseDown}
        style={{ cursor: isSelectToolActive ? 'move' : 'default' }}
      />
      
      {/* Connector line - only visible when label is custom positioned */}
      {isCustomPositioned && (
        <line
          x1={anchorPoint.x}
          y1={anchorPoint.y}
          x2={closestCorner.x}
          y2={closestCorner.y}
          stroke={CONNECTOR_COLOR}
          strokeWidth={connectorWidth}
          strokeDasharray="2,1"
          pointerEvents="none"
        />
      )}
      
      {/* Label text, two lines, left-justified, first line bold */}
      <text
        ref={textRef}
        x={textX}
        y={hasSecondLine ? textY - fontSize * 0.3 : textY} // Center single line vertically
        fontSize={fontSize}
        fill={TEXT_COLOR}
        textAnchor="start"
        dominantBaseline="middle"
        pointerEvents={isSelectToolActive ? 'all' : 'none'}
        onMouseDown={handleMouseDown}
        className={labelClasses}
        style={dynamicStyles}
      >
        {/* Line 1: label/type (if present), bold */}
        <tspan x={textX} dy={0} fontWeight="bold">{line1}</tspan>
        {/* Line 2: value and units, only if present */}
        {hasSecondLine && (
          <tspan x={textX} dy={hasLabel ? fontSize : 0}>{line2}</tspan>
        )}
      </text>
    </g>
  );
};

export default MeasurementLabelRenderer;