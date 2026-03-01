import React, { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Select, MenuItem, FormControl, InputLabel, Typography, Box, CircularProgress, Alert, Snackbar } from '@mui/material';
import { TreeNode } from '../../hooks/useFileExplorerTree';
import { getAllUsers, shareFolder } from '@services/api';
import type { User } from '@app-types/user';
import { useAppSelector } from '@core/hooks/redux';
interface ShareFolderDialogProps {
  open: boolean;
  onClose: (result?: any) => void;
  folderNode: TreeNode | null;
}
const ShareFolderDialog: React.FC<ShareFolderDialogProps> = ({
  open,
  onClose,
  folderNode
}) => {
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [users, setUsers] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState<boolean>(false);
  const [snackbarOpen, setSnackbarOpen] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState('');
  const currentUserId = useAppSelector(state => state.auth.user?.id);
  useEffect(() => {
    if (open) {
      setSelectedUserId('');
      setError(null);
      setIsSharing(false);
      setUsers([]);
      setLoadingUsers(true);
      getAllUsers().then(fetchedUsers => {
        const filteredUsers = fetchedUsers.filter(user => user.id !== currentUserId);
        setUsers(filteredUsers);
      }).catch(err => {
        console.error("Failed to load users:", err);
        setError('Failed to load users. Please try again.');
      }).finally(() => setLoadingUsers(false));
    }
  }, [open, currentUserId]);
  const handleShare = () => {
    if (!folderNode || !selectedUserId) return;
    setError(null);
    setIsSharing(true);
    const folderPathToShare = folderNode.path === 'root' ? '' : folderNode.path;
    shareFolder(folderPathToShare, selectedUserId).then(response => {
      setSnackbarMessage(response.detail || 'Folder shared successfully!');
      setSnackbarOpen(true);
      onClose(response);
    }).catch(err => {
      console.error("Sharing failed:", err);
      const detail = err.response?.data?.detail || 'Failed to share folder. Please try again.';
      setError(detail);
    }).finally(() => setIsSharing(false));
  };
  const handleCloseSnackbar = () => {
    setSnackbarOpen(false);
  };
  const handleCancel = () => {
    onClose();
  };
  return <>
      <Dialog open={open} onClose={handleCancel} maxWidth="xs" fullWidth>
        <DialogTitle>Share Folder</DialogTitle>
        <DialogContent dividers>
          {folderNode && <Typography gutterBottom>
              Sharing folder: <strong>{folderNode.path === 'root' ? '/' : folderNode.path}</strong> ("{folderNode.name}")
            </Typography>}
          
          {error && <Alert severity="error" sx={{
          mb: 2
        }}>{error}</Alert>}
          
          <FormControl fullWidth margin="normal" disabled={loadingUsers || isSharing}>
            <InputLabel id="select-user-label">Share with User</InputLabel>
            <Select labelId="select-user-label" value={selectedUserId} label="Share with User" onChange={e => setSelectedUserId(e.target.value as string)}>
              {loadingUsers ? <MenuItem value="" disabled>
                  <Box sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1
              }}>
                    <CircularProgress size={20} /> Loading users...
                  </Box>
                </MenuItem> : users.map(user => <MenuItem key={user.id} value={user.id}>
                    {user.username} ({user.id.substring(0, 8)})
                  </MenuItem>)}
              {!loadingUsers && users.length === 0 && <MenuItem value="" disabled>No other users available.</MenuItem>}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancel} disabled={isSharing}>Cancel</Button>
          <Button onClick={handleShare} variant="contained" disabled={!selectedUserId || loadingUsers || isSharing} startIcon={isSharing ? <CircularProgress size={20} color="inherit" /> : null}>
            Share
          </Button>
        </DialogActions>
      </Dialog>
      
      <Snackbar open={snackbarOpen} autoHideDuration={4000} onClose={handleCloseSnackbar} message={snackbarMessage} />
    </>;
};
export default ShareFolderDialog;