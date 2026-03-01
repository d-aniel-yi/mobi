import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Box, Typography, Button, TextField, Grid, Paper } from '@mui/material';
import { styled } from '@mui/material/styles';

// Helper to format key event to string like "Ctrl+Shift+K"
const formatShortcutKey = (event: KeyboardEvent): string => {
  if (!event.key) return '';
  const parts = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  // Avoid adding modifiers if they are the key itself (e.g. "Control", "Shift")
  const keyNameToAdd = event.key.toLowerCase();
  if (keyNameToAdd !== 'control' && keyNameToAdd !== 'alt' && keyNameToAdd !== 'shift' && keyNameToAdd !== 'meta') {
    parts.push(event.key.length === 1 ? event.key.toUpperCase() : event.key);
  } else if (parts.length === 0 && (keyNameToAdd === 'control' || keyNameToAdd === 'alt' || keyNameToAdd === 'shift')) {
    // If only a modifier is pressed, display it.
     parts.push(event.key);
  }


  return parts.join('+');
};

const ShortcutDisplayField = styled(TextField)(({ theme }) => ({
  '& .MuiInputBase-input': {
    textAlign: 'center',
    fontWeight: 'bold',
    cursor: 'pointer',
  },
  marginRight: theme.spacing(1),
  minWidth: '150px', // Ensure enough space for "Ctrl+Shift+Key"
}));

interface ShortcutInputProps {
  toolId: string;
  toolLabel: string;
  toolIcon?: React.ElementType;
  currentShortcut: string | undefined;
  onSetShortcut: (toolId: string, shortcut: string) => void;
  allShortcuts: { [toolId: string]: string }; // To check for conflicts
}

const ShortcutInput: React.FC<ShortcutInputProps> = ({
  toolId,
  toolLabel,
  toolIcon: ToolIcon,
  currentShortcut,
  onSetShortcut,
  allShortcuts,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [inputValue, setInputValue] = useState(currentShortcut || 'None');
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setInputValue(currentShortcut || 'None');
  }, [currentShortcut]);

  const handleRecordKey = useCallback((event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();

    const newShortcut = formatShortcutKey(event);

    if (!newShortcut || newShortcut.endsWith('+')) { // Prevents setting just "Ctrl+"
      setError('Invalid shortcut. Please press a valid key combination.');
      setInputValue(currentShortcut || 'None'); // Reset to original
      setIsRecording(false);
      return;
    }

    // Check for conflicts (excluding the current tool's own shortcut)
    let conflictingToolLabel = '';
    for (const id in allShortcuts) {
      if (id !== toolId && allShortcuts[id]?.toLowerCase() === newShortcut.toLowerCase()) {
        // Ideally, we'd get the label of the conflicting tool here.
        // This requires passing down the full tool list or a map of id to label.
        // For now, just indicate a conflict.
        conflictingToolLabel = `(used by another tool)`; // Placeholder
        break;
      }
    }

    if (conflictingToolLabel) {
      setError(`Shortcut "${newShortcut}" is already in use ${conflictingToolLabel}.`);
      setInputValue(currentShortcut || 'None');
    } else {
      setInputValue(newShortcut);
      onSetShortcut(toolId, newShortcut);
      setError(null);
    }
    setIsRecording(false);
  }, [toolId, onSetShortcut, currentShortcut, allShortcuts]);

  useEffect(() => {
    if (isRecording) {
      document.addEventListener('keydown', handleRecordKey, true); // Use capture phase
      // Focus the button to ensure key events are captured if nothing else is focused
      buttonRef.current?.focus();
    } else {
      document.removeEventListener('keydown', handleRecordKey, true);
    }
    return () => {
      document.removeEventListener('keydown', handleRecordKey, true);
    };
  }, [isRecording, handleRecordKey]);

  const handleButtonClick = () => {
    if (isRecording) {
      // If already recording, cancel it.
      setIsRecording(false);
      setInputValue(currentShortcut || 'None'); // Reset to current
      setError(null);
    } else {
      setIsRecording(true);
      setInputValue('Press a key...');
      setError(null);
    }
  };

  // Prevent clicks on the TextField from triggering recording state if it's not the button
  const handleTextFieldClick = (event: React.MouseEvent) => {
    if(isRecording) {
        event.preventDefault(); // Prevent focus if recording
    }
  };

  return (
    <Paper elevation={1} sx={{ p: 1.5, mb: 1.5, width: '100%' }}>
      <Grid container spacing={1} alignItems="center" justifyContent="space-between">
        <Grid item xs={12} sm={4}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            {ToolIcon && <ToolIcon sx={{ mr: 1.5, color: 'text.secondary' }} />}
            <Typography variant="body1" sx={{overflowWrap: 'break-word' }}>{toolLabel}</Typography>
          </Box>
        </Grid>
        <Grid item xs={12} sm={8} container alignItems="center" justifyContent="flex-end" spacing={1}>
           <Grid item>
            <ShortcutDisplayField
              variant="outlined"
              size="small"
              value={inputValue}
              onClick={handleTextFieldClick} // Changed from onFocus to onClick
              InputProps={{
                readOnly: true, // Make it not directly editable
              }}
              // Prevent focus when recording to allow button to capture keys
              onFocus={(e) => { if(isRecording) e.target.blur();}}
            />
          </Grid>
          <Grid item>
            <Button
              ref={buttonRef}
              variant="contained"
              color={isRecording ? 'secondary' : 'primary'}
              onClick={handleButtonClick}
              sx={{ minWidth: '110px' }}
            >
              {isRecording ? 'Cancel' : 'Change'}
            </Button>
          </Grid>
        </Grid>
         {error && (
          <Grid item xs={12} sx={{mt: 1}}>
            <Typography color="error" variant="caption">{error}</Typography>
          </Grid>
        )}
      </Grid>
    </Paper>
  );
};

export default ShortcutInput;
