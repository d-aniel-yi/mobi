import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Box, Paper, Typography, IconButton, Tooltip, useTheme } from '@mui/material';
import ImageUploader from '@core/components/image/ImageUploader';
import ImageCanvas from '@core/components/image/ImageCanvas';
import { ImageCanvasHandle, SamPrompt } from '@core/components/image/ImageCanvas';
import ThumbnailGallery from '@core/components/thumbnails/ThumbnailGallery';
import ToolBoxPanel from '@core/components/layout/ToolBoxPanel';
import FileExplorerPanel, { FileExplorerPanelHandle } from '@core/components/layout/FileExplorerPanel';
import ContextualSettingsPanel from '@core/components/settings/ContextualSettingsPanel';
import ImageNavigatorPanel from '@core/components/layout/ImageNavigatorPanel';
import DataVisualizationPanel from '@core/components/layout/DataVisualizationPanel';
import LayoutManager, { ViewId } from '@core/components/layout/LayoutManager';
import { MosaicBranch, MosaicNode, MosaicDirection, MosaicWindow } from 'react-mosaic-component';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { useToolContext, useMeasurementSelectionContext } from '@core/components/layout/Layout';
import { Point, ImageMetadata } from '@app-types/image';
import { apiSamGeneratePolygon, SamPromptApiData } from '@services/api';
import { Measurement } from '@app-types/measurement';
import { addExistingMeasurement, setCurrentImage, fetchMeasurementsForImage } from '@core/store/slices/currentImageSlice';
import ContentPanel from '@core/components/layout/ContentPanel';
import TopToolbar, { PanelDefinition as ToolbarPanelDefinition } from '@core/components/layout/TopToolbar';
import CustomPanelHeader from '@core/components/layout/CustomPanelHeader';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import DriveFolderUploadIcon from '@mui/icons-material/DriveFolderUpload';
import SortIcon from '@mui/icons-material/Sort';
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined';
import CustomMosaicDragLayer from '@core/components/layout/CustomMosaicDragLayer';
import ReactDOM from 'react-dom';
import FloatingPanelItem from '@core/components/layout/FloatingPanelItem';
import { useGlobalToolShortcuts } from '@core/hooks/useGlobalToolShortcuts';
import {
  CANVAS_VIEW_ID,
  EditorViewId,
  getDefaultLayout,
  MOSAIC_WINDOW_TITLES,
} from '@core/config/layout';
import { useUiState } from '@core/hooks/useUiState';
import { UserUIPersistenceState } from '@app-types/persistence';
import { selectInteractionConfig } from '@core/store/slices/settingsSlice';
import { MeasurementSpatialIndexProvider } from '@core/context/MeasurementSpatialIndexContext';

// Define type for viewport state
interface Viewport {
  x: number;
  y: number;
  width: number;
  height: number;
  zoom: number;
}

// Define type for canvas state reported by child
interface CanvasState {
  scale: number;
  position: Point;
}

// Define type for container size reported by child
interface ContainerSize {
  width: number;
  height: number;
}

// Memoize stable components
const MemoizedFileExplorerPanel = React.memo(FileExplorerPanel);
const MemoizedImageCanvas = React.memo(ImageCanvas);
const MemoizedContextualSettingsPanel = React.memo(ContextualSettingsPanel);
const MemoizedThumbnailGallery = React.memo(ThumbnailGallery);
const MemoizedToolBoxPanel = React.memo(ToolBoxPanel);
const MemoizedImageNavigatorPanel = React.memo(ImageNavigatorPanel);
const MemoizedDataVisualizationPanel = React.memo(DataVisualizationPanel);
const MemoizedContentPanel = React.memo(ContentPanel);
const MemoizedTopToolbar = React.memo(TopToolbar);
const MemoizedImageUploader = React.memo(ImageUploader);

const SNAP_THRESHOLD = 50; // Pixels for snap activation
const DEFAULT_SNAP_PERCENTAGE = 0.2; // 20% for a snapped panel width/height

// START: Floating Panel Types and State
interface FloatingPanelState {
  id: EditorViewId; 
  title: string; 
  content: React.ReactNode;
  position: { x: number, y: number };
  size: { width: number, height: number };
  zIndex: number;
  minSize?: { width: number, height: number };
}
// END: Floating Panel Types and State

// Helper functions for layout manipulation
const isPanelInLayoutRecursive = (node: MosaicNode<EditorViewId> | null, panelId: EditorViewId): boolean => {
  if (!node) return false;
  if (typeof node === 'string') return node === panelId;
  if (node.first === panelId || node.second === panelId) return true;
  return isPanelInLayoutRecursive(node.first as MosaicNode<EditorViewId>, panelId) || isPanelInLayoutRecursive(node.second as MosaicNode<EditorViewId>, panelId);
};

const removePanelFromLayoutRecursive = (
  node: MosaicNode<EditorViewId> | null,
  panelId: EditorViewId
): MosaicNode<EditorViewId> | null => {
  if (!node || typeof node === 'string') {
    return node === panelId ? null : node;
  }

  const first = removePanelFromLayoutRecursive(node.first, panelId);
  const second = removePanelFromLayoutRecursive(node.second, panelId);

  if (!first && !second) return null;
  if (!first) return second;
  if (!second) return first;

  return { ...node, first, second };
};

// New recursive function to add a panel, prioritizing EMPTY_VIEW replacement
const addPanelReplacingEmptyViewRecursive = (
  node: MosaicNode<EditorViewId> | null,
  panelIdToAdd: EditorViewId,
  panelAddedState: { _added: boolean }
): MosaicNode<EditorViewId> | null => {
  if (panelAddedState._added || !node) {
    return node;
  }

  if (typeof node === 'string') {
    if (node === ViewId.EMPTY_VIEW && !panelAddedState._added) {
      panelAddedState._added = true;
      return panelIdToAdd;
    }
    return node;
  }

  // node is MosaicParent<EditorViewId> here
  let firstModified = false;
  let secondModified = false;

  // Explicitly type newFirst and newSecond to allow null, matching the function's return type
  let newFirst: MosaicNode<EditorViewId> | null = node.first;
  if (!panelAddedState._added && node.first) {
    newFirst = addPanelReplacingEmptyViewRecursive(node.first, panelIdToAdd, panelAddedState);
    if (newFirst !== node.first) firstModified = true;
  }

  let newSecond: MosaicNode<EditorViewId> | null = node.second;
  if (!panelAddedState._added && node.second) {
    newSecond = addPanelReplacingEmptyViewRecursive(node.second, panelIdToAdd, panelAddedState);
    if (newSecond !== node.second) secondModified = true;
  }
  
  if (!firstModified && !secondModified && !panelAddedState._added) return node; // No change in this branch and panel not added deeper

  if (!newFirst && !newSecond) return null; // Both children are gone
  if (!newFirst) return newSecond; // Only second child remains (could be null if it was the one returned)
  if (!newSecond) return newFirst; // Only first child remains (could be null)
  
  return { ...node, first: newFirst, second: newSecond };
};

// Original recursive splitter function (can be a local helper or moved)
const splitTargetRecursive = (
    currentNode: MosaicNode<EditorViewId>,
    targetIdToSplit: EditorViewId, 
    panelToInsert: EditorViewId,
    splitPercentage: number = 70,
    direction: MosaicDirection = 'column'
  ): MosaicNode<EditorViewId> => {
    if (typeof currentNode === 'string') {
      return currentNode === targetIdToSplit ? {
        direction,
        first: currentNode,
        second: panelToInsert,
        splitPercentage,
      } : currentNode;
    }
  
    // Check if target is a direct child
    if (currentNode.first === targetIdToSplit) {
      return {
        ...currentNode,
        first: { direction, first: currentNode.first, second: panelToInsert, splitPercentage },
      };
    } else if (typeof currentNode.first !== 'string' && currentNode.first) {
      const updatedFirst = splitTargetRecursive(currentNode.first, targetIdToSplit, panelToInsert, splitPercentage, direction);
      if (updatedFirst !== currentNode.first) return { ...currentNode, first: updatedFirst };
    }
  
    if (currentNode.second === targetIdToSplit) {
      return {
        ...currentNode,
        second: { direction, first: currentNode.second, second: panelToInsert, splitPercentage },
      };
    } else if (typeof currentNode.second !== 'string' && currentNode.second) {
      const updatedSecond = splitTargetRecursive(currentNode.second, targetIdToSplit, panelToInsert, splitPercentage, direction);
      if (updatedSecond !== currentNode.second) return { ...currentNode, second: updatedSecond };
    }
    return currentNode; // Target not found or not splittable in this branch
  };

const addPanelSmart = (
  currentLayout: MosaicNode<EditorViewId> | null,
  panelIdToAdd: EditorViewId,
  fallbackTargetId: EditorViewId = CANVAS_VIEW_ID
): MosaicNode<EditorViewId> | null => {
    const panelAddedState = { _added: false };

    if (!currentLayout) return panelIdToAdd;

    let newLayout = addPanelReplacingEmptyViewRecursive(currentLayout, panelIdToAdd, panelAddedState);

    if (panelAddedState._added) {
        return newLayout;
    }

    if (!newLayout) {
        return panelIdToAdd;
    }

    if (isPanelInLayoutRecursive(newLayout, fallbackTargetId)) {
        const layoutAfterSplit = splitTargetRecursive(newLayout, fallbackTargetId, panelIdToAdd);
        if (isPanelInLayoutRecursive(layoutAfterSplit, panelIdToAdd)) {
            return layoutAfterSplit;
        }
    }
    
    return { direction: 'row', first: newLayout, second: panelIdToAdd, splitPercentage: 80 };
};

interface FloatingPanelsRendererProps {
  panels: Record<string, FloatingPanelState>;
  onUpdateFloatingPanel: (id: EditorViewId, updates: Partial<FloatingPanelState>) => void;
  onDockPanel: (id: EditorViewId) => void;
  onCloseFloatingPanel: (id: EditorViewId) => void;
  onSnapHover: (details: { panelId: EditorViewId, edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number } | null) => void;
  viewportRect: { x: number, y: number, width: number, height: number } | null;
  onSnapDrop: (details: { panelId: EditorViewId, edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number }) => void;
}

const FloatingPanelsRenderer: React.FC<FloatingPanelsRendererProps> = React.memo(({
  panels,
  onUpdateFloatingPanel,
  onDockPanel,
  onCloseFloatingPanel,
  onSnapHover,
  viewportRect,
  onSnapDrop
}) => {
  if (typeof window === 'undefined') return null;

  const portalContainer = document.getElementById('floating-panels-root') || document.body;

  const panelsToRender = Object.values(panels);
  if (panelsToRender.length === 0) return null; 

  return ReactDOM.createPortal(
    <>
      {panelsToRender.map(panel => (
        <FloatingPanelItem
          key={panel.id}
          panel={panel}
          onUpdatePosition={(id, position) => onUpdateFloatingPanel(id, { position })}
          onBringToFront={(id) => onUpdateFloatingPanel(id, { zIndex: Date.now() })}
          onCloseRequest={onCloseFloatingPanel}
          onUpdateSize={(id, size) => onUpdateFloatingPanel(id, { size })}
          onSnapHover={onSnapHover}
          viewportRect={viewportRect}
          onSnapDrop={onSnapDrop}
          minSize={panel.minSize} 
        />
      ))}
    </>,
    portalContainer
  );
});
FloatingPanelsRenderer.displayName = 'FloatingPanelsRenderer';

const PerformanceTunedImageEditorPage: React.FC = () => {
  const theme = useTheme();
  const dispatch = useAppDispatch();
  const { user: currentUser } = useAppSelector((state) => state.auth);
  const { activeToolType, setActiveToolType, pathToolMode, selectedLabelClassId, labelClasses } = useToolContext();
  const { selectedMeasurementIds } = useMeasurementSelectionContext();
  const { currentImage, measurements } = useAppSelector(
    (state) => state.currentImage
  );
  const interactionConfig = useAppSelector(selectInteractionConfig);
  const { images: allImages } = useAppSelector(state => state.imageList);
  const currentImageId = currentImage?.id;
  const [isImageLoaded, setIsImageLoaded] = useState<boolean>(!!currentImageId);
  const { isFolderSelected } = useAppSelector(state => state.imageList);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<ImageCanvasHandle>(null);
  const [canvasState, setCanvasState] = useState<CanvasState | null>(null);
  const [containerSize, setContainerSize] = useState<ContainerSize | null>(null);
  const [calculatedViewport, setCalculatedViewport] = useState<Viewport | null>(null);
  const [areLabelsGloballyVisible, setAreLabelsGloballyVisible] = useState(true);
  const [isSamProcessing, setIsSamProcessing] = useState(false);
  const fileExplorerRef = useRef<FileExplorerPanelHandle>(null);
  const mainWorkspaceRef = useRef<HTMLDivElement>(null);
  const [mainWorkspaceRect, setMainWorkspaceRect] = useState<{ x: number, y: number, width: number, height: number } | null>(null);

  useGlobalToolShortcuts({});

  const [snapPreviewTarget, setSnapPreviewTarget] = useState<{
    panelIdAttemptingSnap: EditorViewId | null;
    edge: 'left' | 'right' | 'top' | 'bottom';
    rect: { x: number; y: number; width: number; height: number };
  } | null>(null);

  const {
    mosaicLayout,
    setMosaicLayout,
    floatingPanels: persistedFloatingPanels,
    setFloatingPanels: setPersistedFloatingPanels,
    fileExplorerState,
    setFileExplorerState,
  } = useUiState(currentUser);
  
  const [floatingPanels, setFloatingPanels] = useState<Record<string, FloatingPanelState>>({});
  const [isPersistenceLoaded, setIsPersistenceLoaded] = useState(false);

  const undockPanel = useCallback((panelId: EditorViewId, panelTitle: string, panelOriginalContent: React.ReactNode, initialPosition?: { x: number, y: number }) => {
    setMosaicLayout((prevLayoutNode) => removePanelFromLayoutRecursive(prevLayoutNode, panelId));
    const newFloatingPanelData: FloatingPanelState = {
      id: panelId, title: panelTitle, content: panelOriginalContent,
      position: initialPosition || { x: Math.random() * 100 + 50, y: Math.random() * 100 + 50 },
      size: { width: 350, height: 250 }, 
      zIndex: Date.now(),
    };
    setFloatingPanels((prevFloating) => ({ ...prevFloating, [panelId]: newFloatingPanelData }));
  }, [setMosaicLayout]);

  const updateFloatingPanel = useCallback((panelId: EditorViewId, updates: Partial<FloatingPanelState>) => {
    setFloatingPanels((prevFloating) => {
      if (!prevFloating[panelId]) {
        return prevFloating;
      }
      const updatedPanel = { ...prevFloating[panelId], ...updates };
      return { ...prevFloating, [panelId]: updatedPanel };
    });
  }, []);

  const dockPanel = useCallback((panelId: EditorViewId) => {
    setFloatingPanels((prevFloating) => { const { [panelId]: _, ...rest } = prevFloating; return rest; });
    setMosaicLayout((prevNode) => addPanelSmart(prevNode, panelId));
  }, [setMosaicLayout]);

  const handleHideFloatingPanel = useCallback((panelId: EditorViewId) => {
    setFloatingPanels(prevFloating => {
      const { [panelId]: _, ...rest } = prevFloating;
      return rest;
    });
  }, []);

  const [panelAttemptingUndock, setPanelAttemptingUndock] = useState<{
    id: EditorViewId | null;
    initialX: number;
    initialY: number;
    title: string; 
    content: React.ReactNode;
  }>({ id: null, initialX: 0, initialY: 0, title: '', content: null });


  const handleLayoutChange = (newLayout: MosaicNode<EditorViewId> | null) => {
    setMosaicLayout(newLayout);
  };
  
  const handleResetLayout = useCallback(() => { 
    setFloatingPanels({}); 
    setMosaicLayout(getDefaultLayout());
  }, [setFloatingPanels, setMosaicLayout]);

  const handlePanelDragAttempt = useCallback((panelId: EditorViewId, initialMouseX: number, initialMouseY: number, panelTitle: string, panelContent: React.ReactNode) => {
    setPanelAttemptingUndock({ id: panelId, initialX: initialMouseX, initialY: initialMouseY, title: panelTitle, content: panelContent });
  }, []);

  const handlePanelUndockInitiated = useCallback((panelId: EditorViewId, finalMouseX: number, finalMouseY: number) => {
    if (panelAttemptingUndock.id === panelId && panelAttemptingUndock.content) {
      undockPanel(panelId, panelAttemptingUndock.title, panelAttemptingUndock.content, { x: finalMouseX, y: finalMouseY });
    }
    setPanelAttemptingUndock({ id: null, initialX: 0, initialY: 0, title: '', content: null }); 
  }, [panelAttemptingUndock, undockPanel]);

  const isPanelEffectivelyVisible = useCallback((panelId: EditorViewId): boolean => {
    if (floatingPanels[panelId]) return true;
    return isPanelInLayoutRecursive(mosaicLayout, panelId);
  }, [mosaicLayout, floatingPanels]);

  const panelDefinitionsForToolbar: ToolbarPanelDefinition[] = Object.entries(MOSAIC_WINDOW_TITLES)
    .filter(([id]) => id !== CANVAS_VIEW_ID && id !== ViewId.EMPTY_VIEW.toString())
    .map(([id, title]) => ({ id: id as EditorViewId, title }));
  
  const handleToolChange = useCallback((tool: string) => setActiveToolType(tool as any), [setActiveToolType]);
  
  const handleSamToolInteraction = useCallback(async (prompt: SamPrompt) => {
    if (!currentImage?.id) return;
    setIsSamProcessing(true);
    try {
      let apiPayload: SamPromptApiData;
      if (prompt.type === 'point') {
        apiPayload = { image_id: currentImage.id, point_coords: [Math.round(prompt.x), Math.round(prompt.y)], prompt_type: 'point', label_class_id: selectedLabelClassId || undefined };
      } else if (prompt.type === 'box') {
        apiPayload = { image_id: currentImage.id, box_coords: [Math.round(prompt.x_min), Math.round(prompt.y_min), Math.round(prompt.x_max), Math.round(prompt.y_max)], prompt_type: 'box', label_class_id: selectedLabelClassId || undefined };
      } else {
        setIsSamProcessing(false);
        return;
      }
      const response = await apiSamGeneratePolygon(apiPayload);
      if (response.success && response.data) {
        let created = response.data as Measurement;
        // Fallback: if backend did not set label_class_id/label/color, apply client defaults to match other tools
        if (selectedLabelClassId) {
          const hasClass = !!created.label_class_id;
          if (!hasClass) {
            created = { ...created, label_class_id: selectedLabelClassId } as Measurement;
          }
          // Apply class-based color if missing or default
          const cls = labelClasses?.find(c => c.id === selectedLabelClassId);
          if (cls) {
            const isDefaultColor = !created.color || created.color === '#FF0000';
            if (isDefaultColor) {
              created = { ...created, color: cls.color } as Measurement;
            }
            // If no label or generic label, set to ClassName-N based on current count in store
            const generic = !created.label || created.label.toLowerCase().startsWith('sam polygon');
            if (generic) {
              const count = (measurements || []).filter(m => m.measurement_type === 'polygon' && m.label_class_id === selectedLabelClassId).length + 1;
              created = { ...created, label: `${cls.name}-${count}` } as Measurement;
            }
          }
        }
        dispatch(addExistingMeasurement(created));
      }
    } catch (error) {
      console.error("Error during SAM interaction:", error);
    } finally {
      setIsSamProcessing(false);
    }
  }, [currentImage, dispatch, selectedLabelClassId]);
  
  const handleCanvasStateChange = useCallback((state: CanvasState) => setCanvasState(state), []);
  const handleContainerSizeChange = useCallback((size: ContainerSize) => setContainerSize(size), []);
  const handleImageLoadStateChange = useCallback((loaded: boolean) => {
    setIsImageLoaded(loaded);
    if(!loaded) setCalculatedViewport(null);
  }, []);

  const handleNavigateRequest = useCallback((targetPoint: Point) => {
    canvasRef.current?.centerOnPoint(targetPoint)
  }, []);
  const handleFitRequest = useCallback(() => canvasRef.current?.fitImageToContainer(), []);
  const handleZoom100Request = useCallback(() => canvasRef.current?.setZoom100Percent(), []);
  const handleZoomSetRequest = useCallback((scale: number) => canvasRef.current?.setScale(scale), []);
  
  useEffect(() => { 
    if (isImageLoaded && canvasState && containerSize && containerSize.width > 0 && containerSize.height > 0 && canvasState.scale > 0) {
      const { scale, position } = canvasState;
      const { width: contWidth, height: contHeight } = containerSize;
      setCalculatedViewport({
        x: -position.x / scale,
        y: -position.y / scale,
        width: contWidth / scale,
        height: contHeight / scale,
        zoom: scale,
      });
    } else {
      setCalculatedViewport(null);
    }
  }, [isImageLoaded, canvasState, containerSize]);

  useEffect(() => {
    const updateRect = () => {
      if (mainWorkspaceRef.current) {
        const domRect = mainWorkspaceRef.current.getBoundingClientRect();
        setMainWorkspaceRect({ x: domRect.x, y: domRect.y, width: domRect.width, height: domRect.height });
      }
    };
    updateRect();
    window.addEventListener('resize', updateRect);
    return () => window.removeEventListener('resize', updateRect);
  }, []);
  
  const handleSnapHover = useCallback((details: { panelId: EditorViewId, edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number } | null) => {
    if (!mainWorkspaceRect) {
      setSnapPreviewTarget(null);
      return;
    }
    if (details) {
      const { panelId, edge, relativeDropCoordinate } = details;
      const n = 0; // Simplified: assumes no other panels are on the edge yet
      const numTiles = n + 1;
      const targetTileIndex = Math.min(Math.floor(relativeDropCoordinate * numTiles), n);

      let previewRectConfig: { x: number; y: number; width: number; height: number };
      const edgeTotalWidth = mainWorkspaceRect.width;
      const edgeTotalHeight = mainWorkspaceRect.height;
      const snapDepthPercentage = DEFAULT_SNAP_PERCENTAGE;

      if (edge === 'left' || edge === 'right') { // Vertical tiles
        const tileHeight = edgeTotalHeight / numTiles;
        previewRectConfig = {
          x: edge === 'left' ? 0 : edgeTotalWidth * (1 - snapDepthPercentage),
          y: targetTileIndex * tileHeight,
          width: edgeTotalWidth * snapDepthPercentage,
          height: tileHeight
        };
      } else { // Horizontal tiles for top/bottom
        const tileWidth = edgeTotalWidth / numTiles;
        previewRectConfig = {
          x: targetTileIndex * tileWidth,
          y: edge === 'top' ? 0 : edgeTotalHeight * (1 - snapDepthPercentage),
          width: tileWidth,
          height: edgeTotalHeight * snapDepthPercentage
        };
      }
      setSnapPreviewTarget({ panelIdAttemptingSnap: panelId, edge: edge, rect: previewRectConfig });
    } else {
      setSnapPreviewTarget(null);
    }
  }, [mainWorkspaceRect]);

  const handleSnapDrop = useCallback((details: { panelId: EditorViewId, edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number }) => {
    const { panelId: newPanelId, edge, relativeDropCoordinate } = details;
    const panelToSnap = floatingPanels[newPanelId];

    if (!panelToSnap) {
      console.error(`[ImageEditorPage] Panel ${newPanelId} not found in floatingPanels during snap drop.`);
      setSnapPreviewTarget(null); 
      return;
    }

    setFloatingPanels(prevFloating => {
      const { [newPanelId]: _, ...rest } = prevFloating;
      return rest;
    });

    setMosaicLayout(prevLayout => {
      const baseLayoutFromPreviousState = prevLayout || CANVAS_VIEW_ID;

      const extractPanelsFromTileGroup = (
          node: MosaicNode<EditorViewId> | null,
          expectedDirection: 'row' | 'column'
      ): EditorViewId[] => {
          if (!node) return [];
          if (typeof node === 'string') return [node];
          if (node.direction === expectedDirection) {
              const firstPanels = extractPanelsFromTileGroup(node.first, expectedDirection);
              const secondPanels = extractPanelsFromTileGroup(node.second, expectedDirection);
              return [...firstPanels, ...secondPanels];
          } else {
              return []; 
          }
      };

      const analyzeEdgeForSnap = (layout: MosaicNode<EditorViewId> | null, targetEdge: 'left' | 'right' | 'top' | 'bottom'): {
          panelsOnEdge: EditorViewId[];
          pathToContainer?: MosaicBranch[]; 
          containerIsEdgeItself?: boolean; 
          tilingDirection: 'row' | 'column'; 
      } => {
          const currentBaseLayout = layout || CANVAS_VIEW_ID;
          const determinedTilingDir: 'row' | 'column' = (targetEdge === 'left' || targetEdge === 'right') ? 'column' : 'row';

          if (typeof currentBaseLayout === 'string') {
              return { panelsOnEdge: [currentBaseLayout], containerIsEdgeItself: true, tilingDirection: determinedTilingDir };
          }

          if (targetEdge === 'left' && currentBaseLayout.direction === 'row') {
              const firstNode = currentBaseLayout.first;
              if (typeof firstNode === 'string') return { panelsOnEdge: [firstNode], tilingDirection: 'column', pathToContainer: ['first'] };
              if (firstNode) return { panelsOnEdge: extractPanelsFromTileGroup(firstNode, 'column'), tilingDirection: 'column', pathToContainer: ['first'] };
          } else if (targetEdge === 'right' && currentBaseLayout.direction === 'row') {
              const secondNode = currentBaseLayout.second;
              if (typeof secondNode === 'string') return { panelsOnEdge: [secondNode], tilingDirection: 'column', pathToContainer: ['second'] };
              if (secondNode) return { panelsOnEdge: extractPanelsFromTileGroup(secondNode, 'column'), tilingDirection: 'column', pathToContainer: ['second'] };
          } else if (targetEdge === 'top' && currentBaseLayout.direction === 'column') {
              const firstNode = currentBaseLayout.first;
              if (typeof firstNode === 'string') return { panelsOnEdge: [firstNode], tilingDirection: 'row', pathToContainer: ['first'] };
              if (firstNode) return { panelsOnEdge: extractPanelsFromTileGroup(firstNode, 'row'), tilingDirection: 'row', pathToContainer: ['first'] };
          } else if (targetEdge === 'bottom' && currentBaseLayout.direction === 'column') {
              const secondNode = currentBaseLayout.second;
              if (typeof secondNode === 'string') return { panelsOnEdge: [secondNode], tilingDirection: 'row', pathToContainer: ['second'] };
              if (secondNode) return { panelsOnEdge: extractPanelsFromTileGroup(secondNode, 'row'), tilingDirection: 'row', pathToContainer: ['second'] };
          }

          return { panelsOnEdge: [], tilingDirection: determinedTilingDir };
      };

      const buildNewLayoutForSnappedEdge = (
          cleanedSiblingLayout: MosaicNode<EditorViewId> | null, 
          targetEdge: 'left' | 'right' | 'top' | 'bottom',
          panelToAdd: EditorViewId, 
          targetIdxInEdge: number,
          otherPanelsForEdge: EditorViewId[], 
      ): MosaicNode<EditorViewId> => {
          const finalEdgePanels = [...otherPanelsForEdge];
          finalEdgePanels.splice(targetIdxInEdge, 0, panelToAdd);
          const newTotalPanelsOnEdge = finalEdgePanels.length;

          const createTileGroup = (panels: EditorViewId[], dir: 'row' | 'column'): MosaicNode<EditorViewId> => {
              if (panels.length === 0) return ViewId.EMPTY_VIEW; 
              if (panels.length === 1) return panels[0];
              return {
                  direction: dir,
                  first: panels[0],
                  second: createTileGroup(panels.slice(1), dir),
                  splitPercentage: 100 / panels.length,
              };
          };

          const tilingDir = (targetEdge === 'left' || targetEdge === 'right') ? 'column' : 'row';
          const newEdgeGroupNode = createTileGroup(finalEdgePanels, tilingDir);
          
          const effectiveSiblingLayout = cleanedSiblingLayout || ViewId.EMPTY_VIEW;

          if (newTotalPanelsOnEdge === 0) { 
               return effectiveSiblingLayout;
          }
          
          if (typeof newEdgeGroupNode === 'string' && newEdgeGroupNode === (ViewId.EMPTY_VIEW as EditorViewId)) return effectiveSiblingLayout;
          if (typeof effectiveSiblingLayout === 'string' && effectiveSiblingLayout === (ViewId.EMPTY_VIEW as EditorViewId) && (typeof newEdgeGroupNode !== 'string' || newEdgeGroupNode !== (ViewId.EMPTY_VIEW as EditorViewId))) return newEdgeGroupNode;

          const snapPercentageForEdgeGroup = DEFAULT_SNAP_PERCENTAGE * 100;

          if (targetEdge === 'left') return { direction: 'row', first: newEdgeGroupNode, second: effectiveSiblingLayout, splitPercentage: snapPercentageForEdgeGroup };
          if (targetEdge === 'right') return { direction: 'row', first: effectiveSiblingLayout, second: newEdgeGroupNode, splitPercentage: 100 - snapPercentageForEdgeGroup };
          if (targetEdge === 'top') return { direction: 'column', first: newEdgeGroupNode, second: effectiveSiblingLayout, splitPercentage: snapPercentageForEdgeGroup };
          if (targetEdge === 'bottom') return { direction: 'column', first: effectiveSiblingLayout, second: newEdgeGroupNode, splitPercentage: 100 - snapPercentageForEdgeGroup };

          return effectiveSiblingLayout; 
      };

      const edgeAnalysis = analyzeEdgeForSnap(baseLayoutFromPreviousState, edge);
      let otherExistingPanelsOnEdge = edgeAnalysis.panelsOnEdge.filter(id => id !== newPanelId);

      const allPanelsIntendedForNewEdge = [...otherExistingPanelsOnEdge, newPanelId];

      let cleanedBaseLayout: MosaicNode<EditorViewId> | null = baseLayoutFromPreviousState;
      for (const panelIdToRemove of allPanelsIntendedForNewEdge) {
          if (cleanedBaseLayout) { 
              const layoutAfterRemoval = removePanelFromLayoutRecursive(cleanedBaseLayout, panelIdToRemove);
              cleanedBaseLayout = layoutAfterRemoval;
          } else {
              break; 
          }
      }
      const finalSiblingLayout = cleanedBaseLayout || ViewId.EMPTY_VIEW;
      
      const nOther = otherExistingPanelsOnEdge.length;
      const targetTileIndexInOthers = Math.min(Math.floor(relativeDropCoordinate * (nOther + 1)), nOther);

      const newLayout = buildNewLayoutForSnappedEdge(
        finalSiblingLayout, 
        edge, 
        newPanelId, 
        targetTileIndexInOthers, 
        otherExistingPanelsOnEdge 
      );
      
      return newLayout;
    });

    setSnapPreviewTarget(null);
  }, [floatingPanels, setMosaicLayout]);

  const editorBgColor = theme.palette.mode === 'dark' && interactionConfig.EDITOR_BACKGROUND_COLOR === '#F8F8F8'
        ? interactionConfig.EDITOR_BACKGROUND_COLOR_DARK
        : interactionConfig.EDITOR_BACKGROUND_COLOR;

  const renderMainCanvasArea = useMemo(() => (
    <Box ref={canvasContainerRef} sx={{ height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', bgcolor: editorBgColor }}>
        {isFolderSelected ? (
             <MemoizedThumbnailGallery />
        ) : !currentImageId ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', p: 3 }}><Paper sx={{ p: 3 }}><MemoizedImageUploader /></Paper></Box>
        ) : (
            <MeasurementSpatialIndexProvider measurements={measurements}>
                <MemoizedImageCanvas
                    key={currentImageId}
                    ref={canvasRef}
                    activeTool={activeToolType}
                    pathToolMode={pathToolMode}
                    onCanvasStateChange={handleCanvasStateChange}
                    onContainerSizeChange={handleContainerSizeChange}
                    onImageLoadStateChange={handleImageLoadStateChange}
                    areLabelsGloballyVisible={areLabelsGloballyVisible}
                    onSamToolClick={handleSamToolInteraction}
                    isSamProcessing={isSamProcessing}
                />
            </MeasurementSpatialIndexProvider>
        )}
    </Box>
  ), [
    isFolderSelected, currentImageId, activeToolType, pathToolMode, handleCanvasStateChange,
    handleContainerSizeChange, handleImageLoadStateChange, areLabelsGloballyVisible,
    handleSamToolInteraction, isSamProcessing, canvasRef, measurements, editorBgColor
  ]);

  let singleSelectedMeasurement: Measurement | null = null;
  if (selectedMeasurementIds.length === 1) { 
      singleSelectedMeasurement = measurements.find(m => m.id === selectedMeasurementIds[0]) || null;
  }

  const memoizedPanelContent = useMemo(() => ({
    [ViewId.TOOL_PANEL]: <MemoizedToolBoxPanel />,
    [ViewId.FILE_EXPLORER]: (
      <MemoizedFileExplorerPanel 
        ref={fileExplorerRef} 
        expandedFolderIds={fileExplorerState.expandedFolderIds || []}
        onExpandedFolderIdsChange={(ids) => setFileExplorerState(prevState => ({ ...prevState, expandedFolderIds: ids }))}
      />
    ),
    [ViewId.SETTINGS]: <MemoizedContextualSettingsPanel />,
    [ViewId.DATA_VISUALIZATION]: (
      <MemoizedDataVisualizationPanel 
        selectedMeasurement={singleSelectedMeasurement} 
        selectionStatus={selectedMeasurementIds.length > 1 ? "multiple" : selectedMeasurementIds.length === 1 ? "single" : "none"}
      />
    ),
    [ViewId.CONTENT_PANEL]: <MemoizedContentPanel />,
  }), [fileExplorerRef, fileExplorerState, setFileExplorerState, singleSelectedMeasurement, selectedMeasurementIds]);

  const generatePanelContentAndTitle = useCallback((id: EditorViewId): { content: React.ReactNode; title: string } => {
    const title = MOSAIC_WINDOW_TITLES[id] || "Panel";
    let panelContent = memoizedPanelContent[id as keyof typeof memoizedPanelContent];

    if (!panelContent) {
        if (id === ViewId.NAVIGATOR) {
            panelContent = <MemoizedImageNavigatorPanel canvasViewport={calculatedViewport} onNavigateRequest={handleNavigateRequest} onFitRequest={handleFitRequest} onZoom100Request={handleZoom100Request} onZoomSetRequest={handleZoomSetRequest} areLabelsGloballyVisible={areLabelsGloballyVisible} onToggleLabelsVisibility={() => setAreLabelsGloballyVisible(p => !p)} />;
        } else {
            panelContent = <Box sx={{p:1}}><Typography>Panel: {String(id)}</Typography></Box>; 
        }
    }
    return { content: panelContent, title };
  }, [calculatedViewport, handleNavigateRequest, handleFitRequest, handleZoom100Request, handleZoomSetRequest, areLabelsGloballyVisible, memoizedPanelContent]);

  useEffect(() => {
    if (persistedFloatingPanels && !isPersistenceLoaded) {
      const reconstructedPanels = Object.entries(persistedFloatingPanels).reduce((acc, [id, persistedPanel]) => {
        if (persistedPanel) {
          const { content, title } = generatePanelContentAndTitle(id as EditorViewId);
          acc[id] = { id: id as EditorViewId, title, content, position: persistedPanel.position, size: persistedPanel.size, zIndex: 0 };
        }
        return acc;
      }, {} as Record<string, FloatingPanelState>);
      setFloatingPanels(reconstructedPanels);
      if (Object.keys(reconstructedPanels).length > 0) {
        setIsPersistenceLoaded(true);
      }
    }
  }, [persistedFloatingPanels, isPersistenceLoaded, generatePanelContentAndTitle]);

  useEffect(() => {
    if (!isPersistenceLoaded && Object.keys(floatingPanels).length === 0) return;
    const stateToPersist = Object.entries(floatingPanels).reduce((acc, [id, panel]) => {
        acc[id] = { position: panel.position, size: panel.size };
        return acc;
    }, {} as UserUIPersistenceState['floatingPanels']);
    setPersistedFloatingPanels(stateToPersist);
  }, [floatingPanels, setPersistedFloatingPanels, isPersistenceLoaded]);

  useEffect(() => {
    if (currentImage?.id !== fileExplorerState.lastActiveFileId) {
      setFileExplorerState(prevState => ({ ...prevState, lastActiveFileId: currentImage?.id || null }));
    }
  }, [currentImage, fileExplorerState.lastActiveFileId, setFileExplorerState]);

  useEffect(() => {
    if (fileExplorerState.lastActiveFileId && !currentImage && allImages.length > 0) {
      const imageToSelect = allImages.find(img => img.id === fileExplorerState.lastActiveFileId);
      if (imageToSelect) {
        dispatch(setCurrentImage(imageToSelect));
        dispatch(fetchMeasurementsForImage(imageToSelect.id));
      }
    }
  }, [fileExplorerState.lastActiveFileId, currentImage, allImages, dispatch]);

  const handleTogglePanelVisibility = useCallback((panelId: EditorViewId) => { 
    if (floatingPanels[panelId]) {
      handleHideFloatingPanel(panelId);
    } else if (isPanelInLayoutRecursive(mosaicLayout, panelId)) {
      setMosaicLayout(removePanelFromLayoutRecursive(mosaicLayout, panelId));
    } else {
      const { content, title } = generatePanelContentAndTitle(panelId);
      const size = { width: 350, height: 400 };
      const position = mainWorkspaceRect ? { x: mainWorkspaceRect.x + (mainWorkspaceRect.width - size.width) / 2, y: mainWorkspaceRect.y + (mainWorkspaceRect.height - size.height) / 2 } : { x: 150, y: 150 };
      setFloatingPanels(prev => ({ ...prev, [panelId]: { id: panelId, title, content, position, size, zIndex: Date.now() } }));
    }
  }, [mosaicLayout, floatingPanels, mainWorkspaceRect, generatePanelContentAndTitle, handleHideFloatingPanel, setMosaicLayout]);

  const renderTileCallback = useCallback((id: EditorViewId, path: MosaicBranch[]): JSX.Element => {
    if (id === CANVAS_VIEW_ID) {
      return <Paper sx={{ height: '100%', width: '100%', overflow: 'hidden' }}>{renderMainCanvasArea}</Paper>;
    }

    const { content, title } = generatePanelContentAndTitle(id);
    let headerControls: React.ReactNode = null;
    
    if (id === ViewId.FILE_EXPLORER) {
        headerControls = (
          <>
            <Tooltip title="Upload File(s)"><IconButton size="small" onClick={() => fileExplorerRef.current?.triggerUploadFile()}><UploadFileIcon fontSize="inherit" /></IconButton></Tooltip>
            <Tooltip title="Upload Folder"><IconButton size="small" onClick={() => fileExplorerRef.current?.triggerUploadFolder()}><DriveFolderUploadIcon fontSize="inherit" /></IconButton></Tooltip>
            <Tooltip title="New Folder"><IconButton size="small" onClick={() => fileExplorerRef.current?.triggerCreateFolder()}><CreateNewFolderOutlinedIcon fontSize="inherit" /></IconButton></Tooltip>
            <Tooltip title="Toggle Sort Order"><IconButton size="small" onClick={() => fileExplorerRef.current?.triggerSortToggle()}><SortIcon fontSize="inherit" /></IconButton></Tooltip>
          </>
        );
    }

    return (
      <MosaicWindow<EditorViewId>
        key={id} path={path} title={title} createNode={() => ViewId.EMPTY_VIEW}
        renderToolbar={() => (
          <div className="mosaic-custom-toolbar-wrapper" style={{ width: '100%', display: 'flex'}}>
            <CustomPanelHeader 
              title={title} 
              panelId={id} 
              onClose={() => setMosaicLayout(removePanelFromLayoutRecursive(mosaicLayout, id))}
              onAttemptUndock={(pid, x, y) => handlePanelDragAttempt(pid, x, y, title, content)}
              onUndockInitiated={handlePanelUndockInitiated}
            >
              {headerControls}
            </CustomPanelHeader>
          </div>
        )}
      >
        <Paper elevation={0} square sx={{ height: '100%', width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden'}}>
          <Box sx={{ flexGrow: 1, overflow: 'auto', p: 1 }}>{content}</Box>
        </Paper>
      </MosaicWindow>
    );
  }, [renderMainCanvasArea, generatePanelContentAndTitle, mosaicLayout, setMosaicLayout, handlePanelDragAttempt, handlePanelUndockInitiated]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
      <MemoizedTopToolbar
        activeToolType={activeToolType}
        onToolChange={handleToolChange}
        isImageLoaded={isImageLoaded}
        currentLayout={mosaicLayout as MosaicNode<string> | null} 
        onLayoutChange={setMosaicLayout as (layout: MosaicNode<string> | null) => void}
        availablePanels={panelDefinitionsForToolbar}
        isPanelEffectivelyVisible={isPanelEffectivelyVisible as (id: string) => boolean}
        onTogglePanelVisibility={handleTogglePanelVisibility as (id: string) => void}
        onResetLayout={handleResetLayout}
      />
      <Box ref={mainWorkspaceRef} sx={{ flexGrow: 1, overflow: 'hidden', position: 'relative' }}>
        <LayoutManager<EditorViewId>
          renderTile={renderTileCallback} 
          layout={mosaicLayout}
          onChange={handleLayoutChange}
        />
        <CustomMosaicDragLayer />
        {Object.keys(floatingPanels).length > 0 && (
          <FloatingPanelsRenderer 
            panels={floatingPanels} 
            onUpdateFloatingPanel={updateFloatingPanel}
            onDockPanel={dockPanel}
            onCloseFloatingPanel={handleHideFloatingPanel}
            onSnapHover={handleSnapHover}
            viewportRect={mainWorkspaceRect}
            onSnapDrop={handleSnapDrop}
          />
        )}
        {snapPreviewTarget && <Box sx={{ position: 'absolute', ...snapPreviewTarget.rect, backgroundColor: 'rgba(0, 150, 255, 0.3)', border: '2px dashed rgba(0, 120, 200, 0.7)', zIndex: 1250, pointerEvents: 'none', boxSizing: 'border-box' }} />}
      </Box>
    </Box>
  );
};

const ImageEditorPage: React.FC = () => {
    return <PerformanceTunedImageEditorPage />;
}

export default ImageEditorPage;