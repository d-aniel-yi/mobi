import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
interface MSOPDeleteDialogProps {
  open: boolean;
  msopName: string;
  onClose: () => void;
  onConfirm: () => void;
  loading?: boolean; // Optional loading state for confirm button
}
const MSOPDeleteDialog: React.FC<MSOPDeleteDialogProps> = ({
  open,
  msopName,
  onClose,
  onConfirm,
  loading = false // Default to false
}) => {
  return <Dialog open={open} onClose={onClose} aria-labelledby="delete-msop-dialog-title" aria-describedby="delete-msop-dialog-description">
            <DialogTitle id="delete-msop-dialog-title">
                Confirm Deletion
            </DialogTitle>
            <DialogContent>
                <DialogContentText id="delete-msop-dialog-description">
                    Are you sure you want to delete the mSOP named "{msopName}"? 
                    This action cannot be undone.
                    {/* TODO: Add warning if mSOP is used in active tasks (Story 1.3 SC11) */}
                </DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} color="primary" disabled={loading}>
                    Cancel
                </Button>
                <Button onClick={onConfirm} color="error" variant="contained" disabled={loading}>
                    {loading ? 'Deleting...' : 'Delete'}
                </Button>
            </DialogActions>
        </Dialog>;
};
export default MSOPDeleteDialog;