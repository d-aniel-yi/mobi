import React, { useState } from 'react';
import { IconButton, Badge, Popover, Box, Typography, List, ListItem, ListItemText, ListItemSecondaryAction, Button, CircularProgress } from '@mui/material';
import NotificationsIcon from '@mui/icons-material/Notifications';
import CheckIcon from '@mui/icons-material/Check';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { selectUnreadCount, selectNotifications, markAllNotificationsRead, markNotificationRead } from '@core/store/slices/notificationsSlice';

export const NotificationBell: React.FC = () => {
  const dispatch = useAppDispatch();
  const unreadCount = useAppSelector(selectUnreadCount);
  const notifications = useAppSelector(selectNotifications);
  const loading = useAppSelector((s: any) => s.notifications.loading);

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  const handleOpen = (e: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(e.currentTarget);
    if (unreadCount > 0) {
      dispatch(markAllNotificationsRead());
    }
  };

  const handleClose = () => setAnchorEl(null);

  return (
    <>
      <IconButton color="inherit" onClick={handleOpen} size="large">
        <Badge badgeContent={unreadCount} color="error">
          <NotificationsIcon />
        </Badge>
      </IconButton>
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ width: 300 }}
      >
        <Box sx={{ p: 2, minWidth: 280 }}>
          <Typography variant="h6" gutterBottom>
            Notifications
          </Typography>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
              <CircularProgress size={24} />
            </Box>
          ) : notifications.length === 0 ? (
            <Typography variant="body2">No notifications</Typography>
          ) : (
            <List dense>
              {notifications.slice(0, 20).map((n: any) => (
                <ListItem key={n.id} selected={!n.is_read} alignItems="flex-start">
                  <ListItemText primary={n.message} secondary={new Date(n.created_at).toLocaleString()} />
                  {!n.is_read && (
                    <ListItemSecondaryAction>
                      <IconButton edge="end" size="small" onClick={() => dispatch(markNotificationRead(n.id))}>
                        <CheckIcon fontSize="small" />
                      </IconButton>
                    </ListItemSecondaryAction>
                  )}
                </ListItem>
              ))}
            </List>
          )}
          {unreadCount > 0 && (
            <Button fullWidth size="small" onClick={() => dispatch(markAllNotificationsRead())}>Mark all as read</Button>
          )}
        </Box>
      </Popover>
    </>
  );
}; 