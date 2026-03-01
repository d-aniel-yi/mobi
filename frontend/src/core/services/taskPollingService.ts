import { AnyAction, ThunkDispatch } from '@reduxjs/toolkit';
import { fetchTaskStatus, selectActiveTasks } from '@core/store/slices/taskSlice';
import { RootState } from '@core/store';

let intervalId: NodeJS.Timeout | null = null;
const POLLING_INTERVAL_MS = 5000;

type AppDispatch = ThunkDispatch<RootState, unknown, AnyAction>;

/**
 * Starts polling for active task statuses.
 * The poller is idempotent and will not start if it's already running.
 * @param dispatch - The Redux store's dispatch function.
 * @param getState - The Redux store's getState function.
 */
export const startPolling = (dispatch: AppDispatch, getState: () => RootState) => {
  if (intervalId) {
    return; // Poller is already running
  }

  const poll = () => {
    const state = getState();
    const activeTasks = selectActiveTasks(state);

    if (activeTasks.length > 0) {
      activeTasks.forEach(task => {
        dispatch(fetchTaskStatus(task.id));
      });
    } else {
      // This is a safeguard. The main logic to stop polling should be in the store subscriber.
      // If there are no active tasks, we can stop the interval immediately.
      stopPolling();
    }
  };

  // Run once immediately, then start the interval
  poll();
  intervalId = setInterval(poll, POLLING_INTERVAL_MS);
};

/**
 * Stops the task status poller.
 */
export const stopPolling = () => {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}; 