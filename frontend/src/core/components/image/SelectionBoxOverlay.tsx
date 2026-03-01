import React from 'react';
import { BoxSelection } from '@app-types/measurement';

interface SelectionBoxOverlayProps {
  /** The active box selection state, or null/undefined if not active */
  selection: BoxSelection | null | undefined;
  /** Current canvas scale for calculating stroke width */
  scale: number;
}

const SelectionBoxOverlay: React.FC<SelectionBoxOverlayProps> = ({
  selection,
  scale
}) => {
  // Only render if we have a valid box selection with start and end points
  if (!selection || selection.type !== 'box' || !selection.start || !selection.end) {
    return null;
  }

  const { start, end } = selection;

  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.abs(start.x - end.x);
  const height = Math.abs(start.y - end.y);

  // Avoid rendering a degenerate box (e.g., single click)
  // This could also be handled in the mouseUp logic, but belt-and-suspenders
  if (width < 1 && height < 1) {
      return null;
  }

  const strokeW = 1 / scale;
  const strokeDash = `${4 / scale} ${2 / scale}`;

  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      fill="rgba(0, 150, 255, 0.2)"
      stroke="rgba(0, 150, 255, 0.8)"
      strokeWidth={strokeW}
      strokeDasharray={strokeDash}
      pointerEvents="none" // Ensure the box doesn't block underlying interactions
    />
  );
};

export default React.memo(SelectionBoxOverlay); // Memoize for performance 