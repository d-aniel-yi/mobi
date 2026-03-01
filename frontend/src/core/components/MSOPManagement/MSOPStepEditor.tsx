import React from 'react';
import { Box, TextField, Select, MenuItem, FormControl, InputLabel, IconButton, Typography, SelectChangeEvent } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';

// Assuming StepData is defined in the parent component or a types file
interface StepData {
  id: string;
  measurementToolType: string;
  customLabel: string;
  instructions?: string | null;
  // visualAidFile?: File; // V2
  // visualAidPreview?: string; // V2
  // visualAidFilename?: string; // V2
}
interface MSOPStepEditorProps {
  step: StepData;
  index: number; // For display purposes
  onUpdate: (updatedStep: StepData) => void;
  onRemove: (id: string) => void;
  availableTools: string[];
  readOnly?: boolean; // Add optional readOnly prop
}
const MSOPStepEditor: React.FC<MSOPStepEditorProps> = ({
  step,
  index,
  onUpdate,
  onRemove,
  availableTools,
  readOnly = false // Default to false
}) => {
  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const {
      name,
      value
    } = event.target;
    onUpdate({
      ...step,
      [name]: value
    });
  };
  const handleSelectChange = (event: SelectChangeEvent<string>) => {
    const {
      name,
      value
    } = event.target;
    if (name) {
      onUpdate({
        ...step,
        [name]: value
      });
    }
  };

  // TODO: Add visual aid upload/display logic in V2

  return <Box sx={{
    display: 'flex',
    gap: 1.5,
    p: 1.5,
    border: '1px solid',
    borderColor: 'divider',
    borderRadius: 1,
    mb: 1,
    flexWrap: 'wrap'
  }}>
      <Box sx={{
      display: 'flex',
      alignItems: 'center',
      gap: 2,
      width: '100%'
    }}>
        <Typography sx={{
        minWidth: '30px',
        textAlign: 'center',
        fontWeight: 'bold'
      }}>{index + 1}</Typography>
        <FormControl sx={{
        minWidth: 150
      }} size="small">
          <InputLabel id={`tool-type-label-${step.id}`}>Tool Type</InputLabel>
          <Select labelId={`tool-type-label-${step.id}`} id={`tool-type-select-${step.id}`} value={step.measurementToolType} label="Tool Type" name="measurementToolType" onChange={handleSelectChange} disabled={readOnly} // Disable if readOnly
        >
            {availableTools.map(tool => <MenuItem key={tool} value={tool}>
                {tool}
              </MenuItem>)}
          </Select>
        </FormControl>
        <TextField label="Custom Label" name="customLabel" value={step.customLabel} onChange={handleInputChange} size="small" required disabled={readOnly} // Disable if readOnly
      sx={{
        flexGrow: 1
      }} />
        <IconButton aria-label="Remove step" onClick={() => onRemove(step.id)} size="small" disabled={readOnly} // Disable if readOnly
      >
          <DeleteIcon />
        </IconButton>
      </Box>
      
      <Box sx={{
      width: '100%',
      pl: '46px'
    }}>
        <TextField label="Instructions (Optional)" name="instructions" value={step.instructions || ''} onChange={handleInputChange} size="small" fullWidth multiline rows={2} placeholder="Provide guidance for this step..." sx={{
        mt: 1
      }} disabled={readOnly} // Disable if readOnly
      />
      </Box>
    </Box>;
};
export default MSOPStepEditor;