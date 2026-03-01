import React, { useState, useEffect } from 'react';
import { Box, Container, Typography, Paper, Divider, Tab, Tabs, Slider, TextField, Button, Grid, InputAdornment, Snackbar, Alert, useTheme, Popover, IconButton, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import UndoIcon from '@mui/icons-material/Undo';
import ColorLensIcon from '@mui/icons-material/ColorLens';
import TouchAppIcon from '@mui/icons-material/TouchApp';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import ListAltIcon from '@mui/icons-material/ListAlt';
import LabelIcon from '@mui/icons-material/Label';
import KeyboardIcon from '@mui/icons-material/Keyboard'; // New Icon
import CloseIcon from '@mui/icons-material/Close';
import {
    // Icons used in TopToolbar (relevant ones)
    NearMe as NearMeIcon,
    PanTool as PanToolIcon,
    Crop as CropIcon,
    Rotate90DegreesCw as Rotate90DegreesCwIcon,
    Straighten as StraightenIcon,
    SquareFoot as SquareFootIcon,
    Timeline as TimelineIcon,
    Polyline as PolylineIcon,
    HexagonOutlined as HexagonOutlinedIcon,
    Contrast as ContrastIcon,
    LooksOne as LooksOneIcon,
    ShowChart as ShowChartIcon,
    FilterList as FilterListIcon,
    Science as ScienceIcon,
    CropSquare as CropSquareIcon,
    AutoAwesome as AutoAwesomeIcon, // for SAM
} from '@mui/icons-material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { updateInteractionConfig, resetInteractionConfig, selectInteractionConfig } from '@core/store/slices/settingsSlice';
import { selectAllShortcuts, setShortcut, resetShortcuts as resetAllToolShortcuts } from '@core/store/slices/shortcutSlice';
import { selectIsAdmin } from '@core/store/slices/authSlice';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import ShortcutInput from '@core/components/settings/ShortcutInput';
import styles from '@pages/SettingsPage.module.css';
import TemplateBankPanel from '@core/components/TemplateBankPanel/TemplateBankPanel';
import LabelingSettings from '@core/components/settings/LabelingSettings';
import TopToolbar from '@core/components/layout/TopToolbar';
import { Sketch } from '@uiw/react-color';
import { INTERACTION_CONFIG } from '@core/config/interaction';

const INTERACTION_SETTING_KEYS: (keyof typeof INTERACTION_CONFIG)[] = [
  'POINT_HIT_RADIUS',
  'LINE_HIT_RADIUS',
  'TIGHT_POINT_RADIUS_FACTOR',
];

// Interface for a tab panel
interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

// Tab Panel component
function TabPanel(props: TabPanelProps) {
  const {
    children,
    value,
    index,
    ...other
  } = props;
  return <div 
    role="tabpanel" 
    hidden={value !== index} 
    id={`settings-tabpanel-${index}`} 
    aria-labelledby={`settings-tab-${index}`} 
    style={{ height: value === index ? '100%' : '0', overflow: 'hidden' }}
    {...other}
  >
      {value === index && 
        <Box sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column' }}>
            {children}
        </Box>}
    </div>;
}

// Create a color input component
const ColorInput = ({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (newValue: string) => void;
}) => {
  const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const open = Boolean(anchorEl);
  const id = open ? 'simple-popover' : undefined;

  return (
    <Grid container spacing={2} alignItems="center" sx={{ mb: 2 }}>
      <Grid item xs={6}>
        <Typography variant="body2">{label}</Typography>
      </Grid>
      <Grid item xs={4}>
        <TextField
          fullWidth
          size="small"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <IconButton onClick={handleClick} size="small">
                  <ColorLensIcon />
                </IconButton>
              </InputAdornment>
            ),
          }}
        />
      </Grid>
      <Grid item xs={2}>
        <Box
          onClick={handleClick}
          sx={{
            width: 40,
            height: 40,
            bgcolor: value,
            border: '1px solid #ccc',
            borderRadius: 1,
            cursor: 'pointer',
          }}
        />
      </Grid>
      <Popover
        id={id}
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'left',
        }}
      >
        <Sketch
          style={{ marginLeft: 20 }}
          color={value}
          onChange={(color) => {
            onChange(color.hexa);
          }}
        />
      </Popover>
    </Grid>
  );
};

// Create a slider component for numeric values
const SettingSlider = ({
  label,
  value,
  onChange,
  min = 0,
  max = 50,
  step = 1
}: {
  label: string;
  value: number;
  onChange: (newValue: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) => {
  return <Grid container spacing={2} alignItems="center" sx={{
    mb: 2
  }}>
      <Grid item xs={6}>
        <Typography variant="body2">{label}</Typography>
      </Grid>
      <Grid item xs={4}>
        <Slider size="small" value={value} onChange={(_, newValue) => onChange(newValue as number)} min={min} max={max} step={step} valueLabelDisplay="auto" />
      </Grid>
      <Grid item xs={2}>
        <TextField size="small" value={value} onChange={e => {
        const newValue = parseFloat(e.target.value);
        if (!isNaN(newValue)) {
          onChange(newValue);
        }
      }} inputProps={{
        style: {
          textAlign: 'center'
        },
        min,
        max,
        step
      }} />
      </Grid>
    </Grid>;
};

// TEMPORARY: Duplicate from ToolBoxPanel.tsx - Should be in a shared types file
// e.g. frontend/src/app-types/tool.ts
// For the purpose of this subtask, we define it here.
interface ToolDefinition {
    id: string;
    label: string;
    icon?: React.ElementType; // React.ElementType is a generic type for components/icons
    menu?: 'file' | 'edit' | 'view' | 'measure' | 'processing';
    toolbarGroup?: number;
    isDivider?: boolean;
    disabled?: (context: any) // Replace 'any' with actual HandlerContext if needed and available
        => boolean;
    selected?: (context: any) // Replace 'any' with actual HandlerContext if needed and available
        => boolean;
    action?: (context: any) // Replace 'any' with actual HandlerContext if needed and available
        => void;
    specialHandler?: (toolId: any, context: any) // Replace 'any' with actual types
        => void;
    tooltip?: string;
}

// Also, get the allToolbarButtons array. For simplicity in this subtask,
// we might have to duplicate its definition or a filtered version of it.
// Ideally, it would be exported from ToolBoxPanel.tsx or a shared constants file.
// Based on allToolbarButtons from ToolBoxPanel.tsx
const allToolbarButtonsForShortcuts: ToolDefinition[] = [
    {
        id: 'select',
        label: 'Select / Edit',
        icon: NearMeIcon,
        tooltip: 'Select / Edit'
    },
    {
        id: 'pan',
        label: 'Pan',
        icon: PanToolIcon,
        tooltip: 'Pan'
    },
    {
        id: 'crop',
        label: 'Crop',
        icon: CropIcon,
        tooltip: 'Crop Image/Folder'
    },
    {
        id: 'rotate',
        label: 'Rotate',
        icon: Rotate90DegreesCwIcon,
        tooltip: 'Rotate Image/Folder',
    },
    {
        id: 'distance',
        label: 'Measure Distance',
        icon: StraightenIcon,
        tooltip: 'Measure Distance'
    },
    {
        id: 'calibrate',
        label: 'Set Scale / Calibrate',
        icon: SquareFootIcon,
        tooltip: 'Set Scale / Calibrate'
    },
    {
        id: 'angle',
        label: 'Measure Angle',
        icon: TimelineIcon,
        tooltip: 'Measure Angle'
    },
    {
        id: 'path',
        label: 'Create Path',
        icon: PolylineIcon,
        tooltip: 'Create Path',
    },
    {
        id: 'polygon',
        label: 'Create Polygon',
        icon: HexagonOutlinedIcon,
        tooltip: 'Create Polygon'
    },
    {
        id: 'rectangle',
        label: 'Create Rectangle',
        icon: CropSquareIcon,
        tooltip: 'Create Rectangle',
    },
     {
        id: 'samPolygon',
        label: 'SAM Auto Segment',
        icon: AutoAwesomeIcon, // Or another appropriate icon
        tooltip: 'SAM: Auto-segment to create a polygon'
    },
    {
        id: 'templateMatch',
        label: 'Template Match',
        icon: ScienceIcon,
        tooltip: 'Match Template on Image/Folder'
    },
    // Processing Tools
    {
        id: 'contrastbrightness',
        label: 'Contrast / Brightness',
        icon: ContrastIcon,
        tooltip: 'Adjust Contrast/Brightness'
    },
    {
        id: 'threshold',
        label: 'Threshold',
        icon: LooksOneIcon,
        tooltip: 'Apply Threshold'
    },
    {
        id: 'detection',
        label: 'Edge Filter',
        icon: ShowChartIcon,
        tooltip: 'Apply Edge Filter'
    },
    {
        id: 'filter',
        label: 'Filters',
        icon: FilterListIcon,
        tooltip: 'Apply Image Filters'
    },
];

const SettingsPage: React.FC = () => {
  const theme = useTheme();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [tabValue, setTabValue] = useState(0);
  const isAdmin = useAppSelector(selectIsAdmin);
  const savedShortcutConfig = useAppSelector(selectAllShortcuts);

  // Get the saved config from Redux store
  const savedConfig = useAppSelector(selectInteractionConfig);
  const [config, setConfig] = useState({
    ...savedConfig
  });
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success' as 'success' | 'error' | 'info' | 'warning'
  });
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [tabToReset, setTabToReset] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);

  // Update local state when Redux state changes
  useEffect(() => {
    setConfig({
      ...savedConfig
    });
  }, [savedConfig]);

  // Check for unsaved changes
  useEffect(() => {
    const unsaved = JSON.stringify(config) !== JSON.stringify(savedConfig);
    setHasUnsavedChanges(unsaved);
  }, [config, savedConfig]);

  const handleTabChange = (_: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };
  const handleSave = () => {
    try {
      // Save to Redux store
      dispatch(updateInteractionConfig(config));
      setSnackbar({
        open: true,
        message: 'Settings saved successfully',
        severity: 'success'
      });
    } catch (error) {
      setSnackbar({
        open: true,
        message: 'Failed to save settings',
        severity: 'error'
      });
    }
  };
  const handleReset = () => {
    dispatch(resetInteractionConfig());
    setSnackbar({
      open: true,
      message: 'Settings reset to defaults',
      severity: 'success'
    });
  };
  const handleCloseSnackbar = () => {
    setSnackbar({
      ...snackbar,
      open: false
    });
  };

  const handleOpenResetDialog = (tabName: string) => {
    setTabToReset(tabName);
    setResetDialogOpen(true);
  };

  const handleCloseResetDialog = () => {
    setResetDialogOpen(false);
    setTabToReset(null);
  };

  const handleConfirmReset = () => {
    if (!tabToReset) return;

    let settingsToReset: Partial<typeof config> = {};
    let message = '';

    if (tabToReset === 'Interaction') {
      settingsToReset = {
        POINT_HIT_RADIUS: INTERACTION_CONFIG.POINT_HIT_RADIUS,
        LINE_HIT_RADIUS: INTERACTION_CONFIG.LINE_HIT_RADIUS,
        TIGHT_POINT_RADIUS_FACTOR: INTERACTION_CONFIG.TIGHT_POINT_RADIUS_FACTOR,
      };
      message = 'Interaction settings have been reset and saved.';
    } else if (tabToReset === 'Appearance') {
      settingsToReset = {
        BASE_RADIUS: INTERACTION_CONFIG.BASE_RADIUS,
        HOVER_GLOW_RADIUS_FACTOR: INTERACTION_CONFIG.HOVER_GLOW_RADIUS_FACTOR,
        SELECT_OUTLINE_RADIUS_FACTOR: INTERACTION_CONFIG.SELECT_OUTLINE_RADIUS_FACTOR,
        MIN_VISUAL_SIZE: INTERACTION_CONFIG.MIN_VISUAL_SIZE,
        DEFAULT_MEASUREMENT_COLOR: INTERACTION_CONFIG.DEFAULT_MEASUREMENT_COLOR,
        ACTIVE_MEASUREMENT_COLOR: INTERACTION_CONFIG.ACTIVE_MEASUREMENT_COLOR,
        SELECTED_COLOR: INTERACTION_CONFIG.SELECTED_COLOR,
        UNSELECTED_COLOR: INTERACTION_CONFIG.UNSELECTED_COLOR,
        HOVER_GLOW_COLOR: INTERACTION_CONFIG.HOVER_GLOW_COLOR,
        HOVER_STROKE_COLOR: INTERACTION_CONFIG.HOVER_STROKE_COLOR,
        SELECT_STROKE_COLOR: INTERACTION_CONFIG.SELECT_STROKE_COLOR,
        DEFAULT_STROKE_COLOR: INTERACTION_CONFIG.DEFAULT_STROKE_COLOR,
        HOVER_GLOW_WIDTH: INTERACTION_CONFIG.HOVER_GLOW_WIDTH,
        FIGURE_HOVER_GLOW_COLOR: INTERACTION_CONFIG.FIGURE_HOVER_GLOW_COLOR,
        EDITOR_BACKGROUND_COLOR: INTERACTION_CONFIG.EDITOR_BACKGROUND_COLOR,
        LABEL_FONT_SIZE: INTERACTION_CONFIG.LABEL_FONT_SIZE,
        LABEL_MIN_FONT_SIZE: INTERACTION_CONFIG.LABEL_MIN_FONT_SIZE,
        LABEL_TEXT_COLOR: INTERACTION_CONFIG.LABEL_TEXT_COLOR,
        LABEL_OUTLINE_COLOR: INTERACTION_CONFIG.LABEL_OUTLINE_COLOR,
        LABEL_OFFSET_X: INTERACTION_CONFIG.LABEL_OFFSET_X,
        LABEL_OFFSET_Y: INTERACTION_CONFIG.LABEL_OFFSET_Y,
      };
      message = 'Appearance settings have been reset and saved.';
    }

    if (Object.keys(settingsToReset).length > 0) {
      const newConfig = { ...config, ...settingsToReset };
      dispatch(updateInteractionConfig(newConfig));
      setSnackbar({ open: true, message, severity: 'success' });
    } else if (tabToReset === 'Keyboard Shortcuts') {
      dispatch(resetAllToolShortcuts());
      setSnackbar({ open: true, message: 'Keyboard shortcuts have been reset and saved.', severity: 'success' });
    }

    handleCloseResetDialog();
  };

  const handleAttemptClose = () => {
    if (hasUnsavedChanges) {
      setLeaveDialogOpen(true);
    } else {
      navigate('/editor');
    }
  };

  const handleCloseLeaveDialog = () => {
    setLeaveDialogOpen(false);
  };

  const handleConfirmLeave = () => {
    navigate('/editor');
  };

  // Update a config value with proper type handling
  const updateConfig = (key: keyof typeof config, value: any) => {
    setConfig(prevConfig => ({
      ...prevConfig,
      [key]: value
    }));
  };

  const SettingsTabFooter = ({ tabName }: { tabName: string }) => (
    <Box sx={{ mt: 'auto', pt: 2, display: 'flex', justifyContent: 'flex-end', borderTop: `1px solid ${theme.palette.divider}` }}>
        <Button variant="outlined" startIcon={<UndoIcon />} onClick={() => handleOpenResetDialog(tabName)} sx={{ mr: 2 }}>
            {`Reset ${tabName} to Default`}
        </Button>
        <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave}>
            Save Changes
        </Button>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100vh' }}>
      <TopToolbar 
        activeToolType=""
        onToolChange={() => {}}
        isImageLoaded={false}
        currentLayout={null}
        onLayoutChange={() => {}}
        availablePanels={[]}
        isPanelEffectivelyVisible={() => false}
        onTogglePanelVisibility={() => {}}
        onResetLayout={() => {}}
      />
      <Container maxWidth="lg" sx={{ mt: 4, mb: 4, flexGrow: 1, overflowY: 'auto' }}>
        <Paper sx={{ p: 3, position: 'relative' }}>
          <IconButton
            aria-label="close"
            onClick={handleAttemptClose}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
          <Box sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            mb: 3
          }}>
            <Typography variant="h4" component="h1">
              Settings
            </Typography>
          </Box>

          <Divider sx={{
            mb: 3
          }} />

          <Box sx={{
            borderBottom: 1,
            borderColor: 'divider'
          }}>
            <Tabs value={tabValue} onChange={handleTabChange} aria-label="settings tabs">
              <Tab label="Interaction" icon={<TouchAppIcon />} iconPosition="start" />
              <Tab label="Appearance" icon={<ColorLensIcon />} iconPosition="start" />
              <Tab label="Keyboard Shortcuts" icon={<KeyboardIcon />} iconPosition="start" />
              <Tab label="Labeling" icon={<LabelIcon />} iconPosition="start" />
              <Tab label="Templates" icon={<ListAltIcon />} iconPosition="start" />
              {isAdmin && <Tab label="Admin" icon={<AdminPanelSettingsIcon />} iconPosition="start" />}
            </Tabs>
          </Box>

          {/* Interaction Settings Tab */}
          <TabPanel value={tabValue} index={0}>
            <Box sx={{ flexGrow: 1, overflowY: 'auto', pr: 2 }}>
              <Typography variant="h6" gutterBottom>
                Point & Line Selection
              </Typography>
              
              <SettingSlider label="Point Hit Radius" value={config.POINT_HIT_RADIUS as number} onChange={value => updateConfig('POINT_HIT_RADIUS', value)} min={4} max={50} />
              
              <SettingSlider label="Line Hit Radius" value={config.LINE_HIT_RADIUS as number} onChange={value => updateConfig('LINE_HIT_RADIUS', value)} min={4} max={50} />
              
              <SettingSlider label="Tight Point Radius Factor" value={config.TIGHT_POINT_RADIUS_FACTOR as number} onChange={value => updateConfig('TIGHT_POINT_RADIUS_FACTOR', value)} min={0.1} max={1} step={0.1} />
            </Box>
            <SettingsTabFooter tabName="Interaction" />
          </TabPanel>

          {/* Appearance Settings Tab */}
          <TabPanel value={tabValue} index={1}>
            <Box sx={{ flexGrow: 1, overflowY: 'auto', pr: 2 }}>
              <Typography variant="h6" gutterBottom>
                Point Appearance
              </Typography>
              
              <SettingSlider label="Base Point Radius" value={config.BASE_RADIUS as number} onChange={value => updateConfig('BASE_RADIUS', value)} min={1} max={10} />
              
              <SettingSlider label="Hover Glow Factor" value={config.HOVER_GLOW_RADIUS_FACTOR as number} onChange={value => updateConfig('HOVER_GLOW_RADIUS_FACTOR', value)} min={1} max={3} step={0.1} />
              
              <SettingSlider label="Selection Outline Factor" value={config.SELECT_OUTLINE_RADIUS_FACTOR as number} onChange={value => updateConfig('SELECT_OUTLINE_RADIUS_FACTOR', value)} min={1} max={3} step={0.1} />
              
              <SettingSlider label="Minimum Visual Size" value={config.MIN_VISUAL_SIZE as number} onChange={value => updateConfig('MIN_VISUAL_SIZE', value)} min={0.5} max={5} step={0.5} />
              
              <Divider sx={{
                my: 3
              }} />
              
              <Typography variant="h6" gutterBottom>
                Measurement Colors
              </Typography>
              
              <ColorInput label="Default Measurement" value={config.DEFAULT_MEASUREMENT_COLOR as string} onChange={value => updateConfig('DEFAULT_MEASUREMENT_COLOR', value)} />
              
              <ColorInput label="Active Measurement" value={config.ACTIVE_MEASUREMENT_COLOR as string} onChange={value => updateConfig('ACTIVE_MEASUREMENT_COLOR', value)} />
              
              <ColorInput label="Selected Figure" value={config.SELECTED_COLOR as string} onChange={value => updateConfig('SELECTED_COLOR', value)} />
              
              <ColorInput label="Unselected Figure" value={config.UNSELECTED_COLOR as string} onChange={value => updateConfig('UNSELECTED_COLOR', value)} />

              <Divider sx={{
                my: 3
              }} />
              
              <Typography variant="h6" gutterBottom>
                Point Styling
              </Typography>
              
              <ColorInput label="Hover Glow" value={config.HOVER_GLOW_COLOR as string} onChange={value => updateConfig('HOVER_GLOW_COLOR', value)} />
              
              <ColorInput label="Hover Stroke" value={config.HOVER_STROKE_COLOR as string} onChange={value => updateConfig('HOVER_STROKE_COLOR', value)} />
              
              <ColorInput label="Selection Stroke" value={config.SELECT_STROKE_COLOR as string} onChange={value => updateConfig('SELECT_STROKE_COLOR', value)} />
              
              <ColorInput label="Default Stroke" value={config.DEFAULT_STROKE_COLOR as string} onChange={value => updateConfig('DEFAULT_STROKE_COLOR', value)} />
              
              <Divider sx={{
                my: 3
              }} />
              
              <Typography variant="h6" gutterBottom>
                Figure Rendering
              </Typography>
              
              <SettingSlider label="Hover Glow Width" value={config.HOVER_GLOW_WIDTH as number} onChange={value => updateConfig('HOVER_GLOW_WIDTH', value)} min={1} max={10} />
              
              <ColorInput label="Figure Hover Glow" value={config.FIGURE_HOVER_GLOW_COLOR as string} onChange={value => updateConfig('FIGURE_HOVER_GLOW_COLOR', value)} />
              
              <Divider sx={{
                my: 3
              }} />

              <Typography variant="h6" gutterBottom>
                Editor Appearance
              </Typography>

              {(() => {
                const isDefaultColor =
                  config.EDITOR_BACKGROUND_COLOR === INTERACTION_CONFIG.EDITOR_BACKGROUND_COLOR;
                const editorBgColorForDisplay =
                  theme.palette.mode === 'dark' && isDefaultColor
                    ? INTERACTION_CONFIG.EDITOR_BACKGROUND_COLOR_DARK
                    : config.EDITOR_BACKGROUND_COLOR;

                return (
                  <ColorInput
                    label="Editor Background"
                    value={editorBgColorForDisplay as string}
                    onChange={(value) => updateConfig('EDITOR_BACKGROUND_COLOR', value)}
                  />
                );
              })()}

              <Divider sx={{
                my: 3
              }} />
              
              <Typography variant="h6" gutterBottom>
                Label Rendering
              </Typography>
              
              <SettingSlider label="Font Size" value={config.LABEL_FONT_SIZE as number} onChange={value => updateConfig('LABEL_FONT_SIZE', value)} min={8} max={24} />
              
              <SettingSlider label="Min Font Size" value={config.LABEL_MIN_FONT_SIZE as number} onChange={value => updateConfig('LABEL_MIN_FONT_SIZE', value)} min={6} max={12} />
              
              <ColorInput label="Text Color" value={config.LABEL_TEXT_COLOR as string} onChange={value => updateConfig('LABEL_TEXT_COLOR', value)} />
              
              <ColorInput label="Outline Color" value={config.LABEL_OUTLINE_COLOR as string} onChange={value => updateConfig('LABEL_OUTLINE_COLOR', value)} />
              
              <SettingSlider label="X Offset" value={config.LABEL_OFFSET_X as number} onChange={value => updateConfig('LABEL_OFFSET_X', value)} min={0} max={20} />
              
              <SettingSlider label="Y Offset" value={config.LABEL_OFFSET_Y as number} onChange={value => updateConfig('LABEL_OFFSET_Y', value)} min={-20} max={20} />
            </Box>
            <SettingsTabFooter tabName="Appearance" />
          </TabPanel>

          {/* Keyboard Shortcuts Settings Tab - Index will be 2 */}
          <TabPanel value={tabValue} index={2}>
            <Typography variant="h6" gutterBottom>
              Toolbox Keyboard Shortcuts
            </Typography>
            {/* Ensure Box takes full height and then allow content to scroll */}
            <Box sx={{ flexGrow: 1, overflowY: 'auto', pr: 1, mr: -1, mb: 2, maxHeight: 'calc(100vh - 400px)' }}> {/* Adjusted maxHeight */}
              {allToolbarButtonsForShortcuts
                .filter(tool => tool.id && tool.label && !tool.action && !tool.isDivider) // Filter for actual tools
                .map((tool) => (
                  <ShortcutInput
                    key={tool.id}
                    toolId={tool.id}
                    toolLabel={tool.label!} // Assert label exists based on filter
                    toolIcon={tool.icon} // Pass the icon component
                    currentShortcut={savedShortcutConfig[tool.id]} // Get from Redux state
                    onSetShortcut={(toolId, shortcut) => {
                      dispatch(setShortcut({ toolId, shortcut }));
                      setSnackbar({ open: true, message: `Shortcut for ${tool.label} updated.`, severity: 'success' });
                    }}
                    allShortcuts={savedShortcutConfig} // Pass all current shortcuts for conflict checking
                  />
              ))}
            </Box>
            {/* Footer box for reset button, ensuring it's at the bottom */}
            <Box sx={{ mt: 'auto', pt: 2, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', borderTop: `1px solid ${theme.palette.divider}` }}>
              <Button
                variant="outlined"
                onClick={() => handleOpenResetDialog('Keyboard Shortcuts')}
                startIcon={<UndoIcon />}
                sx={{ mr: 2 }}
              >
                Reset Shortcuts to Default
              </Button>
              <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave}>
                Save Changes
              </Button>
            </Box>
          </TabPanel>

          {/* Labeling Tab - New Index 3 */}
          <TabPanel value={tabValue} index={3}>
              <LabelingSettings />
          </TabPanel>

          {/* Templates Tab - New Index 4 */}
          <TabPanel value={tabValue} index={4}>
            <Typography variant="h6" gutterBottom sx={{ mb: 2, flexShrink: 0 }}>
              Image Template Management
            </Typography>
            <TemplateBankPanel />
          </TabPanel>

          {/* Admin Settings Tab (conditional) - New Index 5 */}
          {isAdmin && <TabPanel value={tabValue} index={5}>
              <Box sx={{ flexGrow: 1, overflowY: 'auto', pr: 2 }}>
                <Typography variant="h6" gutterBottom>
                  Administrator Tools
                </Typography>
                <Button variant="contained" component={RouterLink} to="/admin/users" startIcon={<AdminPanelSettingsIcon />}>
                  Manage Users
                </Button>
              </Box>
            </TabPanel>}
        </Paper>

        <Dialog
            open={resetDialogOpen}
            onClose={handleCloseResetDialog}
            aria-labelledby="alert-dialog-title"
            aria-describedby="alert-dialog-description"
        >
            <DialogTitle id="alert-dialog-title">
                {`Reset ${tabToReset} Settings?`}
            </DialogTitle>
            <DialogContent>
                <DialogContentText id="alert-dialog-description">
                    {`This will reset all ${tabToReset?.toLowerCase()} settings to their default values. Do you want to proceed?`}
                </DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={handleCloseResetDialog}>Cancel</Button>
                <Button onClick={handleConfirmReset} autoFocus>
                    Proceed
                </Button>
            </DialogActions>
        </Dialog>

        <Dialog
          open={leaveDialogOpen}
          onClose={handleCloseLeaveDialog}
          aria-labelledby="leave-dialog-title"
          aria-describedby="leave-dialog-description"
        >
          <DialogTitle id="leave-dialog-title">
            Unsaved Changes
          </DialogTitle>
          <DialogContent>
            <DialogContentText id="leave-dialog-description">
              You have unsaved changes that will be lost. Are you sure you want to leave?
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleCloseLeaveDialog}>Cancel</Button>
            <Button onClick={handleConfirmLeave} color="primary" autoFocus>
              Leave Page
            </Button>
          </DialogActions>
        </Dialog>

        <Snackbar
          open={snackbar.open}
          autoHideDuration={6000}
          onClose={handleCloseSnackbar}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert onClose={handleCloseSnackbar} severity={snackbar.severity} sx={{ width: '100%' }}>
            {snackbar.message}
          </Alert>
        </Snackbar>
      </Container>
    </Box>
  );
};

export default SettingsPage;