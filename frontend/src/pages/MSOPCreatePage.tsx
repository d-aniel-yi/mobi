import React, { useState, useCallback } from 'react';
import { Box, Typography, TextField, Button, Paper, Container } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable, DropResult, DroppableProvided, DraggableProvided } from 'react-beautiful-dnd';
import MSOPStepEditor from '@core/components/MSOPManagement/MSOPStepEditor';
import { createMSOP, MSOPCreate, MSOPStepCreate, MSOP } from '@services/api';
import { useAppDispatch } from '@core/hooks/redux';
// TODO: Import notification slice/action

// Define the type for a single step in the mSOP creation form
interface StepData {
  id: string; // Temporary ID for mapping and keys
  measurementToolType: string;
  customLabel: string;
  instructions?: string | null;
  // Add other fields as needed, e.g., for visual aid in V2
}

// Placeholder list of available tool types
const availableToolTypes = ['Distance', 'Path', 'Area', 'Angle', 'Circle', 'EdgePath'];

// Function to reorder the list after drag
const reorder = (list: StepData[], startIndex: number, endIndex: number): StepData[] => {
  const result = Array.from(list);
  const [removed] = result.splice(startIndex, 1);
  result.splice(endIndex, 0, removed);
  return result;
};
const MSOPCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch(); // For notifications
  const [name, setName] = useState('');
  const [targetImageDescription, setTargetImageDescription] = useState('');
  const [steps, setSteps] = useState<StepData[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<{
    name?: string;
    steps?: string;
  }>({});
  const handleAddStep = useCallback(() => {
    setSteps(prevSteps => [...prevSteps, {
      id: `temp-${Date.now()}-${Math.random()}`,
      measurementToolType: availableToolTypes[0] || '',
      customLabel: `Step ${prevSteps.length + 1}`,
      instructions: ''
    }]);
    setErrors(prev => ({
      ...prev,
      steps: undefined
    })); // Clear step error on add
  }, []);
  const handleRemoveStep = useCallback((idToRemove: string) => {
    setSteps(prevSteps => prevSteps.filter(step => step.id !== idToRemove));
  }, []);
  const handleUpdateStep = useCallback((updatedStep: StepData) => {
    setSteps(prevSteps => prevSteps.map(step => step.id === updatedStep.id ? updatedStep : step));
  }, []);

  // Implement handleDragEnd for react-beautiful-dnd
  const handleDragEnd = useCallback((result: DropResult) => {
    // Dropped outside the list
    if (!result.destination) {
      return;
    }
    setSteps(prevSteps => reorder(prevSteps, result.source.index, result.destination!.index));
  }, []);
  const validateForm = (): boolean => {
    const newErrors: {
      name?: string;
      steps?: string;
    } = {};
    if (!name.trim()) {
      newErrors.name = 'mSOP Name is required.';
    }
    if (steps.length === 0) {
      newErrors.steps = 'At least one step is required.';
    }
    // TODO: Add validation for individual step fields if needed
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };
  const handleSave = async () => {
    if (!validateForm()) {
      return;
    }
    setIsSaving(true);
    setErrors({});

    // Prepare payload (map steps, set sequenceOrder)
    const payloadSteps: MSOPStepCreate[] = steps.map((step, index) => ({
      sequence_order: index + 1,
      measurement_tool_type: step.measurementToolType,
      custom_label: step.customLabel || null,
      // Ensure null if empty
      instructions: step.instructions || null
      // example_visual_aid_path: null, // V2
    }));
    const payload: MSOPCreate = {
      name: name.trim(),
      target_image_description: targetImageDescription.trim() || null,
      // Ensure null if empty
      steps: payloadSteps
    };
    try {
      const createdMSOP: MSOP = await createMSOP(payload);
      // TODO: Show success notification
      // dispatch(showSnackbar({ message: 'mSOP created successfully!', severity: 'success' }));
      navigate('/msops'); // TODO: Navigate to mSOP list or detail page when available
    } catch (error: any) {
      console.error("Error saving mSOP:", error);
      const errorMessage = error?.response?.data?.detail || error?.message || 'Failed to save mSOP.';
      setErrors({
        steps: errorMessage
      }); // Show error message near steps or globally
      // TODO: Show error notification
      // dispatch(showSnackbar({ message: `Error: ${errorMessage}`, severity: 'error' }));
    } finally {
      setIsSaving(false);
    }
  };
  const handleCancel = () => {
    navigate(-1);
  };
  return <Container maxWidth="lg" sx={{
    mt: 4,
    mb: 4
  }}>
      <Paper sx={{
      p: 3
    }}>
        <Typography variant="h4" gutterBottom>
          Create New mSOP/Wizard
        </Typography>

        <TextField label="mSOP Name" value={name} onChange={e => setName(e.target.value)} fullWidth required margin="normal" error={!!errors.name} helperText={errors.name} disabled={isSaving} />

        <TextField label="Target Image Description" value={targetImageDescription} onChange={e => setTargetImageDescription(e.target.value)} fullWidth multiline rows={3} margin="normal" helperText="Describe the type of image this mSOP is intended for (e.g., 'Side view of component X')." disabled={isSaving} />

        <Typography variant="h6" sx={{
        mt: 3
      }}>
          Steps
        </Typography>
        {errors.steps && <Typography color="error" variant="caption" sx={{
        display: 'block',
        mb: 1
      }}>
            {errors.steps}
          </Typography>}
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="msopSteps">
            {(provided: DroppableProvided) => <Box {...provided.droppableProps} ref={provided.innerRef} sx={{
            mt: 1,
            mb: 2,
            p: 1,
            border: errors.steps ? '1px dashed red' : '1px dashed grey',
            borderRadius: 1,
            minHeight: '80px',
            maxHeight: '600px',
            overflowY: 'auto'
          }}>
                {steps.length === 0 ? <Typography sx={{
              color: 'text.secondary',
              textAlign: 'center',
              p: 2
            }}>
                    No steps added yet. Click "Add Step" to begin.
                  </Typography> : steps.map((step, index) => <Draggable key={step.id} draggableId={step.id} index={index}>
                      {(providedDraggable: DraggableProvided) => (
                        <div
                          ref={providedDraggable.innerRef}
                          {...providedDraggable.draggableProps}
                          {...providedDraggable.dragHandleProps}
                          style={{
                              ...providedDraggable.draggableProps.style,
                              marginBottom: '8px'
                          }}
                        >
                          <MSOPStepEditor step={step} index={index} onUpdate={handleUpdateStep} onRemove={handleRemoveStep} availableTools={availableToolTypes} />
                        </div>
                      )}
                    </Draggable>)}
                {provided.placeholder}
              </Box>}
          </Droppable>
        </DragDropContext>

        <Button variant="outlined" onClick={handleAddStep} sx={{
        mr: 1
      }} disabled={isSaving}>
          Add Step
        </Button>

        <Box sx={{
        mt: 4,
        display: 'flex',
        justifyContent: 'flex-end'
      }}>
          <Button onClick={handleCancel} sx={{
          mr: 1
        }} disabled={isSaving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleSave} disabled={isSaving}>
            {isSaving ? 'Saving...' : 'Save mSOP'}
          </Button>
        </Box>
      </Paper>
    </Container>;
};
export default MSOPCreatePage;