import React, { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, Box, CircularProgress, Alert, List, ListItem, ListItemText, Divider } from '@mui/material';
import { getMSOPDetails, MSOP } from '@services/api'; // Adjust path as needed

interface MSOPDetailViewProps {
  open: boolean;
  msopId: string | null;
  onClose: () => void;
}
const MSOPDetailView: React.FC<MSOPDetailViewProps> = ({
  open,
  msopId,
  onClose
}) => {
  const [msop, setMsop] = useState<MSOP | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open && msopId) {
      const fetchDetails = async () => {
        setLoading(true);
        setError(null);
        setMsop(null);
        const response = await getMSOPDetails(msopId);
        if (response.success && response.data) {
          setMsop(response.data);
        } else {
          setError(response.error || 'Failed to fetch mSOP details.');
        }
        setLoading(false);
      };
      fetchDetails();
    } else {
      // Reset when closed or no ID
      setMsop(null);
      setError(null);
    }
  }, [open, msopId]);
  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>mSOP Details</DialogTitle>
            <DialogContent dividers>
                {loading && <CircularProgress />}
                {error && <Alert severity="error">{error}</Alert>}
                {msop && <Box>
                        <Typography variant="h6" gutterBottom>Name: {msop.name}</Typography>
                        <Typography variant="body1" gutterBottom>ID: {msop.id}</Typography>
                        <Typography variant="body1" gutterBottom>Owner ID: {msop.owner_id}</Typography>
                        <Typography variant="body1" gutterBottom>Created: {new Date(msop.created_at).toLocaleString()}</Typography>
                        <Typography variant="body1" gutterBottom>Updated: {msop.updated_at ? new Date(msop.updated_at).toLocaleString() : 'N/A'}</Typography>
                        <Typography variant="body2" color="textSecondary" sx={{
          mt: 1
        }}>
                            Target Description: {msop.target_image_description || 'None'}
                        </Typography>
                        <Divider sx={{
          my: 2
        }} />
                        <Typography variant="h6" gutterBottom>Steps ({msop.steps.length})</Typography>
                        <List dense>
                            {msop.steps.map((step, index) => <ListItem key={step.id} divider>
                                    <ListItemText primary={`Step ${index + 1}: ${step.custom_label || step.measurement_tool_type}`} secondary={<React.Fragment>
                                                <Typography component="span" variant="body2">Tool: {step.measurement_tool_type}</Typography><br />
                                                <Typography component="span" variant="body2">Order: {step.sequence_order}</Typography><br />
                                                <Typography component="span" variant="body2">Instructions: {step.instructions || '-'}</Typography><br />
                                                {/* TODO: Add visual aid display here (Story 1.3 SC3) */}
                                                <Typography component="span" variant="body2">Visual Aid Path: {step.example_visual_aid_path || '-'}</Typography>
                                            </React.Fragment>} />
                                </ListItem>)}
                        </List>
                    </Box>}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} color="primary">
                    Close
                </Button>
            </DialogActions>
        </Dialog>;
};
export default MSOPDetailView;