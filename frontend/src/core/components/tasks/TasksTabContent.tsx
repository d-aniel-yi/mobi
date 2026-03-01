import React from 'react';
import { Box, Typography, List, ListItem, ListItemText, ListItemIcon, Divider, LinearProgress, IconButton, Tooltip, Snackbar, Alert } from '@mui/material';
import TaskIcon from '@mui/icons-material/Assignment';
import DoneIcon from '@mui/icons-material/Done';
import PendingIcon from '@mui/icons-material/PendingActions';
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import CancelIcon from '@mui/icons-material/Cancel';
import DeleteIcon from '@mui/icons-material/Delete';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { selectAllTasks, taskRemoved, Task, cancelTask } from '@core/store/slices/taskSlice';

const getStatusIcon = (status: Task['status'], result: Task['result']) => {
  if (status === 'SUCCESS' && result?.status === 'CANCELLED_BY_FLAG') {
    return <CancelOutlinedIcon fontSize="small" color="warning" />;
  }
  switch (status) {
    case 'PENDING':
      return <PendingIcon fontSize="small" color="action" />;
    case 'STARTED':
    case 'PROGRESS':
      return <PlayCircleOutlineIcon fontSize="small" color="primary" />;
    case 'SUCCESS':
      return <DoneIcon fontSize="small" color="success" />;
    case 'FAILURE':
      return <ErrorOutlineIcon fontSize="small" color="error" />;
    case 'REVOKED':
      return <CancelIcon fontSize="small" color="disabled" />;
    default:
      return <TaskIcon fontSize="small" color="action" />;
  }
};

const formatTaskDetails = (task: Task): string => {
  if (task.status === 'SUCCESS' && task.result?.status === 'CANCELLED_BY_FLAG') {
    const processed = task.result?.processed ?? '?';
    const total = task.result?.total ?? '?';
    return `Cancelled by user (${processed}/${total} processed)`;
  }
  switch (task.status) {
    case 'PENDING':
      return 'Waiting...';
    case 'STARTED':
      return 'Started...';
    case 'PROGRESS':
      if (task.progress) {
        const {
          progress,
          current,
          total,
          processing_filename,
          last_processed,
          status_message,
        } = task.progress;

        let itemName = '';
        if (processing_filename) {
          itemName = ` ${processing_filename}`;
        } else if (last_processed && typeof last_processed === 'string') {
          itemName = ` (Item ID: ${last_processed.substring(0, 8)}...)`;
        }

        let progressString = 'Processing...';
        if (progress !== undefined) {
          progressString = `${progress}% complete`;
        }
        
        const countString = (current !== undefined && total !== undefined) ? ` (${current}/${total})` : '';
        
        if (status_message) {
          return `${status_message}${itemName}${countString} - ${progressString}`;
        }
        
        return `${progressString}${itemName}${countString}`;
      }
      return 'Processing...';
    case 'SUCCESS':
      return `Completed at ${new Date(task.updatedAt).toLocaleTimeString()}`;
    case 'FAILURE':
      return `Failed: ${task.error?.message || 'Unknown error'}`;
    case 'REVOKED':
      return 'Cancelled';
    default:
      return '';
  }
};

const TasksTabContent: React.FC = () => {
  const dispatch = useAppDispatch();
  const allTasks = useAppSelector(selectAllTasks);
  const [snackbar, setSnackbar] = React.useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info' | 'warning';
  }>({
    open: false,
    message: '',
    severity: 'info'
  });

  const sortedTasks = [...allTasks].sort((a, b) => {
    const isActiveA = a.status === 'PENDING' || a.status === 'STARTED' || a.status === 'PROGRESS';
    const isActiveB = b.status === 'PENDING' || b.status === 'STARTED' || b.status === 'PROGRESS';
    if (isActiveA && !isActiveB) return -1;
    if (!isActiveA && isActiveB) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const handleRemoveTask = (taskId: string) => {
    dispatch(taskRemoved({
      id: taskId
    }));
  };

  const handleCancelTask = async (taskId: string, currentStatus: Task['status']) => {
    if (['SUCCESS', 'FAILURE', 'REVOKED'].includes(currentStatus)) {
      setSnackbar({
        open: true,
        message: `Cannot cancel task - it is already ${currentStatus.toLowerCase()}`,
        severity: 'warning'
      });
      return;
    }
    try {
      await dispatch(cancelTask(taskId)).unwrap();
      setSnackbar({
        open: true,
        message: 'Cancellation request sent',
        severity: 'success'
      });
    } catch (error) {
      setSnackbar({
        open: true,
        message: `Failed to cancel task: ${error}`,
        severity: 'error'
      });
    }
  };

  const handleSnackbarClose = () => {
    setSnackbar(prev => ({
      ...prev,
      open: false
    }));
  };

  return <Box sx={{
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    p: 1
  }}>
      <Box sx={{
      flexGrow: 1,
      overflowY: 'auto'
    }}>
        {sortedTasks.length === 0 ? <Typography variant="body2" color="text.secondary" sx={{
        textAlign: 'center',
        mt: 2
      }}>
            No tasks yet.
          </Typography> : <List dense>
            {sortedTasks.map(task => <React.Fragment key={task.id}>
                <ListItem disablePadding secondaryAction={task.status === 'PENDING' || task.status === 'STARTED' || task.status === 'PROGRESS' ? <Tooltip title="Cancel Task">
                        <IconButton edge="end" aria-label="cancel" onClick={() => handleCancelTask(task.id, task.status)} size="small">
                          <CancelOutlinedIcon fontSize="inherit" color="warning" />
                        </IconButton>
                      </Tooltip> : task.status === 'SUCCESS' || task.status === 'FAILURE' || task.status === 'REVOKED' ? <Tooltip title="Remove Task from List">
                        <IconButton edge="end" aria-label="remove" onClick={() => handleRemoveTask(task.id)} size="small">
                          <DeleteIcon fontSize="inherit" />
                        </IconButton>
                      </Tooltip> : null}>
                  <ListItemIcon sx={{
              minWidth: 40,
              pl: 1
            }}>
                    {getStatusIcon(task.status, task.result)}
                  </ListItemIcon>
                  <ListItemText primary={`${task.type.charAt(0).toUpperCase() + task.type.slice(1)} Task`} secondary={formatTaskDetails(task)} secondaryTypographyProps={{
              noWrap: true,
              variant: 'caption'
            }} />
                </ListItem>
                {task.status === 'PROGRESS' && task.progress?.progress !== undefined && <Box sx={{
            width: 'calc(100% - 16px)',
            ml: 'auto',
            mr: '16px',
            mb: 1
          }}>
                     <LinearProgress variant="determinate" value={task.progress.progress} />
                  </Box>}
                <Divider variant="inset" component="li" sx={{
            ml: 7
          }} /> 
              </React.Fragment>)}
          </List>}
      </Box>
      <Snackbar open={snackbar.open} autoHideDuration={6000} onClose={handleSnackbarClose} anchorOrigin={{
      vertical: 'bottom',
      horizontal: 'center'
    }}>
        <Alert onClose={handleSnackbarClose} severity={snackbar.severity} variant="filled" sx={{
        width: '100%'
      }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>;
};

export default TasksTabContent;