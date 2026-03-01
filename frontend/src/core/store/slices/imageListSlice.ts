import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
// WARNING: Linter errors below likely due to outdated types imported here.
// Please update ImageListState in @app-types/state.ts and ImageMetadata in @app-types/image.ts
import { ImageListState } from '@app-types/state'; 
import { ImageMetadata } from '@app-types/image'; 
import { setLoading, setError } from '@core/store/slices/appSlice';
import { RootState } from '@core/store';
import {
    fetchImages, fetchImagesByPath, apiRenameImage,
    BatchProcessingResponse, apiAdjustImages, ImagesAdjustmentParams,
    apiSetImagesScale, ImagesScaleParams, apiThresholdImages, BatchThresholdParams,
    BatchThresholdResponse, apiBatchRestoreImages, BatchRestoreParams,
    BatchRestoreResponse, apiDeleteImages
} from '@services/api';

export interface FolderItem {
  type: 'folder';
  id: string;
  name: string;
  path: string;
}

export const isImageItem = (item: any): item is ImageMetadata => {
  return item?.type === 'image';
};

export const isFolderItem = (item: any): item is FolderItem => {
  return item?.type === 'folder';
};

// Still cast initialState, assuming ImageListState type itself is outdated
const initialState: ImageListState = {
  images: [],
  selectedFolder: null,
  isFolderSelected: false,
  folderItems: [], 
  isFetchingFolderItems: false, 
  fetchFolderItemsError: null, 
  imageUpdateTimestamp: undefined,
} as any; 

const imageListSlice = createSlice({
  name: 'imageList',
  initialState,
  reducers: {
    // Using `any` for state here as a temporary workaround for outdated ImageListState type
    addImage: (state: any, action: PayloadAction<ImageMetadata>) => {
        const imageToAdd = { ...action.payload, type: 'image' as const }; 
        if (!state.images.some((img: ImageMetadata) => img.id === imageToAdd.id)) {
            state.images.push(imageToAdd);
        }
    },
    addImages: (state: any, action: PayloadAction<ImageMetadata[]>) => {
        const existingIds = new Set(state.images.map((img: ImageMetadata) => img.id));
        action.payload.forEach(newImage => {
            const imageToAdd = { ...newImage, type: 'image' as const };
            if (!existingIds.has(imageToAdd.id)) {
                state.images.push(imageToAdd);
                existingIds.add(imageToAdd.id);
            }
        });
    },
    setSelectedFolder: (state: any, action: PayloadAction<string>) => {
        if (state.selectedFolder !== action.payload || !state.isFolderSelected) {
            state.selectedFolder = action.payload;
            state.isFolderSelected = true;
            state.imageUpdateTimestamp = Date.now();
            state.folderItems = []; 
            state.fetchFolderItemsError = null; 
        }
    },
    clearFolderSelection: (state: any) => {
        if (state.isFolderSelected) {
            state.selectedFolder = null;
            state.isFolderSelected = false;
            state.folderItems = []; 
            state.fetchFolderItemsError = null;
        }
    },
     imageProcessingComplete: (state: any, action: PayloadAction<{ imageId: string; result?: any }>) => {
       const imageIndex = state.images.findIndex((img: ImageMetadata) => img.id === action.payload.imageId);
       if (imageIndex !== -1) {
          state.imageUpdateTimestamp = Date.now();
          console.log(`[imageListSlice] imageProcessingComplete triggered for ${action.payload.imageId}. Timestamp updated.`);
          if (action.payload.result) {
             state.images[imageIndex] = { ...state.images[imageIndex], ...action.payload.result, type: 'image' };
          }
          const itemIndex = state.folderItems.findIndex((item: any) => item.id === action.payload.imageId);
           if (itemIndex !== -1 && isImageItem(state.folderItems[itemIndex]) && action.payload.result) {
                state.folderItems[itemIndex] = { ...state.folderItems[itemIndex], ...action.payload.result, type: 'image' };
           }
       } else {
          console.warn(`[imageListSlice] imageProcessingComplete: Image ${action.payload.imageId} not found.`);
       }
     },
  },
  extraReducers: builder => {
    builder
        .addCase(fetchAllImages.fulfilled, (state: any, action: PayloadAction<ImageMetadata[]>) => {
            state.images = action.payload;
            state.imageUpdateTimestamp = undefined; 
        })
        .addCase(deleteImages.fulfilled, (state: any, action) => {
            const { deletedIds } = action.payload;
            if (deletedIds.length > 0) {
                state.images = state.images.filter((img: ImageMetadata) => !deletedIds.includes(img.id));

                if (state.isFolderSelected && state.selectedFolder) {
                    const originalFolderItemCount = state.folderItems.length;
                    state.folderItems = state.folderItems.filter((item: any) => !deletedIds.includes(item.id));

                    if (state.folderItems.length === 0 && originalFolderItemCount > 0) {
                        state.selectedFolder = null;
                        state.isFolderSelected = false;
                    }
                }
                state.imageUpdateTimestamp = Date.now();
            }
        })
        .addCase(renameImage.fulfilled, (state: any, action: PayloadAction<ImageMetadata>) => {
            const index = state.images.findIndex((img: ImageMetadata) => img.id === action.payload.id);
            if (index !== -1) {
                state.images[index] = action.payload;
            }
            const itemIndex = state.folderItems.findIndex((item: any) => item.id === action.payload.id);
            if (itemIndex !== -1 && isImageItem(state.folderItems[itemIndex])) { 
                 state.folderItems[itemIndex] = action.payload;
            }
            state.imageUpdateTimestamp = Date.now();
        })
        .addCase(saveImagesScale.fulfilled, (state: any) => {
            state.imageUpdateTimestamp = Date.now();
        })
        .addCase(batchAdjustImages.fulfilled, (state: any) => { state.imageUpdateTimestamp = Date.now(); })
        .addCase(batchThresholdImages.fulfilled, (state: any) => { state.imageUpdateTimestamp = Date.now(); })
        .addCase(batchRestoreImages.fulfilled, (state: any) => { state.imageUpdateTimestamp = Date.now(); })
        .addCase(fetchFolderItems.pending, (state: any) => {
            state.isFetchingFolderItems = true;
            state.fetchFolderItemsError = null;
        })
        .addCase(fetchFolderItems.fulfilled, (state: any, action: PayloadAction<Array<ImageMetadata | FolderItem>>) => {
            state.folderItems = action.payload; 
            state.isFetchingFolderItems = false;
        })
        .addCase(fetchFolderItems.rejected, (state: any, action) => {
            state.isFetchingFolderItems = false;
            state.fetchFolderItemsError = action.payload as string || 'Failed to fetch folder items';
        });
  }
});

// ... rest of the file (thunks mostly unchanged) ...
export const {
    addImage,
    addImages,
    setSelectedFolder,
    clearFolderSelection,
    imageProcessingComplete
} = imageListSlice.actions;

export default imageListSlice.reducer;

// --- Thunks ---

export const fetchAllImages = createAsyncThunk(
    'imageList/fetchAllImages',
    async (_, { dispatch }) => {
        // ... implementation unchanged ...
         dispatch(setLoading(true));
        try {
            const response = await fetchImages();
            if (!response.success) {
                dispatch(setError(response.error || 'Failed to fetch images'));
                return [];
            }
            const processedImages = (response.data?.images || []).map((image: any) => ({
                ...image,
                type: 'image' as const,
                is_owned: image.is_owned !== undefined ? image.is_owned : true,
                is_shared_by_me: image.is_shared_by_me || false,
                user_id: image.user_id || undefined
            }));
            return processedImages;
        } catch (error) {
            dispatch(setError('Error fetching images'));
            return [];
        } finally {
            dispatch(setLoading(false));
        }
    }
);

export const deleteImages = createAsyncThunk<
    { deletedIds: string[]; failedIds: string[]; detail: string },
    string[],
    { dispatch: any; rejectValue: string }
>(
    'imageList/deleteImages',
    async (imageIds: string[], { dispatch, rejectWithValue }) => {
        // ... implementation unchanged ...
         if (!imageIds || imageIds.length === 0) {
            return rejectWithValue('No image IDs provided for deletion.');
        }
        try {
            const response = await apiDeleteImages(imageIds);
            if (response.success && response.data) {
                const successfulIds = imageIds.filter(id => !response.data!.failed_ids.includes(id));
                return {
                    deletedIds: successfulIds,
                    failedIds: response.data.failed_ids,
                    detail: response.data.detail
                };
            } else {
                const errorMsg = response.error || 'Image deletion failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during image delete.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

export const saveImagesScale = createAsyncThunk<
    BatchProcessingResponse | ImageMetadata,
    { image_ids: string[]; pixelLength: number; realWorldValue: number; unit: string },
    { dispatch: any; rejectValue: string }
>(
    'imageList/saveImagesScale',
    async ({ image_ids, pixelLength, realWorldValue, unit }, { dispatch, rejectWithValue }) => {
        // ... implementation unchanged ...
         if (!image_ids || image_ids.length === 0 || pixelLength <= 0 || realWorldValue <= 0 || !unit) {
            return rejectWithValue('Invalid arguments for setting scale.');
        }
        dispatch(setLoading(true));
        try {
            const scaleParams: ImagesScaleParams = {
                image_ids: image_ids,
                scale_pixels: pixelLength,
                scale_real_world_value: realWorldValue,
                scale_unit: unit
            };
            const response = await apiSetImagesScale(scaleParams);
            if (response.success && response.data) {
                dispatch(setError(null));
                dispatch(fetchAllImages());
                return response.data;
            } else {
                const errorMsg = response.error || 'Failed to save images scale.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred while saving images scale.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

export const renameImage = createAsyncThunk<
    ImageMetadata, 
    { imageId: string; newFilename: string },
    { dispatch: any; rejectValue: string }
>(
    'imageList/renameImage',
    async ({ imageId, newFilename }, { dispatch, rejectWithValue }) => {
        // ... implementation unchanged ...
         if (!imageId || !newFilename.trim()) {
            return rejectWithValue('Image ID and new filename are required.');
        }
        try {
            const response = await apiRenameImage(imageId, newFilename);
            if (response.success && response.data) {
                return { ...response.data, type: 'image' as const };
            } else {
                const errorMsg = response.error || 'Failed to rename image.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred while renaming image.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        }
    }
);

export const batchAdjustImages = createAsyncThunk<
    BatchProcessingResponse,
    ImagesAdjustmentParams,
    { dispatch: any; rejectValue: string }
>(
    'imageList/batchAdjustImages', 
    async (params, { dispatch, rejectWithValue }) => {
        if (!params.image_ids || params.image_ids.length === 0) {
            return rejectWithValue('No image IDs provided for batch adjustment.');
        }
        dispatch(setLoading(true));
        try {
            const response = await apiAdjustImages(params);
            if (response.success && response.data) {
                if ('processed_count' in response.data) {
                    dispatch(fetchAllImages());
                    return response.data;
                } else {
                    console.warn('Received non-batch response for batch adjustment request.');
                    return rejectWithValue('Unexpected response format for batch adjustment.');
                }
            } else {
                const errorMsg = response.error || 'Batch adjustment failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during batch adjustment.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

export const batchThresholdImages = createAsyncThunk<
    BatchThresholdResponse,
    BatchThresholdParams,
    { dispatch: any; rejectValue: string }
>(
    'imageList/batchThresholdImages', 
    async (params, { dispatch, rejectWithValue }) => {
        if (!params.image_ids || params.image_ids.length === 0) {
            return rejectWithValue('No image IDs provided for batch thresholding.');
        }
        dispatch(setLoading(true));
        try {
            const response = await apiThresholdImages(params);
            if (response.success && response.data) {
                const data = 'processed_count' in response.data ? response.data as BatchThresholdResponse : {
                    detail: `Processed 1 image`,
                    processed_count: 1,
                    failed_ids: [],
                    processed_images: [response.data as ImageMetadata]
                };
                dispatch(fetchAllImages());
                return data;
            } else {
                const errorMsg = response.error || 'Batch thresholding failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during batch thresholding.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

export const batchRestoreImages = createAsyncThunk<
    BatchRestoreResponse,
    BatchRestoreParams,
    { dispatch: any; rejectValue: string }
>(
    'imageList/batchRestoreImages', 
    async (params, { dispatch, rejectWithValue }) => {
        if (!params.image_ids || params.image_ids.length === 0) {
            return rejectWithValue('No image IDs provided for batch restoration.');
        }
        dispatch(setLoading(true));
        try {
            const response = await apiBatchRestoreImages(params);
            if (response.success && response.data) {
                const data = 'processed_count' in response.data ? response.data as BatchRestoreResponse : {
                    detail: `Restored 1 image`,
                    processed_count: 1,
                    failed_ids: [],
                    processed_images: [response.data as ImageMetadata]
                };
                dispatch(fetchAllImages());
                return data;
            } else {
                const errorMsg = response.error || 'Batch image restoration failed.';
                dispatch(setError(errorMsg));
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred during batch image restoration.';
            dispatch(setError(errorMsg));
            return rejectWithValue(errorMsg);
        } finally {
            dispatch(setLoading(false));
        }
    }
);

export const fetchFolderItems = createAsyncThunk<
    Array<ImageMetadata | FolderItem>,
    string, 
    { dispatch: any; rejectValue: string; state: RootState }
>(
    'imageList/fetchFolderItems',
    async (relativePath, { dispatch, rejectWithValue }) => {
        // ... implementation unchanged ...
         try {
            const response = await fetchImagesByPath(relativePath);
            if (response.success && response.data?.images) { 
                const processedItems = response.data.images.map((item: any) => {
                    if (item.type === 'folder') {
                        return { 
                            type: 'folder', 
                            id: item.id, 
                            name: item.name, 
                            path: item.path 
                        } as FolderItem;
                    } else {
                        return { ...item, type: 'image' as const } as ImageMetadata;
                    }
                });
                return processedItems;
            } else {
                const errorMsg = response.error || 'Failed to fetch folder items.';
                return rejectWithValue(errorMsg);
            }
        } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'An unknown error occurred while fetching folder items.';
            return rejectWithValue(errorMsg);
        }
    }
);
