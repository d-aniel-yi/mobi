import React, { useState, useEffect, useCallback } from 'react';
import { Box, Container,
// Import Container
Typography, Button, CircularProgress, Alert, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, IconButton, Snackbar, Tooltip } from '@mui/material';
import { Edit as EditIcon, Delete as DeleteIcon, Visibility as VisibilityIcon, Add as AddIcon // Import AddIcon
} from '@mui/icons-material';
import { MSOPListItem, listMSOPs, deleteMSOP, MSOPCreate, MSOPUpdateData, createMSOP, updateMSOPDetails } from '@services/api';
import MSOPDeleteDialog from '@core/components/dialogs/MSOPDeleteDialog';
import MSOPDetailView from '@core/components/MSOPManagement/MSOPDetailView';
import MSOPEditorDialog from '@core/components/MSOPManagement/MSOPEditorDialog'; // Import the Editor Dialog
import { useNavigate } from 'react-router-dom';
import TopToolbar from '@core/components/layout/TopToolbar';

const MSOPManagementPage: React.FC = () => {
  const [msops, setMsops] = useState<MSOPListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MSOPListItem | null>(null);
  const [viewTargetId, setViewTargetId] = useState<string | null>(null);

  // State for Dialogs
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState<boolean>(false);
  const [editingMsopId, setEditingMsopId] = useState<string | null>(null); // null for create, ID for edit

  // Local Snackbar state
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'warning' | 'info';
  }>({
    open: false,
    message: '',
    severity: 'info'
  });

  // Function to show snackbar
  const showSnackbar = (message: string, severity: 'success' | 'error' | 'warning' | 'info') => {
    setSnackbar({
      open: true,
      message,
      severity
    });
  };
  const fetchMsops = useCallback(async () => {
    setLoading(true);
    setError(null);
    const response = await listMSOPs();
    if (response.success && response.data) {
      setMsops(response.data);
    } else {
      setError(response.error || 'Failed to fetch mSOPs');
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    fetchMsops();
  }, [fetchMsops]);
  const handleEditClick = (msopId: string) => {
    // Set state to open the editor dialog in edit mode
    setEditingMsopId(msopId);
    // setIsCreateDialogOpen(false); // Ensure create dialog isn't open
    // Open Edit Dialog (we'll add state for this if needed, or reuse create dialog state)
    setIsCreateDialogOpen(true); // For now, reuse create dialog state/component for edit
  };
  const handleCreateClick = () => {
    // Set state to open the editor dialog in create mode
    setEditingMsopId(null);
    setIsCreateDialogOpen(true);
  };
  const handleEditorDialogClose = () => {
    setIsCreateDialogOpen(false);
    setEditingMsopId(null); // Clear editing ID when closing
  };
  const handleEditorDialogSaveSuccess = () => {
    handleEditorDialogClose();
    fetchMsops(); // Refresh list
    showSnackbar(`mSOP ${editingMsopId ? 'updated' : 'created'} successfully!`, 'success');
  };
  const handleDeleteClick = (msop: MSOPListItem) => {
    setDeleteTarget(msop);
  };
  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    // Show loading specifically for delete? Or reuse main loading?
    // For simplicity, reuse main loading for now
    setLoading(true);
    setError(null);
    const response = await deleteMSOP(deleteTarget.id);
    setLoading(false);
    if (response.success) {
      setDeleteTarget(null);
      fetchMsops(); // Refresh the list
      showSnackbar('mSOP deleted successfully!', 'success');
    } else {
      const errorMsg = response.error || 'Failed to delete mSOP';
      setError(errorMsg);
      showSnackbar(errorMsg, 'error');
      // Keep dialog open by not setting deleteTarget to null
    }
  };
  const handleViewDetails = (msopId: string) => {
    setViewTargetId(msopId);
  };
  const handleCloseDetailView = () => {
    setViewTargetId(null);
  };

  // This is the ACTUAL save handler that calls the API
  const handleEditorSave = async (saveData: MSOPCreate | MSOPUpdateData, idToUpdate: string | null) => {
    setError(null); // Clear previous errors
    setLoading(true);
    let success = false;
    let message = '';
    try {
      if (idToUpdate) {
        // --- UPDATE LOGIC --- 

        const response = await updateMSOPDetails(idToUpdate, saveData as MSOPUpdateData);
        if (response.success) {
          success = true;
          message = 'mSOP updated successfully!';
        } else {
          setError(response.error || 'Failed to update mSOP');
        }
      } else {
        // --- CREATE LOGIC --- 

        // createMSOP throws on error, returns object on success
        const created = await createMSOP(saveData as MSOPCreate);
        if (created) {
          // Check if creation was successful
          success = true;
          message = 'mSOP created successfully!';
        } // Errors handled by catch block
      }
      if (success) {
        handleEditorDialogSaveSuccess(); // Close dialog, refresh list, show snackbar
        // Overwrite the generic success message with the specific one
        showSnackbar(message, 'success');
      } else {
        // Show error snackbar if API call returned success: false but didn't throw
        showSnackbar(error || 'Failed to save mSOP', 'error');
      }
    } catch (err: any) {
      console.error("Save error:", err);
      const errMsg = err?.response?.data?.detail || err?.message || 'An unexpected error occurred during save.';
      setError(errMsg);
      showSnackbar(errMsg, 'error'); // Show error message
      // Keep editor open on error by not calling handleEditorDialogSaveSuccess
    } finally {
      setLoading(false); // Stop loading indicator regardless of outcome
    }
  };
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
      {/* Use Container for centering and max-width */}
      <Container maxWidth="lg" sx={{ mt: 4, mb: 4, flexGrow: 1, overflowY: 'auto' }}> 
        <Box sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          mb: 2
        }}>
          <Typography variant="h4" gutterBottom sx={{
            mb: 0
          }}>
            Manage mSOPs
          </Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={handleCreateClick}>
            Create New mSOP
          </Button>
        </Box>

        {/* Removed Inline Editor Section */}

        {loading && !isCreateDialogOpen && <Box sx={{
          display: 'flex',
          justifyContent: 'center',
          p: 5
        }}><CircularProgress /></Box>}
        {error && <Alert severity="error" sx={{
          mb: 2
        }}>{error}</Alert>}
        
        {!loading && !error && msops.length === 0 && <Typography sx={{
          textAlign: 'center',
          p: 3,
          color: 'text.secondary'
        }}>
          No mSOPs found. Click "Create New mSOP" to get started.
        </Typography>}

        {!loading && !error && msops.length > 0 && <TableContainer component={Paper}>
          <Table sx={{
            minWidth: 650
          }} aria-label="msop list table">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Target Description</TableCell>
                {/* UPDATED: Header Text */}
                <TableCell>Created By</TableCell> 
                <TableCell align="right">Steps</TableCell>
                <TableCell>Created At</TableCell>
                <TableCell>Updated At</TableCell>
                <TableCell align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {msops.map(msop => <TableRow key={msop.id} hover // Add hover effect
                sx={{
                  '&:last-child td, &:last-child th': {
                    border: 0
                  }
                }}>
                <TableCell component="th" scope="row">
                  {msop.name}
                </TableCell>
                <TableCell>{msop.target_image_description || '-'}</TableCell>
                {/* UPDATED: Display Username */}
                <TableCell>{msop.owner_username}</TableCell> 
                <TableCell align="right">{msop.step_count}</TableCell>
                <TableCell>{new Date(msop.created_at).toLocaleString()}</TableCell>
                <TableCell>{new Date(msop.updated_at).toLocaleString()}</TableCell>
                <TableCell align="center">
                  <Tooltip title="View Details">
                    <IconButton size="small" onClick={() => handleViewDetails(msop.id)}>
                      <VisibilityIcon />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Edit mSOP">
                    <IconButton size="small" onClick={() => handleEditClick(msop.id)}>
                      <EditIcon />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Delete mSOP">
                    <IconButton size="small" onClick={() => handleDeleteClick(msop)}>
                      <DeleteIcon />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>}

        {/* Delete Confirmation Dialog */}
        <MSOPDeleteDialog open={!!deleteTarget} msopName={deleteTarget?.name || ''} onClose={() => setDeleteTarget(null)} onConfirm={handleDeleteConfirm}
          // Pass loading state specific to delete if implemented
          // loading={isDeleting} 
        />

        {/* Detail View Dialog */}
        <MSOPDetailView open={!!viewTargetId} msopId={viewTargetId} onClose={handleCloseDetailView} />

        {/* Editor Dialog (Create/Edit) */}
        <MSOPEditorDialog open={isCreateDialogOpen} msopId={editingMsopId} onClose={handleEditorDialogClose} triggerSave={handleEditorSave} // Ensure this uses the correct API-calling function
        />

        {/* Snackbar for notifications */}
        <Snackbar open={snackbar.open} autoHideDuration={6000} onClose={() => setSnackbar(prev => ({
          ...prev,
          open: false
        }))} anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'center'
        }}>
          <Alert onClose={() => setSnackbar(prev => ({
            ...prev,
            open: false
          }))} severity={snackbar.severity} variant="filled" sx={{
            width: '100%'
          }}>
            {snackbar.message}
          </Alert>
        </Snackbar>
      </Container>
    </Box>
  );
};

export default MSOPManagementPage;