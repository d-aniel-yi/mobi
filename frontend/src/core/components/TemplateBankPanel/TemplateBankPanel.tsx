import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Typography,
  IconButton,
  CircularProgress,
  Alert,
  Paper,
  Tooltip,
  Button,
  Card,
  CardActionArea,
  CardMedia,
  CardContent,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import RefreshIcon from '@mui/icons-material/Refresh';
import { Template } from '../../../types/template'; // Adjusted path
import { apiDeleteTemplate } from '../../../services/api'; // Adjusted path
import { useAppDispatch, useAppSelector } from '../../hooks/redux'; // Adjusted path
import {
  fetchUserTemplates,
  setSelectedTemplateId,
  selectUserTemplates,
  selectSelectedTemplateId,
  selectTemplateLoading,
  selectTemplateError,
} from '../../store/slices/templateSlice'; // Adjusted path

const THUMBNAIL_WIDTH = 150;
const THUMBNAIL_HEIGHT = 120;
const PADDING = 8;

interface TemplateBankPanelProps {}

const TemplateBankPanel: React.FC<TemplateBankPanelProps> = () => {
  console.log('TemplateBankPanel rendering');
  const dispatch = useAppDispatch();
  const templates = useAppSelector(selectUserTemplates);
  const selectedTemplateId = useAppSelector(selectSelectedTemplateId);
  const loading = useAppSelector(selectTemplateLoading);
  const error = useAppSelector(selectTemplateError);
  const didFetchRef = useRef(false);

  useEffect(() => {
    if (didFetchRef.current) return;
    didFetchRef.current = true;
    dispatch(fetchUserTemplates());
  }, [dispatch]);

  const handleRefreshTemplates = () => {
    dispatch(fetchUserTemplates());
  };

  const handleTemplateClick = (templateId: string) => {
    const isCurrentlySelected = selectedTemplateId === templateId;

    if (isCurrentlySelected) {
      dispatch(setSelectedTemplateId(null));
    } else {
      dispatch(setSelectedTemplateId(templateId));
    }
  };

  const handleDeleteTemplate = async (templateId: string, event: React.MouseEvent) => {
    event.stopPropagation();
    if (window.confirm('Are you sure you want to delete this template?')) {
      try {
        const response = await apiDeleteTemplate(templateId);
        if (response.success) {
          dispatch(fetchUserTemplates());
          if (selectedTemplateId === templateId) {
            dispatch(setSelectedTemplateId(null));
          }
        } else {
          alert(`Error: ${response.error || 'Failed to delete template.'}`);
        }
      } catch (err) {
        console.error("Error deleting template:", err);
        alert('An unexpected error occurred while deleting template.');
      }
    }
  };

  // Moved log here, outside of JSX rendering
  console.log('TemplateBankPanel state before list render:', { loading, error, templateCount: templates.length });

  return (
    <Box 
      sx={{ 
        display: 'flex', 
        flexDirection: 'column', 
        height: '100%',
        width: '100%',
        overflow: 'hidden'
      }} 
    >
      <Box 
        sx={{ 
          p: '12px 16px',
          borderBottom: 1, 
          borderColor: 'divider',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexShrink: 0
        }}
      >
        <Typography variant="h6" component="div">
          Template Bank
        </Typography>
        <Tooltip title="Refresh Templates">
          <span>
            <IconButton onClick={handleRefreshTemplates} size="small" disabled={loading}>
              <RefreshIcon />
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      {/* Log before conditional rendering of templates list */}
      {/* {console.log('TemplateBankPanel state before list:', { loading, error, templateCount: templates.length })} */}

      {loading && templates.length === 0 && (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', p: 3, flexGrow: 1 }}>
          <CircularProgress />
        </Box>
      )}

      {!loading && error && (
        <Alert severity="error" sx={{ m: 2, flexShrink: 0 }}>
          {error}
        </Alert>
      )}

      {!loading && !error && templates.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center', flexGrow: 1, display:'flex', alignItems:'center', justifyContent:'center' }}>
          No templates found. Define a template from a rectangle selection on an image.
        </Typography>
      )}

      {templates.length > 0 && (
        <Box 
          sx={{ 
            display: 'flex', 
            flexWrap: 'wrap', 
            gap: `${PADDING}px`,
            p: `${PADDING / 2}px`, 
            overflowY: 'auto',
            flexGrow: 1 
          }}
        >
          {templates.map((template) => {
            const isSelected = selectedTemplateId === template.id;
            return (
              <Card 
                key={template.id}
                sx={{ 
                  width: THUMBNAIL_WIDTH, 
                  minHeight: THUMBNAIL_HEIGHT + 60, // Adjusted for potential description
                  display: 'flex',
                  flexDirection: 'column',
                  border: isSelected ? '2px solid primary.main' : '1px solid',
                  borderColor: isSelected ? 'primary.main' : 'divider',
                  boxShadow: isSelected ? 3 : 1,
                  position: 'relative'
                }}
              >
                <CardActionArea onClick={() => handleTemplateClick(template.id)} sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                  {template.template_data_base64 ? (
                    <CardMedia
                      component="img"
                      image={`data:image/jpeg;base64,${template.template_data_base64}`}
                      alt={template.name}
                      sx={{ 
                        width: THUMBNAIL_WIDTH, 
                        height: THUMBNAIL_HEIGHT, 
                        objectFit: 'contain',
                        backgroundColor: '#f0f0f0'
                      }}
                    />
                  ) : (
                    <Box sx={{ width: THUMBNAIL_WIDTH, height: THUMBNAIL_HEIGHT, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#e0e0e0' }}>
                      <Typography variant="caption" color="textSecondary">No Preview</Typography>
                    </Box>
                  )}
                  <CardContent sx={{ p: '4px', flexGrow: 0, width: '100%' }}>
                    <Tooltip title={template.name}>
                        <Typography 
                            variant="caption" 
                            noWrap 
                            align="center" 
                            sx={{ display:'block', fontSize: '0.7rem', fontWeight: 'bold'}}
                        >
                            {template.name}
                        </Typography>
                    </Tooltip>
                    {template.description && (
                      <Tooltip title={template.description}>
                        <Typography 
                            variant="caption" 
                            noWrap 
                            align="center"
                            sx={{ display:'block', fontSize: '0.65rem', mt: '2px', color: 'text.secondary' }}
                        >
                            {template.description}
                        </Typography>
                      </Tooltip>
                    )}
                  </CardContent>
                </CardActionArea>
                <Tooltip title="Delete Template">
                    <IconButton 
                        size="small"
                        onClick={(e) => handleDeleteTemplate(template.id, e)}
                        sx={{ 
                            position: 'absolute', 
                            top: 0, 
                            right: 0, 
                            zIndex: 1,
                            color: 'rgba(0, 0, 0, 0.54)',
                            backgroundColor: 'rgba(255, 255, 255, 0.7)',
                            '&:hover': {
                                backgroundColor: 'rgba(255, 255, 255, 0.9)',
                                color: 'error.main'
                            },
                            p: '2px'
                        }}
                    >
                        <DeleteIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
              </Card>
            );
          })}
        </Box>
      )}
    </Box>
  );
};

export default TemplateBankPanel; 