import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { CurrentImageState } from '@app-types/state';
import { ImageMetadata, Point } from '@app-types/image';
import { Measurement, MeasurementCreate, MeasurementUpdate, IntervalCalculationRequest, MeasurementClipboard, MeasurementDeleteResponse, MeasurementBatchDeleteResponse } from '@app-types/measurement';
import { ImageMetadataItem } from '@app-types/metadata';
import { setLoading, setError } from './appSlice'; // Keep appSlice interactions
import { logout } from './authSlice'; // Import logout action
import { RootState } from '@core/store'; // Need RootState for getState
import { ApiResponse } from '@app-types/api'; // Added import for ApiResponse
import {
    ImagesScaleParams, // Added import
    fetchMeasurements as apiFetchMeasurements,
    createMeasurement as apiCreateMeasurement,
    updateMeasurement as apiUpdateMeasurement,
    deleteMeasurement as apiDeleteMeasurement,
    apiSetImagesScale,
    apiAdjustImages, ThresholdParams, apiThresholdImages, BatchThresholdResponse,
    apiRestoreImage,
    apiBatchUpdateMeasurements,
    apiBatchDeleteMeasurements,
    apiCalculateIntervalDistances,
    createMeasurementsBatch as apiCreateMeasurementsBatch,
    optimizeMeasurement as apiOptimizeMeasurement,
    apiRecalculateIntervalRegion, // REMOVE MeasurementDeleteResponse from here if it was added
    apiResnapMeasurement,
    apiGetImageById, // Import the new API function
    convertToEdgePolygon, // Import the new API function
    apiFetchImageMetadata
} from '@services/api';

const initialState: CurrentImageState = {
  currentImage: null,
  measurements: [],
  metadata: [],
  isFetchingMetadata: false,
  calibration: null,
  isFetchingMeasurements: false,
  calibrationLinePoints: null,
  selectedMeasurementIds: [],
  measurementClipboard: null,
  activeMeasurementPoints: null, // Added for refactoring active measurement handling
};

// Placeholder for slice creation - will be populated later
const currentImageSlice = createSlice({
  name: 'currentImage',
  initialState,
  reducers: {
    // Copied and adapted from imageSlice.ts reducers
    setCurrentImage: (state, action: PayloadAction<ImageMetadata | null>) => {
        const newImageMetadata = action.payload;
        const currentImageInState = state.currentImage;
        const oldImageId = currentImageInState?.id;

        if (oldImageId !== newImageMetadata?.id) {
            // ID is different, or current image is being cleared (newImageMetadata is null),
            // or new image is being set when current was null.
            // This is a true change of image context.
            console.log('[Reducer: setCurrentImage] Context changing (ID different or setting/clearing). Old ID:', oldImageId, 'New ID:', newImageMetadata?.id);
            state.currentImage = newImageMetadata;
            // Clear related state when image context changes
            state.measurements = [];
            state.metadata = [];
            state.selectedMeasurementIds = [];
            state.measurementClipboard = null;
            state.calibrationLinePoints = null;
            state.isFetchingMeasurements = false; // Reset fetch state
            state.isFetchingMetadata = false; // Reset fetch state

            // Set calibration based on the new image
            if (newImageMetadata && newImageMetadata.scale_pixels && newImageMetadata.scale_real_world_value && newImageMetadata.scale_unit) {
                console.log('[Reducer: setCurrentImage] Setting calibration from new image context.');
                const pixelsPerUnit = newImageMetadata.scale_pixels / newImageMetadata.scale_real_world_value;
                state.calibration = { pixelsPerUnit, unit: newImageMetadata.scale_unit };
            } else {
                console.log('[Reducer: setCurrentImage] New image context lacks scale or is null. Clearing calibration.');
                state.calibration = null;
            }
        } else if (newImageMetadata && currentImageInState && currentImageInState.id === newImageMetadata.id) {
            // Payload is for the SAME image ID. This is an update to the current image's metadata.
            console.log('[Reducer: setCurrentImage] Updating metadata for the same image ID:', newImageMetadata.id);

            // Preserve existing scale from state if new metadata lacks it but state has it.
            // This handles cases where newImageMetadata might be a partial or stale update concerning scale.
            const scale_pixels = newImageMetadata.scale_pixels ?? currentImageInState.scale_pixels;
            const scale_real_world_value = newImageMetadata.scale_real_world_value ?? currentImageInState.scale_real_world_value;
            const scale_unit = newImageMetadata.scale_unit ?? currentImageInState.scale_unit;

            // Merge newImageMetadata onto currentImageInState, ensuring scale integrity
            state.currentImage = {
                ...currentImageInState, // Start with current state
                ...newImageMetadata,    // Overlay with new data
                scale_pixels,           // Explicitly set resolved scale info
                scale_real_world_value,
                scale_unit
            };

            // Update calibration based on the resolved scale information
            if (scale_pixels && scale_real_world_value && scale_unit) {
                console.log('[Reducer: setCurrentImage] Updating calibration for same image ID using resolved scale.');
                const pixelsPerUnit = scale_pixels / scale_real_world_value;
                state.calibration = { pixelsPerUnit, unit: scale_unit };
            } else {
                console.log('[Reducer: setCurrentImage] Resolved scale info is incomplete for same image ID. Clearing calibration.');
                state.calibration = null;
            }
        } else {
             // This case implies oldImageId === newImageMetadata?.id but one or both are null in a way not caught above,
             // or newImageMetadata is null and currentImageInState was already null.
             // Generally, this means no significant change or already handled.
             console.log('[Reducer: setCurrentImage] No change in image context or image is already null. Old ID:', oldImageId, 'New ID:', newImageMetadata?.id);
        }
    },
    setMeasurements: (state, action: PayloadAction<Measurement[]>) => {
        state.measurements = action.payload;
        state.selectedMeasurementIds = []; // Clear selection when measurements change
    },
    addMeasurement: (state, action: PayloadAction<Measurement>) => {
        if (!state.measurements.some(m => m.id === action.payload.id)) {
            state.measurements.push(action.payload);
        }
    },
    updateMeasurement: (state, action: PayloadAction<Measurement>) => {
        const index = state.measurements.findIndex(m => m.id === action.payload.id);
        if (index !== -1) {
            state.measurements[index] = action.payload;
            // If an updated measurement is part of active shading, keep the shading active
            // Real-time update handled by re-rendering with new measurement data
        }
    },
    removeMeasurement: (state, action: PayloadAction<string>) => {
        const removedId = action.payload;
        state.measurements = state.measurements.filter(m => m.id !== removedId);
        // Also remove from selection if present
        state.selectedMeasurementIds = state.selectedMeasurementIds.filter(id => id !== removedId);
    },
    setCalibration: (state, action: PayloadAction<{ pixelsPerUnit: number; unit: string } | null>) => {
        state.calibration = action.payload;
        state.calibrationLinePoints = null; // Clear points when calibration is set manually/cleared
        state.activeMeasurementPoints = null; // Also clear active measurement points
    },
    clearCalibration: state => {
        state.calibration = null;
        state.calibrationLinePoints = null;
        state.activeMeasurementPoints = null; // Also clear active measurement points
    },
    clearMeasurements: state => {
        state.measurements = [];
        state.selectedMeasurementIds = [];
        state.activeMeasurementPoints = null; // Clear active points if all measurements are cleared
    },
    setIsFetchingMeasurements: (state, action: PayloadAction<boolean>) => {
        state.isFetchingMeasurements = action.payload;
    },
    setCalibrationLinePoints: (state, action: PayloadAction<Point[] | null>) => {
        state.calibrationLinePoints = action.payload;
        state.activeMeasurementPoints = action.payload; // Also set activeMeasurementPoints
    },
    setSelectedMeasurementIds: (state, action: PayloadAction<string[]>) => {
        state.selectedMeasurementIds = action.payload;
        // Optionally clear shading if selection changes? Maybe not, depends on desired UX.
        // For now, keep shading even if selection changes after activating.
    },
    setMeasurementClipboard: (state, action: PayloadAction<MeasurementClipboard | null>) => {
        state.measurementClipboard = action.payload;
    },
    clearMeasurementClipboard: state => {
        state.measurementClipboard = null;
    },
    addExistingMeasurement: (state, action: PayloadAction<Measurement>) => {
        // Ensure the measurement is for the current image and not already present
        if (state.currentImage && state.currentImage.id === action.payload.image_id) {
            if (!state.measurements.some(m => m.id === action.payload.id)) {
                state.measurements.push(action.payload);
                // Optional: Automatically select the newly added SAM measurement
                // state.selectedMeasurementIds = [action.payload.id]; 
            } else {
                // If it somehow exists (e.g., due to a race condition or retry that succeeded twice with same ID from backend),
                // update it. Though SAM response should typically yield a new unique ID from the DB.
                console.warn(`[Reducer: addExistingMeasurement] Measurement with ID ${action.payload.id} already exists. Updating it.`);
                const index = state.measurements.findIndex(m => m.id === action.payload.id);
                if (index !== -1) {
                    state.measurements[index] = action.payload;
                }
            }
        }
    },
    // Action to cancel an active measurement (e.g., stop drawing a line)
    cancelActiveMeasurement: (state) => {
      state.calibrationLinePoints = null; // Still clear this for compatibility
      state.activeMeasurementPoints = null; // Main logic for cancelling active measurement
      // state.activeTool = null; // If a specific tool state needs resetting
    },
    markDrawingSessionActive: (state) => {
      // Setting to an empty array signifies an active, cancellable drawing session
      // even if no specific points (like calibration points) are set yet.
      state.activeMeasurementPoints = []; 
    },
  },
  extraReducers: builder => {
    builder
        .addCase(logout, (state) => {
          // On logout, reset the currentImage state to its initial value
          Object.assign(state, initialState);
        })
        .addCase(fetchMeasurementsForImage.pending, (state, action) => {
            // Check if pending is for the current image
            if (state.currentImage && state.currentImage.id === action.meta.arg) {
                 state.isFetchingMeasurements = true;
            }
        })
        .addCase(fetchMeasurementsForImage.fulfilled, (state, action) => {
            const { image_id, measurements } = action.payload;
            // Only update if the fulfilled action matches the current image
            if (state.currentImage && state.currentImage.id === image_id) {
                state.measurements = measurements;
                state.selectedMeasurementIds = []; // Clear selection on new measurements
                state.isFetchingMeasurements = false;
                // Recalculate calibration based on current image data (in case image changed)
                if (state.currentImage.scale_pixels && state.currentImage.scale_real_world_value && state.currentImage.scale_unit) {
                    const pixelsPerUnit = state.currentImage.scale_pixels / state.currentImage.scale_real_world_value;
                    state.calibration = { pixelsPerUnit, unit: state.currentImage.scale_unit };
                } else {
                    state.calibration = null;
                }
            }
        })
        .addCase(fetchMeasurementsForImage.rejected, (state, action) => {
            const image_id = action.meta.arg;
            // Only update loading state if rejection matches the current image
            if (state.currentImage && state.currentImage.id === image_id) {
                 state.isFetchingMeasurements = false;
                 // Measurements might be stale, but don't clear them here
                 // Error is handled globally via setError in thunk
            }
            console.error("[Redux] fetchMeasurementsForImage rejected for image:", image_id);
        })
        .addCase(fetchImageMetadata.pending, (state, action) => {
            if (state.currentImage && state.currentImage.id === action.meta.arg) {
                state.isFetchingMetadata = true;
            }
        })
        .addCase(fetchImageMetadata.fulfilled, (state, action) => {
            const { imageId, metadata } = action.payload;
            if (state.currentImage && state.currentImage.id === imageId) {
                state.metadata = metadata;
                state.isFetchingMetadata = false;
            }
        })
        .addCase(fetchImageMetadata.rejected, (state, action) => {
            const imageId = action.meta.arg;
            if (state.currentImage && state.currentImage.id === imageId) {
                state.isFetchingMetadata = false;
            }
        })
        .addCase(createNewMeasurement.fulfilled, (state, action: PayloadAction<Measurement | null>) => {
            if (action.payload && state.currentImage && state.currentImage.id === action.payload.image_id) {
                if (!state.measurements.some(m => m.id === action.payload!.id)) {
                    state.measurements.push(action.payload);
                }
                // Clear active measurement points after successful creation
                state.activeMeasurementPoints = null;
                state.calibrationLinePoints = null; // Also clear calibration points if they were used
            }
        })
        .addCase(updateExistingMeasurement.fulfilled, (state, action: PayloadAction<Measurement>) => {
             if (state.currentImage && state.currentImage.id === action.payload.image_id) {
                const index = state.measurements.findIndex(m => m.id === action.payload.id);
                if (index !== -1) {
                    state.measurements[index] = action.payload;
                    // Shading will update automatically via re-render
                }
             }
        })
        .addCase(deleteMeasurementById.fulfilled, (state, action: PayloadAction<MeasurementDeleteResponse | null>) => {
            if (action.payload && action.payload.deleted_ids) {
                 const deletedIdsSet = new Set(action.payload.deleted_ids);
                 // Check if any of the deleted measurements belonged to the current image before removing
                 // This check is implicitly handled if all measurements in the store belong to currentImage
                 state.measurements = state.measurements.filter(m => !deletedIdsSet.has(m.id));
                 state.selectedMeasurementIds = state.selectedMeasurementIds.filter(id => !deletedIdsSet.has(id));
            }
        })
        .addCase(saveImageScale.fulfilled, (state, action) => {
            // Update calibration only if the scaled image is the current image
             if (state.currentImage && state.currentImage.id === action.payload.imageId) {
                // Update currentImage scale info first by direct mutation (Immer handles this)
                state.currentImage.scale_pixels = action.payload.scale_pixels;
                state.currentImage.scale_real_world_value = action.payload.scale_real_world_value;
                state.currentImage.scale_unit = action.payload.scale_unit;

                // Then update calibration
                state.calibration = {
                    pixelsPerUnit: action.payload.pixelsPerUnit,
                    unit: action.payload.unit
                };
             }
        })
        .addCase(adjustImage.fulfilled, (state, action: PayloadAction<ImageMetadata | null>) => {
            if (action.payload && state.currentImage?.id === action.payload.id) {
                state.currentImage = action.payload; // Update current image with adjusted data
                // Re-set calibration based on potentially preserved scale info
                 if (action.payload.scale_pixels && action.payload.scale_real_world_value && action.payload.scale_unit) {
                    const pixelsPerUnit = action.payload.scale_pixels / action.payload.scale_real_world_value;
                    state.calibration = { pixelsPerUnit, unit: action.payload.scale_unit };
                } else {
                    state.calibration = null; // Clear if scale info was lost/not present
                }
            }
        })
        .addCase(thresholdImage.fulfilled, (state, action: PayloadAction<ImageMetadata | null>) => {
             if (action.payload && state.currentImage?.id === action.payload.id) {
                state.currentImage = action.payload; // Update current image with thresholded data
                 // Re-set calibration (assuming thresholding preserves scale)
                 if (action.payload.scale_pixels && action.payload.scale_real_world_value && action.payload.scale_unit) {
                    const pixelsPerUnit = action.payload.scale_pixels / action.payload.scale_real_world_value;
                    state.calibration = { pixelsPerUnit, unit: action.payload.scale_unit };
                } else {
                    state.calibration = null;
                }
            }
        })
        .addCase(restoreImage.fulfilled, (state, action: PayloadAction<ImageMetadata | null>) => {
             if (action.payload && state.currentImage?.id === action.payload.id) {
                state.currentImage = action.payload; // Update current image with restored data
                 // Re-set calibration
                 if (action.payload.scale_pixels && action.payload.scale_real_world_value && action.payload.scale_unit) {
                    const pixelsPerUnit = action.payload.scale_pixels / action.payload.scale_real_world_value;
                    state.calibration = { pixelsPerUnit, unit: action.payload.scale_unit };
                } else {
                    state.calibration = null;
                }
            }
        })
        .addCase(updateMultipleMeasurements.fulfilled, (state, action) => {
            const { updatedMeasurements } = action.payload;
            if (state.currentImage) {
                updatedMeasurements.forEach(updatedM => {
                    // Ensure the update is for the current image
                    if (updatedM.image_id === state.currentImage?.id) {
                         const index = state.measurements.findIndex(m => m.id === updatedM.id);
                        if (index !== -1) {
                            state.measurements[index] = updatedM;
                            // Shading will auto-update via re-render
                        }
                    }
                });
            }
            if (Object.keys(action.payload.errors).length > 0) {
                console.warn("[Redux] Errors occurred during batch measurement update:", action.payload.errors);
            }
        })
        .addCase(calculateIntervalDistances.fulfilled, (state, action: PayloadAction<Measurement[]>) => {
             if (action.payload && action.payload.length > 0 && state.currentImage) {
                 // This thunk is no longer used for shading, but keep the logic for potential other uses
                const newMeasurementsForCurrentImage = action.payload.filter(m => m.image_id === state.currentImage?.id);
                if (newMeasurementsForCurrentImage.length > 0) {
                     const existingIds = new Set(state.measurements.map(m => m.id));
                    const newMeasurementsToAdd = newMeasurementsForCurrentImage.filter(m => !existingIds.has(m.id));
                    state.measurements.push(...newMeasurementsToAdd);
                }
            }
        })
        .addCase(deleteMeasurements.fulfilled, (state, action: PayloadAction<MeasurementBatchDeleteResponse | null>) => {
             if (action.payload && action.payload.deleted_ids) {
                 const deletedIdsSet = new Set(action.payload.deleted_ids);
                 if (state.currentImage) {
                     state.measurements = state.measurements.filter(m => !deletedIdsSet.has(m.id));
                     state.selectedMeasurementIds = state.selectedMeasurementIds.filter(id => !deletedIdsSet.has(id));
                 }
             }
        })
        .addCase(pasteMeasurementsFromClipboard.fulfilled, (state, action) => {
            // The payload is ApiResponse<Measurement[]> | null
             if (action.payload?.success && action.payload.data && state.currentImage) {
                 const pastedMeasurements = action.payload.data;
                  // Ensure pasted measurements are associated with the current image
                  const measurementsForCurrentImage = pastedMeasurements.filter((m: Measurement) => m.image_id === state.currentImage?.id);
                  if (measurementsForCurrentImage.length > 0) {
                     const existingIds = new Set(state.measurements.map((m: Measurement) => m.id));
                    const newMeasurementsToAdd = measurementsForCurrentImage.filter((m: Measurement) => !existingIds.has(m.id));
                    state.measurements.push(...newMeasurementsToAdd);
                  }
             }
        })
         .addCase(optimizeEdgePathMeasurement.fulfilled, (state, action: PayloadAction<Measurement>) => {
             if (state.currentImage && state.currentImage.id === action.payload.image_id) {
                const index = state.measurements.findIndex(m => m.id === action.payload.id);
                if (index !== -1) {
                    state.measurements[index] = action.payload;
                    // Shading will update automatically
                }
             }
        })
        .addCase(recalculateIntervalRegionMeasurement.fulfilled, (state, action: PayloadAction<Measurement | null>) => {
            if (action.payload && state.currentImage && state.currentImage.id === action.payload.image_id) {
                const index = state.measurements.findIndex(m => m.id === action.payload!.id);
                if (index !== -1) {
                    state.measurements[index] = action.payload;
                }
            }
        })
        .addCase(resnapDistanceMeasurement.fulfilled, (state, action: PayloadAction<Measurement>) => {
            if (state.currentImage && state.currentImage.id === action.payload.image_id) {
               const index = state.measurements.findIndex(m => m.id === action.payload.id);
               if (index !== -1) {
                   state.measurements[index] = action.payload;
               }
            }
       });
  }
});

// Export actions from the slice
export const {
    setCurrentImage,
    setMeasurements,
    addMeasurement,
    updateMeasurement,
    removeMeasurement,
    setCalibration,
    clearCalibration,
    clearMeasurements,
    setIsFetchingMeasurements,
    setCalibrationLinePoints,
    setSelectedMeasurementIds,
    setMeasurementClipboard,
    clearMeasurementClipboard,
    addExistingMeasurement,
    // Action to cancel an active measurement (e.g., stop drawing a line)
    cancelActiveMeasurement,
    markDrawingSessionActive,
} = currentImageSlice.actions;

// Export the reducer
export default currentImageSlice.reducer;

// Selectors
export const selectIsMeasurementActive = (state: RootState): boolean => {
  // Updated to use activeMeasurementPoints
  return state.currentImage.activeMeasurementPoints !== null;
};

// Define Graph Param Types if not already imported
interface GraphParams {
    graph_gaussian_sigma?: number;
    graph_snap_radius_percent?: number;
    graph_edge_method?: 'sobel' | 'canny' | 'laplacian';
    graph_canny_threshold1?: number;
    graph_canny_threshold2?: number;
    graph_enable_denoise?: boolean;
    graph_denoise_strength?: number;
    graph_base_cost?: number;
}

// --- Thunks moved from imageSlice.ts ---

// Fetch measurements for the current image
export const fetchMeasurementsForImage = createAsyncThunk<
    { image_id: string; measurements: Measurement[] },
    string, // imageId
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/fetchMeasurementsForImage', // Updated slice name
    async (imageId: string, { dispatch, rejectWithValue }) => {
        // dispatch setIsFetchingMeasurements directly in reducer/extraReducer
        try {
            const response = await apiFetchMeasurements(imageId);
            if (!response.success) {
                const errorMsg = response.error || 'Failed to fetch measurements';
                console.warn(`[Thunk] fetchMeasurementsForImage API call not successful for ${imageId}:`, errorMsg);
                dispatch(setError(errorMsg));
                // Reject with error message string
                return rejectWithValue(errorMsg);
            }
            return {
                image_id: imageId,
                measurements: response.data || []
            };
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'Error fetching measurements';
            console.error(`[Thunk] fetchMeasurementsForImage caught error for ${imageId}:`, error);
            dispatch(setError(errorMsg));
            // Reject with error message string
            return rejectWithValue(errorMsg);
        }
    }
);

export const fetchImageMetadata = createAsyncThunk<
    { imageId: string; metadata: ImageMetadataItem[] },
    string, // imageId
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/fetchImageMetadata',
    async (imageId: string, { dispatch, rejectWithValue }) => {
        try {
            const response = await apiFetchImageMetadata(imageId);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to fetch image metadata';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
            return { imageId, metadata: response.data };
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'Error fetching image metadata';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// New thunk to fetch and set the current image by ID
export const fetchAndSetCurrentImage = createAsyncThunk<
    ImageMetadata | null, // Return type: the fetched image metadata or null on error
    string, // Argument type: imageId
    { dispatch: any; rejectWithValue: string; getState: () => RootState }
>(
    'currentImage/fetchAndSetCurrentImage',
    async (imageId: string, { dispatch, rejectWithValue, getState }) => {
        const typedGetState = getState as () => RootState; // Cast for use
        const { currentImage } = typedGetState().currentImage;
        // Optional: Prevent re-fetch if it's already the current image and no explicit refresh is needed
        // However, in the context of task completion, we usually want the latest data.
        // if (currentImage && currentImage.id === imageId) {
        //     return currentImage; 
        // }
        dispatch(setLoading(true));
        try {
            const response = await apiGetImageById(imageId);
            if (response.success && response.data) {
                // Dispatch setCurrentImage to update the state with the fetched image
                // The setCurrentImage reducer will handle updating state.currentImage and calibration.
                dispatch(setCurrentImage(response.data)); 
                // After setting the image, fetch its measurements to ensure they are up-to-date
                await dispatch(fetchMeasurementsForImage(response.data.id));
                return response.data; // Return the fetched image data
            } else {
                const errorMsg = response.error || `Failed to fetch image ${imageId}`;
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : `Error fetching image ${imageId}`;
            console.error(`[Thunk] fetchAndSetCurrentImage caught error for ${imageId}:`, error);
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

// Create a new measurement for the current image
export const createNewMeasurement = createAsyncThunk<
    Measurement | null,
    MeasurementCreate,
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/createNewMeasurement', // Updated slice name
    async (measurementData: MeasurementCreate, { dispatch, rejectWithValue }) => {
        try {
            const response = await apiCreateMeasurement(measurementData);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to create measurement';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
            return response.data;
        } catch (error) {
            const errorMsg = 'Error creating measurement';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// Update an existing measurement
export const updateExistingMeasurement = createAsyncThunk<
    Measurement,
    { measurementId: string; data: MeasurementUpdate },
    { dispatch: any; rejectWithValue: string; getState: () => RootState }
>(
    'currentImage/updateExistingMeasurement', // Updated slice name
    async ({ measurementId, data }, { dispatch, rejectWithValue, getState }) => {
        try {
            const updateData = { ...data };
            if (!updateData.points) {
                const typedGetState = getState as () => RootState; // Cast for use
                const state = typedGetState(); // Explicitly type state
                const existingMeasurement = state.currentImage.measurements.find((m: Measurement) => m.id === measurementId);
                if (existingMeasurement) {
                    updateData.points = existingMeasurement.points;
                    if (!updateData.measurement_type) {
                        updateData.measurement_type = existingMeasurement.measurement_type;
                    }
                }
            }
            const response = await apiUpdateMeasurement(measurementId, updateData);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to update measurement';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
            return response.data;
        } catch (error) {
            const errorMsg = 'Error updating measurement';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// Save scale for the *current* image
export const saveImageScale = createAsyncThunk<
    // Return type: The calibration data to be used by the reducer
    { 
        imageId: string;
        pixelsPerUnit: number; 
        unit: string;
        scale_pixels: number;
        scale_real_world_value: number;
        scale_unit: string;
    }, 
    { imageId: string; pixelLength: number; realWorldValue: number; unit: string }, // Argument type
    { dispatch: any; rejectWithValue: (value: string) => any; getState: () => RootState } // ThunkApiConfig
>(
    'currentImage/saveImageScale',
    async ({ imageId, pixelLength, realWorldValue, unit }, { dispatch, rejectWithValue, getState }) => {
        dispatch(setLoading(true));
        try {
            // Prepare parameters for the API call
            const scaleParams: ImagesScaleParams = {
                image_ids: [imageId], // API expects an array of image IDs
                scale_pixels: pixelLength,
                scale_real_world_value: realWorldValue,
                scale_unit: unit,
            };

            // Make the API call
            const response = await apiSetImagesScale(scaleParams);

            if (response.success && response.data) {
                let singleImageMetadata: ImageMetadata | undefined = undefined;

                const responseData = response.data as any; 
                // Check if response.data has updated_images (as per the new console log)
                if (responseData && 'updated_images' in responseData && Array.isArray(responseData.updated_images)) {
                    if (responseData.updated_images.length > 0) {
                        singleImageMetadata = responseData.updated_images[0] as ImageMetadata;
                    } else {
                        console.error("saveImageScale: API response contained updated_images array but it was empty for imageId:", imageId, response.data);
                        dispatch(setError('Scale API response had empty updated_images array.'));
                        return rejectWithValue('Scale API response had empty updated_images array.');
                    }
                } else if (responseData && 'processed_images' in responseData && Array.isArray(responseData.processed_images)) {
                    // Fallback for previous assumption, just in case the API is inconsistent or has other paths
                    if (responseData.processed_images.length > 0) {
                        singleImageMetadata = responseData.processed_images[0] as ImageMetadata;
                    } else {
                        console.error("saveImageScale: API response contained processed_images array but it was empty for imageId:", imageId, response.data);
                        dispatch(setError('Scale API response had empty processed_images array.'));
                        return rejectWithValue('Scale API response had empty processed_images array.');
                    }
                } else if (responseData && 'id' in responseData && 'filename' in responseData) { // Basic check for direct ImageMetadata
                    singleImageMetadata = responseData as ImageMetadata;
                } else {
                    console.error("saveImageScale: Unexpected response data format from scale API for imageId:", imageId, response.data);
                    dispatch(setError('Unexpected response format from scale API.'));
                    return rejectWithValue('Unexpected response format from scale API.');
                }

                if (!singleImageMetadata || 
                    typeof singleImageMetadata.scale_pixels !== 'number' || // Check for number explicitly
                    typeof singleImageMetadata.scale_real_world_value !== 'number' || // Check for number
                    !singleImageMetadata.scale_unit) {
                     console.error("saveImageScale: Resolved image metadata is missing or has invalid scale information for imageId:", imageId, singleImageMetadata);
                     const errorMsg = 'Resolved image metadata from scale API is missing or has invalid scale information.';
                     dispatch(setError(errorMsg));
                     return rejectWithValue(errorMsg);
                }
                
                // Ensure values are not zero to prevent division by zero
                if (singleImageMetadata.scale_real_world_value === 0) {
                    console.error("saveImageScale: scale_real_world_value is zero, cannot calculate pixelsPerUnit for imageId:", imageId, singleImageMetadata);
                    const errorMsg = 'Cannot set scale with a real-world value of zero.';
                    dispatch(setError(errorMsg));
                    return rejectWithValue(errorMsg);
                }


                const pixelsPerUnit = singleImageMetadata.scale_pixels / singleImageMetadata.scale_real_world_value;
                
                const calibrationData = {
                    imageId: imageId,
                    pixelsPerUnit,
                    unit: singleImageMetadata.scale_unit,
                    scale_pixels: singleImageMetadata.scale_pixels,
                    scale_real_world_value: singleImageMetadata.scale_real_world_value,
                    scale_unit: singleImageMetadata.scale_unit
                };
                dispatch(setError(null)); // Clear any previous errors
                // Invalidate cached plots for this image since scale affects units
                try {
                    const { invalidateImagePlotCaches } = await import('@services/api');
                    invalidateImagePlotCaches([imageId]);
                } catch {}
                return calibrationData;
            } else {
                const errorMsg = response.error || 'Failed to save image scale.';
                console.error("saveImageScale: API call failed or returned no data for imageId:", imageId, response.error);
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred while saving image scale.';
            console.error("saveImageScale: Caught exception for imageId:", imageId, error);
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

// Adjust the *current* image (contrast/brightness)
export const adjustImage = createAsyncThunk<
    ImageMetadata | null,
    { imageId: string; params: { autoAdjust: boolean; brightness?: number; contrast?: number } },
    { dispatch: any; rejectWithValue: string; getState: () => RootState }
>(
    'currentImage/adjustImage', // Updated slice name
    async ({ imageId, params }, { dispatch, rejectWithValue, getState }) => {
        if (!imageId) {
            return rejectWithValue('No image ID provided for adjustment.');
        }
        dispatch(setLoading(true));
        try {
            const typedGetState = getState as () => RootState; // Cast for use
            const state = typedGetState(); // Explicitly type state
            const originalImage = state.imageList.images.find((img: ImageMetadata) => img.id === imageId); // Added ImageMetadata type
            const response = await apiAdjustImages({ image_ids: [imageId], ...params });

            if (response.success && response.data) {
                if (!('processed_count' in response.data)) {
                    const adjustedImage = response.data as ImageMetadata;
                    // Preserve scale info if it existed on the original image
                     if (originalImage && originalImage.scale_pixels && originalImage.scale_real_world_value && originalImage.scale_unit) {
                        adjustedImage.scale_pixels = originalImage.scale_pixels;
                        adjustedImage.scale_real_world_value = originalImage.scale_real_world_value;
                        adjustedImage.scale_unit = originalImage.scale_unit;
                    }
                    return adjustedImage;
                } else {
                    console.warn('Received batch response unexpectedly for single image adjustment.');
                    return rejectWithValue('Unexpected response format for single adjustment.');
                }
            } else {
                const errorMsg = response.error || 'Image adjustment failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during image adjustment.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

// Threshold the *current* image
export const thresholdImage = createAsyncThunk<
    ImageMetadata | null,
    { imageId: string; params: ThresholdParams },
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/thresholdImage', // Updated slice name
    async ({ imageId, params }, { dispatch, rejectWithValue }) => {
        if (!imageId) {
            return rejectWithValue('No image ID provided for thresholding.');
        }
        dispatch(setLoading(true));
        try {
            const response = await apiThresholdImages({ ...params, image_ids: [imageId] });
            if (response.success && response.data) {
                const imageData = 'processed_images' in response.data ? (response.data as BatchThresholdResponse).processed_images[0] : response.data as ImageMetadata;
                if (!imageData) {
                    const errorMsg = 'Thresholding succeeded but no image data returned.';
                    dispatch(setError(errorMsg));
                    return rejectWithValue(errorMsg);
                }
                return imageData;
            } else {
                const errorMsg = response.error || 'Thresholding failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during thresholding.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

// Restore the *current* image
export const restoreImage = createAsyncThunk<
    ImageMetadata | null,
    string, // imageId
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/restoreImage', // Updated slice name
    async (imageId, { dispatch, rejectWithValue }) => {
        if (!imageId) {
            return rejectWithValue('No image ID provided for restoration.');
        }
        dispatch(setLoading(true));
        try {
            const response = await apiRestoreImage(imageId);
            if (response.success && response.data) {
                return response.data;
            } else {
                const errorMsg = response.error || 'Image restoration failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during image restoration.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

// Delete a single measurement
export const deleteMeasurementById = createAsyncThunk<
    MeasurementDeleteResponse | null, // Updated return type for payload
    { imageId: string; measurementId: string },
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/deleteMeasurementById', 
    async ({ imageId, measurementId }, { dispatch, rejectWithValue }) => {
        try {
            // imageId is not strictly needed by the new backend endpoint signature for deleteMeasurement
            // but apiDeleteMeasurement function still expects it for now.
            const response = await apiDeleteMeasurement(imageId, measurementId);
            if (!response.success || !response.data) { // Check for data presence
                const errorMsg = response.error || 'Failed to delete measurement';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
            return response.data; // This is now MeasurementDeleteResponse
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred while deleting measurement.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// Update multiple measurements for the current image
export const updateMultipleMeasurements = createAsyncThunk<
    { updatedMeasurements: Measurement[]; errors: { [key: string]: string } },
    { imageId: string; updates: { measurementId: string; data: Partial<MeasurementUpdate> }[] },
    { dispatch: any; rejectWithValue: { error: string; failedIds?: string[] } }
>(
    'currentImage/updateMultipleMeasurements', // Updated slice name
    async ({ imageId, updates }, { dispatch, rejectWithValue }) => {
        if (!imageId || !updates || updates.length === 0) {
            return rejectWithValue({ error: 'No updates provided for batch measurement update.' });
        }
        try {
            const response = await apiBatchUpdateMeasurements(imageId, updates);
            if (response.success && response.data) {
                // Invalidate cached plots for updated measurements
                try {
                    const { invalidateMeasurementPlotCaches } = await import('@services/api');
                    const updatedIds = (response.data.updated_measurements || []).map(m => m.id);
                    invalidateMeasurementPlotCaches(updatedIds);
                } catch {}
                return {
                    updatedMeasurements: response.data.updated_measurements || [],
                    errors: response.data.errors || {}
                };
            } else {
                const errorMsg = response.error || 'Batch measurement update failed.';
                dispatch(setError(errorMsg));
                const failedIds = response.data && 'failed_ids' in response.data ? (response.data as any).failed_ids : undefined;
                return rejectWithValue({ error: errorMsg, failedIds: failedIds });
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during batch measurement update.';
            dispatch(setError(errorMsg));
            return rejectWithValue({ error: errorMsg });
        }
    }
);

// Calculate interval distances (RETAINED but NOT used for shading anymore)
export const calculateIntervalDistances = createAsyncThunk<
    Measurement[], // List of new measurements
    { imageId: string; calcInput: IntervalCalculationRequest },
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/calculateIntervalDistances', // Updated slice name
    async ({ imageId, calcInput }, { dispatch, rejectWithValue }) => {
        if (!imageId || !calcInput) {
            return rejectWithValue('Image ID and calculation input are required.');
        }
        dispatch(setLoading(true));
        try {
            const response = await apiCalculateIntervalDistances(imageId, calcInput);
            if (response.success && response.data) {
                return response.data;
            } else {
                const errorMsg = response.error || 'Failed to calculate interval distances.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during interval calculation.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

// Delete multiple measurements for the current image
export const deleteMeasurements = createAsyncThunk<
    MeasurementBatchDeleteResponse | null, // Updated payload type
    string[], // measurementIds
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/deleteMeasurements', 
    async (measurementIds, { dispatch, rejectWithValue }) => {
        if (!measurementIds || measurementIds.length === 0) {
            return rejectWithValue('No measurement IDs provided for deletion.');
        }
        try {
            const response = await apiBatchDeleteMeasurements(measurementIds);
            if (response.success && response.data) { // Check for data presence
                dispatch(setError(null));
                // Invalidate cached plots for deleted measurements
                try {
                    const { invalidateMeasurementPlotCaches } = await import('@services/api');
                    invalidateMeasurementPlotCaches(measurementIds);
                } catch {}
                return response.data; // This is now MeasurementBatchDeleteResponse
            } else {
                const errorMsg = response.error || 'Failed to delete measurements from API.';
                console.error(`[deleteMeasurements] API Error: ${errorMsg}`);
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during measurement deletion.';
            console.error(`[deleteMeasurements] Network/Caught Error: ${errorMsg}`);
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// Paste measurements (creates new ones)
export const pasteMeasurementsFromClipboard = createAsyncThunk<
    ApiResponse<Measurement[]> | null, // Use imported ApiResponse
    MeasurementCreate[],
    { rejectValue: string } // Corrected: rejectWithValue -> rejectValue
>(
    'currentImage/pasteMeasurementsFromClipboard', // Updated slice name
    async (newMeasurementsData: MeasurementCreate[], { rejectWithValue }) => {
        try {
            const response = await apiCreateMeasurementsBatch(newMeasurementsData);
             if (!response.success || !response.data) {
                 const errorMsg = response.error || 'Failed to paste measurements';
                 return rejectWithValue(errorMsg);
             }
             return response; // Return the full API response
        } catch (error: any) {
            console.error('[Thunk] Error pasting measurements:', error);
            return rejectWithValue(error.response?.data?.detail || 'Failed to paste measurements');
        }
    }
);

// Optimize edge path measurement
export const optimizeEdgePathMeasurement = createAsyncThunk<
    Measurement,
    { measurementId: string; controlPoints: Point[]; graphParams?: GraphParams },
    { dispatch: any; rejectWithValue: string; getState: () => RootState }
>(
    'currentImage/optimizeEdgePathMeasurement', // Updated slice name
    async ({ measurementId, controlPoints, graphParams }, { dispatch, rejectWithValue, getState }) => {
        try {
            const typedGetState = getState as () => RootState; // Cast for use
            const state = typedGetState(); // Explicitly type state
            const imageId = state.currentImage.currentImage?.id;
            if (!imageId) {
                return rejectWithValue('Cannot optimize measurement without a current image ID.');
            }
            const response = await apiOptimizeMeasurement(measurementId, controlPoints, graphParams);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to optimize measurement';
                console.warn(`[Thunk] optimizeEdgePathMeasurement API call not successful for ${measurementId}:`, errorMsg);
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
            return response.data;
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'Error optimizing edge path measurement';
            console.error(`[Thunk] optimizeEdgePathMeasurement caught error for ${measurementId}:`, error);
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// Recalculate an interval region measurement
export const recalculateIntervalRegionMeasurement = createAsyncThunk<
    Measurement | null, // Return type on success
    string, // Argument type: measurementId
    { dispatch: any; rejectWithValue: string }
>(
    'currentImage/recalculateIntervalRegionMeasurement',
    async (measurementId: string, { dispatch, rejectWithValue }) => {
        try {
            const response = await apiRecalculateIntervalRegion(measurementId);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to recalculate interval region';
                dispatch(setError(errorMsg)); // Dispatch global error
                return rejectWithValue(errorMsg);
            }
            return response.data; // The updated measurement
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'Error recalculating interval region';
            dispatch(setError(errorMsg)); // Dispatch global error
            return rejectWithValue(errorMsg);
        }
    }
);

// New thunk for converting a polygon to an edge-snapped polygon
export const convertToEdgePolygonThunk = createAsyncThunk<
    Measurement, // Return type on success
    string,      // Argument type: measurementId
    { dispatch: any; rejectWithValue: (value: string) => any; getState: () => RootState }
>(
    'currentImage/convertToEdgePolygon',
    async (measurementId: string, { dispatch, rejectWithValue, getState }) => {
        dispatch(setLoading(true));
        try {
            const apiResponse = await convertToEdgePolygon(measurementId); // API function from api.ts
            if (apiResponse.success && apiResponse.data) {
                dispatch(updateMeasurement(apiResponse.data)); // Update the measurement in the currentImageSlice
                dispatch(setError(null)); // Clear any previous errors
                return apiResponse.data;
            } else {
                const errorMsg = apiResponse.error || 'Failed to convert polygon to edge polygon.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error: any) {
            const errorMsg = error.message || 'An unexpected error occurred while converting polygon.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

export const resnapDistanceMeasurement = createAsyncThunk<
    Measurement,
    { measurementId: string; controlPoints: Point[]; pointsToResnap?: number[]; graphParams?: GraphParams; toolParameters?: Record<string, any> },
    { dispatch: any; rejectWithValue: string; getState: () => RootState }
>(
    'currentImage/resnapDistanceMeasurement',
    async ({ measurementId, controlPoints, pointsToResnap, graphParams, toolParameters }, { dispatch, rejectWithValue, getState }) => {
        try {
            const response = await apiResnapMeasurement(measurementId, controlPoints, pointsToResnap, graphParams, toolParameters);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to resnap measurement';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
            return response.data;
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'Error resnapping distance measurement';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

// --- End Thunks ---

// ... existing slice definition ... 