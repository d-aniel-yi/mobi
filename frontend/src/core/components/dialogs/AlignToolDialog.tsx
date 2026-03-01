import React from 'react';
import {
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle
} from '@mui/material';

interface AlignToolDialogProps {
    open: boolean;
    horizontalAngle: number;
    verticalAngle: number;
    onConfirm: (alignment: 'horizontal' | 'vertical') => void;
    onCancel: () => void;
}

const AlignToolDialog: React.FC<AlignToolDialogProps> = ({ open, horizontalAngle, verticalAngle, onConfirm, onCancel }) => {
    return (
        <Dialog
            open={open}
            onClose={onCancel}
            aria-labelledby="align-dialog-title"
            aria-describedby="align-dialog-description"
        >
            <DialogTitle id="align-dialog-title">Confirm Alignment</DialogTitle>
            <DialogContent>
                <DialogContentText id="align-dialog-description">
                    Choose an alignment for the selected line.
                </DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={onCancel}>Cancel</Button>
                <Button onClick={() => onConfirm('horizontal')}>
                    Align Horizontally ({horizontalAngle.toFixed(2)}°)
                </Button>
                <Button onClick={() => onConfirm('vertical')} autoFocus>
                    Align Vertically ({verticalAngle.toFixed(2)}°)
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default AlignToolDialog; 