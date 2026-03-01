import React, { useEffect, useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { Point, Size } from '@app-types/image'; // Assuming Size type exists or create it
import styles from '@core/components/image/ImageRenderer.module.css'; // Import CSS module

interface ImageRendererProps {
  imageUrl: string | null; // URL for fallback
  drawableSource: CanvasImageSource | null; // Source for drawing (Image, OffscreenCanvas, etc.)
  imageLoaded: boolean | null; // Use null for initial state before loading attempt
  error: string | null;
  isImageReady: boolean; // Controls opacity fade-in
  position: Point;
  scale: number;
  canvasSize: Size; // Natural size of the image
  imageCanvasRef: React.RefObject<HTMLCanvasElement>;
  // Functions passed down to handle drawing and sizing
  setCanvasSize: (size: Size) => void;
  fitImageToContainer: () => void;
}

const ImageRenderer: React.FC<ImageRendererProps> = ({
  imageUrl,
  drawableSource,
  imageLoaded,
  error,
  isImageReady,
  position,
  scale,
  canvasSize,
  imageCanvasRef,
  setCanvasSize, // Receive sizing functions
  fitImageToContainer, // Receive fit function
}) => {
  // Effect: Draw image to canvas when the drawable source changes
  useEffect(() => {
    const ctx = imageCanvasRef.current?.getContext('2d');
    const canvas = imageCanvasRef.current;
    if (!ctx || !canvas || !drawableSource || !imageLoaded || canvasSize.width <= 0) {
      // If context or source is missing, or size is invalid, clear canvas
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    try {
      // Clear the canvas first
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Set canvas dimensions to match image natural dimensions
      // This ensures the drawing buffer matches the image size
      if (canvas.width !== canvasSize.width || canvas.height !== canvasSize.height) {
        canvas.width = canvasSize.width;
        canvas.height = canvasSize.height;
      }

      // Draw the image at its natural size onto the hidden canvas
      ctx.drawImage(drawableSource, 0, 0, canvasSize.width, canvasSize.height);

      // Note: We don't call fitImageToContainer here directly.
      // ImageCanvas likely triggers fitImageToContainer *after* the image is loaded
      // and the canvas size has been set based on the image dimensions.
      // This effect purely focuses on drawing the latest source to the canvas.

    } catch (err) {
      console.error("Error drawing image to canvas in ImageRenderer:", err);
      // Optionally handle drawing errors (e.g., clear canvas, display overlay)
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [drawableSource, imageLoaded, imageCanvasRef, canvasSize]); // Depend on source, loaded state, ref, and size

  // Determine if fallback image should be used
  // Show fallback if there's an error AND we have a URL, OR if drawableSource is missing but URL exists
  const useFallbackImage = (!!error && imageUrl) || (!drawableSource && imageUrl);

  // Memoize dynamic styles to avoid recalculating on every render
  const dynamicImageStyles = useMemo((): React.CSSProperties => {
    const transform = `translate(${position.x}px, ${position.y}px) scale(${scale})`;
    return {
      '--image-transform': transform,
    };
  }, [position.x, position.y, scale]);

  const fallbackImageStyles = useMemo((): React.CSSProperties => ({
    ...dynamicImageStyles,
    '--image-opacity': isImageReady ? 1 : 0,
    '--image-visibility': error ? 'hidden' : 'visible',
  }), [dynamicImageStyles, isImageReady, error]);

  const canvasStyles = useMemo((): React.CSSProperties => ({
    ...dynamicImageStyles,
    '--image-opacity': isImageReady && !useFallbackImage && !error ? 1 : 0,
    '--image-visibility': useFallbackImage || error ? 'hidden' : 'visible',
  }), [dynamicImageStyles, isImageReady, useFallbackImage, error]);

  return (
    <>
      {/* Error message */}
      {error && (
        <Typography
          variant="body1"
          color="error"
          sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            textAlign: 'center',
            p: 2,
            bgcolor: 'rgba(255,255,255,0.8)',
            borderRadius: 1,
            zIndex: 5, // Ensure error is visible
          }}
        >
          {error}
        </Typography>
      )}

      {/* Direct Image Display as Fallback */}
      {useFallbackImage && imageUrl && (
        <img
          src={imageUrl}
          alt="Image Fallback"
          className={styles.fallbackImage}
          style={fallbackImageStyles}
          onLoad={e => {
            const img = e.target as HTMLImageElement;
            // Update canvas size based on the loaded image if needed
            // Check if current canvas size is unset or differs
            if (canvasSize.width !== img.naturalWidth || canvasSize.height !== img.naturalHeight) {
               setCanvasSize({ width: img.naturalWidth, height: img.naturalHeight });
               // Fit might be needed here specifically for the fallback case
               // Use requestAnimationFrame to ensure state update happens first
               requestAnimationFrame(() => fitImageToContainer());
            }
          }}
          onError={() => {
             console.error("Fallback image failed to load:", imageUrl);
             // Handle fallback load error if necessary
          }}
        />
      )}

      {/* Image Canvas (Hidden, used as drawing source) */}
      <canvas
        ref={imageCanvasRef}
        className={styles.imageCanvas}
        style={canvasStyles}
      />

      {/* Loading Indicator */}
      {imageLoaded === false && !error && (
        <Box sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            color: 'white',
            padding: '10px 20px',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            zIndex: 5,
        }}>
          <div className={styles.loaderSpinner} />
          <Typography>Loading image...</Typography>
        </Box>
      )}
    </>
  );
};

export default React.memo(ImageRenderer); 