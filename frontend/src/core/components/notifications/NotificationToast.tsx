import React, { useEffect, useRef, useState } from 'react';
import { Snackbar, Alert } from '@mui/material';
import { useAppSelector } from '@core/hooks/redux';
import { selectNotifications } from '@core/store/slices/notificationsSlice';
import type { Notification } from '@app-types/notification';

/**
 * NotificationToast component
 * ---------------------------------
 * Listens for the latest notification in Redux and presents it as a transient
 * snackbar (toast) in the top-right corner of the screen. The toast will
 * automatically disappear after a short delay, mimicking the behavior the
 * design calls for ("a little popup by the notifications icon").
 */
const NotificationToast: React.FC = () => {
  // Pull the full notifications list (newest first) from Redux state
  const notifications = useAppSelector(selectNotifications);

  // Track the last notification we displayed so we don't re-show the same one
  const lastIdRef = useRef<string | null>(null);

  // Skip the very first population of the notifications list (page load)
  const initialLoadHandled = useRef(false);

  // Local piece of state for the notification currently being shown
  const [current, setCurrent] = useState<Notification | null>(null);
  const [open, setOpen] = useState(false);

  // Whenever the notifications array changes, check if there is a new item
  useEffect(() => {
    if (notifications.length === 0) return;

    const newest = notifications[0];

    // If this is the first time we've received notifications after mount,
    // just record it and do NOT show a toast. Prevents replay on refresh.
    if (!initialLoadHandled.current) {
      initialLoadHandled.current = true;
      lastIdRef.current = newest.id;
      return;
    }

    // For subsequent updates, only trigger the toast if the newest ID is new
    if (newest.id !== lastIdRef.current) {
      lastIdRef.current = newest.id;
      setCurrent(newest);
      setOpen(true);
    }
  }, [notifications]);

  const handleClose = (_event?: unknown, reason?: string) => {
    if (reason === 'clickaway') return; // Ignore click-away to let auto-hide do its thing
    setOpen(false);
  };

  if (!current) return null;

  return (
    <Snackbar
      open={open}
      onClose={handleClose}
      autoHideDuration={4000} // 4-second auto-hide
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
    >
      <Alert
        elevation={6}
        variant="filled"
        onClose={handleClose}
        severity={current.severity || 'info'}
        sx={{ width: '100%' }}
      >
        {current.message}
      </Alert>
    </Snackbar>
  );
};

export default NotificationToast; 