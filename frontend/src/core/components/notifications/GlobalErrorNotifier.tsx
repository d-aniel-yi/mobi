import { useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { clearError } from '@core/store/slices/appSlice';
import { addOrUpdateNotification } from '@core/store/slices/notificationsSlice';

/**
 * GlobalErrorNotifier
 * -------------------
 * Watches the `app.error` field inside Redux. Whenever a non-null error appears,
 * it converts that error into a notification entry and then clears the error so
 * that the old inline ErrorAlert UI is no longer used.
 */
const GlobalErrorNotifier: React.FC = () => {
  const error = useAppSelector(state => state.app.error);
  const dispatch = useAppDispatch();
  const lastErrorRef = useRef<string | null>(null);

  useEffect(() => {
    if (error && error !== lastErrorRef.current) {
      lastErrorRef.current = error;
      // Push the error into the notifications system
      dispatch(addOrUpdateNotification({
        id: `err-${Date.now()}`,
        message: error,
        type: 'client_error',
        severity: 'error',
        is_read: false,
        created_at: new Date().toISOString(),
      }));
      // Clear the error so it doesn't render elsewhere
      dispatch(clearError());
    }
  }, [error, dispatch]);

  return null;
};

export default GlobalErrorNotifier; 