import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { INTERACTION_CONFIG, InteractionConfig } from '@core/config/interaction';
import { RootState } from '@core/store';

// Define the initial state for settings
interface SettingsState {
  interactionConfig: InteractionConfig;
  loading: boolean;
  error: string | null;
}

// Helper to load settings from localStorage
const loadConfigFromStorage = (): InteractionConfig => {
  try {
    const savedConfig = localStorage.getItem('interactionConfig');
    if (savedConfig) {
      const parsedConfig = JSON.parse(savedConfig);
      return {
        ...INTERACTION_CONFIG,
        // Fallback for any missing properties
        ...parsedConfig
      };
    }
  } catch (e) {
    console.error('Failed to load settings from localStorage:', e);
  }
  return INTERACTION_CONFIG;
};
const initialState: SettingsState = {
  interactionConfig: INTERACTION_CONFIG,
  // Will be overridden by loadSavedConfig action
  loading: false,
  error: null
};

// Async thunk to save settings to an API (we'll mock this for now)
export const saveSettingsToApi = createAsyncThunk('settings/saveToApi', async (config: InteractionConfig, {
  rejectWithValue
}) => {
  try {
    // In a real app, you would save to an API here
    // For now, we'll just simulate a successful API call

    // Store in localStorage as a fallback mechanism
    localStorage.setItem('interactionConfig', JSON.stringify(config));

    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500));
    return config;
  } catch (error) {
    return rejectWithValue('Failed to save settings');
  }
});

// Create the settings slice
const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    // Update interaction config in local state
    updateInteractionConfig: (state, action: PayloadAction<InteractionConfig>) => {
      state.interactionConfig = action.payload;
      // Also save to localStorage for persistence
      try {
        localStorage.setItem('interactionConfig', JSON.stringify(action.payload));
      } catch (e) {
        console.error('Failed to save settings to localStorage:', e);
      }
    },
    // Reset to defaults
    resetInteractionConfig: state => {
      state.interactionConfig = INTERACTION_CONFIG;
      localStorage.removeItem('interactionConfig');
    },
    // Load saved config (from localStorage)
    loadSavedConfig: state => {
      state.interactionConfig = loadConfigFromStorage();
    }
  },
  extraReducers: builder => {
    builder.addCase(saveSettingsToApi.pending, state => {
      state.loading = true;
      state.error = null;
    }).addCase(saveSettingsToApi.fulfilled, (state, action) => {
      state.loading = false;
      state.interactionConfig = action.payload;
    }).addCase(saveSettingsToApi.rejected, (state, action) => {
      state.loading = false;
      state.error = action.payload as string;
    });
  }
});

// Export actions
export const {
  updateInteractionConfig,
  resetInteractionConfig,
  loadSavedConfig
} = settingsSlice.actions;

// Export selectors
export const selectInteractionConfig = (state: RootState) => state.settings.interactionConfig;
export default settingsSlice.reducer;