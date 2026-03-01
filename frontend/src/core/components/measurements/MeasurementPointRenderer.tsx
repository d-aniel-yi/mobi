import { Point } from '@app-types/image';
import React from 'react';
import { useAppSelector } from '@core/hooks/redux';
import { selectInteractionConfig } from '@core/store/slices/settingsSlice';
import styles from '@core/components/measurements/MeasurementPointRenderer.module.css';

interface MeasurementPointRendererProps {
  point: Point;
  scale: number;
  color: string; // Base color from the measurement
  isSelected: boolean;
  isHovered: boolean;
}

const MeasurementPointRenderer: React.FC<MeasurementPointRendererProps> = ({
  point,
  scale,
  color,
  isSelected,
  isHovered
}) => {
  const config = useAppSelector(selectInteractionConfig);

  // Calculate scaled radii and stroke widths to maintain constant screen size
  // Scale down by zoom factor to counteract canvas scaling
  const scaledBaseRadius = Math.max(config.MIN_VISUAL_SIZE, config.BASE_RADIUS) / scale;
  const scaledHoverGlowRadius = Math.max(config.MIN_VISUAL_SIZE * config.HOVER_GLOW_RADIUS_FACTOR, config.BASE_RADIUS * config.HOVER_GLOW_RADIUS_FACTOR) / scale;
  const scaledSelectOutlineRadius = Math.max(config.MIN_VISUAL_SIZE * config.SELECT_OUTLINE_RADIUS_FACTOR, config.BASE_RADIUS * config.SELECT_OUTLINE_RADIUS_FACTOR) / scale;
  const baseStrokeWidth = Math.max(config.MIN_VISUAL_SIZE * 0.5, 2) / scale;
  const selectedStrokeWidth = baseStrokeWidth; // Selection outline uses same width
  const defaultStrokeWidth = baseStrokeWidth * 0.5; // Non-selected main point is thinner

  // Determine stroke color and width for the main circle
  const mainPointStrokeColor = isSelected ? config.SELECT_STROKE_COLOR : config.DEFAULT_STROKE_COLOR;
  const mainPointStrokeWidth = isSelected ? selectedStrokeWidth : defaultStrokeWidth;

  // Define CSS variables
  const dynamicStyles: React.CSSProperties = {
    '--point-fill-color': color,
    '--point-stroke-color': mainPointStrokeColor,
    '--point-stroke-width': `${mainPointStrokeWidth}px`,
    '--point-radius': `${scaledBaseRadius}px`,
    '--point-hover-glow-color': config.HOVER_GLOW_COLOR,
    '--point-hover-glow-radius': `${scaledHoverGlowRadius}px`,
    '--point-hover-stroke-color': config.HOVER_STROKE_COLOR,
    // Hover outline uses --point-radius and --point-stroke-width
    '--point-select-stroke-color': config.SELECT_STROKE_COLOR,
    '--point-select-stroke-width': `${selectedStrokeWidth}px`,
    '--point-select-radius': `${scaledSelectOutlineRadius}px`,
  };

  return <g className={styles.pointGroup} style={dynamicStyles}>
      {/* Conditionally render hover effects */}
      {isHovered && !isSelected && <>
          <circle cx={point.x} cy={point.y} className={styles.hoverGlow} />
          <circle cx={point.x} cy={point.y} className={styles.hoverOutline} />
        </>}

      {/* Main interactive point circle */}
      <circle cx={point.x} cy={point.y} className={styles.pointCircle} />

      {/* Conditionally render selection outline */}
      {isSelected && <circle cx={point.x} cy={point.y} className={styles.selectionOutline} />}
    </g>;
};

export default MeasurementPointRenderer;