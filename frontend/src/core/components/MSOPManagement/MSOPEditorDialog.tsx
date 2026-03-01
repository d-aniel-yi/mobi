import React from 'react';
import { Dialog, DialogTitle, DialogContent,
// DialogActions, // Actions are likely handled within MSOPEditor
IconButton, Box } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import MSOPEditor from '@core/components/MSOPManagement/MSOPEditor'; // Assuming editor is in the same directory
import { MSOPCreate, MSOPUpdateData } from '@services/api'; // Adjust path as needed

interface MSOPEditorDialogProps {
  open: boolean;
  msopId: string | null; // null for create, ID for edit
  onClose: () => void;
  // Rename prop: Parent provides the save handler
  triggerSave: (data: MSOPCreate | MSOPUpdateData, msopId: string | null) => Promise<void>;
}
const MSOPEditorDialog: React.FC<MSOPEditorDialogProps> = ({
  open,
  msopId,
  onClose,
  triggerSave // Use the new prop name
}) => {
  // Remove the internal handleSave - not needed
  // const handleSave = async (saveData: MSOPCreate | MSOPUpdateData, idToUpdate: string | null) => {
  //     ...
  // };

  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" // Adjust size as needed
  aria-labelledby="msop-editor-dialog-title">
            <DialogTitle sx={{
      m: 0,
      p: 2
    }} id="msop-editor-dialog-title">
                {msopId ? 'Edit mSOP' : 'Create New mSOP'}
                <IconButton aria-label="close" onClick={onClose} sx={{
        position: 'absolute',
        right: 8,
        top: 8,
        color: theme => theme.palette.grey[500]
      }}>
                    <CloseIcon />
                </IconButton>
            </DialogTitle>
            <DialogContent dividers>
                {/* Render the editor component only when dialog is open */}
                {/* Pass necessary props, including the onSaveSuccess callback */}
                {open && <MSOPEditor msopId={msopId}
      // Pass the triggerSave function from the parent directly to the editor's onSave prop
      onSave={triggerSave} onCancel={onClose} // Editor cancel button simply closes the dialog
      />}
            </DialogContent>
            {/* DialogActions are usually part of the form component (MSOPEditor) */}
            {/* <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                 Button provided by MSOPEditor 
             </DialogActions> */}
        </Dialog>;
};
export default MSOPEditorDialog;