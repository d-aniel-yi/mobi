import React, { useState, useEffect, useCallback } from 'react';
import { AppBar, Toolbar, Typography, Box, IconButton, Divider, Button, Menu, MenuItem, Tooltip, Alert, Switch, Badge, useMediaQuery, Drawer, List, ListItem, ListItemIcon, ListItemText, Collapse } from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import SaveAltIcon from '@mui/icons-material/SaveAlt';
import UndoIcon from '@mui/icons-material/Undo';
import RedoIcon from '@mui/icons-material/Redo';
import PrintIcon from '@mui/icons-material/Print';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import GridOnIcon from '@mui/icons-material/GridOn';
import StraightenIcon from '@mui/icons-material/Straighten';
import CropIcon from '@mui/icons-material/Crop';
import TimelineIcon from '@mui/icons-material/Timeline';
import SquareFootIcon from '@mui/icons-material/SquareFoot';
import PanToolIcon from '@mui/icons-material/PanTool';
import PolylineIcon from '@mui/icons-material/Polyline';
import NearMeIcon from '@mui/icons-material/NearMe';
import LogoutIcon from '@mui/icons-material/Logout';
import HexagonOutlinedIcon from '@mui/icons-material/HexagonOutlined';
import ContrastIcon from '@mui/icons-material/Contrast';
import FolderIcon from '@mui/icons-material/Folder';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import AspectRatioIcon from '@mui/icons-material/AspectRatio';
import FilterListIcon from '@mui/icons-material/FilterList';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import LooksOneIcon from '@mui/icons-material/LooksOne';
import TuneIcon from '@mui/icons-material/Tune';
import SettingsIcon from '@mui/icons-material/Settings';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd';
import Rotate90DegreesCwIcon from '@mui/icons-material/Rotate90DegreesCw';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import CheckIcon from '@mui/icons-material/Check';
import MenuIcon from '@mui/icons-material/Menu';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { RootState } from '@core/store';
import { logout, selectCurrentUser } from '@core/store/slices/authSlice';
import { UserRole } from '@app-types/user';
import { useNavigate, NavigateFunction, Link } from 'react-router-dom';
import { apiExportImage } from '@services/api';
import { setLoading, setError } from '@core/store/slices/appSlice';
import { useToolContext, ToolContextType } from '@core/components/layout/Layout';
import { ThunkDispatch } from '@reduxjs/toolkit';
import { AnyAction, Dispatch } from 'redux';
import styles from '@core/components/layout/TopToolbar.module.css';
import clsx from 'clsx';
import { Theme, useTheme } from '@mui/material/styles';
import { Avatar } from '@mui/material';
import NotificationsIcon from '@mui/icons-material/Notifications';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { MosaicNode } from 'react-mosaic-component';
import { ViewId } from '@core/components/layout/LayoutManager';
import { NotificationBell } from '@core/components/notifications/NotificationBell';
import ExportPanel from '@core/components/dialogs/ExportPanel';

// Define PanelId locally for TopToolbar's use
export type PanelId = string; 

export interface PanelDefinition {
  id: PanelId;
  title: string;
}

interface TopToolbarProps {
  activeToolType: string;
  onToolChange: (tool: string) => void;
  isImageLoaded: boolean;
  showThemeToggle?: boolean;
  showLogo?: boolean;
  showSettings?: boolean;
  showNotifications?: boolean;
  showUserMenu?: boolean;
  showMenuButtons?: boolean;
  showLogout?: boolean;
  currentLayout: MosaicNode<PanelId> | null;
  onLayoutChange: (layout: MosaicNode<PanelId> | null) => void;
  availablePanels: PanelDefinition[];
  onTogglePanelVisibility: (panelId: PanelId) => void;
  onResetLayout?: () => void;
  isPanelEffectivelyVisible?: (panelId: PanelId) => boolean;
}

type AppDispatch = ThunkDispatch<RootState, undefined, AnyAction> & Dispatch<AnyAction>;

interface HandlerContext {
  props: TopToolbarProps;
  isFolderSelected: boolean;
  currentImageId?: string;
  currentImageFilename?: string;
  toolContext: ToolContextType;
  dispatch: AppDispatch;
  navigate: NavigateFunction;
  currentLayout: MosaicNode<PanelId> | null; 
  onLayoutChange: (layout: MosaicNode<PanelId> | null) => void;
  availablePanels: PanelDefinition[];
}

type ToolType = 'select' | 'pan' | 'crop' | 'zoom_in' | 'zoom_out' | 'fit_screen' | 'distance' | 'calibrate' | 'angle' | 'path' | 'polygon' | 'contrastbrightness' | 'threshold' | 'detection' | 'filter' | 'auto_detect' | 'path_mode_standard' | 'path_mode_edge' | 'rotate';
interface ToolDefinition {
  id: string;
  label: string;
  icon?: React.ElementType | undefined;
  menu?: 'file' | 'edit' | 'view' | 'measure' | 'processing' | 'windows';
  toolbarGroup?: number;
  isDivider?: boolean;
  disabled?: (context: HandlerContext) => boolean;
  selected?: (context: HandlerContext) => boolean;
  action?: (context: HandlerContext) => void;
  specialHandler?: (toolId: ToolType, context: HandlerContext) => void;
  tooltip?: string;
}

// Define the valid keys for menu anchors
type MenuId = NonNullable<ToolDefinition['menu'] | 'windows'>;

// --- Restore handleExportImageAction --- 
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
}; // --- End Restore handleExportImageAction ---

// --- Restore Menu Item Definitions --- 
const fileMenuItems: ToolDefinition[] = [{
  id: 'open_image',
  label: 'Open Image'
}, {
  id: 'save',
  label: 'Save',
  icon: SaveIcon
}, {
  id: 'export_results',
  label: 'Export Results',
  icon: SaveAltIcon,
  action: (ctx) => handleExportImageAction(ctx)
}, {
  id: 'divider_1',
  isDivider: true,
  label: ''
}, {
  id: 'print',
  label: 'Print',
  icon: PrintIcon
}];

const editMenuItems: ToolDefinition[] = [{
  id: 'undo',
  label: 'Undo',
  icon: UndoIcon
}, {
  id: 'redo',
  label: 'Redo',
  icon: RedoIcon
}, {
  id: 'divider_1',
  isDivider: true,
  label: ''
}, {
  id: 'rotate',
  label: 'Rotate',
  icon: Rotate90DegreesCwIcon,
  action: (ctx) => ctx.props.onToolChange('rotate')
}];

const viewMenuItems: ToolDefinition[] = [{
  id: 'zoom_in',
  label: 'Zoom In',
  icon: ZoomInIcon
}, {
  id: 'zoom_out',
  label: 'Zoom Out',
  icon: ZoomOutIcon
}, {
  id: 'fit_screen',
  label: 'Fit to Screen',
  icon: FitScreenIcon
}, {
  id: 'divider_1',
  isDivider: true,
  label: ''
}, {
  id: 'show_grid',
  label: 'Show Grid',
  icon: GridOnIcon
}, {
  id: 'show_rulers',
  label: 'Show Rulers'
}];

const measureMenuItems: ToolDefinition[] = [{
  id: 'distance',
  label: 'Measure Distance',
  icon: StraightenIcon,
  action: (ctx) => ctx.props.onToolChange('distance')
}, {
  id: 'calibrate',
  label: 'Set Scale / Calibrate',
  icon: SquareFootIcon,
  action: (ctx) => ctx.props.onToolChange('calibrate')
}, {
  id: 'angle',
  label: 'Measure Angle',
  icon: TimelineIcon,
  action: (ctx) => ctx.props.onToolChange('angle')
}, {
  id: 'path',
  label: 'Create Path',
  icon: PolylineIcon,
  action: (ctx) => ctx.props.onToolChange('path')
}, {
  id: 'polygon',
  label: 'Create Polygon',
  icon: HexagonOutlinedIcon,
  action: (ctx) => ctx.props.onToolChange('polygon')
}];

const processingToolMenuItems: ToolDefinition[] = [{
  id: 'contrastbrightness',
  label: 'Contrast / Brightness',
  icon: ContrastIcon,
  disabled: ctx => !ctx.props.isImageLoaded && !ctx.isFolderSelected,
  selected: ctx => ctx.props.activeToolType === 'contrastbrightness',
  specialHandler: (toolId, ctx) => {
    if (ctx.props.activeToolType === 'contrastbrightness') {
      ctx.props.onToolChange('select');
    } else {
      ctx.props.onToolChange('contrastbrightness');
    }
  }
}, {
  id: 'threshold',
  label: 'Threshold',
  icon: LooksOneIcon,
  disabled: ctx => !ctx.props.isImageLoaded && !ctx.isFolderSelected,
  selected: ctx => ctx.props.activeToolType === 'threshold',
  action: (ctx) => ctx.props.onToolChange('threshold')
}, {
  id: 'detection',
  label: 'Edge Filter',
  icon: ShowChartIcon,
  disabled: ctx => !ctx.props.isImageLoaded,
  selected: ctx => ctx.props.activeToolType === 'detection',
  action: (ctx) => ctx.props.onToolChange('detection')
}, {
  id: 'auto_detect',
  label: 'Auto-detect Features',
  icon: AutoFixHighIcon,
  disabled: ctx => !ctx.props.isImageLoaded,
  selected: ctx => ctx.props.activeToolType === 'auto_detect',
  action: (ctx) => ctx.props.onToolChange('auto_detect')
}, {
  id: 'filter',
  label: 'Filters',
  icon: FilterListIcon,
  disabled: ctx => !ctx.props.isImageLoaded,
  selected: ctx => ctx.props.activeToolType === 'filter',
  action: (ctx) => ctx.props.onToolChange('filter')
}, {
  id: 'crop',
  label: 'Crop',
  icon: CropIcon,
  disabled: ctx => !ctx.props.isImageLoaded && !ctx.isFolderSelected,
  selected: ctx => ctx.props.activeToolType === 'crop',
  specialHandler: (toolId, ctx) => {
    if (ctx.props.activeToolType === 'crop') {
      ctx.props.onToolChange('select');
    } else {
      ctx.props.onToolChange('crop');
    }
  }
}];

// Add a new menu definition for Windows
const windowsMenuItems: ToolDefinition[] = [
  {
    id: 'window_tools',
    label: 'Tools',
    icon: CheckIcon,
  },
  {
    id: 'window_files',
    label: 'Files',
    icon: CheckIcon,
  },
  {
    id: 'window_navigator',
    label: 'Navigator',
    icon: CheckIcon,
  },
  {
    id: 'window_toolsettings',
    label: 'Tool Settings',
    icon: CheckIcon,
  },
  {
    id: 'window_measurements',
    label: 'Measurements',
    icon: CheckIcon,
  },
];

const toolbarButtons: ToolDefinition[] = []; // Keep this empty

// Add ResponsiveMenu component
const ResponsiveMenu: React.FC<{
  menuItems: ToolDefinition[];
  onClose: () => void;
  open: boolean;
  onItemClick: (item: ToolDefinition) => void;
}> = ({ menuItems, onClose, open, onItemClick }) => {
  const [expandedMenu, setExpandedMenu] = useState<string | null>(null);

  const handleMenuClick = (menuId: string) => {
    setExpandedMenu(expandedMenu === menuId ? null : menuId);
  };

  const getMenuItems = (menuId: string) => {
    switch (menuId) {
      case 'file':
        return fileMenuItems;
      case 'edit':
        return editMenuItems;
      case 'view':
        return viewMenuItems;
      case 'measure':
        return measureMenuItems;
      case 'windows':
        return windowsMenuItems;
      default:
        return [];
    }
  };

  const mainMenuItems = [
    { id: 'file', label: 'File' },
    { id: 'edit', label: 'Edit' },
    { id: 'view', label: 'View' },
    { id: 'measure', label: 'Measure' },
    { id: 'windows', label: 'Windows' },
  ];

  return (
    <Drawer
      anchor="left"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: 280,
          backgroundColor: 'background.paper',
        },
      }}
    >
      <List>
        {mainMenuItems.map((item) => (
          <React.Fragment key={item.id}>
            <ListItem
              button
              onClick={() => handleMenuClick(item.id)}
              sx={{
                backgroundColor: expandedMenu === item.id ? 'action.selected' : 'transparent',
                '&:hover': {
                  backgroundColor: 'action.hover',
                },
              }}
            >
              <ListItemText 
                primary={item.label}
                primaryTypographyProps={{
                  fontWeight: expandedMenu === item.id ? 'bold' : 'normal',
                }}
              />
              {expandedMenu === item.id ? <ExpandLess /> : <ExpandMore />}
            </ListItem>
            <Collapse in={expandedMenu === item.id} timeout="auto" unmountOnExit>
              <List component="div" disablePadding>
                {getMenuItems(item.id).map((subItem) => (
                  subItem.isDivider ? (
                    <Divider key={subItem.id} />
                  ) : (
                    <ListItem
                      button
                      key={subItem.id}
                      onClick={() => {
                        onItemClick(subItem);
                        onClose();
                      }}
                      disabled={subItem.disabled ? subItem.disabled({} as HandlerContext) : false}
                      sx={{ pl: 4 }}
                    >
                      {subItem.icon && (
                        <ListItemIcon>
                          {React.createElement(subItem.icon as React.ElementType)}
                        </ListItemIcon>
                      )}
                      <ListItemText primary={subItem.label} />
                    </ListItem>
                  )
                ))}
              </List>
            </Collapse>
          </React.Fragment>
        ))}
      </List>
    </Drawer>
  );
};

// Stub functions - these will be properly implemented or passed from ImageEditorPage
const isPanelInLayout = (layout: MosaicNode<PanelId> | null, panelId: PanelId): boolean => {
  if (!layout) return false;
  // Recursive search function (simplified placeholder)
  function find(node: MosaicNode<PanelId>): boolean {
    if (typeof node === 'string') return node === panelId;
    if (node.first === panelId || node.second === panelId) return true;
    if (typeof node.first !== 'string' && find(node.first)) return true;
    if (typeof node.second !== 'string' && find(node.second)) return true;
    return false;
  }
  return find(layout);
};

const TopToolbar: React.FC<TopToolbarProps> = (props): JSX.Element | null => {
  const { 
    activeToolType, onToolChange, isImageLoaded, 
    showThemeToggle = true, showLogo = true, showSettings = true, 
    showNotifications = true, showUserMenu = true, showMenuButtons = true, showLogout = true,
    currentLayout, onLayoutChange, availablePanels = [],
    onTogglePanelVisibility,
    onResetLayout
  } = props;

  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const isMobile = useMediaQuery((theme: any) => theme.breakpoints.down('sm')); // Use any for theme if Theme not imported from @mui/material/styles
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
  const currentImageId = useAppSelector((state: RootState) => state.currentImage.currentImage?.id);
  const currentImageFilename = useAppSelector((state: RootState) => state.currentImage.currentImage?.original_filename);
  const { isFolderSelected } = useAppSelector((state: RootState) => state.imageList);
  const toolContext = useToolContext();
  const user = useAppSelector(selectCurrentUser);
  const [menuAnchors, setMenuAnchors] = React.useState<Record<MenuId | 'windows', null | HTMLElement>>({
    file: null,
    edit: null,
    view: null,
    measure: null,
    processing: null,
    windows: null
  });
  const theme = useTheme();
  const [darkMode, setDarkMode] = useState(theme.palette.mode === 'dark');
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  // Listen for theme changes
  useEffect(() => {
    const handleThemeChange = (e: CustomEvent) => {
      setDarkMode(e.detail === 'dark');
    };

    window.addEventListener('themeChange', handleThemeChange as EventListener);
    // Sync with theme mode on mount
    setDarkMode(theme.palette.mode === 'dark');
    return () => {
      window.removeEventListener('themeChange', handleThemeChange as EventListener);
    };
  }, [theme.palette.mode]);

  const handleMenuOpen = (event: React.MouseEvent<HTMLButtonElement>, menuId: MenuId | 'windows') => {
    setMenuAnchors(prev => ({
      ...prev,
      [menuId]: event.currentTarget
    }));
  };
  const handleMenuClose = (menuId: MenuId | 'windows') => {
    setMenuAnchors(prev => ({
      ...prev,
      [menuId]: null
    }));
  };

  // --- Restore handler for processing menu --- 
  const handleProcessingMenuClose = () => {
    setMenuAnchors(prev => ({
      ...prev,
      processing: null
    }));
  };
  // --- End Restore handler --- 

  const handleLogout = () => {
    dispatch(logout());
    navigate('/login');
  };
  const handleSettingsClick = () => {
    navigate('/settings');
  };
  const handleThemeToggle = () => {
    const newMode = !darkMode;
    setDarkMode(newMode);
    // Call the global theme setter function
    (window as any).setThemeMode(newMode ? 'dark' : 'light');
  };

  const menuActionContext = useCallback((): HandlerContext => ({
    props: props,
    isFolderSelected,
    currentImageId,
    currentImageFilename,
    toolContext,
    dispatch,
    navigate,
    currentLayout: currentLayout,
    onLayoutChange: onLayoutChange,
    availablePanels: availablePanels,
  }), [
    props, isFolderSelected, currentImageId, currentImageFilename, 
    toolContext, dispatch, navigate, 
    currentLayout, onLayoutChange, availablePanels
  ]);

  const handleGenericToolSelect = (tool: ToolDefinition) => {
    const context = menuActionContext(); // Get the memoized context
    if (tool.action) {
      (tool.action as (ctx: HandlerContext) => void)(context);
    } else if (tool.specialHandler) {
      tool.specialHandler(tool.id as any, context);
    } else if (tool.id && !tool.isDivider) {
      onToolChange(tool.id);
    }
    // Close all menus (existing logic)
  };

  // Render a Menu dynamically
  const renderMenu = (menuId: MenuId, menuItems: ToolDefinition[]) => {
    let finalMenuItemsJsx: JSX.Element[] = [];

    if (menuId === 'windows') {
      const dynamicPanelItems = availablePanels.map(panelDef => {
        // Use the new prop if available, otherwise fallback to isPanelInLayout
        const isVisible = props.isPanelEffectivelyVisible 
                          ? props.isPanelEffectivelyVisible(panelDef.id) 
                          : isPanelInLayout(currentLayout, panelDef.id);
        return {
          id: panelDef.id,
          label: panelDef.title,
          icon: isVisible ? CheckIcon : undefined, 
          action: () => onTogglePanelVisibility(panelDef.id),
          tooltip: `${isVisible ? 'Hide/Dock' : 'Show'} ${panelDef.title}`,
        } as ToolDefinition;
      }); 
      
      finalMenuItemsJsx = dynamicPanelItems.map(item => (
        <MenuItem 
          key={item.id} 
          onClick={(e: React.MouseEvent<HTMLElement>) => {
            if (item.action) {
                const directAction = item.action as () => void;
                directAction();
                handleMenuClose('windows');
            }
          }} 
          className={styles.menuItem}
        >
          {item.icon && (
            React.createElement(item.icon as React.ElementType, { className: styles.menuItemIcon })
          )}
          {item.label}
        </MenuItem>
      ));

      if (onResetLayout) {
        if (finalMenuItemsJsx.length > 0) {
          finalMenuItemsJsx.push(<Divider key="reset-layout-divider" />);
        }
        finalMenuItemsJsx.push(
          <MenuItem 
            key="reset-layout"
            onClick={() => { 
              onResetLayout(); 
              handleMenuClose('windows');
            }}
            className={styles.menuItem}
          >
            Reset Layout
          </MenuItem>
        );
      }
    } else {
      finalMenuItemsJsx = menuItems.map(item => 
        item.isDivider ? (
          <Divider key={item.id} />
        ) : (
          <MenuItem 
            key={item.id} 
            onClick={(e: React.MouseEvent<HTMLElement>) => handleGenericToolSelect(item)} 
            disabled={item.disabled ? item.disabled(menuActionContext()) : false} 
            selected={item.selected ? item.selected(menuActionContext()) : false}
            className={styles.menuItem}
          >
            {item.icon && (
              React.createElement(item.icon as React.ElementType, { className: styles.menuItemIcon })
            )}
            {item.label}
          </MenuItem>
        )
      );
    }

    return (
      <Menu 
        anchorEl={menuAnchors[menuId]} 
        open={Boolean(menuAnchors[menuId])} 
        onClose={() => handleMenuClose(menuId)}
      >
        {finalMenuItemsJsx}
      </Menu>
    );
  };
  const renderToolbarButtons = () => {
    const groupedButtons: Record<number, ToolDefinition[]> = {};
    toolbarButtons.forEach(button => {
      if (button.toolbarGroup) {
        if (!groupedButtons[button.toolbarGroup]) {
          groupedButtons[button.toolbarGroup] = [];
        }
        groupedButtons[button.toolbarGroup].push(button);
      }
    });
    
    return Object.keys(groupedButtons).map((groupKey, index) => {
      const groupNum = parseInt(groupKey);
      const buttonsInGroup = groupedButtons[groupNum];
      
      return (
        <React.Fragment key={`group-${groupNum}`}>
          {/* Toolbar buttons are now rendered in ToolBoxPanel */} 
        </React.Fragment>
      );
    });
  };

  // Permission check
  const canCreateMSOP = user?.role === UserRole.ENGINEER || user?.role === UserRole.ADMIN;
  
  return (
    <AppBar position="static" color="default" elevation={0}
      sx={(theme) => ({
        boxShadow: theme.palette.mode === 'light' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
        zIndex: 1201
      })}
    >
      <Toolbar>
        {showLogo && (
          <Typography 
            variant="h6" 
            component="div" 
            className={styles.logo}
            onClick={() => navigate('/editor')}
            sx={{ 
              display: 'flex', 
              alignItems: 'center',
              fontSize: isMobile ? '1.1rem' : '1.25rem'
            }}
          >
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center',
              marginRight: 2
            }}>
              <img 
                src="/mobi.svg" 
                alt="Mobi Logo" 
                className={styles.logoIcon}
                style={{ 
                  margin: 0,
                  width: isMobile ? '36px' : '48px',
                  height: isMobile ? '36px' : '48px'
                }} 
              />
            </Box>
            {!isMobile && 'Mobi'}
          </Typography>
        )}

        {showMenuButtons && (
          <>
            {isMobile ? (
              <>
                <IconButton
                  edge="start"
                  color="inherit"
                  aria-label="menu"
                  onClick={() => setMobileMenuOpen(true)}
                  sx={{ 
                    ml: 1,
                    color: (theme) => theme.palette.mode === 'light' ? '#111111' : undefined
                  }}
                >
                  <MenuIcon />
                </IconButton>
                <ResponsiveMenu
                  menuItems={fileMenuItems.concat(editMenuItems, viewMenuItems, measureMenuItems, windowsMenuItems)}
                  open={mobileMenuOpen}
                  onClose={() => setMobileMenuOpen(false)}
                  onItemClick={handleGenericToolSelect}
                />
              </>
            ) : (
              <Box sx={{ display: 'flex', ml: 3 }}>
                <Button 
                  className={styles.menuButton}
                  sx={{ 
                    mx: 2,
                    minWidth: '60px',
                    justifyContent: 'center'
                  }}
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => handleMenuOpen(e, 'file' as MenuId)}
                >
                  File
                </Button>
                {renderMenu('file', fileMenuItems)}

                <Button 
                  className={styles.menuButton}
                  sx={{ 
                    mx: 2,
                    minWidth: '60px',
                    justifyContent: 'center'
                  }}
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => handleMenuOpen(e, 'edit' as MenuId)}
                >
                  Edit
                </Button>
                {renderMenu('edit', editMenuItems)}

                <Button 
                  className={styles.menuButton}
                  sx={{ 
                    mx: 2,
                    minWidth: '60px',
                    justifyContent: 'center'
                  }}
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => handleMenuOpen(e, 'view' as MenuId)}
                >
                  View
                </Button>
                {renderMenu('view', viewMenuItems)}

                <Button 
                  className={styles.menuButton}
                  sx={{ 
                    mx: 2,
                    minWidth: '60px',
                    justifyContent: 'center'
                  }}
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => handleMenuOpen(e, 'measure' as MenuId)}
                >
                  Measure
                </Button>
                {renderMenu('measure', measureMenuItems)}

                <Button 
                  className={styles.menuButton}
                  sx={{ 
                    mx: 2,
                    minWidth: '60px',
                    justifyContent: 'center'
                  }}
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => handleMenuOpen(e, 'windows')}
                >
                  Windows
                </Button>
                {renderMenu('windows', windowsMenuItems)}
              </Box>
            )}
          </>
        )}

        <Box sx={{ flexGrow: 1 }} />

        <Box className={styles.rightButtons}>
          {canCreateMSOP && showMenuButtons && !isMobile && (
            <Tooltip title="Manage mSOP/Wizard">
              <Button 
                component={Link} 
                to="/manage-msops" 
                color="inherit" 
                startIcon={<PlaylistAddIcon />} 
                className={styles.actionButton}
                sx={{ mx: 0.5 }}
              >
                Manage mSOPs
              </Button>
            </Tooltip>
          )}
          {/* Export Measurements Button */}
          {user && showMenuButtons && !isMobile && (
            <Tooltip title="Export">
              <Button
                color="inherit"
                startIcon={<SaveAltIcon />}
                className={styles.actionButton}
                sx={{ mx: 0.5 }}
                onClick={() => setExportDialogOpen(true)}
              >
                Export
              </Button>
            </Tooltip>
          )}

          {showThemeToggle && (
            <Tooltip title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
              <Box
                onClick={handleThemeToggle}
                sx={(theme: Theme) => ({
                  display: 'flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                  borderRadius: '20px',
                  px: 1,
                  py: 0.5,
                  mx: 0.5,
                  transition: 'background 0.2s',
                  minWidth: isMobile ? '48px' : '64px',
                  justifyContent: 'center',
                  backgroundColor: 'transparent',
                  boxShadow: 'none',
                  '&:hover': {
                    backgroundColor: theme.palette.mode === 'dark' ? '#232323' : '#ECEFF1',
                    boxShadow: theme.palette.mode === 'dark' ? '0 0 0 1px #444' : '0 0 0 1px #ccc',
                  },
                })}
                tabIndex={0}
                role="button"
                aria-pressed={darkMode}
              >
                <LightModeIcon
                  sx={{
                    color: !darkMode ? 'var(--mui-primary-main)' : 'var(--mui-text-secondary)',
                    opacity: !darkMode ? 1 : 0.5,
                    fontSize: isMobile ? 18 : 22,
                    mx: 0.5,
                    transition: 'color 0.2s, opacity 0.2s',
                  }}
                />
                <Box
                  sx={{
                    width: isMobile ? 24 : 28,
                    height: isMobile ? 14 : 18,
                    mx: 0.5,
                    borderRadius: '10px',
                    background: darkMode ? '#546E7A' : '#ECEFF1',
                    border: '1px solid',
                    borderColor: darkMode ? '#232323' : '#ccc',
                    display: 'flex',
                    alignItems: 'center',
                    position: 'relative',
                    transition: 'background 0.2s',
                  }}
                >
                  <Box
                    sx={{
                      position: 'absolute',
                      left: darkMode ? (isMobile ? 12 : 14) : 0,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: isMobile ? 12 : 14,
                      height: isMobile ? 12 : 14,
                      borderRadius: '50%',
                      background: darkMode ? '#90A4AE' : '#FFD600',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.12)',
                      transition: 'left 0.2s, background 0.2s',
                    }}
                  />
                </Box>
                <DarkModeIcon
                  sx={{
                    color: darkMode ? 'var(--mui-primary-main)' : 'var(--mui-text-secondary)',
                    opacity: darkMode ? 1 : 0.5,
                    fontSize: isMobile ? 18 : 22,
                    mx: 0.5,
                    transition: 'color 0.2s, opacity 0.2s',
                  }}
                />
              </Box>
            </Tooltip>
          )}

          {showNotifications && !isMobile && (
            <Box sx={{ mx: 0.5 }}>
              <NotificationBell />
            </Box>
          )}

          {showSettings && !isMobile && (
            <Tooltip title="Settings">
              <IconButton 
                onClick={handleSettingsClick} 
                color="inherit"
                sx={(theme: Theme) => ({
                  mx: 0.5,
                  color: theme.palette.mode === 'light' ? '#111111 !important' : undefined,
                })}
              >
                <SettingsIcon />
              </IconButton>
            </Tooltip>
          )}
          
          {showLogout && (
            <Tooltip title="Log Out">
              <IconButton 
                onClick={handleLogout} 
                color="inherit"
                sx={(theme: Theme) => ({
                  mx: 0.5,
                  color: theme.palette.mode === 'light' ? '#111111 !important' : undefined,
                })}
              >
                <LogoutIcon />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Toolbar>
      <ExportPanel open={exportDialogOpen} onClose={() => setExportDialogOpen(false)} />
    </AppBar>
  );
};

export default TopToolbar;