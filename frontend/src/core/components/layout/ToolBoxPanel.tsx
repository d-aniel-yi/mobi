import React, { useMemo } from 'react';
import { Box, Typography, Paper, Grid, IconButton, Tooltip, Divider, Menu, MenuItem } from '@mui/material';
import {
    // Icons used in TopToolbar (relevant ones)
    Undo as UndoIcon,
    Redo as RedoIcon,
    NearMe as NearMeIcon,
    PanTool as PanToolIcon,
    Crop as CropIcon,
    Rotate90DegreesCw as Rotate90DegreesCwIcon,
    ZoomIn as ZoomInIcon,
    ZoomOut as ZoomOutIcon,
    FitScreen as FitScreenIcon,
    Straighten as StraightenIcon,
    SquareFoot as SquareFootIcon,
    Timeline as TimelineIcon,
    Polyline as PolylineIcon,
    AddCircleOutline as AddCircleOutlineIcon,
    HexagonOutlined as HexagonOutlinedIcon,
    Tune as TuneIcon,
    SaveAlt as SaveAltIcon,
    ArrowDropDown as ArrowDropDownIcon,
    // Icons used for processing menu items
    Contrast as ContrastIcon,
    LooksOne as LooksOneIcon,
    ShowChart as ShowChartIcon,
    AutoFixHigh as AutoFixHighIcon,
    FilterList as FilterListIcon,
    AutoAwesome as AutoAwesomeIcon,
    CropSquare as CropSquareIcon,
    Science as ScienceIcon,
} from '@mui/icons-material';


import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { useNavigate, NavigateFunction } from 'react-router-dom';
import { apiExportImage } from '@services/api'; // Assuming this path is correct
import { setLoading, setError } from '@core/store/slices/appSlice';
import { useToolContext, ToolContextType } from '@core/components/layout/Layout';
import { RootState } from '@core/store';
import { ThunkDispatch } from '@reduxjs/toolkit';
import { AnyAction, Dispatch } from 'redux';
import styles from '@core/components/layout/ToolBoxPanel.module.css'; // Import dedicated CSS module
import { useTheme } from '@mui/material/styles';

// Re-use definitions from TopToolbar (consider moving to a shared file)

type AppDispatch = ThunkDispatch<RootState, undefined, AnyAction> & Dispatch<AnyAction>;

interface TopToolbarPropsStub {
    activeToolType: string;
    onToolChange: (tool: string) => void;
    isImageLoaded: boolean;
}

interface HandlerContext {
    props: TopToolbarPropsStub; // Use the stub type
    isFolderSelected: boolean;
    currentImageId?: string;
    currentImageFilename?: string;
    toolContext: ToolContextType;
    dispatch: AppDispatch;
    navigate: NavigateFunction;
}

type ToolType = 'select' | 'pan' | 'crop' | 'zoom_in' | 'zoom_out' | 'fit_screen' | 'distance' | 'calibrate' | 'angle' | 'path' | 'polygon' | 'rectangle' | 'contrastbrightness' | 'threshold' | 'detection' | 'filter' | 'auto_detect' | 'path_mode_standard' | 'path_mode_edge' | 'rotate' | 'samPolygon' | 'templateMatch';

interface ToolDefinition {
    id: string;
    label: string;
    icon?: React.ElementType;
    menu?: 'file' | 'edit' | 'view' | 'measure' | 'processing';
    toolbarGroup?: number;
    isDivider?: boolean;
    disabled?: (context: HandlerContext) => boolean;
    selected?: (context: HandlerContext) => boolean;
    action?: (context: HandlerContext) => void;
    specialHandler?: (toolId: ToolType, context: HandlerContext) => void;
    tooltip?: string;
}

// --- Copy/Adapt handleExportImageAction --- 
/*
const handleExportImageAction = async (context: HandlerContext) => {
    const {
        dispatch,
        currentImageId,
        currentImageFilename
    } = context;
    if (!currentImageId || !currentImageFilename) {
        dispatch(setError("No image selected for export."));
        return;
    }
    dispatch(setLoading(true));
    dispatch(setError(null));
    try {
        const response = await apiExportImage(currentImageId);
        if (response.success && response.data) {
            const url = window.URL.createObjectURL(response.data);
            const link = document.createElement('a');
            link.href = url;
            const baseFilename = currentImageFilename.substring(0, currentImageFilename.lastIndexOf('.')) || currentImageFilename;
            const suggestedFilename = `${baseFilename}_annotated.png`;
            link.setAttribute('download', suggestedFilename);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        } else {
            dispatch(setError(response.error || "Failed to export image."));
        }
    } catch (error) {
        console.error("Export failed:", error);
        dispatch(setError(error instanceof Error ? error.message : "An unknown error occurred during export."));
    } finally {
        dispatch(setLoading(false));
    }
};
*/

// --- Copy/Adapt toolbarButtons definition --- 
// We'll filter/modify this list for the toolbox
const allToolbarButtons: ToolDefinition[] = [
    {
        id: 'undo',
        label: 'Undo',
        icon: UndoIcon,
        toolbarGroup: 1,
        tooltip: 'Undo (Not Implemented)'
    },
    {
        id: 'redo',
        label: 'Redo',
        icon: RedoIcon,
        toolbarGroup: 1,
        tooltip: 'Redo (Not Implemented)'
    },
    {
        id: 'select',
        label: 'Select / Edit',
        icon: NearMeIcon,
        toolbarGroup: 2,
        tooltip: 'Select / Edit'
    },
    {
        id: 'pan',
        label: 'Pan',
        icon: PanToolIcon,
        toolbarGroup: 2,
        tooltip: 'Pan'
    },
    {
        id: 'crop',
        label: 'Crop',
        icon: CropIcon,
        toolbarGroup: 2,
        selected: ctx => ctx.props.activeToolType === 'crop',
        specialHandler: (toolId, ctx) => {
            if (ctx.props.activeToolType === 'crop') {
                ctx.props.onToolChange('select');
            } else {
                ctx.props.onToolChange('crop');
            }
        },
        tooltip: 'Crop Image/Folder'
    },
    {
        id: 'rotate',
        label: 'Rotate',
        icon: Rotate90DegreesCwIcon,
        toolbarGroup: 2,
        tooltip: 'Rotate Image/Folder',
        selected: ctx => ctx.props.activeToolType === 'rotate'
    },
    {
        id: 'zoom_in',
        label: 'Zoom In',
        icon: ZoomInIcon,
        toolbarGroup: 2,
        tooltip: 'Zoom In (Not Implemented)'
    },
    {
        id: 'zoom_out',
        label: 'Zoom Out',
        icon: ZoomOutIcon,
        toolbarGroup: 2,
        tooltip: 'Zoom Out (Not Implemented)'
    },
    {
        id: 'fit_screen',
        label: 'Fit to Screen',
        icon: FitScreenIcon,
        toolbarGroup: 2,
        tooltip: 'Fit to Screen (Not Implemented)'
    },
    {
        id: 'distance',
        label: 'Measure Distance',
        icon: StraightenIcon,
        toolbarGroup: 3,
        tooltip: 'Measure Distance'
    },
    {
        id: 'calibrate',
        label: 'Set Scale / Calibrate',
        icon: SquareFootIcon,
        toolbarGroup: 3,
        tooltip: 'Set Scale / Calibrate'
    },
    {
        id: 'angle',
        label: 'Measure Angle',
        icon: TimelineIcon,
        toolbarGroup: 3,
        tooltip: 'Measure Angle'
    },
    {
        id: 'path',
        label: 'Create Path',
        icon: PolylineIcon,
        toolbarGroup: 3,
        tooltip: 'Create Path',
        selected: ctx => ctx.props.activeToolType === 'path'
    },
    {
        id: 'polygon',
        label: 'Create Polygon',
        icon: HexagonOutlinedIcon,
        toolbarGroup: 3,
        tooltip: 'Create Polygon'
    },
    {
        id: 'rectangle',
        label: 'Create Rectangle',
        icon: CropSquareIcon,
        toolbarGroup: 3,
        tooltip: 'Create Rectangle',
        disabled: ctx => !ctx.props.isImageLoaded,
        selected: ctx => ctx.props.activeToolType === 'rectangle'
    },
    // Processing Tools - keep them grouped for clarity
    {
        id: 'contrastbrightness',
        label: 'Contrast / Brightness',
        icon: ContrastIcon,
        toolbarGroup: 4,
        tooltip: 'Adjust Contrast/Brightness',
        selected: ctx => ctx.props.activeToolType === 'contrastbrightness'
    },
    {
        id: 'threshold',
        label: 'Threshold',
        icon: LooksOneIcon,
        toolbarGroup: 4,
        tooltip: 'Apply Threshold',
        selected: ctx => ctx.props.activeToolType === 'threshold'
    },
    {
        id: 'detection',
        label: 'Edge Filter',
        icon: ShowChartIcon,
        toolbarGroup: 4,
        tooltip: 'Apply Edge Filter',
        selected: ctx => ctx.props.activeToolType === 'detection'
    },
    {
        id: 'filter',
        label: 'Filters',
        icon: FilterListIcon,
        toolbarGroup: 4,
        tooltip: 'Apply Image Filters',
        selected: ctx => ctx.props.activeToolType === 'filter'
    },
    {
        id: 'auto_detect',
        label: 'Auto-detect Features',
        icon: AutoFixHighIcon,
        toolbarGroup: 4,
        tooltip: 'Auto-detect Features (Not Implemented)'
    },
    // New Tool: Template Match
    {
        id: 'templateMatch',
        label: 'Template Match',
        icon: ScienceIcon,
        toolbarGroup: 4,
        tooltip: 'Match Template on Image/Folder',
        disabled: ctx => !ctx.props.isImageLoaded && !ctx.isFolderSelected,
        selected: ctx => ctx.props.activeToolType === 'templateMatch'
    },

];

// Filter and group tools specifically for the toolbox panel
const toolboxTools = allToolbarButtons.filter(tool =>
    // Exclude non-implemented/less relevant tools for a dedicated panel for now
    !['undo', 'redo', 'zoom_in', 'zoom_out', 'fit_screen', 'auto_detect'].includes(tool.id)
);

interface ToolBoxPanelProps {
    // panelTitle?: string; // Removed
    // onClose?: () => void; // Removed
}

const ToolBoxPanel: React.FC<ToolBoxPanelProps> = (props) => {
    const dispatch = useAppDispatch();
    const navigate = useNavigate();
    const toolContext = useToolContext();
    const { activeToolType, setActiveToolType, pathToolMode, setPathToolMode, isSnappingEnabled, toggleSnapping } = useToolContext();
    const theme = useTheme();

    // Get state needed for context
    const currentImageId = useAppSelector(state => state.currentImage.currentImage?.id);
    const currentImageFilename = useAppSelector(state => state.currentImage.currentImage?.original_filename);
    const { selectedFolder, isFolderSelected } = useAppSelector(state => state.imageList);
    const isImageLoaded = !!currentImageId;

    // State for submenus (Path, Polygon)
    const [pathMenuAnchorEl, setPathMenuAnchorEl] = React.useState<null | HTMLElement>(null);
    const isPathMenuOpen = Boolean(pathMenuAnchorEl);
    const [polygonMenuAnchorEl, setPolygonMenuAnchorEl] = React.useState<null | HTMLElement>(null);
    const isPolygonMenuOpen = Boolean(polygonMenuAnchorEl);

    const [rotateMenuAnchorEl, setRotateMenuAnchorEl] = React.useState<null | HTMLElement>(null);
    const isRotateMenuOpen = Boolean(rotateMenuAnchorEl);

    // Create context for evaluating tool states
    // Note: using setActiveToolType directly as onToolChange
    const renderContext: HandlerContext = useMemo(() => ({
        props: {
            activeToolType,
            onToolChange: setActiveToolType, // Map context's onToolChange to setActiveToolType
            isImageLoaded,
        },
        isFolderSelected,
        currentImageId,
        currentImageFilename,
        toolContext,
        dispatch,
        navigate
    }), [
        activeToolType, setActiveToolType, isImageLoaded,
        isFolderSelected, currentImageId, currentImageFilename,
        toolContext, dispatch, navigate
    ]);

    // --- Handlers adapted from TopToolbar --- 
    const handleGenericToolSelect = (tool: ToolDefinition) => {
        if (tool.action) {
            tool.action(renderContext);
        } else if (tool.specialHandler) {
            tool.specialHandler(tool.id as ToolType, renderContext);
        } else if (tool.id && !tool.isDivider) {
            // Use the onToolChange from the context props stub
            if (tool.id === 'samPolygon') {
                console.log(`[ToolBoxPanel] Calling onToolChange with '${tool.id}'`);
            }
            renderContext.props.onToolChange(tool.id);
        } else {}
        
        // Close menus if they were open (important to restore this)
        handlePathMenuClose();
        handlePolygonMenuClose();
    };

    const handlePathMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
        console.log('Path menu open called');
        setPathMenuAnchorEl(event.currentTarget);
    };

    const handlePathMenuClose = () => {
        console.log('Path menu close called');
        setPathMenuAnchorEl(null);
    };

    const handlePathModeSelect = (mode: 'path' | 'edge_path') => {
        console.log(`Path mode selected: ${mode}`);
        toolContext.setPathToolMode(mode);
        if (activeToolType !== 'path') {
            renderContext.props.onToolChange('path');
        }
        handlePathMenuClose();
    };

    const handlePolygonMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
        console.log('Polygon menu open called');
        setPolygonMenuAnchorEl(event.currentTarget);
    };

    const handlePolygonMenuClose = () => {
        console.log('Polygon menu close called');
        setPolygonMenuAnchorEl(null);
    };

    const handlePolygonModeSelect = (mode: 'standard' | 'edge_path') => {
        console.log(`Polygon mode selected: ${mode}`);
        toolContext.setPolygonToolMode(mode);
        if (activeToolType !== 'polygon') {
            renderContext.props.onToolChange('polygon');
        }
        handlePolygonMenuClose();
    };

    const handleSamPolygonSelect = () => {
        console.log(`SAM Polygon selected`);
        renderContext.props.onToolChange('samPolygon');
        // toolContext.setPolygonToolMode('sam'); // Or a new mode if we define one
        handlePolygonMenuClose();
    };

    const handleRotateMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
        setRotateMenuAnchorEl(event.currentTarget);
    };

    const handleRotateMenuClose = () => {
        setRotateMenuAnchorEl(null);
    };

    const handleRotateModeSelect = (mode: 'manual' | 'align') => {
        toolContext.setRotateToolMode(mode);
        if (activeToolType !== 'rotate') {
            renderContext.props.onToolChange('rotate');
        }
        handleRotateMenuClose();
    };

    // --- Rendering Logic ---
    const renderToolButton = (button: ToolDefinition) => {
        if (button.id === 'path') {
            const isDisabled = button.disabled ? button.disabled(renderContext) : false;
            const isSelected = button.selected ? button.selected(renderContext) : activeToolType === 'path';
            const currentMode = renderContext.toolContext.pathToolMode;
            const isEdgeMode = currentMode === 'edge_path';
            const IconComponent = PolylineIcon;
            const pathTooltip = `Create Path (${isEdgeMode ? 'Edge Snap' : 'Standard'})`;
            
            return (
                <Tooltip key={button.id} title={isDisabled ? `${pathTooltip} (Disabled)` : pathTooltip} placement="right" disableInteractive>
                    <Box className={`${styles.toolGroupContainer} ${isSelected ? styles.toolGroupContainerSelected : ''}`}
                        sx={{
                            ...(isSelected && {
                                border: '1px solid #D9A16A',
                                bgcolor: 'rgba(217, 161, 106, 0.1)'
                            })
                        }}
                    >
                        <IconButton
                            disableRipple
                            onClick={() => handleGenericToolSelect(button)}
                            disabled={isDisabled}
                            className={`${styles.toolGroupButton} ${isSelected ? styles.toolGroupButtonSelected : ''}`}
                            sx={{
                                '&.MuiButtonBase-root': {
                                    color: isSelected ? '#D9A16A' : 'inherit',
                                    bgcolor: isSelected ? 'rgba(217, 161, 106, 0.1)' : 'transparent'
                                }
                            }}
                        >
                            <Box sx={{ 
                                display: 'flex', 
                                flexDirection: 'column', 
                                alignItems: 'center', 
                                fontSize: '0.6rem', 
                                position: 'relative',
                                mt: '0px' // No shift needed with top dropdown
                            }}>
                                <Box sx={{ position: 'relative' }}>
                                    <IconComponent fontSize="small" />
                                    {isEdgeMode && (
                                        <Box sx={{ 
                                            position: 'absolute',
                                            right: -2,
                                            bottom: -2,
                                            width: 6,
                                            height: 6,
                                            borderRadius: '50%',
                                            bgcolor: '#D9A16A', // tuxedo-accent
                                            border: '1px solid #2D2D2D' // tuxedo-gray
                                        }} />
                                    )}
                                </Box>
                                <Box 
                                    sx={{ 
                                        display: 'flex', 
                                        alignItems: 'center', 
                                        justifyContent: 'center',
                                        mt: 0.3,
                                        px: 0.5,
                                        py: 0.2,
                                        borderRadius: '3px',
                                        cursor: 'pointer',
                                        transition: 'all 0.2s ease',
                                        '&:hover': {
                                            backgroundColor: isSelected ? 'rgba(217, 161, 106, 0.2)' : 'rgba(248, 248, 248, 0.1)', 
                                        }
                                    }}
                                    onClick={(e: React.MouseEvent<HTMLDivElement>) => {
                                        e.stopPropagation();
                                        handlePathMenuOpen(e);
                                    }}
                                >
                                    <Typography variant="caption" sx={{ 
                                        fontSize: '0.6rem', 
                                        lineHeight: 1,
                                        color: 'inherit',
                                        fontWeight: isSelected ? 'bold' : 'normal',
                                        letterSpacing: '0.02em'
                                    }}>
                                        {isEdgeMode ? "Edge" : "Std"}
                                    </Typography>
                                    <ArrowDropDownIcon sx={{ 
                                        fontSize: '0.8rem', 
                                        ml: 0.1,
                                        color: theme.palette.mode === 'light' ? '#111111' : '#F8F8F8', 
                                    }} />
                                </Box>
                            </Box>
                        </IconButton>
                    </Box>
                </Tooltip>
            );
        }

        if (button.id === 'rotate') {
            const isDisabled = button.disabled ? button.disabled(renderContext) : false;
            const isSelected = button.selected ? button.selected(renderContext) : activeToolType === 'rotate';
            const currentMode = renderContext.toolContext.rotateToolMode;
            const isAlignMode = currentMode === 'align';
            const IconComponent = Rotate90DegreesCwIcon;
            const rotateTooltip = `Rotate (${isAlignMode ? 'Align' : 'Manual'})`;

            return (
                <Tooltip key={button.id} title={isDisabled ? `${rotateTooltip} (Disabled)` : rotateTooltip} placement="right" disableInteractive>
                    <Box className={`${styles.toolGroupContainer} ${isSelected ? styles.toolGroupContainerSelected : ''}`}
                        sx={{
                            ...(isSelected && {
                                border: '1px solid #D9A16A',
                                bgcolor: 'rgba(217, 161, 106, 0.1)'
                            })
                        }}
                    >
                        <IconButton
                            disableRipple
                            onClick={() => handleGenericToolSelect(button)}
                            disabled={isDisabled}
                            className={`${styles.toolGroupButton} ${isSelected ? styles.toolGroupButtonSelected : ''}`}
                            sx={{
                                '&.MuiButtonBase-root': {
                                    color: isSelected ? '#D9A16A' : 'inherit',
                                    bgcolor: isSelected ? 'rgba(217, 161, 106, 0.1)' : 'transparent'
                                }
                            }}
                        >
                            <Box sx={{ 
                                display: 'flex', 
                                flexDirection: 'column', 
                                alignItems: 'center', 
                                fontSize: '0.6rem', 
                                position: 'relative',
                                mt: '0px'
                            }}>
                                <Box sx={{ position: 'relative' }}>
                                    <IconComponent fontSize="small" />
                                </Box>
                                <Box 
                                    sx={{ 
                                        display: 'flex', 
                                        alignItems: 'center', 
                                        justifyContent: 'center',
                                        mt: 0.3,
                                        px: 0.5,
                                        py: 0.2,
                                        borderRadius: '3px',
                                        cursor: 'pointer',
                                        transition: 'all 0.2s ease',
                                        '&:hover': {
                                            backgroundColor: isSelected ? 'rgba(217, 161, 106, 0.2)' : 'rgba(248, 248, 248, 0.1)', 
                                        }
                                    }}
                                    onClick={(e: React.MouseEvent<HTMLDivElement>) => {
                                        e.stopPropagation();
                                        handleRotateMenuOpen(e);
                                    }}
                                >
                                    <Typography variant="caption" sx={{ 
                                        fontSize: '0.6rem', 
                                        lineHeight: 1,
                                        color: 'inherit',
                                        fontWeight: isSelected ? 'bold' : 'normal',
                                        letterSpacing: '0.02em'
                                    }}>
                                        {isAlignMode ? "Align" : "Manual"}
                                    </Typography>
                                    <ArrowDropDownIcon sx={{ 
                                        fontSize: '0.8rem', 
                                        ml: 0.1,
                                        color: theme.palette.mode === 'light' ? '#111111' : '#F8F8F8', 
                                    }} />
                                </Box>
                            </Box>
                        </IconButton>
                    </Box>
                </Tooltip>
            );
        }

        if (button.id === 'polygon') {
            const isDisabled = button.disabled ? button.disabled(renderContext) : false;
            const isSelected = activeToolType === 'polygon' || activeToolType === 'samPolygon';
            const currentMode = renderContext.toolContext.polygonToolMode;
            
            let modeText = "Std";
            let modeTooltipSuffix = "Standard";
            if (activeToolType === 'samPolygon') {
                modeText = "SAM";
                modeTooltipSuffix = "Auto Segment (SAM)";
            } else if (currentMode === 'edge_path') {
                modeText = "Edge";
                modeTooltipSuffix = "Edge Snap";
            }

            const IconComponent = HexagonOutlinedIcon;
            const polygonTooltip = `Create Polygon (${modeTooltipSuffix})`;
            
            return (
                <Tooltip key={button.id} title={isDisabled ? `${polygonTooltip} (Disabled)` : polygonTooltip} placement="right" disableInteractive>
                    <Box className={`${styles.toolGroupContainer} ${isSelected ? styles.toolGroupContainerSelected : ''}`}
                        sx={{
                            ...(isSelected && {
                                border: '1px solid #D9A16A',
                                bgcolor: 'rgba(217, 161, 106, 0.1)'
                            })
                        }}
                    >
                        <IconButton
                            disableRipple
                            onClick={() => handleGenericToolSelect(button)}
                            disabled={isDisabled}
                            className={`${styles.toolGroupButton} ${isSelected ? styles.toolGroupButtonSelected : ''}`}
                            sx={{
                                '&.MuiButtonBase-root': {
                                    color: isSelected ? '#D9A16A' : 'inherit',
                                    bgcolor: isSelected ? 'rgba(217, 161, 106, 0.1)' : 'transparent'
                                }
                            }}
                        >
                            <Box sx={{ 
                                display: 'flex', 
                                flexDirection: 'column', 
                                alignItems: 'center', 
                                fontSize: '0.6rem', 
                                position: 'relative',
                                mt: '0px' // No shift needed with top dropdown
                            }}>
                                <Box sx={{ position: 'relative' }}>
                                    <IconComponent fontSize="small" />
                                    {activeToolType === 'samPolygon' && (
                                        <AutoAwesomeIcon sx={{ 
                                            position: 'absolute',
                                            right: -3, // Adjusted for better visual balance
                                            bottom: -3, // Adjusted for better visual balance
                                            width: 8,   // Smaller to fit as a badge
                                            height: 8,  // Smaller to fit as a badge
                                            color: '#D9A16A', // tuxedo-accent
                                        }} />
                                    )}
                                    {activeToolType === 'polygon' && currentMode === 'edge_path' && (
                                        <Box sx={{ 
                                            position: 'absolute',
                                            right: -2,
                                            bottom: -2,
                                            width: 6,
                                            height: 6,
                                            borderRadius: '50%',
                                            bgcolor: '#D9A16A', // tuxedo-accent
                                            border: '1px solid #2D2D2D' // tuxedo-gray
                                        }} />
                                    )}
                                </Box>
                                <Box 
                                    sx={{ 
                                        display: 'flex', 
                                        alignItems: 'center', 
                                        justifyContent: 'center',
                                        mt: 0.3,
                                        px: 0.5,
                                        py: 0.2,
                                        borderRadius: '3px',
                                        cursor: 'pointer',
                                        transition: 'all 0.2s ease',
                                        '&:hover': {
                                            backgroundColor: isSelected ? 'rgba(217, 161, 106, 0.2)' : 'rgba(248, 248, 248, 0.1)', 
                                        }
                                    }}
                                    onClick={(e: React.MouseEvent<HTMLDivElement>) => {
                                        e.stopPropagation();
                                        handlePolygonMenuOpen(e);
                                    }}
                                >
                                    <Typography variant="caption" sx={{ 
                                        fontSize: '0.6rem', 
                                        lineHeight: 1,
                                        color: 'inherit',
                                        fontWeight: isSelected ? 'bold' : 'normal',
                                        letterSpacing: '0.02em'
                                    }}>
                                        {modeText}
                                    </Typography>
                                    <ArrowDropDownIcon sx={{ 
                                        fontSize: '0.8rem', 
                                        ml: 0.1,
                                        color: theme.palette.mode === 'light' ? '#111111' : '#F8F8F8', 
                                    }} />
                                </Box>
                            </Box>
                        </IconButton>
                    </Box>
                </Tooltip>
            );
        }

        const IconComponent = button.icon;
        if (!IconComponent) return null;

        const isDisabled = button.disabled ? button.disabled(renderContext) : false;
        const isSelected = button.selected ? button.selected(renderContext) : activeToolType === button.id;
        let tooltipTitle = button.tooltip || button.label;

        // Adjust tooltips based on context if needed
        if (button.id === 'contrastbrightness') {
            tooltipTitle = renderContext.isFolderSelected ? "Adjust folder images" : renderContext.props.isImageLoaded ? "Adjust image contrast/brightness" : "Select an image or folder";
        } else if (button.id === 'crop') {
            tooltipTitle = 'Crop';
        }

        return (
            <Tooltip key={button.id} title={isDisabled ? `${tooltipTitle} (Disabled)` : tooltipTitle} placement="right" disableInteractive>
                <span style={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}> 
                    <IconButton
                        disableRipple
                        onClick={() => handleGenericToolSelect(button)}
                        disabled={isDisabled}
                        className={isSelected ? styles.toolButtonSelected : styles.toolButton}
                        sx={{
                            '&.MuiButtonBase-root': {
                                border: isSelected ? '1px solid #D9A16A' : '1px solid transparent',
                                bgcolor: isSelected ? 'rgba(217, 161, 106, 0.1)' : 'transparent',
                                color: isSelected ? '#D9A16A' : 'inherit',
                                '&:hover': {
                                    bgcolor: 'rgba(217, 161, 106, 0.1)'
                                }
                            }
                        }}
                    >
                        <IconComponent fontSize="inherit" />
                    </IconButton>
                </span>
            </Tooltip>
        );
    };

    return (
        <Paper 
            sx={{ 
                height: '100%', 
                display: 'flex', 
                flexDirection: 'column', 
                overflow: 'hidden',
            }}
        >
            {/* Custom Header REMOVED from here */}

            {/* Ensure this Typography is also removed if it was part of the old internal header */}
            {/* <Typography variant="subtitle2" sx={{ fontWeight: 'bold', p: 1, borderBottom: 1, borderColor: 'divider', flexShrink: 0, display: 'none' }}>
                {props.panelTitle || 'Tools'}
            </Typography> */}
            <Box sx={{ flexGrow: 1, overflowY: 'auto', p: 1 }}> {/* Ensure this Box has padding if needed */}
                <Grid 
                    container 
                    spacing={1}
                    sx={{
                        width: '100%',
                        margin: 0,
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(25px, 1fr))',
                        gridAutoRows: 'minmax(30px, auto)',
                        gridGap: '8px',
                        padding: '4px',
                        maxHeight: '100%'
                    }}
                > 
                    {toolboxTools.map((tool) => (
                        <Box 
                            key={tool.id} 
                            sx={{
                                display: 'flex',
                                justifyContent: 'center',
                                alignItems: 'center',
                                width: '100%',
                                height: '100%',
                                minHeight: '36px',
                                maxHeight: '60px'
                            }}
                        >
                            <Box className={styles.toolItemContainer}>
                                {renderToolButton(tool)}
                            </Box>
                        </Box>
                    ))}
                </Grid>
            </Box>



            {/* Path Mode Menu */}
            <Menu
                id="path-mode-menu"
                anchorEl={pathMenuAnchorEl}
                open={isPathMenuOpen}
                onClose={handlePathMenuClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                }}
                sx={{
                  '& .MuiPaper-root': {
                    backgroundColor: theme.palette.mode === 'light' ? '#F8F8F8' : '#2D2D2D',
                    borderColor: '#2D2D2D',
                    border: '1px solid',
                    borderRadius: '4px',
                    mt: 0.5
                  }
                }}
            >
                <MenuItem onClick={() => handlePathModeSelect('path')} selected={toolContext.pathToolMode === 'path'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <PolylineIcon sx={{ mr: 1 }} fontSize="small" />
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Standard</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                Manual point placement
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
                <MenuItem onClick={() => handlePathModeSelect('edge_path')} selected={toolContext.pathToolMode === 'edge_path'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Box sx={{ position: 'relative', mr: 1 }}>
                            <PolylineIcon fontSize="small" />
                            <Box sx={{ 
                                position: 'absolute',
                                right: -2,
                                bottom: -2,
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                bgcolor: '#D9A16A', // tuxedo-accent
                                border: '1px solid #2D2D2D' // tuxedo-gray
                            }} />
                        </Box>
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Edge Snap</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                Smart edge detection
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
            </Menu>

            {/* Rotate Mode Menu */}
            <Menu
                id="rotate-mode-menu"
                anchorEl={rotateMenuAnchorEl}
                open={isRotateMenuOpen}
                onClose={handleRotateMenuClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                }}
                sx={{
                  '& .MuiPaper-root': {
                    backgroundColor: theme.palette.mode === 'light' ? '#F8F8F8' : '#2D2D2D',
                    borderColor: '#2D2D2D',
                    border: '1px solid',
                    borderRadius: '4px',
                    mt: 0.5
                  }
                }}
            >
                <MenuItem onClick={() => handleRotateModeSelect('manual')} selected={toolContext.rotateToolMode === 'manual'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Rotate90DegreesCwIcon sx={{ mr: 1 }} fontSize="small" />
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Manual</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                Rotate with slider/input
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
                <MenuItem onClick={() => handleRotateModeSelect('align')} selected={toolContext.rotateToolMode === 'align'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <StraightenIcon sx={{ mr: 1 }} fontSize="small" />
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Align</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                Straighten by drawing a line
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
            </Menu>

            {/* Polygon Mode Menu */}
            <Menu
                id="polygon-mode-menu"
                anchorEl={polygonMenuAnchorEl}
                open={isPolygonMenuOpen}
                onClose={handlePolygonMenuClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                }}
                sx={{
                  '& .MuiPaper-root': {
                    backgroundColor: theme.palette.mode === 'light' ? '#F8F8F8' : '#2D2D2D',
                    borderColor: '#2D2D2D',
                    border: '1px solid',
                    borderRadius: '4px',
                    mt: 0.5
                  }
                }}
            >
                <MenuItem onClick={() => handlePolygonModeSelect('standard')} selected={toolContext.polygonToolMode === 'standard' && activeToolType === 'polygon'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <HexagonOutlinedIcon sx={{ mr: 1 }} fontSize="small" />
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Standard</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                Manual point placement
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
                <MenuItem onClick={() => handlePolygonModeSelect('edge_path')} selected={toolContext.polygonToolMode === 'edge_path' && activeToolType === 'polygon'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Box sx={{ position: 'relative', mr: 1 }}>
                            <HexagonOutlinedIcon fontSize="small" />
                            <Box sx={{ 
                                position: 'absolute',
                                right: -2,
                                bottom: -2,
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                bgcolor: '#D9A16A', // tuxedo-accent
                                border: '1px solid #2D2D2D' // tuxedo-gray
                            }} />
                        </Box>
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Edge Snap</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                Smart edge detection
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
                <MenuItem onClick={handleSamPolygonSelect} selected={activeToolType === 'samPolygon'}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Box sx={{ position: 'relative', mr: 1 }}>
                            <HexagonOutlinedIcon fontSize="small" />
                            <AutoAwesomeIcon sx={{ 
                                position: 'absolute',
                                right: -4, // Adjust as needed
                                bottom: -4, // Adjust as needed
                                width: 10,  // Adjust as needed
                                height: 10, // Adjust as needed
                                color: '#D9A16A', // tuxedo-accent or another highlight color
                                // border: '1px solid #2D2D2D' // Optional border
                            }} />
                        </Box>
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                            <Typography variant="body2">Auto Segment</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                AI-powered segmentation
                            </Typography>
                        </Box>
                    </Box>
                </MenuItem>
            </Menu>
        </Paper>
    );
};

export default ToolBoxPanel; 