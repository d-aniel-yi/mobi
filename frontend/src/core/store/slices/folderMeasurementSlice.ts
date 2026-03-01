import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { FolderMeasurementState } from '@app-types/state'; // Use imported type
import { setError } from '@core/store/slices/appSlice'; // Keep appSlice interactions if needed globally
import { RootState } from '@core/store'; // Need RootState for getState
import { apiFetchFolderMeasurements } from '@services/api';
// Import types and type guard from imageListSlice
import { ImageMetadata } from '@app-types/image'; 
import { FolderItem, isImageItem } from './imageListSlice'; 

// Interfaces for Folder Measurements (moved here as they define the primary state)
export interface FolderMeasurementRow {
  imageId: string;
  imageName: string;
  [measurementName: string]: string | number | undefined; // Measurement values by column name
}
export interface FolderMeasurementSummary {
  [measurementName: string]: {
    mean?: number;
    median?: number;
    stdDev?: number;
    min?: number;
    max?: number;
    count?: number;
  };
}
export interface FolderMeasurementData {
  columns: string[]; // Array of measurement names (column headers, excluding Image Name)
  rows: FolderMeasurementRow[];
  summary: FolderMeasurementSummary;
  column_units?: Record<string, string>; // Map column names to their units
}


const initialState: FolderMeasurementState = {
  folderMeasurements: null,
  isFetchingFolderMeasurements: false,
  folderMeasurementsError: null,
};

// Placeholder for slice creation - will be populated later
const folderMeasurementSlice = createSlice({
  name: 'folderMeasurement',
  initialState,
  reducers: {
    // Copied and adapted from imageSlice.ts reducers
    clearFolderMeasurements: state => {
        state.folderMeasurements = null;
        state.folderMeasurementsError = null;
        state.isFetchingFolderMeasurements = false;
    },
    // Separated loading state reducer (can be called from components if needed)
    setFolderMeasurementsLoading: (state, action: PayloadAction<boolean>) => {
        state.isFetchingFolderMeasurements = action.payload;
        if (action.payload) {
            state.folderMeasurementsError = null; // Clear error when loading starts
            state.folderMeasurements = null; // Clear old data when loading starts
        }
    },
  },
  extraReducers: builder => {
    // Copied and adapted from imageSlice.ts extraReducers
    builder
        .addCase(fetchFolderMeasurements.pending, (state) => {
            state.isFetchingFolderMeasurements = true;
            state.folderMeasurementsError = null;
            state.folderMeasurements = null; // Clear data on pending
        })
        .addCase(fetchFolderMeasurements.fulfilled, (state, action: PayloadAction<FolderMeasurementData>) => {
            state.folderMeasurements = action.payload;
            state.isFetchingFolderMeasurements = false;
            state.folderMeasurementsError = null;
        })
        .addCase(fetchFolderMeasurements.rejected, (state, action) => {
            state.isFetchingFolderMeasurements = false;
            state.folderMeasurementsError = action.payload as string || 'Failed to fetch folder measurements';
            state.folderMeasurements = null; // Clear data on error
        });
  }
});

// Export actions from the slice
export const {
    clearFolderMeasurements,
    setFolderMeasurementsLoading
} = folderMeasurementSlice.actions;

// Export the reducer
export default folderMeasurementSlice.reducer;

// Fetch aggregated measurements for a folder (by image IDs)
export const fetchFolderMeasurements = createAsyncThunk<
    FolderMeasurementData,
    string, // folderPath (now mostly for context, not filtering)
    { dispatch: any; rejectValue: string; state: RootState }
>(
    'folderMeasurement/fetchFolderMeasurements', // Updated slice name
    async (folderPath, { dispatch, rejectWithValue, getState }) => {
        try {
            const state = getState();
            // Read the correct state field: folderItems
            // Use `as any` temporarily due to potentially outdated imported types
            const folderItems = (state.imageList as any).folderItems as Array<ImageMetadata | FolderItem>; 
            
            // Check if folderItems exists and is an array before filtering/mapping
            if (!Array.isArray(folderItems)) {
                console.warn(`[fetchFolderMeasurements] folderItems is not an array for path: ${folderPath}. Skipping API call.`);
                return { columns: [], rows: [], summary: {}, column_units: {} };
            }

            // Filter for image items only
            const imageItems = folderItems.filter(isImageItem); // Assumes isImageItem type guard is available

            // Map the filtered image items to get IDs
            const imageIds = imageItems.map((img) => img.id);

            if (imageIds.length === 0) {
                console.log(`[fetchFolderMeasurements] No image items found in state for path: ${folderPath}. Skipping API call.`);
                return { columns: [], rows: [], summary: {}, column_units: {} };
            }

            // Proceed with API call using the extracted image IDs
            const response = await apiFetchFolderMeasurements(imageIds);
            if (!response.success || !response.data) {
                const errorMsg = response.error || 'Failed to fetch folder measurements from API';
                return rejectWithValue(errorMsg);
            }
            return response.data;
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred fetching folder measurements.';
            return rejectWithValue(errorMsg);
        }
    }
); 