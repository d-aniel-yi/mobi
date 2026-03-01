import React, { useEffect, useState } from 'react';
import { Container, Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, CircularProgress, Alert, IconButton, Select, MenuItem, FormControl, SelectChangeEvent, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Box } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { fetchUsers, updateUserRole, deleteUser, selectAdminUsers, selectAdminLoading, selectAdminError } from '@core/store/slices/adminSlice';
import { User, UserRole } from '@app-types/user';
import { selectCurrentUser } from '@core/store/slices/authSlice';
import TopToolbar, { PanelDefinition as ToolbarPanelDefinition } from '@core/components/layout/TopToolbar';
import { EditorViewId } from '@core/config/layout';
import { MosaicNode } from 'react-mosaic-component';

const AdminUserManagementPage: React.FC = () => {
  const dispatch = useAppDispatch();
  const users = useAppSelector(selectAdminUsers);
  const loading = useAppSelector(selectAdminLoading);
  const error = useAppSelector(selectAdminError);
  const currentUser = useAppSelector(selectCurrentUser);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<User | null>(null);

  useEffect(() => {
    // Fetch users every time the component mounts to ensure data freshness
    dispatch(fetchUsers());
  }, [dispatch]);

  const handleRoleChange = (event: SelectChangeEvent<UserRole>, userId: string) => {
    const newRole = event.target.value as UserRole;
    dispatch(updateUserRole({
      userId,
      role: newRole
    }));
  };

  const handleDeleteClick = (user: User) => {
    setConfirmDeleteUser(user);
  };

  const handleConfirmDelete = () => {
    if (confirmDeleteUser) {
      dispatch(deleteUser(confirmDeleteUser.id));
      setConfirmDeleteUser(null);
    }
  };

  const handleCloseConfirmDialog = () => {
    setConfirmDeleteUser(null);
  };

  if (loading === 'pending' && users.length === 0) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100vh' }}>
        <TopToolbar 
          activeToolType=""
          onToolChange={() => {}}
          isImageLoaded={false}
          currentLayout={null}
          onLayoutChange={() => {}}
          availablePanels={[]}
          isPanelEffectivelyVisible={() => false}
          onTogglePanelVisibility={() => {}}
          onResetLayout={() => {}}
        />
        <Container sx={{ display: 'flex', justifyContent: 'center', mt: 5 }}>
          <CircularProgress />
        </Container>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100vh' }}>
      <TopToolbar 
        activeToolType=""
        onToolChange={() => {}}
        isImageLoaded={false}
        currentLayout={null}
        onLayoutChange={() => {}}
        availablePanels={[]}
        isPanelEffectivelyVisible={() => false}
        onTogglePanelVisibility={() => {}}
        onResetLayout={() => {}}
      />
      <Container maxWidth="lg" sx={{ mt: 4, mb: 4, flexGrow: 1, overflowY: 'auto' }}>
        <Typography variant="h4" component="h1" gutterBottom>
          User Management
        </Typography>
        
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <TableContainer component={Paper}>
          <Table sx={{ minWidth: 650 }} aria-label="user management table">
            <TableHead>
              <TableRow>
                <TableCell>Username</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Created At</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.map((user: User) => <TableRow key={user.id} sx={{
                '&:last-child td, &:last-child th': {
                  border: 0
                }
              }}>
                  <TableCell component="th" scope="row">
                    {user.username}
                    {user.id === currentUser?.id && " (You)"}
                  </TableCell>
                  <TableCell>
                    <FormControl size="small" variant="outlined" sx={{
                      minWidth: 120
                    }}>
                      <Select value={user.role} onChange={e => handleRoleChange(e, user.id)} disabled={user.id === currentUser?.id} // Prevent admin from changing their own role
                      >
                        <MenuItem value={UserRole.ADMIN}>Admin</MenuItem>
                        <MenuItem value={UserRole.ENGINEER}>Engineer</MenuItem>
                        <MenuItem value={UserRole.OPERATOR}>Operator</MenuItem>
                      </Select>
                    </FormControl>
                  </TableCell>
                  <TableCell>{new Date(user.created_at).toLocaleString()}</TableCell>
                  <TableCell align="right">
                    <IconButton aria-label="delete user" color="error" onClick={() => handleDeleteClick(user)} disabled={user.id === currentUser?.id} // Prevent admin from deleting themselves
                    >
                      <DeleteIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Confirmation Dialog */}
        <Dialog
          open={Boolean(confirmDeleteUser)}
          onClose={handleCloseConfirmDialog}
          aria-labelledby="alert-dialog-title"
          aria-describedby="alert-dialog-description"
        >
          <DialogTitle id="alert-dialog-title">{"Confirm User Deletion"}</DialogTitle>
          <DialogContent>
            <DialogContentText id="alert-dialog-description">
              Are you sure you want to delete the user "{confirmDeleteUser?.username}"? This action cannot be undone.
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleCloseConfirmDialog}>Cancel</Button>
            <Button onClick={handleConfirmDelete} color="error" autoFocus>
              Delete
            </Button>
          </DialogActions>
        </Dialog>
      </Container>
    </Box>
  );
};

export default AdminUserManagementPage;