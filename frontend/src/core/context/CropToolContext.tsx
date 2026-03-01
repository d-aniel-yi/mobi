import React, { createContext, useState, ReactNode, Dispatch, SetStateAction } from 'react';

// Define the shape of the crop parameters
export interface CropParams {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Define the shape of the image size
export interface ImageSize {
  width: number;
  height: number;
}

// Define the context type
interface CropContextType {
  cropParams: CropParams | null;
  setCropParams: Dispatch<SetStateAction<CropParams | null>>;
  imageSizeForCrop: ImageSize | null;
  setImageSizeForCrop: Dispatch<SetStateAction<ImageSize | null>>;
  // Add scale
  currentFitScale: number | null;
  setCurrentFitScale: Dispatch<SetStateAction<number | null>>;
  // Potentially add isActive flag if needed later
}

// Create the context with default values
export const CropToolContext = createContext<CropContextType>({
  cropParams: null,
  setCropParams: () => null, // Default function does nothing
  imageSizeForCrop: null,
  setImageSizeForCrop: () => null, // Default function does nothing
  // Add scale default
  currentFitScale: null,
  setCurrentFitScale: () => null, 
});

// Create the Provider component
interface CropToolProviderProps {
  children: ReactNode;
}

export const CropToolProvider: React.FC<CropToolProviderProps> = ({ children }) => {
  const [cropParams, setCropParams] = useState<CropParams | null>(null);
  const [imageSizeForCrop, setImageSizeForCrop] = useState<ImageSize | null>(null);
  // Add scale state
  const [currentFitScale, setCurrentFitScale] = useState<number | null>(null);

  const contextValue = {
    cropParams,
    setCropParams,
    imageSizeForCrop,
    setImageSizeForCrop,
    // Add scale to context value
    currentFitScale,
    setCurrentFitScale,
  };

  return (
    <CropToolContext.Provider value={contextValue}>
      {children}
    </CropToolContext.Provider>
  );
}; 