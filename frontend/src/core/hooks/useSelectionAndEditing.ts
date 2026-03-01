import { useReducer, useCallback, useRef, useEffect } from 'react';
import { Point, DragDelta } from '@app-types/image';
import { Measurement, MeasurementUpdate, SelectedPointInfo, Calibration, Selection, NoSelection} from '@app-types/measurement';
import { recalculateMeasurementValue, PointBasedMeasurementInput } from '@core/utils/measurementUtils';
import { updateMultipleMeasurements, recalculateIntervalRegionMeasurement } from '@core/store/slices/currentImageSlice';
import { AppDispatch } from '@core/store';

// Type definition for optimistic positions during multi-drag (Copied from useMeasurementTools)
export type MeasurementOptimisticPositions = Map<string, Point[]>;

// --- Copied from useMeasurementTools.ts ---
// Define action types for the reducer
type MeasurementAction = {
  type: 'RESET_STATE';
} | {
  type: 'SET_SELECTED_POINT_INFO';
  payload: SelectedPointInfo | null;
} | {
  type: 'SET_DRAGGING_POINT';
  payload: boolean;
} | {
  type: 'SET_EDITED_MEASUREMENT';
  payload: Measurement | null;
} | {
  type: 'SET_OPTIMISTIC_POSITIONS';
  payload: Map<string, Point[]> | null;
} | {
  type: 'UPDATE_MULTI_DRAG_DELTA'; // This might be removable if delta is calculated differently
  payload: DragDelta | null;
} | {
  type: 'START_BOX_SELECTION';
  payload: Point;
} | {
  type: 'UPDATE_BOX_SELECTION';
  payload: Point;
} | {
  type: 'END_BOX_SELECTION';
} | {
  type: 'SET_ACTIVE_SELECTION';
  payload: Selection;
};

// Define the state interface
interface MeasurementState {
  selectedPointInfo: SelectedPointInfo | null;
  isDraggingPoint: boolean;
  editedMeasurement: Measurement | null;
  optimisticPositions: Map<string, Point[]> | null;
  multiDragDelta: DragDelta | null; // Keep for now, might remove later
  isSelectingBox: boolean;
  selectionBoxStart: Point | null;
  selectionBoxEnd: Point | null;
  activeSelection: Selection;
}

// Initial state
const initialState: MeasurementState = {
  selectedPointInfo: null,
  isDraggingPoint: false,
  editedMeasurement: null,
  optimisticPositions: null,
  multiDragDelta: null,
  isSelectingBox: false,
  selectionBoxStart: null,
  selectionBoxEnd: null,
  activeSelection: { type: 'none' } as NoSelection
};

// Reducer function
function measurementReducer(state: MeasurementState, action: MeasurementAction): MeasurementState {
  switch (action.type) {
    case 'RESET_STATE':
      return { ...initialState };
    case 'SET_SELECTED_POINT_INFO':
      return {
        ...state,
        selectedPointInfo: action.payload,
        isDraggingPoint: false,
        editedMeasurement: null,
        optimisticPositions: null,
        isSelectingBox: false,
        selectionBoxStart: null,
        selectionBoxEnd: null
      };
    case 'SET_DRAGGING_POINT':
      return { ...state, isDraggingPoint: action.payload };
    case 'SET_EDITED_MEASUREMENT':
      return {
        ...state,
        editedMeasurement: action.payload,
        optimisticPositions: null,
        isSelectingBox: false,
        selectionBoxStart: null,
        selectionBoxEnd: null
      };
    case 'SET_OPTIMISTIC_POSITIONS':
      return { ...state, optimisticPositions: action.payload };
    case 'UPDATE_MULTI_DRAG_DELTA':
      return { ...state, multiDragDelta: action.payload };
    case 'START_BOX_SELECTION':
      return {
        ...state,
        isSelectingBox: true,
        selectionBoxStart: action.payload,
        selectionBoxEnd: action.payload,
        selectedPointInfo: null,
        isDraggingPoint: false,
        editedMeasurement: null
      };
    case 'UPDATE_BOX_SELECTION':
      return { ...state, selectionBoxEnd: action.payload };
    case 'END_BOX_SELECTION':
      return {
        ...state,
        isSelectingBox: false,
        selectionBoxStart: null,
        selectionBoxEnd: null
      };
    case 'SET_ACTIVE_SELECTION':
      const newSelection = action.payload;
      let optimisticPositionsUpdate = state.optimisticPositions;
      let otherStateUpdates = {};

      // Cleanup based on previous state
      if (state.activeSelection.type === 'multi-drag' && newSelection.type !== 'multi-drag') {
        optimisticPositionsUpdate = null;
        otherStateUpdates = { ...otherStateUpdates, multiDragDelta: null };
      } else if (state.activeSelection.type === 'box' && newSelection.type !== 'box') {
        otherStateUpdates = { ...otherStateUpdates, isSelectingBox: false, selectionBoxStart: null, selectionBoxEnd: null };
      }

      // Setup based on new state
      if (newSelection.type === 'multi-drag') {
        optimisticPositionsUpdate = newSelection.initialPositions;
        otherStateUpdates = {
          ...otherStateUpdates, isDraggingPoint: false, selectedPointInfo: null, editedMeasurement: null,
          multiDragDelta: { dx: 0, dy: 0 }, // Initialize delta
          isSelectingBox: false, selectionBoxStart: null, selectionBoxEnd: null // Clear box state
        };
      } else if (newSelection.type === 'box') {
        otherStateUpdates = {
          ...otherStateUpdates, selectedPointInfo: null, isDraggingPoint: false, editedMeasurement: null,
          isSelectingBox: true, selectionBoxStart: newSelection.start, selectionBoxEnd: newSelection.end
        };
        // Keep existing optimistic positions during box selection (for now)
        optimisticPositionsUpdate = state.optimisticPositions; 
      } else if (newSelection.type === 'point' || newSelection.type === 'figure') {
        otherStateUpdates = {
          ...otherStateUpdates, optimisticPositions: null, // Clear multi-drag state
          isSelectingBox: false, selectionBoxStart: null, selectionBoxEnd: null, // Clear box state
          editedMeasurement: newSelection.initialMeasurement, // Set edited measurement
          selectedPointInfo: { // Set selected point info
            measurementId: newSelection.measurementId,
            pointIndex: newSelection.type === 'point' ? newSelection.pointIndex : undefined,
            offsetX: newSelection.offsetX,
            offsetY: newSelection.offsetY,
            isFigureSelection: true,
            segmentIndex: newSelection.type === 'figure' ? newSelection.segmentIndex : undefined,
            isPolygonInterior: newSelection.type === 'figure' ? newSelection.isPolygonInterior : undefined
          }
        };
      } else if (newSelection.type === 'none') {
        otherStateUpdates = {
          ...otherStateUpdates, selectedPointInfo: null, isDraggingPoint: false, editedMeasurement: null, optimisticPositions: null,
          isSelectingBox: false, selectionBoxStart: null, selectionBoxEnd: null // Ensure all interaction state is clear
        };
      }
      return {
        ...state,
        activeSelection: newSelection,
        optimisticPositions: optimisticPositionsUpdate,
        ...otherStateUpdates
      };
    default:
      return state;
  }
}

// Helper function to compare point arrays (Copied from useMeasurementTools)
const pointsAreEqual = (
  pointsA: Point[] | undefined | null,
  pointsB: Point[] | undefined | null
): boolean => {
  if (!pointsA && !pointsB) return true;
  if (!pointsA || !pointsB) return false;
  if (pointsA.length !== pointsB.length) return false;
  for (let i = 0; i < pointsA.length; i++) {
    if (pointsA[i].x !== pointsB[i].x || pointsA[i].y !== pointsB[i].y) {
      return false;
    }
  }
  return true;
};

// --- END Copied from useMeasurementTools.ts ---


// Define Props for the hook
interface UseSelectionAndEditingOptions {
  measurements: Measurement[]; // Needed for finishMultiDrag
  currentImageId: string | null; // Needed for finishMultiDrag
  calibration: Calibration | null; // Needed for finishMultiDrag
  dispatch: AppDispatch; // Needed for finishMultiDrag (updateMultipleMeasurements)
}

export function useSelectionAndEditing({
  measurements,
  currentImageId,
  calibration,
  dispatch,
}: UseSelectionAndEditingOptions) {

  const [state, dispatchReducer] = useReducer(measurementReducer, initialState);

  // Use a ref to receive setHoveredPointInfo later, breaking the circular dependency
  const setHoveredPointInfoRef = useRef<((info: SelectedPointInfo | null) => void)>(() => {});

  // --- Move stable action dispatchers --- (Copied from useMeasurementTools)
  const setSelectedPointInfo = useCallback((info: SelectedPointInfo | null) => {
    dispatchReducer({ type: 'SET_SELECTED_POINT_INFO', payload: info });
  }, [dispatchReducer]); // dispatchReducer is stable

  const setIsDraggingPoint = useCallback((isDragging: boolean) => {
    dispatchReducer({ type: 'SET_DRAGGING_POINT', payload: isDragging });
  }, [dispatchReducer]);

  const setEditedMeasurement = useCallback((measurement: Measurement | null) => {
    dispatchReducer({ type: 'SET_EDITED_MEASUREMENT', payload: measurement });
  }, [dispatchReducer]);

  const setOptimisticPositions = useCallback((positions: Map<string, Point[]> | null) => {
    dispatchReducer({ type: 'SET_OPTIMISTIC_POSITIONS', payload: positions });
  }, [dispatchReducer]);

  const startBoxSelection = useCallback((startPoint: Point) => {
    dispatchReducer({ type: 'START_BOX_SELECTION', payload: startPoint });
  }, [dispatchReducer]);

  const updateBoxSelection = useCallback((currentPoint: Point) => {
    dispatchReducer({ type: 'UPDATE_BOX_SELECTION', payload: currentPoint });
  }, [dispatchReducer]);

  const endBoxSelection = useCallback(() => {
    dispatchReducer({ type: 'END_BOX_SELECTION' });
  }, [dispatchReducer]);

  const setActiveSelection = useCallback((selection: Selection) => {
    dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: selection });
  }, [dispatchReducer]);

  // --- Move finishEditingMeasurement --- (Copied from useMeasurementTools)
  const finishEditingMeasurement = useCallback(() => {
    // Reset dragging state
    dispatchReducer({ type: 'SET_DRAGGING_POINT', payload: false });
    // Reset selection/editing state via the activeSelection reducer logic
    dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: { type: 'none' } });
    // hoveredPointInfo should be cleared by the caller (e.g., pointInteraction hook) or via onMouseUp/Leave logic
  }, [dispatchReducer]);

  // --- Move resetSelectionAndEditingState --- (Copied from useMeasurementTools)
  const resetSelectionAndEditingState = useCallback(() => {
    dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: { type: 'none' } });
    // Consider dispatching other actions if needed (e.g., clear optimisticPositions)
    // dispatchReducer({ type: 'RESET_STATE' }); // Or a full reset if appropriate
  }, [dispatchReducer]);

  // --- Move Multi-Drag Logic --- (Copied and adapted from useMeasurementTools)
    // Ref to hold dependencies for callbacks
  const depsRef = useRef({ measurements, currentImageId, calibration, dispatch });
  useEffect(() => {
    depsRef.current = { measurements, currentImageId, calibration, dispatch };
  }, [measurements, currentImageId, calibration, dispatch]);

  // Update positions during multi-drag (called on mouse move)
  const updateMultiDragPositions = useCallback((currentMousePos: Point) => {
    if (state.activeSelection.type !== 'multi-drag') {
      console.warn('[updateMultiDragPositions] Called when not in multi-drag state.');
      return;
    }
    const { startMousePos, initialPositions } = state.activeSelection;
    const deltaX = currentMousePos.x - startMousePos.x;
    const deltaY = currentMousePos.y - startMousePos.y;

    const newOptimisticPositions = new Map<string, Point[]>();
    initialPositions.forEach((initialPoints, id) => {
      const newPoints = initialPoints.map(p => ({ x: p.x + deltaX, y: p.y + deltaY }));
      newOptimisticPositions.set(id, newPoints);
    });

    dispatchReducer({ type: 'SET_OPTIMISTIC_POSITIONS', payload: newOptimisticPositions });
  }, [state.activeSelection, dispatchReducer]); // Depend on activeSelection and reducer dispatch

  // Finish multi-drag operation (called on mouse up)
  const finishMultiDrag = useCallback(async () => {
    setHoveredPointInfoRef.current(null); // Use the ref to call the function

    if (state.activeSelection.type !== 'multi-drag' || !depsRef.current.currentImageId || !state.optimisticPositions) {
      console.warn('[finishMultiDrag] Invalid state for finishing multi-drag.');
      if (state.activeSelection.type === 'multi-drag') {
        dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: { type: 'none' } });
      }
      if (state.optimisticPositions) {
        dispatchReducer({ type: 'SET_OPTIMISTIC_POSITIONS', payload: null });
      }
      return;
    }

    const finalPositionsMap = state.optimisticPositions;
    const imageId = depsRef.current.currentImageId;
    const updates: { measurementId: string; data: Partial<MeasurementUpdate>; }[] = [];

    finalPositionsMap.forEach((finalPoints, id) => {
      const originalMeasurement = depsRef.current.measurements.find(m => m.id === id);
      if (!originalMeasurement) {
        console.warn(`Could not find original measurement ${id} during multi-drag finish.`);
        return;
      }

      const calculationInput: PointBasedMeasurementInput = {
        points: finalPoints,
        measurement_type: originalMeasurement.measurement_type
      };
      const recalculated = recalculateMeasurementValue(calculationInput, depsRef.current.calibration);

      updates.push({
        measurementId: id,
        data: {
          image_id: imageId,
          measurement_type: originalMeasurement.measurement_type,
          points: finalPoints,
          value: recalculated?.value,
          unit: recalculated?.unit || originalMeasurement.unit,
          label: originalMeasurement.label,
          color: originalMeasurement.color
        }
      });
    });

    if (updates.length > 0) {
      try {
        // Dispatch batch update for all dragged measurements
        await depsRef.current.dispatch(updateMultipleMeasurements({ imageId, updates })).unwrap();
        console.log('[finishMultiDrag] Successfully updated multiple measurements via batch.');

        // After successful batch update, trigger recalculations for dependent interval regions
        const recalculationScheduledIds = new Set<string>(); // Keep track of dispatched recalculations

        updates.forEach(processedUpdate => {
          const updatedSourceMeasurementId = processedUpdate.measurementId;
          depsRef.current.measurements.forEach((m: Measurement) => {
            if (m.measurement_type === 'interval_region' && m.figure_metadata) {
              const metadata = m.figure_metadata as any; 
              if (metadata.source_measurement_id1 === updatedSourceMeasurementId || 
                  metadata.source_measurement_id2 === updatedSourceMeasurementId) {
                
                if (!recalculationScheduledIds.has(m.id)) { // Check if already scheduled
                  console.log(`[finishMultiDrag] Triggering recalculation for interval region: ${m.id} due to update of source: ${updatedSourceMeasurementId}`);
                  depsRef.current.dispatch(recalculateIntervalRegionMeasurement(m.id))
                    .catch(recalcError => console.error(`[finishMultiDrag] Failed to recalculate interval region ${m.id}:`, recalcError));
                  recalculationScheduledIds.add(m.id); // Add to set after dispatching
                } else {
                  console.log(`[finishMultiDrag] Recalculation for interval region: ${m.id} already scheduled. Skipping duplicate.`);
                }
              }
            }
          });
        });

        // Clear state after all operations are initiated
        dispatchReducer({ type: 'SET_OPTIMISTIC_POSITIONS', payload: null });
        dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: { type: 'none' } });
      } catch (err) {
        console.error("[finishMultiDrag] Failed to update measurements or in subsequent interval recalc:", err);
        // Ensure state is cleared even on error
        dispatchReducer({ type: 'SET_OPTIMISTIC_POSITIONS', payload: null });
        dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: { type: 'none' } });
      }
    } else {
      // No actual changes to update, just clear the multi-drag state
      console.log('[finishMultiDrag] No changes detected in multi-drag. Clearing state.');
      dispatchReducer({ type: 'SET_OPTIMISTIC_POSITIONS', payload: null });
      dispatchReducer({ type: 'SET_ACTIVE_SELECTION', payload: { type: 'none' } });
    }
  }, [state.activeSelection, state.optimisticPositions, dispatchReducer, setHoveredPointInfoRef, depsRef]);

  // --- Return hook state and functions ---
  return {
    // State from reducer
    ...state,
    // Ref to allow setting the hover info callback after instantiation
    setHoveredPointInfoRef,
    // Action Dispatchers
    setSelectedPointInfo,
    setIsDraggingPoint,
    setEditedMeasurement,
    setOptimisticPositions,
    startBoxSelection,
    updateBoxSelection,
    endBoxSelection,
    setActiveSelection,
    // Callbacks
    finishEditingMeasurement,
    resetSelectionAndEditingState,
    updateMultiDragPositions,
    finishMultiDrag
  };
} 