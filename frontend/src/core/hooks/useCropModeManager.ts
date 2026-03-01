import { useEffect, useRef, MutableRefObject } from 'react';
import { Point, Size } from '@app-types/image';
import { CropParams } from '@core/context/CropToolContext';

// Types for dependencies
interface CanvasStateHook {
  scale: number;
  position: Point;
  fitImageToContainer: () => void;
  setScale: (scale: number) => void;
  setPosition: (position: Point) => void;
}

interface CropContextHook {
  cropParams: CropParams | null;
  setCropParams: (params: CropParams | null) => void;
  imageSizeForCrop: Size | null;
  setImageSizeForCrop: (size: Size | null) => void;
  currentFitScale: number | null;
  setCurrentFitScale: (scale: number | null) => void;
}

interface UseCropModeManagerProps {
  activeTool: string;
  currentImageId: string | null | undefined;
  naturalImageSize: Size;
  canvasState: CanvasStateHook;
  cropContext: CropContextHook;
  savedViewRef: MutableRefObject<{ scale: number; position: Point } | null>;
  previousToolRef: MutableRefObject<string | null>;
}

// Helper to compare sizes
const areSizesEqual = (sizeA: Size | null | undefined, sizeB: Size | null | undefined): boolean => {
    if (!sizeA || !sizeB) return sizeA === sizeB; // True if both null/undefined
    return sizeA.width === sizeB.width && sizeA.height === sizeB.height;
};

export const useCropModeManager = ({
  activeTool,
  currentImageId,
  naturalImageSize, // Current natural size from imageLoader
  canvasState,
  cropContext,
  savedViewRef,
  previousToolRef,
}: UseCropModeManagerProps) => {

  // Ref to track the naturalImageSize from the *previous* run of this effect
  const prevNaturalImageSizeRef = useRef<Size | null>(null);

  useEffect(() => {
    const previousTool = previousToolRef.current;
    const isCropActive = activeTool === 'crop';
    const imageSizeReady = naturalImageSize.width > 0 && naturalImageSize.height > 0;
    const naturalSizeChangedSinceLastRun = !areSizesEqual(prevNaturalImageSizeRef.current, naturalImageSize);

    const { scale, position, fitImageToContainer, setScale, setPosition } = canvasState;
    const { cropParams, setCropParams, imageSizeForCrop, setImageSizeForCrop, currentFitScale, setCurrentFitScale } = cropContext;

    // Update the ref with the current natural size for the next render AFTER calculations
    // Use a separate effect or place at the end of this one?
    // Let's update it at the end.

    const clearContext = () => {
        if (cropParams || imageSizeForCrop || currentFitScale) {
             console.log("[Crop Hook] Clearing context state.");
             setCropParams(null);
             setImageSizeForCrop(null);
             setCurrentFitScale(null);
        }
    };

    if (isCropActive) {
        const enteringCrop = previousTool !== 'crop';

        if (imageSizeReady) {
            // --- Step 1: Fit Image Condition --- 
            // Fit ONLY when entering crop OR if the natural image size genuinely changed
            const shouldFitImage = enteringCrop || naturalSizeChangedSinceLastRun;

            if (shouldFitImage) {
                console.log(`[Crop Hook] Condition met to fit image. Entering: ${enteringCrop}, Natural Size Changed: ${naturalSizeChangedSinceLastRun}`);
                if (enteringCrop) {
                    console.log("[Crop Hook] Saving view state.");
                    savedViewRef.current = { scale: scale, position: position };
                }
                console.log("[Crop Hook] Fitting image.");
                fitImageToContainer();
                // Don't sync context here, let the scale change trigger sync in the next render
                // Update refs immediately to reflect the new state for the *next* run
                previousToolRef.current = activeTool;
                prevNaturalImageSizeRef.current = { ...naturalImageSize }; // Store a copy
                return; // Exit effect, wait for re-render triggered by scale change
            }

            // --- Step 2: Sync Context State Condition --- 
            // Sync if scale/size in context doesn't match current reality
            const contextImageSizeMatches = areSizesEqual(naturalImageSize, imageSizeForCrop);
            const contextScaleMatches = currentFitScale === scale;

            if (!contextImageSizeMatches || !contextScaleMatches) {
                 if (scale > 0) {
                     console.log(`[Crop Hook] Syncing context. SizeMatch: ${contextImageSizeMatches}, ScaleMatch: ${contextScaleMatches}. Scale: ${scale}, Size: ${naturalImageSize.width}x${naturalImageSize.height}`);
                     setCurrentFitScale(scale);
                     setImageSizeForCrop(naturalImageSize);

                     // Reset crop params only if image size changed or params are null
                     // Check against context size for robustness
                     if (!contextImageSizeMatches || !cropParams) {
                         console.log("[Crop Hook] Resetting crop parameters.");
                         const defaultWidth = Math.max(1, Math.floor(naturalImageSize.width * 0.5));
                         const defaultHeight = Math.max(1, Math.floor(naturalImageSize.height * 0.5));
                         const defaultX = Math.max(0, Math.floor((naturalImageSize.width - defaultWidth) / 2));
                         const defaultY = Math.max(0, Math.floor((naturalImageSize.height - defaultHeight) / 2));
                         setCropParams({ x: defaultX, y: defaultY, width: defaultWidth, height: defaultHeight });
                     }
                 } else {
                      console.log("[Crop Hook] Canvas scale is 0 during sync attempt. Clearing context.");
                      clearContext();
                 }
            }
        } else { // Image not ready (e.g., loading)
            console.log("[Crop Hook] Image not ready while crop active. Clearing context.");
            clearContext();
        }
    } else { // Crop tool is NOT active
        if (previousTool === 'crop') { // Just EXITED crop mode
            console.log("[Crop Hook] Exiting Crop Mode. Restoring view and clearing context.");
            if (savedViewRef.current) {
                setScale(savedViewRef.current.scale);
                setPosition(savedViewRef.current.position);
                savedViewRef.current = null;
            }
            clearContext();
        }
    }

    // --- Update Refs for next run --- 
    // Update previous tool if it changed
    if (activeTool !== previousTool) {
        previousToolRef.current = activeTool;
    }
    // Update previous natural size if it changed
    if (naturalSizeChangedSinceLastRun) {
         prevNaturalImageSizeRef.current = imageSizeReady ? { ...naturalImageSize } : null; // Store copy or null
    }

  }, [
    activeTool,
    currentImageId,
    naturalImageSize,
    canvasState, // Keep whole object for simplicity
    cropContext, // Keep whole object for simplicity
    savedViewRef,
    previousToolRef,
    // No need to add prevNaturalImageSizeRef here
  ]);
}; 