import { useCallback, RefObject } from 'react';
import { useAppDispatch, useAppSelector } from './redux'; // For dispatch type
import { useMeasurementClipboard } from './useMeasurementClipboard';
import {
  deleteMeasurements,
  cancelActiveMeasurement,
  selectIsMeasurementActive,
} from '@core/store/slices/currentImageSlice';
import { Measurement } from '@app-types/measurement';
import { Point } from '@app-types/image';

// Dependencies from parent component/context
interface SelectionContextHook {
  selectedMeasurementIds: string[];
  clearMeasurementSelection: () => void;
}

interface UseCanvasKeyboardShortcutsProps {
  selectionContext: SelectionContextHook;
  measurements: Measurement[];
  currentImageId: string | null | undefined;
  lastMouseSvgPos: Point | null;
  containerRef: RefObject<HTMLDivElement | null>; // Needed for focus check
}

/**
 * Hook to manage keyboard shortcuts (Copy, Paste, Delete) for the canvas.
 */
export const useCanvasKeyboardShortcuts = ({
  selectionContext,
  measurements,
  currentImageId,
  lastMouseSvgPos,
  containerRef,
}: UseCanvasKeyboardShortcutsProps) => {
  const dispatch = useAppDispatch();
  const isMeasurementActive = useAppSelector(selectIsMeasurementActive);

  // Get copy/paste handlers
  const { handleCopy, handlePaste } = useMeasurementClipboard({
    measurements,
    selectedMeasurementIds: selectionContext.selectedMeasurementIds,
    currentImageId: currentImageId ?? null,
    lastMouseSvgPos,
  });

  // Define delete handler
  const handleDelete = useCallback(() => {
    if (selectionContext.selectedMeasurementIds.length > 0) {
      dispatch(deleteMeasurements(selectionContext.selectedMeasurementIds));
      selectionContext.clearMeasurementSelection();
    }
  }, [dispatch, selectionContext.selectedMeasurementIds, selectionContext.clearMeasurementSelection]);

  // Define the master keydown handler
  const handleKeyDown = useCallback((e: React.KeyboardEvent<Element>) => {
    // Use Element instead of HTMLDivElement for broader compatibility if attached elsewhere
    const isCtrlOrMeta = e.ctrlKey || e.metaKey;

    // --- Copy Logic (Ctrl+C / Meta+C) ---
    if (isCtrlOrMeta && e.key === 'c') {
      if (selectionContext.selectedMeasurementIds.length > 0) {
        e.preventDefault();
        handleCopy();
      }
    }
    // --- Paste Logic (Ctrl+V / Meta+V) ---
    else if (isCtrlOrMeta && e.key === 'v') {
      e.preventDefault();
      handlePaste();
    }
    // --- Delete Logic (Delete / Backspace) ---
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selectionContext.selectedMeasurementIds.length > 0) {
      // Check if focus is within the canvas container to prevent accidental deletes
      if (containerRef.current && containerRef.current.contains(document.activeElement)) {
        e.preventDefault();
        handleDelete();
      }
    }
    // --- Cancel Active Measurement (Escape) ---
    else if (e.key === 'Escape') {
      if (isMeasurementActive) {
        e.preventDefault();
        dispatch(cancelActiveMeasurement());
      }
    }
  }, [
    selectionContext.selectedMeasurementIds,
    handleCopy,
    handlePaste,
    handleDelete,
    containerRef, // Include ref in dependencies
    isMeasurementActive, // Add isMeasurementActive to dependencies
    dispatch, // Add dispatch to dependencies
  ]);

  // Return the single handler to attach
  return {
    handleKeyDown,
    // Could also return handleCopy, handlePaste, handleDelete if needed individually elsewhere
  };
}; 