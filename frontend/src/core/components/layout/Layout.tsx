import React, { createContext, useState, useContext, useMemo, useCallback, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Box } from '@mui/material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import Loader from '@core/components/ui/Loader';
import { CropToolProvider } from '@core/context/CropToolContext';
import styles from '@core/components/layout/Layout.module.css';
import { UserUIPersistenceState } from '@app-types/persistence';
import GlobalErrorNotifier from '@core/components/notifications/GlobalErrorNotifier';
import NotificationToast from '@core/components/notifications/NotificationToast';
import { startBatchTask } from '@core/store/slices/taskSlice';
import { TaskCreateRequest } from '@services/api';

// Define ToolContext
export interface ToolContextType {
  activeToolType: string;
  setActiveToolType: (toolType: string) => void;
  isSnappingEnabled: boolean;
  toggleSnapping: () => void;
  snapRadius: number;
  setSnapRadius: (radius: number) => void;
  pathToolMode: 'path' | 'edge_path';
  setPathToolMode: (mode: 'path' | 'edge_path') => void;
  polygonToolMode: 'standard' | 'edge_path';
  setPolygonToolMode: (mode: 'standard' | 'edge_path') => void;
  rotateToolMode: 'manual' | 'align';
  setRotateToolMode: (mode: 'manual' | 'align') => void;
  applyRotation: (angle: number) => void;

  // --- Graph Search (Live Wire) Parameters ---
  graphGaussianSigma: number;
  setGraphGaussianSigma: (sigma: number) => void;
  graphSnapRadiusPercent: number;
  setGraphSnapRadiusPercent: (percent: number) => void;
  graphEdgeMethod: 'sobel' | 'canny' | 'laplacian';
  setGraphEdgeMethod: (method: 'sobel' | 'canny' | 'laplacian') => void;
  graphCannyThreshold1: number;
  setGraphCannyThreshold1: (threshold: number) => void;
  graphCannyThreshold2: number;
  setGraphCannyThreshold2: (threshold: number) => void;
  graphEnableDenoise: boolean;
  setGraphEnableDenoise: (enable: boolean) => void;
  graphDenoiseStrength: number;
  setGraphDenoiseStrength: (strength: number) => void;
  graphBaseCost: number;
  setGraphBaseCost: (cost: number) => void;
  // --- End Graph Search Parameters ---

  // --- Add NEW Optimization Params ---
  graphSubdivisionThresholdPx: number;
  setGraphSubdivisionThresholdPx: (px: number) => void;
  graphSnapFalloffFactor: number;
  setGraphSnapFalloffFactor: (factor: number) => void;
  graphPostSmoothingSigma: number;
  setGraphPostSmoothingSigma: (sigma: number) => void;
  graphUseAstar: boolean;
  setGraphUseAstar: (use: boolean) => void;
  graphUsePyramid: boolean;
  setGraphUsePyramid: (use: boolean) => void;
  graphPyramidCorridorWidthPx: number;
  setGraphPyramidCorridorWidthPx: (width: number) => void;
  // --- End NEW Optimization Params ---

  // SAM Polygon Tool Prompt Type
  samPromptType: 'point' | 'box';
  setSamPromptType: (mode: 'point' | 'box') => void;
  isDistanceEdgeSnapEnabled: boolean;
  toggleDistanceEdgeSnap: () => void;
  distanceEdgeSnapRadius: number;
  setDistanceEdgeSnapRadius: (radius: number) => void;
  edgeStrengthThreshold: number;
  setEdgeStrengthThreshold: (threshold: number) => void;

  // Label Class for Rectangle Tool
  selectedLabelClassId: string; // used for rectangle and polygon defaults
  setSelectedLabelClassId: (classId: string) => void;
  labelClasses: { id: string; name: string; color: string }[];
  setLabelClasses: (classes: { id: string; name: string; color: string }[]) => void;
}

// Create the Tool Context with default values for new parameters
export const ToolContext = createContext<ToolContextType>({
  activeToolType: '',
  setActiveToolType: () => {},
  isSnappingEnabled: true,
  toggleSnapping: () => {},
  snapRadius: 10,
  setSnapRadius: () => {},
  pathToolMode: 'path',
  setPathToolMode: () => {},
  polygonToolMode: 'standard',
  setPolygonToolMode: () => {},
  rotateToolMode: 'manual',
  setRotateToolMode: () => {},
  applyRotation: () => {},
  // --- Default Graph Search Values (match backend where possible) ---
  graphGaussianSigma: 1.0,
  setGraphGaussianSigma: () => {},
  graphSnapRadiusPercent: 1.0,
  setGraphSnapRadiusPercent: () => {},
  graphEdgeMethod: 'sobel',
  setGraphEdgeMethod: () => {},
  graphCannyThreshold1: 50,
  setGraphCannyThreshold1: () => {},
  graphCannyThreshold2: 150,
  setGraphCannyThreshold2: () => {},
  graphEnableDenoise: true,
  setGraphEnableDenoise: () => {},
  graphDenoiseStrength: 1.0,
  setGraphDenoiseStrength: () => {},
  graphBaseCost: 0.1,
  setGraphBaseCost: () => {},
  // --- Add Defaults for NEW Optimization Params ---
  graphSubdivisionThresholdPx: 75,
  setGraphSubdivisionThresholdPx: () => {},
  graphSnapFalloffFactor: 0.33,
  setGraphSnapFalloffFactor: () => {},
  graphPostSmoothingSigma: 0.0, // Default for path, adjust if needed for polygon?
  setGraphPostSmoothingSigma: () => {},
  graphUseAstar: false,
  setGraphUseAstar: () => {},
  graphUsePyramid: true,
  setGraphUsePyramid: () => {},
  graphPyramidCorridorWidthPx: 20,
  setGraphPyramidCorridorWidthPx: () => {},
  // --- End Defaults for NEW Optimization Params ---

  // SAM Polygon Tool Prompt Type Default
  samPromptType: 'point',
  setSamPromptType: () => {},
  isDistanceEdgeSnapEnabled: false,
  toggleDistanceEdgeSnap: () => {},
  distanceEdgeSnapRadius: 20,
  setDistanceEdgeSnapRadius: () => {},
  edgeStrengthThreshold: 0.05,
  setEdgeStrengthThreshold: () => {},

  // Label Class for Rectangle Tool
  selectedLabelClassId: '',
  setSelectedLabelClassId: () => {},
  labelClasses: [],
  setLabelClasses: () => {},
});

// Hook for using the Tool Context
export const useToolContext = () => useContext(ToolContext);

// Define MeasurementSelectionContext
export interface MeasurementSelectionContextType {
  selectedMeasurementIds: string[];
  selectSingleMeasurement: (id: string | null) => void;
  toggleMeasurementSelection: (id: string) => void;
  clearMeasurementSelection: () => void;
  setMultipleMeasurements: (ids: string[]) => void;
}

// Create the Measurement Selection Context
export const MeasurementSelectionContext = createContext<MeasurementSelectionContextType>({
  selectedMeasurementIds: [],
  selectSingleMeasurement: () => {},
  toggleMeasurementSelection: () => {},
  clearMeasurementSelection: () => {},
  setMultipleMeasurements: () => {}
});

// Hook for using the Measurement Selection Context
export const useMeasurementSelectionContext = () => useContext(MeasurementSelectionContext);

// --- Dedicated components for global state --- 
const GlobalLoader: React.FC = () => {
  const loading = useAppSelector(state => state.app.loading);
  return loading ? <Loader /> : null;
};

// Main Layout component
const Layout: React.FC = () => {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector(state => state.auth.user);
  const currentImage = useAppSelector(state => state.currentImage.currentImage);
  const { selectedFolder, isFolderSelected, images } = useAppSelector(state => state.imageList);
  const { labelClasses: reduxLabelClasses } = useAppSelector(state => state.labelClasses);

  const getInitialTool = () => {
    if (currentUser) {
      try {
        const storageKey = `mobi-ui-persistence-${currentUser.id}`;
        const savedStateRaw = localStorage.getItem(storageKey);
        if (savedStateRaw) {
          const savedState: UserUIPersistenceState = JSON.parse(savedStateRaw);
          return savedState.lastActiveTool || 'select';
        }
      } catch (error) {
        console.error("Failed to load last active tool:", error);
      }
    }
    return 'select';
  };

  const getInitialPathToolMode = () => {
    if (currentUser) {
      try {
        const storageKey = `mobi-ui-persistence-${currentUser.id}`;
        const savedStateRaw = localStorage.getItem(storageKey);
        if (savedStateRaw) {
          const savedState: UserUIPersistenceState = JSON.parse(savedStateRaw);
          return savedState.lastPathToolMode || 'path';
        }
      } catch (error) {
        console.error('Failed to load last path tool mode:', error);
      }
    }
    return 'path';
  };

  const [activeToolType, setActiveToolType] = useState<string>(getInitialTool);
  const [isSnappingEnabled, setIsSnappingEnabled] = useState<boolean>(true);
  const [snapRadius, setSnapRadiusState] = useState<number>(10);
  const [pathToolMode, setPathToolModeState] = useState<'path' | 'edge_path'>(getInitialPathToolMode());
  const [polygonToolMode, setPolygonToolModeState] = useState<'standard' | 'edge_path'>('standard');
  const [rotateToolMode, setRotateToolModeState] = useState<'manual' | 'align'>('manual');

  // State for selected measurements (now an array)
  const [selectedMeasurementIds, setSelectedMeasurementIds] = useState<string[]>([]);

  // State for graph search parameters
  const [graphGaussianSigma, setGraphGaussianSigmaState] = useState<number>(1.0);
  const [graphSnapRadiusPercent, setGraphSnapRadiusPercentState] = useState<number>(1.0); // Default to 1.0 (1%)
  const [graphEdgeMethod, setGraphEdgeMethodState] = useState<'sobel' | 'canny' | 'laplacian'>('sobel');
  const [graphCannyThreshold1, setGraphCannyThreshold1State] = useState<number>(50);
  const [graphCannyThreshold2, setGraphCannyThreshold2State] = useState<number>(150);
  const [graphEnableDenoise, setGraphEnableDenoiseState] = useState<boolean>(true);
  const [graphDenoiseStrength, setGraphDenoiseStrengthState] = useState<number>(1.0);
  const [graphBaseCost, setGraphBaseCostState] = useState<number>(0.1);

  // --- Add State for NEW Optimization Params ---
  const [graphSubdivisionThresholdPx, setGraphSubdivisionThresholdPxState] = useState<number>(75);
  const [graphSnapFalloffFactor, setGraphSnapFalloffFactorState] = useState<number>(0.33);
  const [graphPostSmoothingSigma, setGraphPostSmoothingSigmaState] = useState<number>(0.0);
  const [graphUseAstar, setGraphUseAstarState] = useState<boolean>(false);
  const [graphUsePyramid, setGraphUsePyramidState] = useState<boolean>(true);
  const [graphPyramidCorridorWidthPx, setGraphPyramidCorridorWidthPxState] = useState<number>(20);
  // --- End State for NEW Optimization Params ---

  // State for SAM prompt type
  const [samPromptType, setSamPromptTypeState] = useState<'point' | 'box'>('point');
  const [isDistanceEdgeSnapEnabled, setIsDistanceEdgeSnapEnabled] = useState<boolean>(false);
  const [distanceEdgeSnapRadius, setDistanceEdgeSnapRadiusState] = useState<number>(20);
  const [edgeStrengthThreshold, setEdgeStrengthThresholdState] = useState<number>(0.05);
  const [selectedLabelClassId, setSelectedLabelClassIdState] = useState<string>('');
  const [labelClasses, setLabelClassesState] = useState<{ id: string; name: string; color: string }[]>([]);

  useEffect(() => {
    setLabelClassesState(reduxLabelClasses);
  }, [reduxLabelClasses]);


  // ----------------------------------------------
  // Rehydrate tool preferences once auth/user info
  // is available. This avoids the early default-
  // overwrite that happened on first mount.
  // ----------------------------------------------
  const hasRehydratedRef = React.useRef(false);
  useEffect(() => {
    if (!currentUser || hasRehydratedRef.current) return;

    try {
      const storageKey = `mobi-ui-persistence-${currentUser.id}`;
      const savedRaw = localStorage.getItem(storageKey);
      if (savedRaw) {
        const saved: UserUIPersistenceState = JSON.parse(savedRaw);
        if (saved.lastActiveTool) setActiveToolType(saved.lastActiveTool);
        if (saved.lastPathToolMode) setPathToolModeState(saved.lastPathToolMode as 'path' | 'edge_path');
        if (saved.defaultLabelClassId) setSelectedLabelClassIdState(saved.defaultLabelClassId);
      }
    } catch (err) {
      console.error('Failed to rehydrate tool preferences:', err);
    }

    hasRehydratedRef.current = true;
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      try {
        const storageKey = `mobi-ui-persistence-${currentUser.id}`;
        const savedStateRaw = localStorage.getItem(storageKey);
        const savedState: UserUIPersistenceState = savedStateRaw ? JSON.parse(savedStateRaw) : { mosaicLayout: null, floatingPanels: {}, fileExplorer: {} };
        
        savedState.lastActiveTool = activeToolType;
        savedState.lastPathToolMode = pathToolMode;
        savedState.defaultLabelClassId = selectedLabelClassId;
        
        localStorage.setItem(storageKey, JSON.stringify(savedState));
      } catch (error) {
        console.error('Failed to save tool persistence data:', error);
      }
    }
  }, [activeToolType, pathToolMode, selectedLabelClassId, currentUser]);

  // Function to toggle snapping
  const toggleSnapping = () => {
    setIsSnappingEnabled(prevState => !prevState);
  };

  // Function to set snap radius with validation
  const setSnapRadius = (radius: number) => {
    const clampedRadius = Math.max(1, Math.min(50, radius)); // Clamp between 1 and 50
    setSnapRadiusState(clampedRadius);
  };

  // Select currentImage state to determine if an image is loaded
  const isImageLoaded = useAppSelector(state => !!state.currentImage.currentImage);

  // Wrapped setActiveToolType for logging
  const wrappedSetActiveToolType = useCallback((toolType: string) => {
    console.log('[Layout.tsx] setActiveToolType context function called with:', toolType);
    setActiveToolType(toolType);
  }, [setActiveToolType]); // Dependency on the actual setter

  // Function to set path tool mode
  const setPathToolMode = (mode: 'path' | 'edge_path') => {
    setPathToolModeState(mode);
  };

  // Function to set polygon tool mode
  const setPolygonToolMode = (mode: 'standard' | 'edge_path') => {
    setPolygonToolModeState(mode);
  };

  const setRotateToolMode = (mode: 'manual' | 'align') => {
    setRotateToolModeState(mode);
  };

  const applyRotation = async (angle: number) => {
    let targetImageIds: string[] = [];
    const isImageLoaded = !!currentImage?.id;

    if (isImageLoaded && currentImage?.id) {
        targetImageIds = [currentImage.id];
    } else if (isFolderSelected && selectedFolder) {
        targetImageIds = images
            .filter(img => {
                if (!img.relative_path) return false;
                return img.relative_path === selectedFolder || 
                       img.relative_path.startsWith(selectedFolder + '/');
            })
            .map(img => img.id);
        if (targetImageIds.length === 0) {
             return;
        }
    } else {
        return;
    }
    
    if (targetImageIds.length === 0) {
        return;
    }

    const taskData: TaskCreateRequest = {
        task_type: 'rotate',
        image_ids: targetImageIds,
        params: { angle }
    };

    dispatch(startBatchTask(taskData));
  };

  // --- New functions for managing multiple selection ---
  const selectSingleMeasurement = (id: string | null) => {
    setSelectedMeasurementIds(id ? [id] : []);
  };
  const toggleMeasurementSelection = (id: string) => {
    setSelectedMeasurementIds(prevIds => prevIds.includes(id) ? prevIds.filter(prevId => prevId !== id) : [...prevIds, id]);
  };
  const clearMeasurementSelection = () => {
    setSelectedMeasurementIds([]);
  };

  // --- Setters for Graph Search Parameters (Add validation as needed) ---
  const setGraphGaussianSigma = (sigma: number) => {
    setGraphGaussianSigmaState(Math.max(0, sigma || 0)); // Min 0
  };
  const setGraphSnapRadiusPercent = (percent: number) => {
    setGraphSnapRadiusPercentState(Math.max(0, Math.min(100, percent || 0))); // Min 0%, Max 100%
  };
  const setGraphEdgeMethod = (method: 'sobel' | 'canny' | 'laplacian') => {
    setGraphEdgeMethodState(method);
  };
  const setGraphCannyThreshold1 = (threshold: number) => {
    setGraphCannyThreshold1State(Math.max(1, threshold || 1)); // Min 1
  };
  const setGraphCannyThreshold2 = (threshold: number) => {
    setGraphCannyThreshold2State(Math.max(1, threshold || 1)); // Min 1
  };
  const setGraphEnableDenoise = (enable: boolean) => {
    setGraphEnableDenoiseState(enable);
  };
  const setGraphDenoiseStrength = (strength: number) => {
    setGraphDenoiseStrengthState(Math.max(0.1, strength || 0.1)); // Min 0.1
  };
  const setGraphBaseCost = (cost: number) => {
    setGraphBaseCostState(Math.max(0, cost || 0)); // Min 0
  };
  // --- End Setters for Graph Search Parameters ---

  // --- Add Setters for NEW Optimization Params ---
  const setGraphSubdivisionThresholdPx = (px: number) => {
    setGraphSubdivisionThresholdPxState(Math.max(1, px || 1)); // Min 1px threshold?
  };
  const setGraphSnapFalloffFactor = (factor: number) => {
    setGraphSnapFalloffFactorState(Math.max(0.01, Math.min(1.0, factor || 0.01))); // Clamp 0.01 - 1.0?
  };
  const setGraphPostSmoothingSigma = (sigma: number) => {
    setGraphPostSmoothingSigmaState(Math.max(0, sigma || 0)); // Min 0
  };
  const setGraphUseAstar = (use: boolean) => {
    setGraphUseAstarState(use);
  };
  const setGraphUsePyramid = (use: boolean) => {
    setGraphUsePyramidState(use);
  };
  const setGraphPyramidCorridorWidthPx = (width: number) => {
    setGraphPyramidCorridorWidthPxState(Math.max(1, width || 1)); // Min 1px width?
  };
  // --- End Setters for NEW Optimization Params ---

  // Setter for SAM prompt type
  const setSamPromptType = (mode: 'point' | 'box') => {
    setSamPromptTypeState(mode);
  };

  const toggleDistanceEdgeSnap = () => {
    setIsDistanceEdgeSnapEnabled(prevState => !prevState);
  };

  const setDistanceEdgeSnapRadius = useCallback((radius: number) => {
    const clampedRadius = Math.max(5, Math.min(100, radius));
    setDistanceEdgeSnapRadiusState(clampedRadius);
  }, []);

  const setEdgeStrengthThreshold = useCallback((threshold: number) => {
    const clampedThreshold = Math.max(0, Math.min(0.2, threshold));
    setEdgeStrengthThresholdState(clampedThreshold);
  }, []);

  const setSelectedLabelClassId = useCallback((classId: string) => {
    setSelectedLabelClassIdState(classId);
  }, []);

  const setLabelClasses = useCallback((classes: { id: string; name: string; color: string }[]) => {
    setLabelClassesState(classes);
  }, []);

  // --- Add the implementation for setting multiple IDs --- 
  const setMultipleMeasurements = (ids: string[]) => {
    // Directly set the state to the provided array of IDs
    setSelectedMeasurementIds(ids);
  };

  // Create context value
  const toolContextValue = useMemo(() => ({
    activeToolType,
    setActiveToolType: wrappedSetActiveToolType,
    isSnappingEnabled,
    toggleSnapping,
    snapRadius,
    setSnapRadius,
    pathToolMode,
    setPathToolMode,
    polygonToolMode,
    setPolygonToolMode,
    rotateToolMode,
    setRotateToolMode,
    applyRotation,
    // --- Add Graph Search Params to Context Value ---
    graphGaussianSigma,
    setGraphGaussianSigma,
    graphSnapRadiusPercent,
    setGraphSnapRadiusPercent,
    graphEdgeMethod,
    setGraphEdgeMethod,
    graphCannyThreshold1,
    setGraphCannyThreshold1,
    graphCannyThreshold2,
    setGraphCannyThreshold2,
    graphEnableDenoise,
    setGraphEnableDenoise,
    graphDenoiseStrength,
    setGraphDenoiseStrength,
    graphBaseCost,
    setGraphBaseCost,
    // --- Add NEW Optimization Params to Context Value ---
    graphSubdivisionThresholdPx,
    setGraphSubdivisionThresholdPx,
    graphSnapFalloffFactor,
    setGraphSnapFalloffFactor,
    graphPostSmoothingSigma,
    setGraphPostSmoothingSigma,
    graphUseAstar,
    setGraphUseAstar,
    graphUsePyramid,
    setGraphUsePyramid,
    graphPyramidCorridorWidthPx,
    setGraphPyramidCorridorWidthPx,
    // --- End NEW Optimization Params ---

    // SAM Prompt Type
    samPromptType,
    setSamPromptType,
    isDistanceEdgeSnapEnabled,
    toggleDistanceEdgeSnap,
    distanceEdgeSnapRadius,
    setDistanceEdgeSnapRadius,
    edgeStrengthThreshold,
    setEdgeStrengthThreshold,

    // Label Class for Rectangle Tool
    selectedLabelClassId,
    setSelectedLabelClassId,
    labelClasses,
    setLabelClasses,
  }), [
    activeToolType, wrappedSetActiveToolType, isSnappingEnabled, snapRadius, pathToolMode, polygonToolMode,
    rotateToolMode,
    applyRotation,
    // --- Add Graph Search State Dependencies ---
    graphGaussianSigma, graphSnapRadiusPercent, graphEdgeMethod,
    graphCannyThreshold1, graphCannyThreshold2, graphEnableDenoise,
    graphDenoiseStrength, graphBaseCost,
    // --- Add NEW Optimization State Dependencies ---
    graphSubdivisionThresholdPx, graphSnapFalloffFactor, graphPostSmoothingSigma,
    graphUseAstar, graphUsePyramid, graphPyramidCorridorWidthPx,
    // --- End NEW Optimization State Dependencies ---
    // SAM Prompt Type Dependency
    samPromptType,
    isDistanceEdgeSnapEnabled,
    distanceEdgeSnapRadius,
    edgeStrengthThreshold,
    // Label Class Dependencies
    selectedLabelClassId,
    labelClasses,
  ]);

  // Create selection context value
  const selectionContextValue = useMemo(() => ({
    selectedMeasurementIds,
    selectSingleMeasurement,
    toggleMeasurementSelection,
    clearMeasurementSelection,
    setMultipleMeasurements
  }), [selectedMeasurementIds]);

  return (
    <ToolContext.Provider value={toolContextValue}>
      <MeasurementSelectionContext.Provider value={selectionContextValue}>
        <CropToolProvider>
          <Box className={styles.container}>
            {/* Top Toolbar - REMOVED FROM HERE */}
            {/* <TopToolbar activeToolType={activeToolType} onToolChange={wrappedSetActiveToolType} isImageLoaded={isImageLoaded} /> */}
            
            <Box component="main" className={styles.mainContent}>
              <GlobalLoader />
              {/* Convert app errors to notifications & render toast */}
              <GlobalErrorNotifier />
              <NotificationToast />
              <Outlet />
            </Box>
          </Box>
        </CropToolProvider>
      </MeasurementSelectionContext.Provider>
    </ToolContext.Provider>
  );
};

export default Layout;