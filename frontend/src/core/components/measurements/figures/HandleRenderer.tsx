import React from 'react';
import { Point } from '@app-types/image';

interface HandleRendererProps {
  point: Point;
  scale: number;
  size?: number; // Desired size of the handle in screen pixels
  strokeColor?: string;
  strokeWidth?: number; // Stroke width in screen pixels
}

const HandleRenderer: React.FC<HandleRendererProps> = ({
  point,
  scale,
  size = 8, // Default screen size of 8px
  strokeColor = '#FFFFFF', // Default white
  strokeWidth = 1.5, // Default screen stroke width
}) => {
  // Keep handles at constant screen size regardless of zoom level
  // Use transform to counter the canvas scaling
  const halfSize = size / 2;

  return (
    <g transform={`translate(${point.x}, ${point.y}) scale(${1/scale})`}>
      <rect
        x={-halfSize}
        y={-halfSize}
        width={size}
        height={size}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        style={{
          pointerEvents: 'visiblePainted', // Make it interactive later
        }}
      />
    </g>
  );
};

export default HandleRenderer; 