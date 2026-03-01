import React, { useState, useEffect } from 'react';
import { Box, TextField, Button, IconButton, List, ListItem, ListItemText, ListItemSecondaryAction, Typography, Paper } from '@mui/material';
import { Edit, Delete, Save, Cancel } from '@mui/icons-material';
import { SketchPicker } from 'react-color';
import { apiCreateLabelClass, apiUpdateLabelClass, apiDeleteLabelClass, LabelClass, LabelClassCreate, LabelClassUpdate } from '@services/api';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { updateExistingMeasurement } from '@core/store/slices/currentImageSlice';
import { fetchLabelClasses } from '@core/store/slices/labelClassSlice';

const LabelingSettings = () => {
    const dispatch = useAppDispatch();
    const { measurements } = useAppSelector(state => state.currentImage);
    const { labelClasses } = useAppSelector(state => state.labelClasses);
    const [newClassName, setNewClassName] = useState('');
    const [newClassColor, setNewClassColor] = useState('#ff0000');
    const [editingClass, setEditingClass] = useState<LabelClass | null>(null);

    useEffect(() => {
        dispatch(fetchLabelClasses());
    }, [dispatch]);

    const handleCreate = async () => {
        if (!newClassName) return;
        const newClass: LabelClassCreate = { name: newClassName, color: newClassColor };
        const response = await apiCreateLabelClass(newClass);
        if (response.success) {
            dispatch(fetchLabelClasses());
            setNewClassName('');
            setNewClassColor('#ff0000');
        }
    };

    const handleUpdate = async () => {
        if (!editingClass) return;
        const updatedClass: LabelClassUpdate = { name: editingClass.name, color: editingClass.color };
        const response = await apiUpdateLabelClass(editingClass.id, updatedClass);
        if (response.success) {
            dispatch(fetchLabelClasses());
            
            const measurementsToUpdate = measurements.filter(m => m.label_class_id === editingClass.id);
            measurementsToUpdate.forEach(measurement => {
                dispatch(updateExistingMeasurement({
                    measurementId: measurement.id,
                    data: {
                        image_id: measurement.image_id,
                        measurement_type: measurement.measurement_type,
                        color: editingClass.color
                    }
                }));
            });
            
            setEditingClass(null);
        }
    };

    const handleDelete = async (id: string) => {
        const response = await apiDeleteLabelClass(id);
        if (response.success) {
            dispatch(fetchLabelClasses());
        }
    };

    const startEditing = (cls: LabelClass) => {
        setEditingClass({ ...cls });
    };

    const cancelEditing = () => {
        setEditingClass(null);
    };

    return (
        <Box>
            <Typography variant="h6" gutterBottom>Manage Label Classes</Typography>
            <Paper sx={{ p: 2, mb: 2 }}>
                <Typography variant="subtitle1">Create New Class</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <TextField
                        label="Class Name"
                        value={newClassName}
                        onChange={(e) => setNewClassName(e.target.value)}
                        variant="outlined"
                        size="small"
                    />
                    <SketchPicker color={newClassColor} onChangeComplete={(color) => setNewClassColor(color.hex)} />
                    <Button onClick={handleCreate} variant="contained">Add Class</Button>
                </Box>
            </Paper>
            <List>
                {labelClasses && labelClasses.map((cls) => (
                    <ListItem key={cls.id} divider>
                        {editingClass && editingClass.id === cls.id ? (
                            <>
                                <TextField
                                    value={editingClass.name}
                                    onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                                    size="small"
                                />
                                <SketchPicker
                                    color={editingClass.color}
                                    onChangeComplete={(color) => setEditingClass({ ...editingClass, color: color.hex })}
                                />
                                <IconButton onClick={handleUpdate}><Save /></IconButton>
                                <IconButton onClick={cancelEditing}><Cancel /></IconButton>
                            </>
                        ) : (
                            <>
                                <Box sx={{ width: 24, height: 24, backgroundColor: cls.color, marginRight: 2, border: '1px solid #ccc' }} />
                                <ListItemText primary={cls.name} />
                                <ListItemSecondaryAction>
                                    <IconButton edge="end" aria-label="edit" onClick={() => startEditing(cls)}>
                                        <Edit />
                                    </IconButton>
                                    <IconButton edge="end" aria-label="delete" onClick={() => handleDelete(cls.id)}>
                                        <Delete />
                                    </IconButton>
                                </ListItemSecondaryAction>
                            </>
                        )}
                    </ListItem>
                ))}
            </List>
        </Box>
    );
};

export default LabelingSettings;
