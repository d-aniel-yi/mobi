import React, { useState, useEffect, useCallback } from 'react';
import { Box, Typography, TextField, Button, Paper, CircularProgress, Alert } from '@mui/material';
import { DragDropContext, Droppable, Draggable, DropResult, DroppableProvided, DraggableProvided } from 'react-beautiful-dnd';
import MSOPStepEditor from '@core/components/MSOPManagement/MSOPStepEditor'; // Corrected path
import { getMSOPDetails, MSOP, MSOPStepCreate, MSOPCreate, MSOPUpdateData } from '@services/api'; // Adjust path as needed
import { MSOPStep } from '@services/api'; // Explicit import for MSOPStep type

// Define the type for a single step in the editor's internal state
interface EditorStepData {
  id: string; // Temporary ID for mapping and keys OR existing ID if editing
  measurementToolType: string;
  customLabel: string;
  instructions?: string | null;
  example_visual_aid_path?: string | null; // Keep consistent with backend
}

// Comprehensive list of available tool types, capitalized, with "Other"
const availableToolTypes = [
  'Select', 
  'Crop',
  'Rotate',
  'Scale',
  'Distance', 
  'Angle', 
  'Path', 
  'Polygon',
  'Rectangle',
  'Contrast/Brightness',
  'Threshold',
  'Edge Filter',
  'Image Filter',
  'Match Template',
  'Export',
  'Other'
];

// Function to reorder the list after drag
const reorder = (list: EditorStepData[], startIndex: number, endIndex: number): EditorStepData[] => {
  const result = Array.from(list);
  const [removed] = result.splice(startIndex, 1);
  result.splice(endIndex, 0, removed);
  return result;
};
interface MSOPEditorProps {
  msopId: string | null; // If null, creating new; otherwise, editing
  onSave: (data: MSOPCreate | MSOPUpdateData, msopId: string | null) => Promise<void>; // Callback for save
  onCancel: () => void; // Callback for cancel
}

// Define a more detailed save data structure for step-level updates
export interface MSOPSaveData {
  name: string;
  target_image_description: string | null;
  stepsToCreate: MSOPStepCreate[];
  stepsToUpdate: { id: string; data: Partial<MSOPStepCreate> }[];
  stepsToDelete: string[];
}

const MSOPEditor: React.FC<MSOPEditorProps> = ({
  msopId,
  onSave,
  onCancel
}) => {
  const [name, setName] = useState('');
  const [targetImageDescription, setTargetImageDescription] = useState('');
  const [steps, setSteps] = useState<EditorStepData[]>([]);
  const [initialSteps, setInitialSteps] = useState<EditorStepData[]>([]); // Track original steps
  const [isLoading, setIsLoading] = useState(false); // Loading existing data
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<{
    name?: string;
    steps?: string;
  }>({});

  // Fetch existing data if msopId is provided
  useEffect(() => {
    if (msopId) {
      setIsLoading(true);
      setError(null);
      getMSOPDetails(msopId).then(response => {
        if (response.success && response.data) {
          const existingMSOP = response.data;
          setName(existingMSOP.name);
          setTargetImageDescription(existingMSOP.target_image_description || '');
          // Map backend steps to editor step data
          const fetchedSteps = existingMSOP.steps.map((step: MSOPStep) => ({
            id: step.id,
            measurementToolType: step.measurement_tool_type,
            customLabel: step.custom_label || '',
            instructions: step.instructions || null,
            example_visual_aid_path: step.example_visual_aid_path || null
          }));
          setSteps(fetchedSteps);
          setInitialSteps(JSON.parse(JSON.stringify(fetchedSteps))); // Deep copy for tracking changes
        } else {
          setError(response.error || 'Failed to load mSOP data.');
        }
      }).catch(err => {
        console.error("Error fetching mSOP details:", err);
        setError('An unexpected error occurred while loading data.');
      }).finally(() => {
        setIsLoading(false);
      });
    } else {
      // Reset form for creation
      setName('');
      setTargetImageDescription('');
      setSteps([]);
      setInitialSteps([]);
      setIsLoading(false);
      setError(null);
      setFormErrors({});
    }
  }, [msopId]); // Rerun when msopId changes

  const handleAddStep = useCallback(() => {
    setSteps(prevSteps => [...prevSteps, {
      id: `temp-${Date.now()}-${Math.random()}`,
      measurementToolType: availableToolTypes[0] || 'Other',
      customLabel: `New Step ${prevSteps.length + 1}`,
      instructions: '',
      example_visual_aid_path: null
    }]);
    setFormErrors(prev => ({
      ...prev,
      steps: undefined
    })); // Clear step error on add
  }, []);
  const handleRemoveStep = useCallback((idToRemove: string) => {
    setSteps(prevSteps => prevSteps.filter(step => step.id !== idToRemove));
  }, []);
  const handleUpdateStep = useCallback((updatedStep: EditorStepData) => {
    setSteps(prevSteps => prevSteps.map(step => step.id === updatedStep.id ? updatedStep : step));
  }, []);
  const handleDragEnd = useCallback((result: DropResult) => {
    if (!result.destination) return;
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
    setFormErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };
  const handleInternalSave = async () => {
    if (!validateForm()) {
      return;
    }
    setIsSaving(true);
    setError(null); // Clear previous general errors

    if (msopId) {
      // Editing existing: Compare initialSteps with current steps
      const stepsToCreate: MSOPStepCreate[] = steps
        .filter(step => step.id.startsWith('temp-'))
        .map((step, index) => ({ // Note: index here is within the filtered array, need overall index
          measurement_tool_type: step.measurementToolType,
          custom_label: step.customLabel,
          instructions: step.instructions,
          sequence_order: steps.findIndex(s => s.id === step.id) + 1,
        }));

      const stepsToDelete: string[] = initialSteps
        .filter(initialStep => !steps.some(step => step.id === initialStep.id))
        .map(step => step.id);

      const stepsToUpdate: { id: string; data: Partial<MSOPStepCreate> }[] = steps
        .filter(step => !step.id.startsWith('temp-')) // Exclude new steps
        .map((currentStep) => {
          const initialStep = initialSteps.find(s => s.id === currentStep.id);
          if (!initialStep) return null; // Should not happen

          const originalSequence = initialSteps.findIndex(s => s.id === currentStep.id) + 1;
          const currentSequence = steps.findIndex(s => s.id === currentStep.id) + 1;

          const changes: Partial<MSOPStepCreate> = {};
          if (initialStep.customLabel !== currentStep.customLabel) {
            changes.custom_label = currentStep.customLabel;
          }
          if (initialStep.instructions !== currentStep.instructions) {
            changes.instructions = currentStep.instructions;
          }
          if (initialStep.measurementToolType !== currentStep.measurementToolType) {
            changes.measurement_tool_type = currentStep.measurementToolType;
          }
          if (originalSequence !== currentSequence) {
            changes.sequence_order = currentSequence;
          }

          if (Object.keys(changes).length > 0) {
            // If only sequence changed, we still need to send it.
            if (Object.keys(changes).length === 1 && changes.sequence_order !== undefined) {
               return { id: currentStep.id, data: { sequence_order: changes.sequence_order } };
            }
             // if other things changed, include sequence if it also changed.
            return { id: currentStep.id, data: changes };
          }
          return null;
        })
        .filter((update): update is { id: string; data: Partial<MSOPStepCreate> } => !!update);


      const saveData: MSOPSaveData = {
        name: name.trim(),
        target_image_description: targetImageDescription.trim() || null,
        stepsToCreate,
        stepsToUpdate,
        stepsToDelete,
      };

      console.log("Saving changes for existing mSOP:", saveData);
      // Mock saving for now
      setTimeout(() => {
        setIsSaving(false);
        // onSave(saveData, msopId); // This would be the actual call
      }, 1000);

    } else {
      // Creating new
      const payloadSteps: MSOPStepCreate[] = steps.map((step, index) => ({
        sequence_order: index + 1,
        measurement_tool_type: step.measurementToolType,
        custom_label: step.customLabel || null,
        instructions: step.instructions || null,
        example_visual_aid_path: step.example_visual_aid_path || null
      }));
      const saveData: MSOPCreate = {
        name: name.trim(),
        target_image_description: targetImageDescription.trim() || null,
        steps: payloadSteps
      };
      
      try {
        await onSave(saveData, msopId); // Call parent save handler
      } catch (saveError: any) {
        console.error("Error saving mSOP via parent handler:", saveError);
        setError(saveError?.message || 'An error occurred during save.');
      } finally {
        setIsSaving(false);
      }
    }
  };
  if (isLoading) {
    return <CircularProgress />;
  }

  // Note: The parent page handles the main error display for list fetching.
  // This component shows errors related to loading *this* editor or saving.
  return <Paper sx={{
    p: 3,
    border: '1px solid',
    borderColor: 'divider'
  }}>
             <Typography variant="h5" gutterBottom>
                 {msopId ? 'Edit mSOP' : 'Create New mSOP'}
             </Typography>

            {error && <Alert severity="error" sx={{
      mb: 2
    }}>{error}</Alert>}

            <TextField label="mSOP Name" value={name} onChange={e => setName(e.target.value)} fullWidth required margin="normal" error={!!formErrors.name} helperText={formErrors.name} disabled={isSaving} />

            <TextField label="Target Image Description" value={targetImageDescription} onChange={e => setTargetImageDescription(e.target.value)} fullWidth multiline rows={3} margin="normal" helperText="Describe the type of image this mSOP is intended for." disabled={isSaving} />

            <Typography variant="h6" sx={{
      mt: 3
    }}>
                Steps
            </Typography>
            {formErrors.steps && <Typography color="error" variant="caption" sx={{
      display: 'block',
      mb: 1
    }}>
                    {formErrors.steps}
                </Typography>}
            {/* Only allow adding/editing/deleting steps when CREATING */}
            {/* Editing steps requires more complex logic and dedicated API endpoints */}
            <DragDropContext onDragEnd={handleDragEnd}>
                <Droppable droppableId="msopSteps" isDropDisabled={isSaving}>
                    {(provided: DroppableProvided) => <Box {...provided.droppableProps} ref={provided.innerRef} sx={{
          mt: 1,
          mb: 2,
          p: 1,
          border: formErrors.steps ? '1px dashed red' : '1px dashed grey',
          borderRadius: 1,
          minHeight: '80px',
          maxHeight: '400px',
          overflowY: 'auto',
          backgroundColor: isSaving ? 'action.disabledBackground' : 'inherit' // Indicate disabled state
        }}>
                            {steps.length === 0 ? <Typography sx={{
            color: 'text.secondary',
            textAlign: 'center',
            p: 2
          }}>
                                    No steps added yet.
                                </Typography> : steps.map((step, index) => <Draggable key={step.id} draggableId={step.id} index={index} isDragDisabled={isSaving}>
                                        {(providedDraggable: DraggableProvided) => <Box ref={providedDraggable.innerRef} {...providedDraggable.draggableProps} {...providedDraggable.dragHandleProps} sx={{
              mb: 1
            }}
            style={{...providedDraggable.draggableProps.style}}>
                                                {/* Pass readOnly prop when editing */}
                                                <MSOPStepEditor step={step} index={index} onUpdate={handleUpdateStep} onRemove={handleRemoveStep} availableTools={availableToolTypes} readOnly={isSaving} // Disable step editing when updating MSOP meta
              />
                                            </Box>}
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
                <Button onClick={onCancel} sx={{
        mr: 1
      }} disabled={isSaving}>
                    Cancel
                </Button>
                <Button variant="contained" onClick={handleInternalSave} disabled={isSaving || isLoading}>
                    {isSaving ? 'Saving...' : msopId ? 'Save Changes' : 'Create mSOP'}
                </Button>
            </Box>
        </Paper>;
};
export default MSOPEditor;