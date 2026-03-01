import { useState, useRef, useMemo } from 'react';
import UTIF from 'utif';

export function useImageLoader() {
  // Image state
  const [drawableSource, setDrawableSource] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({
    width: 0,
    height: 0
  });

  // Track the last loaded URL and loading state
  const lastLoadedUrlRef = useRef<string | null>(null);
  const isLoadingRef = useRef(false);
  const hasBeenSuccessfullyLoadedRef = useRef(false);

  // Load image function
  const loadImage = (imageUrl: string | null, imageId: string | undefined, filename: string | undefined, imageUpdateTimestamp: number | undefined) => {
    if (!imageUrl) {
      setDrawableSource(null);
      setImageLoaded(false);
      setError('Image URL is missing.');
      return;
    }

    // Add debug checks for current state

    console.log(`[useImageLoader] Proceeding with load for: ${imageUrl}`);

    // Update the last loaded URL reference and set loading flag
    lastLoadedUrlRef.current = imageUrl;
    isLoadingRef.current = true;
    // Reset states before starting load
    setImageLoaded(false);
    setError(null);
    setDrawableSource(null);
    hasBeenSuccessfullyLoadedRef.current = false;

    // Extract the file path without query parameters
    const urlWithoutParams = imageUrl.split('?')[0];
    const isTiff = urlWithoutParams.toLowerCase().endsWith('.tif') || urlWithoutParams.toLowerCase().endsWith('.tiff');

    // Append a random string to ensure the URL is unique even if timestamp hasn't changed ms
    const cacheBuster = `&cb=${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const finalImageUrl = imageUrl + cacheBuster;
    console.log(`[useImageLoader] Final URL with cache buster: ${finalImageUrl}`);

    // Start the appropriate loading process using finalImageUrl
    if (isTiff) {
      loadTiffImage(finalImageUrl, false, setDrawableSource, setCanvasSize, setImageLoaded, setError).then(() => {
        isLoadingRef.current = false;
        hasBeenSuccessfullyLoadedRef.current = true;
        console.log("[useImageLoader] TIFF load successful.");
      }).catch(error => {
        isLoadingRef.current = false;
        hasBeenSuccessfullyLoadedRef.current = false;
        console.error("[useImageLoader] Error loading TIFF image:", error);
        setError(`Failed to load TIFF image. ${error instanceof Error ? error.message : String(error)}`);
      });
    } else {
      loadStandardImage(finalImageUrl, imageId, filename, false, setDrawableSource, setCanvasSize, setImageLoaded, setError).then(() => {
        isLoadingRef.current = false;
        hasBeenSuccessfullyLoadedRef.current = true;
        console.log("[useImageLoader] Standard image load successful.");
      }).catch(error => {
        isLoadingRef.current = false;
        hasBeenSuccessfullyLoadedRef.current = false;
        console.error("[useImageLoader] Error loading standard image:", error);
        setError(`Failed to load image. ${error instanceof Error ? error.message : String(error)}`);
      });
    }
  };

  // Reset image when ID changes
  const resetImage = () => {
    // Only reset if we haven't successfully loaded the image yet
    if (!hasBeenSuccessfullyLoadedRef.current) {
      setImageLoaded(false);
      setError(null);
      setDrawableSource(null);
    }
    // Reset tracking variables
    hasBeenSuccessfullyLoadedRef.current = false;
    lastLoadedUrlRef.current = null;
    isLoadingRef.current = false;
  };

  // Draw image to canvas
  const drawImageToCanvas = (ctx: CanvasRenderingContext2D | null, canvasWidth: number, canvasHeight: number) => {
    if (!ctx || !drawableSource || !imageLoaded || !canvasSize.width) {
      if (ctx) {
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
      }
      return;
    }
    ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);
    ctx.drawImage(drawableSource, 0, 0, canvasSize.width, canvasSize.height);
  };

  // Fix the useMemo return value
  return useMemo(() => ({
    // Return direct state variables to ensure changes are detected
    drawableSource,
    imageLoaded,
    error,
    canvasSize,
    // These functions don't need to be regenerated
    setCanvasSize,
    loadImage,
    resetImage,
    drawImageToCanvas
    // Only depend on state, not functions
  }), [drawableSource, imageLoaded, error, canvasSize]);
}

// Helper functions
async function loadTiffImage(imageUrl: string, cancelled: boolean, setDrawableSource: (source: HTMLCanvasElement | null) => void, setCanvasSize: (size: {
  width: number;
  height: number;
}) => void, setImageLoaded: (loaded: boolean) => void, setError: (error: string | null) => void) {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    if (cancelled) return;

    // Decode TIFF using UTIF

    const ifds = UTIF.decode(arrayBuffer);
    if (!ifds || ifds.length === 0) {
      throw new Error('Failed to decode TIFF: No image file directories found.');
    }
    const firstPage = ifds[0];

    // Decode the actual image data for the first page/IFD

    UTIF.decodeImage(arrayBuffer, firstPage);

    // Convert the IFD data to an RGBA Uint8Array

    const rgba = UTIF.toRGBA8(firstPage);
    if (cancelled) return;

    // Create a temporary canvas to draw the RGBA data onto

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = firstPage.width;
    tempCanvas.height = firstPage.height;
    const tempCtx = tempCanvas.getContext('2d');
    if (!tempCtx) {
      throw new Error('Failed to get 2D context for temporary canvas');
    }
    const imageData = tempCtx.createImageData(firstPage.width, firstPage.height);
    imageData.data.set(rgba);
    tempCtx.putImageData(imageData, 0, 0);
    if (cancelled) return;
    setCanvasSize({
      width: firstPage.width,
      height: firstPage.height
    });
    setDrawableSource(tempCanvas);
    setImageLoaded(true);
  } catch (tiffError) {
    console.error("useImageLoader: TIFF processing error:", tiffError);
    throw tiffError;
  }
}
async function loadStandardImage(imageUrl: string, imageId: string | undefined, filename: string | undefined, cancelled: boolean, setDrawableSource: (source: HTMLImageElement | HTMLCanvasElement | null) => void, setCanvasSize: (size: {
  width: number;
  height: number;
}) => void, setImageLoaded: (loaded: boolean) => void, setError: (error: string | null) => void) {
  return new Promise<void>((resolve, reject) => {
    // Create a fresh image object
    const img = new Image();

    // Try without CORS first - on some servers this works better
    // img.crossOrigin = "anonymous";

    const maxRetries = 3;
    let retryCount = 0;
    const loadWithRetry = () => {
      img.onload = () => {
        if (cancelled) return;
        try {
          // Log successful loading

          // Create a canvas to avoid CORS issues
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = img.naturalWidth;
          tempCanvas.height = img.naturalHeight;
          const tempCtx = tempCanvas.getContext('2d');
          if (!tempCtx) {
            throw new Error('Failed to get context for temporary canvas');
          }

          // Draw the image to the canvas
          tempCtx.drawImage(img, 0, 0);

          // Set all the states in order
          setCanvasSize({
            width: img.naturalWidth,
            height: img.naturalHeight
          });

          // Use the canvas as drawable source to avoid CORS issues
          setDrawableSource(tempCanvas);
          // Mark as loaded
          setImageLoaded(true);
          resolve();
        } catch (error) {
          console.error("Error creating drawable source:", error);
          // Try direct image mode as fallback
          setCanvasSize({
            width: img.naturalWidth,
            height: img.naturalHeight
          });
          setDrawableSource(img);
          setImageLoaded(true);
          resolve();
        }
      };
      img.onerror = err => {
        if (cancelled) return;
        console.error("[useImageLoader] Error loading standard image:", err, "URL:", imageUrl);

        // Generate completely new URL with a different random parameter to bypass cache
        const API_BASE = 'http://localhost:8000';
        if (filename) {
          const directPath = `/uploads/${filename}`;
          const newCacheBuster = Date.now() + Math.random().toString(36).substring(2, 10);
          if (retryCount < maxRetries) {
            retryCount++;
            setTimeout(() => {
              const newUrl = `${API_BASE}${directPath}?retry=${retryCount}&nocache=${newCacheBuster}`;
              img.src = newUrl;
            }, 500 * retryCount);
          } else {
            const errorMessage = `Failed to load image after ${maxRetries} attempts. Please check if the file still exists on the server.`;
            setError(errorMessage);
            setDrawableSource(null);
            setImageLoaded(false);
            reject(new Error(errorMessage));
          }
        } else {
          const errorMessage = `Failed to load image: Server filename is missing.`;
          setError(errorMessage);
          setDrawableSource(null);
          setImageLoaded(false);
          reject(new Error(errorMessage));
        }
      };
      // Set the source to start loading
      img.src = imageUrl;
    };
    loadWithRetry();
  });
}