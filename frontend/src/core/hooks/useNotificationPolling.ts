import { useEffect } from 'react';
import { useAppDispatch } from '@core/hooks/redux';
import { fetchNotifications } from '@core/store/slices/notificationsSlice';

const POLL_INTERVAL_MS = 30000; // 30 seconds

export const useNotificationPolling = () => {
  const dispatch = useAppDispatch();

  useEffect(() => {
    // initial load
    dispatch(fetchNotifications());
    const id = setInterval(() => dispatch(fetchNotifications()), POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [dispatch]);
}; 