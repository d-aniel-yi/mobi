import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { LabelClass } from '@app-types/label-class';
import { apiGet } from '@services/api';

interface LabelClassState {
  labelClasses: LabelClass[];
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: LabelClassState = {
  labelClasses: [],
  status: 'idle',
  error: null,
};

export const fetchLabelClasses = createAsyncThunk('labelClasses/fetchLabelClasses', async (_, { rejectWithValue }) => {
  try {
    const response = await apiGet<{ classes: LabelClass[] }>('/api/v1/label-classes/');
    if (response.success && response.data) {
      return response.data.classes;
    }
    return rejectWithValue(response.error || 'Failed to fetch label classes');
  } catch (error: any) {
    return rejectWithValue(error.message || 'An unknown error occurred');
  }
});

const labelClassSlice = createSlice({
  name: 'labelClasses',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchLabelClasses.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchLabelClasses.fulfilled, (state, action: PayloadAction<LabelClass[]>) => {
        state.status = 'succeeded';
        state.labelClasses = action.payload;
      })
      .addCase(fetchLabelClasses.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload as string;
      });
  },
});

export default labelClassSlice.reducer;
