import { createSlice, PayloadAction, createAsyncThunk, createSelector } from '@reduxjs/toolkit';
import { RootState } from '@core/store'; // Assuming index.ts exports RootState
import type { AppDispatch } from '@core/store'; // Import AppDispatch type

// Import API functions and related types
import { apiStartTask, apiGetTaskStatus, TaskCreateRequest, TaskStatusResponse, apiCancelTask, apiStartTemplateMatchTask, TaskCreatedResponse } from '@services/api';
import { RecognizeWithTemplateTaskRequest } from '../../../types/feature_recognition';


// Define the structure for a single task
export interface Task {
  id: string;
  type: string; // e.g., 'threshold', 'adjust', 'template_match'
  status: 'PENDING' | 'STARTED' | 'PROGRESS' | 'SUCCESS' | 'FAILURE' | 'REVOKED';
  progress?: {
    current?: number;
    total?: number;
    progress?: number; // Percentage
    processing_filename?: string; // For template matching task: filename of current image
    last_processed?: string;      // For any task: ID of the last item processed
    status_message?: string;      // For template matching: e.g., "Skipped: filename.jpg"
    matches_in_current?: number;  // For template matching: matches in the current image
    total_matches_found?: number; // For template matching: cumulative matches found
  } | null;
  result?: any | null; // Store results on SUCCESS
  error?: {
    // Store error details on FAILURE
    type?: string;
    message?: string;
  } | null;
  createdAt: string; // ISO string timestamp when task was added locally
  updatedAt: string; // ISO string timestamp when task state was last updated
}

// Define the state structure for the task slice
export interface TasksState {
  tasks: Record<string, Task>; // Dictionary of tasks keyed by task ID
}

// Define the initial state
const initialState: TasksState = {
  tasks: {}
};

// --- Async Thunks ---

// Thunk to start a new batch task
export const startBatchTask = createAsyncThunk<
// Return type of the payload creator
{
  id: string;
  type: string;
} | undefined,
// First argument to the payload creator
TaskCreateRequest,
// ThunkAPI config
{
  rejectValue: string;
} // Define rejectValue type for error handling
>('tasks/startBatch', async (taskData, {
  dispatch,
  rejectWithValue
}) => {
  const response = await apiStartTask(taskData);
  if (response.success && response.data) {
    const taskPayload = {
      id: response.data.task_id,
      type: taskData.task_type
    };
    // Dispatch taskAdded immediately to update UI state to PENDING
    dispatch(taskAdded(taskPayload));
    // Return essential info (could be the full response if needed)
    return taskPayload;
  } else {
    // Handle API error
    console.error('Failed to start task:', response.error);
    return rejectWithValue(response.error || 'Failed to start task');
  }
});

// New Thunk to start a template matching task
export const startTemplateMatchingTask = createAsyncThunk<
  // Return type of the payload creator
  { id: string; type: string; }, // Consistent with startBatchTask
  // First argument to the payload creator
  RecognizeWithTemplateTaskRequest,
  // ThunkAPI config
  {
    dispatch: AppDispatch; // Ensure dispatch type is correct
    rejectValue: string; // Define rejectValue type for error handling
  }
>(
  'tasks/startTemplateMatch',
  async (taskData, { dispatch, rejectWithValue }) => {
    const response = await apiStartTemplateMatchTask(taskData);
    if (response.success && response.data) {
      const taskInfo = {
        id: response.data.task_id,
        type: 'template_match' // Specific type for these tasks
      };
      // Dispatch taskAdded immediately to update UI state to PENDING
      dispatch(taskAdded(taskInfo));
      return taskInfo; // Return essential info for the listener
    } else {
      // Handle API error
      console.error('Failed to start template matching task:', response.error);
      return rejectWithValue(response.error || 'Failed to start template matching task');
    }
  }
);

// Thunk to fetch the status of a single task
export const fetchTaskStatus = createAsyncThunk<
// Return type
TaskStatusResponse | undefined,
// Argument type
string,
// taskId
// ThunkAPI config
{
  rejectValue: string;
}>('tasks/fetchStatus', async (taskId, {
  dispatch,
  rejectWithValue
}) => {
  const response = await apiGetTaskStatus(taskId);
  if (response.success && response.data) {
    // Dispatch taskUpdated with the full status details
    dispatch(taskUpdated({
      id: response.data.task_id,
      status: response.data.status,
      progress: response.data.progress,
      result: response.data.result,
      error: response.data.error
      // Note: backend response doesn't include type, it's known when added
    }));
    return response.data; // Return the fetched status data
  } else {
    // Handle API error (e.g., task ID not found, server error)
    console.error(`Failed to fetch status for task ${taskId}:`, response.error);
    // Optionally dispatch an update to mark task as potentially errored if fetch fails
    // dispatch(taskUpdated({ id: taskId, status: 'FAILURE', error: { message: response.error || 'Failed to fetch status'} }));
    return rejectWithValue(response.error || `Failed to fetch status for task ${taskId}`);
  }
});

// Thunk to cancel a running task
export const cancelTask = createAsyncThunk<
// Return type (can be void or a confirmation object if API returns one)
void,
// Argument type
string,
// taskId
// ThunkAPI config
{
  dispatch: AppDispatch;
  rejectValue: string;
} // Ensure dispatch type is correct
>('tasks/cancelTask', async (taskId, {
  dispatch,
  rejectWithValue
}) => {
  // Log start
  const response = await apiCancelTask(taskId);
  if (response.success) {
    // Cancellation request sent, now fetch the updated status to get REVOKED state
    // We use a small delay to give backend/Celery time to update the status hopefully
    await new Promise(resolve => setTimeout(resolve, 250)); // Small delay (optional)
    await dispatch(fetchTaskStatus(taskId));
  } else {
    console.error(`Failed to cancel task ${taskId}:`, response.error);
    // Optionally dispatch an update to show cancellation failed in UI
    // dispatch(taskUpdated({ id: taskId, error: { message: response.error || 'Failed to cancel task' } }));
    return rejectWithValue(response.error || `Failed to cancel task ${taskId}`);
  }
});

// Create the slice
const taskSlice = createSlice({
  name: 'tasks',
  initialState,
  reducers: {
    // Action to add a new task (typically when POST /tasks returns)
    taskAdded: (state, action: PayloadAction<Pick<Task, 'id' | 'type'>>) => {
      const now = new Date().toISOString();
      if (!state.tasks[action.payload.id]) {
        // Avoid overwriting if thunk dispatches twice somehow
        state.tasks[action.payload.id] = {
          ...action.payload,
          status: 'PENDING',
          progress: null,
          result: null,
          error: null,
          createdAt: now,
          updatedAt: now
        };
      }
    },
    // Action to update an existing task's status, progress, result, or error
    taskUpdated: (state, action: PayloadAction<Pick<Task, 'id'> & Partial<Omit<Task, 'id' | 'createdAt'>>>) => {
      const task = state.tasks[action.payload.id];
      if (task) {
        Object.assign(task, action.payload); // Merge updates
        task.updatedAt = new Date().toISOString();
      }
    },
    // Action to remove a task (e.g., user dismisses a completed/failed task)
    taskRemoved: (state, action: PayloadAction<{
      id: string;
    }>) => {
      delete state.tasks[action.payload.id];
    },
    // Action to clear all completed/failed/revoked tasks
    clearInactiveTasks: state => {
      state.tasks = Object.fromEntries(Object.entries(state.tasks).filter(([, task]) => task.status === 'PENDING' || task.status === 'STARTED' || task.status === 'PROGRESS'));
    }
  }
});

// Export actions
export const {
  taskAdded,
  taskUpdated,
  taskRemoved,
  clearInactiveTasks
} = taskSlice.actions;

// Export selectors
export const selectAllTasks = (state: RootState): Task[] => Object.values(state.tasks.tasks);
export const selectTaskById = (state: RootState, taskId: string): Task | undefined => state.tasks.tasks[taskId];
export const selectActiveTasks = (state: RootState): Task[] => Object.values(state.tasks.tasks).filter((task): task is Task => task.status === 'PENDING' || task.status === 'STARTED' || task.status === 'PROGRESS');

export const selectActiveTaskCount = createSelector(
  [selectActiveTasks],
  (activeTasks) => activeTasks.length
);

// Export reducer
export default taskSlice.reducer;