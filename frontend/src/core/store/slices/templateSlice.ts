import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { Template } from '../../../types/template'; // Adjusted path
import { apiGetUserTemplates } from '../../../services/api'; // Adjusted path
import { RootState } from '../../store'; // Assuming RootState is in store/index.ts or store.ts

export interface TemplateState {
  userTemplates: Template[];
  selectedTemplateId: string | null;
  matchingThreshold: number;
  loading: boolean;
  error: string | null;
}

const initialState: TemplateState = {
  userTemplates: [],
  selectedTemplateId: null,
  matchingThreshold: 0.8, // Default threshold
  loading: false,
  error: null,
};

// Async thunk for fetching user templates
export const fetchUserTemplates = createAsyncThunk<
  Template[], // Return type of the payload creator
  void,       // First argument to the payload creator (not needed here)
  { rejectValue: string } // Types for ThunkAPI
>(
  'templates/fetchUserTemplates',
  async (_, { rejectWithValue }) => {
    try {
      const response = await apiGetUserTemplates();
      if (response.success && response.data) {
        return response.data;
      } else {
        return rejectWithValue(response.error || 'Failed to fetch templates.');
      }
    } catch (error: any) {
      return rejectWithValue(error.message || 'An unexpected error occurred.');
    }
  }
);

const templateSlice = createSlice({
  name: 'templates',
  initialState,
  reducers: {
    setSelectedTemplateId: (state, action: PayloadAction<string | null>) => {
      state.selectedTemplateId = action.payload;
    },
    setMatchingThreshold: (state, action: PayloadAction<number>) => {
      if (action.payload >= 0 && action.payload <= 1) {
        state.matchingThreshold = action.payload;
      }
    },
    clearTemplateState: (state) => {
        state.userTemplates = [];
        state.selectedTemplateId = null;
        state.matchingThreshold = 0.8;
        state.loading = false;
        state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchUserTemplates.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchUserTemplates.fulfilled, (state, action: PayloadAction<Template[]>) => {
        state.loading = false;
        state.userTemplates = action.payload;
        // Optionally, if a selected ID was previously set and is no longer in the list, clear it
        if (state.selectedTemplateId && !action.payload.find(t => t.id === state.selectedTemplateId)) {
            state.selectedTemplateId = null;
        }
      })
      .addCase(fetchUserTemplates.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export const {
  setSelectedTemplateId,
  setMatchingThreshold,
  clearTemplateState
} = templateSlice.actions;

// Selectors
export const selectUserTemplates = (state: RootState) => state.templates.userTemplates;
export const selectSelectedTemplateId = (state: RootState) => state.templates.selectedTemplateId;
export const selectMatchingThreshold = (state: RootState) => state.templates.matchingThreshold;
export const selectTemplateLoading = (state: RootState) => state.templates.loading;
export const selectTemplateError = (state: RootState) => state.templates.error;

export default templateSlice.reducer; 