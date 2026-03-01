/**
 * Redux state type definitions
 */

import { ImageMetadata } from './image';
import { Measurement, Calibration, MeasurementClipboard } from './measurement';
import { Point } from './image';
import { FolderMeasurementData } from '@core/store/slices/folderMeasurementSlice';

export interface AppState {
  loading: boolean;
  error: string | null;
}

// Keep the New State Definitions
export interface ImageListState {
  images: ImageMetadata[];
  selectedFolder: string | null;
  isFolderSelected: boolean;
  folderThumbnails: ImageMetadata[]; // Assuming thumbnails are also ImageMetadata
  isFetchingThumbnails: boolean;
  fetchThumbnailsError: string | null;
  imageUpdateTimestamp: number | undefined;
}

export interface CurrentImageState {
  currentImage: ImageMetadata | null;
  measurements: Measurement[];
  calibration: Calibration | null;
  isFetchingMeasurements: boolean;
  calibrationLinePoints: Point[] | null;
  selectedMeasurementIds: string[];
  measurementClipboard: MeasurementClipboard | null;
  activeMeasurementPoints: Point[] | null;
  selectedRoiForTemplateDefinition?: RoiRectangle | null;
}

export interface RoiRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FolderMeasurementState {
  folderMeasurements: FolderMeasurementData | null;
  isFetchingFolderMeasurements: boolean;
  folderMeasurementsError: string | null;
}

export interface RootState {
  app: AppState;
  // image: ImageState; // Removed old slice reference
  imageList: ImageListState;
  currentImage: CurrentImageState;
  folderMeasurement: FolderMeasurementState;
  // Add other slices like auth, admin, task, settings here as needed
}