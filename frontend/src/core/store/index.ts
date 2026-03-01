import { configureStore } from '@reduxjs/toolkit';
import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import appReducer from '@core/store/slices/appSlice';
import imageReducer from '@core/store/slices/imageListSlice';
import authReducer from '@core/store/slices/authSlice';
import taskReducer, { startBatchTask, fetchTaskStatus, selectTaskById, startTemplateMatchingTask, selectActiveTaskCount, taskAdded, taskUpdated } from '@core/store/slices/taskSlice';
import settingsReducer from '@core/store/slices/settingsSlice';
import adminReducer from '@core/store/slices/adminSlice';
import { ImageMetadata } from '@app-types/image';


// Import reducers from the new slices
import imageListReducer, { imageProcessingComplete } from '@core/store/slices/imageListSlice';
import currentImageReducer, { fetchAndSetCurrentImage } from '@core/store/slices/currentImageSlice';
import folderMeasurementReducer from '@core/store/slices/folderMeasurementSlice';
import templateReducer from '@core/store/slices/templateSlice';
import shortcutReducer from '@core/store/slices/shortcutSlice'; // Added shortcutReducer
import { shortcutPersistenceMiddleware } from '@core/store/middleware/shortcutPersistenceMiddleware';
import notificationsReducer, { addOrUpdateNotification } from '@core/store/slices/notificationsSlice';
import labelClassesReducer from '@core/store/slices/labelClassSlice';

import { startPolling, stopPolling } from '@core/services/taskPollingService';

// --- Listener Middleware Setup ---
const listenerMiddleware = createListenerMiddleware();

// Define an interface for the items in taskStatus.result.details
interface TaskResultDetailItem {
  image_id: string;
  status: string;
  matches_found?: number; // Optional, as it's part of the backend structure
  // Add any other properties that might exist on 'detail' objects
}

// Helper function for polling delay
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const POLLING_INTERVAL = 2000; // Poll every 2 seconds
const MAX_POLLING_ATTEMPTS = 30; // Stop polling after 1 minute (30 * 2s)

// Listener to START polling when a task is initiated
listenerMiddleware.startListening({
  matcher: isAnyOf(startBatchTask.fulfilled, startTemplateMatchingTask.fulfilled),
  effect: async (action, listenerApi) => {
    const taskId = action.payload?.id;
    if (!taskId) return;

    console.log(`[Listener] Task ${taskId} initiated. Starting polling.`);

    // Use fork to run the polling loop in the background
    const pollingTask = listenerApi.fork(async (forkApi) => {
      let attempts = 0;
      while (attempts < MAX_POLLING_ATTEMPTS) {
        attempts++;
        // console.log(`[Polling ${taskId}] Attempt ${attempts}/${MAX_POLLING_ATTEMPTS}. Fetching status...`); // Keep this for debugging if needed
        await delay(POLLING_INTERVAL);
        
        if (forkApi.signal.aborted) {
          console.log(`[Polling ${taskId}] Aborted.`);
          break;
        }

        // Fetch the latest task status FIRST
        console.log(`[Polling ${taskId}] Attempt ${attempts}/${MAX_POLLING_ATTEMPTS}. Dispatching fetchTaskStatus...`);
        await listenerApi.dispatch(fetchTaskStatus(taskId));
        
        // THEN get the task state after fetchStatusAction has potentially updated it
        const taskState = selectTaskById(listenerApi.getState() as RootState, taskId);

        if (taskState) {
          console.log(`[Polling ${taskId}] Current task state: ${taskState.status}`);
          if (taskState.status === 'SUCCESS' || taskState.status === 'FAILURE' || taskState.status === 'REVOKED') {
            console.log(`[Polling ${taskId}] Task reached terminal state: ${taskState.status}. Stopping poll.`);
            break; // Exit the loop
          }
        } else {
          // Task not found in state. This could be a problem if it persists.
          console.warn(`[Polling ${taskId}] Task not found in state during poll attempt ${attempts}. This might indicate an issue if it happens repeatedly.`);
          // We continue polling up to MAX_POLLING_ATTEMPTS. If the task never appears, the loop will naturally end.
        }
      }
      if (attempts >= MAX_POLLING_ATTEMPTS) {
          console.warn(`[Polling ${taskId}] Max polling attempts reached. Stopping poll.`);
      }
    });

    // Optional: Store the polling task handle if we need to manually cancel it later
    // listenerApi.unsubscribe(); // Example: If you need to stop listening immediately under some condition
  }
});

// Listener to HANDLE task SUCCESS when status is fetched
listenerMiddleware.startListening({
  matcher: isAnyOf(fetchTaskStatus.fulfilled),
  effect: async (action, listenerApi) => {
    const taskStatus = action.payload;
    if (!taskStatus || taskStatus.status !== 'SUCCESS') {
      return; // Only interested in successful tasks
    }

    console.log(`[Listener] Task ${taskStatus.task_id} succeeded.`);

    const state = listenerApi.getState() as RootState;
    const currentImageId = state.currentImage.currentImage?.id;

    let itemsToProcess: Array<{ image_id?: string; status?: string; [key: string]: any }> = [];

    // First, try to get items from taskStatus.result.results (existing logic)
    if (taskStatus.result && 
        typeof taskStatus.result === 'object' && 
        Array.isArray(taskStatus.result.results) &&
        taskStatus.result.results.length > 0) {
      itemsToProcess = taskStatus.result.results;
      console.log(`[Listener] Task ${taskStatus.task_id} processing items from 'result.results'.`);
    } 
    // If 'results' is not found or empty, try 'result.details' (new logic for template matching)
    else if (taskStatus.result &&
             typeof taskStatus.result === 'object' &&
             Array.isArray(taskStatus.result.details) &&
             taskStatus.result.details.length > 0) {
      itemsToProcess = taskStatus.result.details.map((detail: TaskResultDetailItem) => ({
        ...detail, // Spread existing detail properties
        // Normalize the status: 'processed' from template matching task means success for that image
        status: detail.status === 'processed' ? 'success' : detail.status 
      }));
      console.log(`[Listener] Task ${taskStatus.task_id} processing items from 'result.details'.`);
    }

    if (itemsToProcess.length > 0) {
        for (const item of itemsToProcess) {
            // Ensure item is an object and has an image_id
            if (item && typeof item === 'object' && item.image_id) {
                // Check for 'success' status (normalized from 'processed' if coming from 'details')
                if (item.status === 'success') {
                    console.log(`[Listener] Found successful image_id in task result: ${item.image_id}`);

                    // Dispatch imageProcessingComplete to imageListSlice.
                    listenerApi.dispatch(imageProcessingComplete({ imageId: item.image_id }));

                    // If this processed image is the currently active image,
                    // dispatch fetchAndSetCurrentImage thunk from currentImageSlice.
                    if (currentImageId && item.image_id === currentImageId) {
                        console.log(`[Listener] Task ${taskStatus.task_id} succeeded for CURRENT image ${item.image_id}. Dispatching fetchAndSetCurrentImage.`);
                        // Adding a small delay to give the backend a moment to ensure new measurements are queryable
                        await delay(250); // 250ms delay
                        listenerApi.dispatch(fetchAndSetCurrentImage(item.image_id)); 
                    }
                } else {
                    console.warn(`[Listener] Task ${taskStatus.task_id} item had status ${item?.status} for image ${item.image_id}. Skipping effects for this item.`);
                }
            } else {
                 console.warn(`[Listener] Task ${taskStatus.task_id} item is invalid or missing image_id. Skipping.`, item);
            }
        }
    } else {
        console.warn(`[Listener] Task ${taskStatus.task_id} succeeded but no processable items found in result.results or result.details. Cannot determine affected image ID(s).`, taskStatus.result);
    }
  }
});

// Listener to CREATE notification when a task is added/started
listenerMiddleware.startListening({
  actionCreator: taskAdded,
  effect: async (action, listenerApi) => {
    const { id: taskId, type } = action.payload;
    // Human-readable mapping (extend as needed)
    const typeMap: Record<string, string> = {
      adjust: 'Applying brightness / contrast',
      threshold: 'Applying threshold',
      rotate: 'Rotating images',
      template_match: 'Template matching',
    };
    const baseMsg = typeMap[type] || `${type} task`;
    listenerApi.dispatch(addOrUpdateNotification({
      id: `task-${taskId}`,
      message: `${baseMsg} in progress…`,
      type: 'task_progress',
      severity: 'info',
      is_read: false,
      created_at: new Date().toISOString(),
    }));
  }
});

// Listener to UPDATE notification when task status changes to terminal state
listenerMiddleware.startListening({
  actionCreator: taskUpdated,
  effect: async (action, listenerApi) => {
    const { id: taskId, status, error } = action.payload as any;
    if (!status) return;
    if (status === 'SUCCESS') {
      listenerApi.dispatch(addOrUpdateNotification({
        id: `task-${taskId}-done`,
        message: 'Task completed successfully',
        type: 'task_complete',
        severity: 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      }));
    } else if (status === 'FAILURE' || status === 'REVOKED') {
      listenerApi.dispatch(addOrUpdateNotification({
        id: `task-${taskId}-failed`,
        message: error?.message || 'Task failed',
        type: 'task_failed',
        severity: 'error',
        is_read: false,
        created_at: new Date().toISOString(),
      }));
    }
  }
});

// --- End Listener Middleware Setup ---

export const store = configureStore({
  reducer: {
    app: appReducer,
    image: imageReducer,
    auth: authReducer,
    tasks: taskReducer,
    settings: settingsReducer,
    admin: adminReducer,
    imageList: imageListReducer,
    currentImage: currentImageReducer,
    folderMeasurement: folderMeasurementReducer,
    templates: templateReducer,
    shortcuts: shortcutReducer,
    notifications: notificationsReducer,
    labelClasses: labelClassesReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().prepend(
      listenerMiddleware.middleware,
      shortcutPersistenceMiddleware.middleware
    ),
  devTools: true
});

// --- Global Task Polling Subscription ---
let currentActiveTaskCount = selectActiveTaskCount(store.getState());

const handleChange = () => {
  const previousTaskCount = currentActiveTaskCount;
  const newActiveTaskCount = selectActiveTaskCount(store.getState());

  // Update the current count for the next run
  currentActiveTaskCount = newActiveTaskCount;

  // Compare previous and new counts to decide on action
  if (previousTaskCount === 0 && newActiveTaskCount > 0) {
    console.log('[Polling] Active tasks detected. Starting global poller.');
    startPolling(store.dispatch, store.getState);
  } else if (previousTaskCount > 0 && newActiveTaskCount === 0) {
    console.log('[Polling] No active tasks. Stopping global poller.');
    stopPolling();
  }
};

store.subscribe(handleChange);
// --- End Global Task Polling Subscription ---

export type AppDispatch = typeof store.dispatch;
export type RootState = ReturnType<typeof store.getState>;
