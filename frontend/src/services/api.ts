import axios, { AxiosResponse, AxiosError } from 'axios';
import { ApiResponse } from '@app-types/api';
import { ImageMetadata, Point, Size } from '@app-types/image';
import { Measurement, MeasurementCreate, MeasurementUpdate, MeasurementBatchUpdateRequest, MeasurementBatchUpdateResponse, MeasurementBatchDeleteRequest, MeasurementBatchDeleteResponse, IntervalCalculationRequest, IntervalCalculationResponse, MeasurementDeleteResponse } from '@app-types/measurement';
import { IntensityProfileResponse, ContourProfileResponse } from '@app-types/plot'; // Import the new plot types
import { FileWithPath } from '@core/hooks/useImageUpload';
import { store } from '@core/store';
import { logout } from '@core/store/slices/authSlice';
import { Task, TasksState } from '@core/store/slices/taskSlice'; // Import Task type
import { FolderMeasurementsRequest, FolderMeasurementData, FolderMeasurementRow } from '@app-types/image'; // Import folder types
import { User, UserRole } from '@app-types/user'; // Import User type
import { ShareFolderRequest, ShareResponse } from '@app-types/sharing'; // Assuming these types exist or will be created
import { Template, TemplateCreatePayload } from '../types/template'; // Added import for Template types
import { RecognizeWithTemplateTaskRequest } from '../types/feature_recognition'; // Corrected import path
import type { Notification } from '@app-types/notification';
import { ImageMetadataItem } from '@app-types/metadata';

// Label Class types
export interface LabelClass {
    id: string;
    name: string;
    color: string;
}

export type LabelClassCreate = Omit<LabelClass, 'id'>;
export type LabelClassUpdate = Partial<LabelClassCreate>;

// Define Graph Param Types (Copied from imageSlice for API usage)
interface GraphParams {
  graph_gaussian_sigma?: number;
  graph_snap_radius_percent?: number;
  graph_edge_method?: 'sobel' | 'canny' | 'laplacian';
  graph_canny_threshold1?: number;
  graph_canny_threshold2?: number;
  graph_enable_denoise?: boolean;
  graph_denoise_strength?: number;
  graph_base_cost?: number;
}

// Type for SAM Point Prompt API request body (Old - will be replaced by SamPromptApiData)
// export interface SAMPointPromptData {
//   image_id: string; 
//   x: number;
//   y: number;
// }

// New types for SAM API request body supporting points and boxes
export interface SAMPointApiPayload {
  image_id: string;
  point_coords: [number, number]; // [x, y]
  prompt_type: 'point';
  label_class_id?: string;
}

export interface SAMBoxApiPayload {
  image_id: string;
  box_coords: [number, number, number, number]; // [x_min, y_min, x_max, y_max]
  prompt_type: 'box';
  label_class_id?: string;
}

export type SamPromptApiData = SAMPointApiPayload | SAMBoxApiPayload;

// Function to check if token is expired
// Simple JWT tokens are base64 encoded with 3 parts: header.payload.signature
const isTokenExpired = (token: string): boolean => {
  try {
    const payloadBase64 = token.split('.')[1];
    const payload = JSON.parse(atob(payloadBase64));
    const expirationTime = payload.exp * 1000; // Convert to milliseconds
    return Date.now() > expirationTime;
  } catch (error) {
    console.error('Error checking token expiration:', error);
    return true; // If we can't check, assume it's expired for safety
  }
};

// Determine the base URL based on the environment
export const API_BASE_URL = process.env.NODE_ENV === 'development' ? 'http://localhost:8000' // Use localhost:8000 for dev (Docker or local)
: '/'; // Use relative path for production (served from same origin or proxied)

const apiClient = axios.create({
  baseURL: API_BASE_URL // Set the conditional baseURL
  // Remove default Content-Type header
  // headers: {
  //   'Content-Type': 'application/json',
  // },
});

// Request interceptor for adding auth token
apiClient.interceptors.request.use(config => {
  // Retrieve the token from localStorage
  const token = localStorage.getItem('authToken');

  // If the token exists, check if it's expired
  if (token) {
    if (isTokenExpired(token)) {
      // Dispatch logout action to clear auth state
      store.dispatch(logout());
      // Don't redirect here - let the component handle redirection
      return config;
    }

    // Token is valid, add the Authorization header
    config.headers = config.headers || {};
    config.headers['Authorization'] = `Bearer ${token}`;
    // Log for debugging
  } else {}
  return config;
}, error => {
  // Log request errors for debugging
  console.error('Axios request error:', error);
  return Promise.reject(error);
});

// Response interceptor for error handling
apiClient.interceptors.response.use(response => response, (error: AxiosError) => {
  // Log API errors for debugging
  console.error(`API Error: ${error.config?.method?.toUpperCase()} ${error.config?.url} - Status: ${error.response?.status}`, error.response?.data || error.message);

  // Handle 401 Unauthorized errors (expired token or invalid credentials)
  if (error.response?.status === 401) {
    console.warn('Received 401 Unauthorized. Logging out...');
    // Dispatch logout action
    store.dispatch(logout());
    // Only redirect to login if we're not already on the login page
    if (!window.location.pathname.includes('login')) {
      window.location.href = '/login';
    }
  }
  return Promise.reject(error);
});

// Type for API error response
interface ErrorResponse {
  message?: string;
  detail?: string; // Add optional detail field for FastAPI errors
}

// Generic API functions
export const apiGet = async <T,>(url: string): Promise<ApiResponse<T>> => {
  try {
    const response: AxiosResponse<T> = await apiClient.get(url);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.message || err.message
    };
  }
};
export const apiPost = async <T, D>(url: string, data: D, options?: any): Promise<ApiResponse<T>> => {
  try {
    const response: AxiosResponse<T> = await apiClient.post(url, data, options);
    // For blob responses, we might need headers, so we return the whole response object
    // The caller can then access response.data and response.headers
    if (options?.responseType === 'blob') {
        return {
            success: true,
            data: response as any // Pass the whole response for blobs
        };
    }
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    // If the request was for a blob and it failed, the error data might also be a blob
    if (options?.responseType === 'blob' && err.response?.data instanceof Blob) {
        try {
            const errorText = await (err.response.data).text();
            const errorJson = JSON.parse(errorText);
            return {
                success: false,
                error: errorJson.detail || 'An error occurred while fetching the file.'
            };
        } catch (e) {
            return {
                success: false,
                error: 'An unreadable error occurred while fetching the file.'
            };
        }
    }
    return {
      success: false,
      error: err.response?.data?.detail || err.response?.data?.message || err.message
    };
  }
};
export const apiDelete = async <T, D = any>(url: string, data?: D): Promise<ApiResponse<T>> => {
  try {
    // Pass data if provided
    const response: AxiosResponse<T> = await apiClient.delete(url, {
      data
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.message || err.message
    };
  }
};

// Measurement specific functions
export const fetchMeasurements = async (imageId: string): Promise<ApiResponse<Measurement[]>> => {
  return apiGet<Measurement[]>(`/api/measurements/image/${imageId}`);
};
export const createMeasurement = async (measurement: MeasurementCreate): Promise<ApiResponse<Measurement>> => {
  return apiPost<Measurement, MeasurementCreate>(`/api/measurements`, measurement);
};

// New function for edge path optimization
export const optimizeMeasurement = async (
  measurementId: string,
  controlPoints: Point[],
  graphParams?: GraphParams // <<< ADD optional graphParams argument
): Promise<ApiResponse<Measurement>> => {
  try {
    // Construct the request body, including graphParams if they exist
    const requestBody: { control_points: Point[], graph_params?: GraphParams } = {
      control_points: controlPoints,
    };
    if (graphParams) {
      requestBody.graph_params = graphParams;
    }

    const response = await apiClient.put<Measurement>(
      `/api/measurements/${measurementId}/optimize`,
      requestBody // Send the body containing control points and optional graph params
    );
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    console.error("API Error optimizing measurement:", error);
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.detail || err.response?.data?.message || err.message || 'Unknown error optimizing measurement'
    };
  }
};
export const updateMeasurement = async (measurementId: string, data: MeasurementUpdate): Promise<ApiResponse<Measurement>> => {
  try {
    // Make sure we include measurement_type (not type)
    const updateData = {
      ...data,
      // Ensure we're using the correct field name
      measurement_type: data.measurement_type
    };

    // Remove any legacy 'type' field if it accidentally got included
    if ('type' in updateData) {
      delete (updateData as any).type;
    }

    // If points aren't included in the update data, fetch the current measurement first
    if (!updateData.points) {
      const currentMeasurement = await apiClient.get<Measurement>(`/api/measurements/${measurementId}`);

      // Merge the current data with our updates
      updateData.points = currentMeasurement.data.points;
      // Ensure other required fields are preserved
      if (!updateData.measurement_type) {
        updateData.measurement_type = currentMeasurement.data.measurement_type;
      }
    }
    const response = await apiClient.put<Measurement>(`/api/measurements/${measurementId}`, updateData);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    console.error("API Error updating measurement:", error);
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Unknown error updating measurement'
    };
  }
};
export const deleteMeasurement = async (imageId: string, measurementId: string): Promise<ApiResponse<MeasurementDeleteResponse>> => {
  // imageId parameter no longer needed but kept for backward compatibility
  try {
    const response = await apiClient.delete<MeasurementDeleteResponse>(`/api/measurements/${measurementId}`);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    console.error("API Error deleting measurement:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
};

// ---------------------
// Measurement Plot Caches with ETag support
// ---------------------

type CachedEntry<T> = { etag: string; data: T; timestamp: number };

const intensityProfileCache = new Map<string, CachedEntry<IntensityProfileResponse>>();
const contourProfileCache = new Map<string, CachedEntry<ContourProfileResponse>>();
// Deduplicate parallel requests per key
const intensityInFlight = new Map<string, Promise<IntensityProfileResponse>>();
const contourInFlight = new Map<string, Promise<ContourProfileResponse>>();

const PROFILE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const buildIntensityKey = (imageId: string, measurementId: string) => `intensity|${imageId}|${measurementId}`;
const buildContourKey = (imageId: string, measurementId: string) => `contour|${imageId}|${measurementId}`;

const cleanupProfileCaches = () => {
  const now = Date.now();
  Array.from(intensityProfileCache.entries()).forEach(([k, v]) => {
    if (now - v.timestamp > PROFILE_CACHE_TTL_MS) intensityProfileCache.delete(k);
  });
  Array.from(contourProfileCache.entries()).forEach(([k, v]) => {
    if (now - v.timestamp > PROFILE_CACHE_TTL_MS) contourProfileCache.delete(k);
  });
};

export const invalidateMeasurementPlotCaches = (measurementIds: string[]) => {
  if (!measurementIds?.length) return;
  const idSet = new Set(measurementIds);
  for (const key of Array.from(intensityProfileCache.keys())) {
    const parts = key.split('|');
    if (parts[0] === 'intensity' && idSet.has(parts[2])) intensityProfileCache.delete(key);
  }
  for (const key of Array.from(contourProfileCache.keys())) {
    const parts = key.split('|');
    if (parts[0] === 'contour' && idSet.has(parts[2])) contourProfileCache.delete(key);
  }
};

export const invalidateImagePlotCaches = (imageIds: string[]) => {
  if (!imageIds?.length) return;
  const idSet = new Set(imageIds);
  for (const key of Array.from(intensityProfileCache.keys())) {
    const parts = key.split('|');
    if (parts[0] === 'intensity' && idSet.has(parts[1])) intensityProfileCache.delete(key);
  }
  for (const key of Array.from(contourProfileCache.keys())) {
    const parts = key.split('|');
    if (parts[0] === 'contour' && idSet.has(parts[1])) contourProfileCache.delete(key);
  }
};

// Intensity profile with ETag conditional GET
export const fetchIntensityProfile = async (imageId: string, measurementId: string): Promise<ApiResponse<IntensityProfileResponse>> => {
  try {
    cleanupProfileCaches();
    const cacheKey = buildIntensityKey(imageId, measurementId);
    const cached = intensityProfileCache.get(cacheKey);
    // Serve from cache immediately if within TTL (skip network)
    if (cached && Date.now() - cached.timestamp <= PROFILE_CACHE_TTL_MS) {
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] HIT intensity ${cacheKey}`);
      return { success: true, data: cached.data };
    }

    // Deduplicate parallel calls
    const existing = intensityInFlight.get(cacheKey);
    if (existing) {
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] JOIN intensity ${cacheKey}`);
      const data = await existing;
      return { success: true, data };
    }

    const headers: Record<string, string> = {};
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    const promise = (async () => {
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] MISS intensity ${cacheKey} -> network`);
      const response = await apiClient.get<IntensityProfileResponse>(
        `/api/images/${imageId}/measurements/${measurementId}/intensity-profile`,
        { headers }
      );
      const etag = (response.headers as any)?.etag as string | undefined;
      if (etag) {
        intensityProfileCache.set(cacheKey, { etag, data: response.data, timestamp: Date.now() });
      }
      return response.data;
    })();
    intensityInFlight.set(cacheKey, promise);
    const data = await promise.finally(() => intensityInFlight.delete(cacheKey));
    return { success: true, data };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse> & { response?: AxiosResponse };
    const status = err.response?.status;
    if (status === 304) {
      const cacheKey = buildIntensityKey(imageId, measurementId);
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] REVALIDATED 304 intensity ${cacheKey}`);
      const cached = intensityProfileCache.get(cacheKey);
      if (cached) return { success: true, data: cached.data };
    }
    return { success: false, error: err.response?.data?.detail || err.response?.data?.message || err.message };
  }
};

// New function to fetch contour profile data
export const fetchContourProfile = async (
  imageId: string,
  measurementId: string
): Promise<ApiResponse<ContourProfileResponse>> => {
  try {
    cleanupProfileCaches();
    const cacheKey = buildContourKey(imageId, measurementId);
    const cached = contourProfileCache.get(cacheKey);
    // Serve from cache immediately if within TTL (skip network)
    if (cached && Date.now() - cached.timestamp <= PROFILE_CACHE_TTL_MS) {
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] HIT contour ${cacheKey}`);
      return { success: true, data: cached.data };
    }

    // Deduplicate parallel calls
    const existing = contourInFlight.get(cacheKey);
    if (existing) {
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] JOIN contour ${cacheKey}`);
      const data = await existing;
      return { success: true, data };
    }

    const headers: Record<string, string> = {};
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    // Note: path kept as-is to match existing routing; update if backend path differs
    const promise = (async () => {
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] MISS contour ${cacheKey} -> network`);
      const response = await apiClient.get<ContourProfileResponse>(
        `/api/measurements/images/${imageId}/measurements/${measurementId}/plot/contour`,
        { headers }
      );
      const etag = (response.headers as any)?.etag as string | undefined;
      if (etag) {
        contourProfileCache.set(cacheKey, { etag, data: response.data, timestamp: Date.now() });
      }
      return response.data;
    })();
    contourInFlight.set(cacheKey, promise);
    const data = await promise.finally(() => contourInFlight.delete(cacheKey));
    return { success: true, data };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse> & { response?: AxiosResponse };
    const status = err.response?.status;
    if (status === 304) {
      const cacheKey = buildContourKey(imageId, measurementId);
      if (process.env.NODE_ENV === 'development') console.debug(`[plots-cache] REVALIDATED 304 contour ${cacheKey}`);
      const cached = contourProfileCache.get(cacheKey);
      if (cached) return { success: true, data: cached.data };
    }
    return { success: false, error: err.response?.data?.detail || err.response?.data?.message || err.message };
  }
};

// Use backend types for batch/interval functions, renaming if needed
// --- Add Batch Measurement Update Function ---
export const apiBatchUpdateMeasurements = async (imageId: string, updates: MeasurementBatchUpdateRequest['updates']): Promise<ApiResponse<MeasurementBatchUpdateResponse>> => {
  try {
    const requestData: MeasurementBatchUpdateRequest = {
      updates
    };
    const response: AxiosResponse<MeasurementBatchUpdateResponse> = await apiClient.put(`/api/measurements/image/${imageId}/batch`, requestData);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error batch updating measurements:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to batch update measurements.'
    };
  }
};
// --- End Batch Measurement Update Function ---

// --- Batch Measurement Delete Function (Update Call) ---
export const apiBatchDeleteMeasurements = async (measurementIds: string[]): Promise<ApiResponse<MeasurementBatchDeleteResponse>> => {
  const requestData: MeasurementBatchDeleteRequest = {
    measurement_ids: measurementIds
  };
  try {
    const response = await apiClient.delete<MeasurementBatchDeleteResponse>('/api/measurements/batch', {
      data: requestData
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    console.error("API Error batch deleting measurements:", error);
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to delete measurements.'
    };
  }
};

// --- Batch Measurement Create Function --- 
export const createMeasurementsBatch = async (measurements: MeasurementCreate[]): Promise<ApiResponse<Measurement[]>> => {
  try {
    // The backend endpoint expects the list directly as the body,
    // not wrapped in an object like { "measurements": [...] }
    const response: AxiosResponse<Measurement[]> = await apiClient.post('/api/measurements/batch', measurements);
    // Return the standard ApiResponse format on success
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    // Handle errors and return the standard ApiResponse format
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error creating batch measurements:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to create measurements batch.'
    };
  }
};

// --- Add Interval Calculation API Function ---
export const apiCalculateIntervalDistances = async (imageId: string, calcInput: IntervalCalculationRequest): Promise<ApiResponse<Measurement[]>> => {
  try {
    const response = await apiClient.post<Measurement[]>(`/api/measurements/image/${imageId}/calculate_interval_distances`, calcInput);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    console.error("API Error calculating interval distances:", error);
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to calculate interval distances.'
    };
  }
};

// --- Add Interval Region Recalculation API Function ---
export const apiRecalculateIntervalRegion = async (measurementId: string): Promise<ApiResponse<Measurement>> => {
  try {
    const response = await apiClient.put<Measurement>(`/api/measurements/${measurementId}/recalculate_interval_region`);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    console.error("API Error recalculating interval region:", error);
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.detail || err.response?.data?.message || err.message || 'Failed to recalculate interval region.'
    };
  }
};

// Image specific functions
export const fetchImages = async (): Promise<ApiResponse<{
  images: ImageMetadata[];
}>> => {
  return apiGet<{
    images: ImageMetadata[];
  }>('/api/images');
};

// NEW: Fetch images for a specific folder/relative_path
export const fetchImagesByPath = async (relativePath: string): Promise<ApiResponse<{
  images: ImageMetadata[];
}>> => {
  // Encode the relative path to handle special characters like '/'
  const encodedPath = encodeURIComponent(relativePath);
  return apiGet<{
    images: ImageMetadata[];
  }>(`/api/images?relative_path=${encodedPath}`);
};

// --- Service function for Deleting Images (replaces Batch Deleting) --- 
interface DeleteImagesResponse {
  detail: string;
  deleted_count: number;
  failed_ids: string[];
}

// Helper to check if a string is a valid UUID
const isValidUUID = (str: string): boolean => {
  if (typeof str !== 'string') return false;
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  return uuidRegex.test(str);
};

// Renamed from apiBatchDeleteImages
export const apiDeleteImages = async (imageIds: string[]): Promise<ApiResponse<DeleteImagesResponse>> => {
  // Filter out any non-UUID strings from imageIds before sending to backend
  const validImageIds = imageIds.filter(id => {
    if (isValidUUID(id)) {
      return true;
    } else {
      console.warn(`[apiDeleteImages] Filtering out invalid ID during deletion attempt: '${id}'`);
      return false;
    }
  });

  // If the original list had items but the filtered list is empty,
  // it means all items were invalid. Avoid calling the API.
  if (imageIds.length > 0 && validImageIds.length === 0) {
    console.error("[apiDeleteImages] All provided image IDs were invalid. No deletion request sent.");
    return {
      success: false,
      error: "Deletion failed: No valid items to delete." // User-friendly error
    };
  }

  // If validImageIds is empty because imageIds was originally empty, this is fine.
  // The backend can handle an empty list of image_ids.
  
  try {
    // Use the generic apiPost helper
    const response = await apiPost<DeleteImagesResponse, { image_ids: string[]; }>(
      '/api/images/delete', // Corrected endpoint
      { image_ids: validImageIds } // Send only valid UUIDs
    );
    return response; // Return the whole ApiResponse
  } catch (error) {
    // apiPost already formats basic errors, but we might want specific logging
    const err = error as AxiosError<ErrorResponse>; // Make sure ErrorResponse is defined or use 'any'
    const detail = (err.response?.data as any)?.detail || err.message || 'Unknown delete images error';
    console.error("API Error deleting images:", detail, err.response?.data);
    return {
      success: false,
      error: detail
    };
  }
};

// --- NEW: Function to fetch image metadata ---
export const apiFetchImageMetadata = async (imageId: string): Promise<ApiResponse<ImageMetadataItem[]>> => {
  return apiGet<ImageMetadataItem[]>(`/api/images/${imageId}/metadata`);
};
// -----------------------------------------

// Type for scale request (Renamed from BatchScaleParams, uses image_ids)
export interface ImagesScaleParams {
  image_ids: string[];
  scale_pixels: number;
  scale_real_world_value: number;
  scale_unit: string;
}

// Function to set scale for one or more images (Previously apiBatchSetFolderScale)
export const apiSetImagesScale = async (params: ImagesScaleParams): Promise<ApiResponse<BatchProcessingResponse | ImageMetadata>> => {
  try {
    const response = await apiClient.post('/api/images/scale', params);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error setting folder scale:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to set folder scale.'
    };
  }
};

// Auth specific functions
// Define the expected response type for registration (adjust if needed based on backend)
interface UserRegistrationResponse {
  id: string; // or uuid.UUID type if you have it defined
  username: string;
  is_active: boolean;
  created_at: string; // ISO datetime string
}

// Define the input type for registration
interface UserRegistrationData {
  username: string;
  password: string;
}
export const registerUser = async (userData: UserRegistrationData): Promise<ApiResponse<UserRegistrationResponse>> => {
  try {
    // Note: No need to use apiPost helper if we want direct access to Axios response/error
    const response: AxiosResponse<UserRegistrationResponse> = await apiClient.post('/api/v1/users/', userData);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    // Extract backend validation error details if available
    const detail = (err.response?.data as any)?.detail || err.message;
    console.error("API Error registering user:", detail, err.response?.data);
    return {
      success: false,
      error: detail || 'An unknown registration error occurred.'
    };
  }
};

// --- Batch Upload Types (Response structure from backend) ---
// Response for a single file in the batch
interface BatchUploadFileResult {
  filename: string;
  relative_path: string | null;
  status_code: number;
  detail: string | null;
  // Data is the actual ImageMetadata if successful (status 201)
  data?: {
    id: string;
    filename: string; // Original filename
    relative_path: string | null;
    width: number;
    height: number;
    path: string; // URL path like /uploads/uuid.ext
    url: string;
    file_size: number;
    mime_type: string;
    created_at: string;
    scale_pixels?: number | null;
    scale_real_world_value?: number | null;
    scale_unit?: string | null;
  } | null;
}

// Overall response structure for the batch upload endpoint
interface BatchUploadResponse {
  results: BatchUploadFileResult[];
}
export const apiUpload = async (url: string, filesWithPaths: FileWithPath[]): Promise<ApiResponse<BatchUploadResponse>> => {
  try {
    // Create FormData object
    const formData = new FormData();

    // Create a mapping of unique file identifiers to their paths
    // CRITICAL FIX: Use index + filename to avoid collisions when multiple files have same name
    const filePathsMap: Record<string, string> = {};

    // Add all files while building the path map with unique keys
    filesWithPaths.forEach((fileWithPath, index) => {
      // Create unique identifier: index + original filename
      const uniqueFileKey = `${index}_${fileWithPath.file.name}`;
      
      // Append file with the unique key as the name
      formData.append('files', fileWithPath.file, uniqueFileKey);
      
      // Map the unique key to the relative path
      filePathsMap[uniqueFileKey] = fileWithPath.relativePath || '';
      
      console.log(`[API DEBUG] File ${index}: "${fileWithPath.file.name}" -> key: "${uniqueFileKey}" -> path: "${fileWithPath.relativePath}"`);
    });

    // Serialize the path mapping as JSON and add to form data
    formData.append('file_paths', JSON.stringify(filePathsMap));
    console.log(`[API DEBUG] File paths mapping:`, filePathsMap);

    // Add scale detection option
    formData.append('detect_scale', 'true'); // Set to 'false' to disable scale detection

    // Make the post request
    const response = await apiClient.post(url, formData, {
      headers: {
        // Let Axios set the appropriate content type for FormData
      }
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    let errorDetail = (err.response?.data as any)?.detail || err.message;
    console.error("API Error during batch upload:", errorDetail, err.response?.data);
    return {
      success: false,
      error: errorDetail || 'An unknown error occurred during batch upload'
    };
  }
};

// --- Function for exporting image with annotations ---
export const apiExportImage = async (imageId: string): Promise<ApiResponse<Blob>> => {
  try {
    const response: AxiosResponse<Blob> = await apiClient.get(`/api/images/${imageId}/export`, {
      responseType: 'blob' // Important: Request response as a Blob
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    // Try to read error details if the response was JSON (e.g., 404)
    let errorDetail = err.message;
    if (err.response?.data instanceof Blob && err.response.data.type === "application/json") {
      try {
        const errorJson = JSON.parse(await err.response.data.text());
        errorDetail = errorJson.detail || errorDetail;
      } catch (parseError) {
        console.error("Failed to parse error blob as JSON", parseError);
      }
    }
    console.error("API Error exporting image:", errorDetail, err.response);
    return {
      success: false,
      error: errorDetail
    };
  }
};

// Function to rename an image
export const apiRenameImage = async (imageId: string, newFilename: string): Promise<ApiResponse<ImageMetadata>> => {
  try {
    const response: AxiosResponse<ImageMetadata> = await apiClient.patch(`/api/images/${imageId}/rename`, {
      filename: newFilename
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error renaming image:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to rename image.'
    };
  }
};

// Parameters for 'batch' image contrast/brightness adjustment (includes image_ids)
// Renamed from BatchAdjustmentParams (assuming it existed)
export interface ImagesAdjustmentParams {
  image_ids: string[];
  autoAdjust: boolean;
  brightness?: number;
  contrast?: number;
}

// Response from batch-like operations
export interface BatchProcessingResponse {
  detail: string;
  processed_count: number;
  failed_ids: string[];
  processed_images: ImageMetadata[]; // Assuming this is part of the response for adjust/scale too
}

// Renamed from apiBatchAdjustImages
export const apiAdjustImages = async (params: ImagesAdjustmentParams): Promise<ApiResponse<BatchProcessingResponse | ImageMetadata>> => {
  try {
    const response = await apiClient.post('/api/images/adjust', params); // Path is correct
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error in images adjustment:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to process images.'
    };
  }
};

// Parameters for image thresholding
export interface ThresholdParams {
  threshold_value: number;
  max_value: number;
  threshold_type: 'binary' | 'binary_inv' | 'otsu';
}

// Interface for batch threshold request
export interface BatchThresholdParams extends ThresholdParams {
  image_ids: string[];
}

// Response from batch threshold operation
export interface BatchThresholdResponse {
  detail: string;
  processed_count: number;
  failed_ids: string[];
  processed_images: ImageMetadata[];
}

// Unified threshold API function (Renamed from apiBatchThresholdImages)
export const apiThresholdImages = async (params: BatchThresholdParams): Promise<ApiResponse<BatchThresholdResponse | ImageMetadata>> => {
  try {
    // Corrected API path
    const response = await apiClient.post('/api/images/threshold', params);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error in image thresholding:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to apply threshold.'
    };
  }
};

// Interface for batch restore request
export interface BatchRestoreParams {
  image_ids: string[];
}

// Response from batch restore operation
export interface BatchRestoreResponse {
  detail: string;
  processed_count: number;
  failed_ids: string[];
  processed_images: ImageMetadata[];
}

// Restore multiple images to their original state
export const apiBatchRestoreImages = async (params: BatchRestoreParams): Promise<ApiResponse<BatchRestoreResponse | ImageMetadata>> => {
  try {
    const response = await apiClient.post('/api/images/batch/restore', params);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error in batch image restoration:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to restore images.'
    };
  }
};

// Restore a single image to its original state
export const apiRestoreImage = async (imageId: string): Promise<ApiResponse<ImageMetadata>> => {
  const batchParams: BatchRestoreParams = {
    image_ids: [imageId]
  };
  try {
    // We use the batch endpoint, but it will return just the image if only one was processed
    const response = await apiBatchRestoreImages(batchParams);
    if (!response.success) {
      return response as ApiResponse<ImageMetadata>;
    }

    // If the response is an array with processed_images, extract the first item
    if (response.data && 'processed_images' in response.data && response.data.processed_images.length > 0) {
      return {
        success: true,
        data: response.data.processed_images[0]
      };
    }

    // If direct image metadata is returned (single image case from API)
    return response as ApiResponse<ImageMetadata>;
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error in image restoration:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to restore image.'
    };
  }
};

// Response from preview API
export interface PreviewResponse {
  preview_image: string; // Base64 encoded image
}

// Cache for preview images
const previewCache = new Map<string, {
  timestamp: number;
  image: string;
}>();

// Cache expiration time in milliseconds (5 minutes)
const CACHE_EXPIRATION_MS = 5 * 60 * 1000;

// Generate cache key from parameters
const generatePreviewCacheKey = (imageId: string, processorType: string, params: Record<string, any>): string => {
  return `${imageId}-${processorType}-${JSON.stringify(params)}`;
};

// Clean expired cache entries
const cleanExpiredCache = () => {
  const now = Date.now();
  // Convert Map.entries() to array before iterating to avoid TypeScript error
  Array.from(previewCache.entries()).forEach(([key, entry]) => {
    if (now - entry.timestamp > CACHE_EXPIRATION_MS) {
      previewCache.delete(key);
    }
  });
};

// Interface for threshold preview
export interface ThresholdPreviewParams {
  threshold_value: number;
  max_value: number;
  threshold_type: number;
  preview_width?: number;
  preview_height?: number;
}

// Get threshold preview
export const apiGetThresholdPreview = async (imageId: string, params: ThresholdPreviewParams): Promise<ApiResponse<PreviewResponse>> => {
  try {
    // Clean expired cache
    cleanExpiredCache();

    // Generate cache key
    const cacheKey = generatePreviewCacheKey(imageId, 'threshold', params);

    // Check cache first
    const cachedEntry = previewCache.get(cacheKey);
    if (cachedEntry) {
      return {
        success: true,
        data: {
          preview_image: cachedEntry.image
        }
      };
    }

    // Build query parameters
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      queryParams.append(key, value.toString());
    });

    // Make API request
    const response = await apiClient.post<PreviewResponse>(`/api/processing/preview/threshold/${imageId}?${queryParams.toString()}`);

    // Store in cache
    previewCache.set(cacheKey, {
      timestamp: Date.now(),
      image: response.data.preview_image
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error getting threshold preview:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to get image preview.'
    };
  }
};

// Interface for filter preview
export interface FilterPreviewParams {
  filter_type: string;
  kernel_size: number;
  preview_width?: number;
  preview_height?: number;
}

// Get filter preview
export const apiGetFilterPreview = async (imageId: string, params: FilterPreviewParams): Promise<ApiResponse<PreviewResponse>> => {
  try {
    // Clean expired cache
    cleanExpiredCache();

    // Generate cache key
    const cacheKey = generatePreviewCacheKey(imageId, 'filter', params);

    // Check cache first
    const cachedEntry = previewCache.get(cacheKey);
    if (cachedEntry) {
      return {
        success: true,
        data: {
          preview_image: cachedEntry.image
        }
      };
    }

    // Build query parameters
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      queryParams.append(key, value.toString());
    });

    // Make API request
    const response = await apiClient.post<PreviewResponse>(`/api/processing/preview/filter/${imageId}?${queryParams.toString()}`);

    // Store in cache
    previewCache.set(cacheKey, {
      timestamp: Date.now(),
      image: response.data.preview_image
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error getting filter preview:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to get image preview.'
    };
  }
};

// Interface for edge detection preview
export interface EdgePreviewParams {
  method: string;
  threshold1: number;
  threshold2: number;
  preview_width?: number;
  preview_height?: number;
}

// Get edge detection preview
export const apiGetEdgePreview = async (imageId: string, params: EdgePreviewParams): Promise<ApiResponse<PreviewResponse>> => {
  try {
    // Clean expired cache
    cleanExpiredCache();

    // Generate cache key
    const cacheKey = generatePreviewCacheKey(imageId, 'edges', params);

    // Check cache first
    const cachedEntry = previewCache.get(cacheKey);
    if (cachedEntry) {
      return {
        success: true,
        data: {
          preview_image: cachedEntry.image
        }
      };
    }

    // Build query parameters
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      queryParams.append(key, value.toString());
    });

    // Make API request
    const response = await apiClient.post<PreviewResponse>(`/api/processing/preview/edges/${imageId}?${queryParams.toString()}`);

    // Store in cache
    previewCache.set(cacheKey, {
      timestamp: Date.now(),
      image: response.data.preview_image
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error getting edge preview:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to get image preview.'
    };
  }
};

// Interface for contrast/brightness preview
export interface ContrastBrightnessPreviewParams {
  autoAdjust: boolean;
  brightness?: number;
  contrast?: number;
  preview_width?: number;
  preview_height?: number;
}

// Get contrast/brightness preview
export const apiGetContrastBrightnessPreview = async (imageId: string, params: ContrastBrightnessPreviewParams): Promise<ApiResponse<PreviewResponse>> => {
  try {
    // Clean expired cache
    cleanExpiredCache();

    // Generate cache key
    const cacheKey = generatePreviewCacheKey(imageId, 'adjust', params);

    // Check cache first
    const cachedEntry = previewCache.get(cacheKey);
    if (cachedEntry) {
      return {
        success: true,
        data: {
          preview_image: cachedEntry.image
        }
      };
    }

    // Build query parameters
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) {
        queryParams.append(key, value.toString());
      }
    });

    // Make API request
    const response = await apiClient.post<PreviewResponse>(`/api/processing/preview/adjust/${imageId}?${queryParams.toString()}`);

    // Store in cache
    previewCache.set(cacheKey, {
      timestamp: Date.now(),
      image: response.data.preview_image
    });
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error getting contrast/brightness preview:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to get image preview.'
    };
  }
};

// Type for the response when creating a task
export interface TaskCreatedResponse {
  task_id: string;
  status: string; // e.g., "PENDING"
}

// Type for the request body when creating a task
export interface TaskCreateRequest {
  task_type: string; // e.g., 'threshold', 'adjust'
  image_ids: string[]; // Backend expects list of UUIDs (strings)
  params?: Record<string, any> | null; // Parameters for the specific task
}

// Type for the response when getting task status
// This should match the Task interface structure + task_id
export interface TaskStatusResponse extends Omit<Task, 'createdAt' | 'updatedAt'> {
  task_id: string;
  // Ensure status matches the Task interface definition
  status: 'PENDING' | 'STARTED' | 'PROGRESS' | 'SUCCESS' | 'FAILURE' | 'REVOKED';
}

// --- Task API Functions ---

/**
 * Starts a new background task.
 * @param taskData - The data required to start the task.
 * @returns The response containing the task ID.
 */
export const apiStartTask = async (taskData: TaskCreateRequest): Promise<ApiResponse<TaskCreatedResponse>> => {
  // Use the generic apiPost helper, ensuring correct types
  return apiPost<TaskCreatedResponse, TaskCreateRequest>('/api/tasks', taskData);
};

/**
 * Fetches the status of a specific background task.
 * @param taskId - The ID of the task to check.
 * @returns The response containing the task status details.
 */
export const apiGetTaskStatus = async (taskId: string): Promise<ApiResponse<TaskStatusResponse>> => {
  // Use the generic apiGet helper, ensuring correct types
  return apiGet<TaskStatusResponse>(`/api/tasks/${taskId}`);
};

// New function to cancel a task
export const apiCancelTask = async (taskId: string): Promise<ApiResponse<void>> => {
  try {
    const response = await apiClient.post(`/api/tasks/${taskId}/cancel`);
    return {
      success: true
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error canceling task:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.message || err.message || 'Failed to cancel task.'
    };
  }
};

// --- End Task API Functions ---

// --- Add new API function for Folder Measurements ---
export const apiFetchFolderMeasurements = async (imageIds: string[]): Promise<ApiResponse<FolderMeasurementData>> => {
  const requestBody: FolderMeasurementsRequest = {
    image_ids: imageIds
  };
  const res = await apiClient.post('/api/measurements/folder', requestBody);
  return {
    success: true,
    data: res.data
  };
};
// --- End new API function ---

// ======================
// Type Definitions
// ======================

// Add MSOP Types (matching backend/app/schemas/msop.py)
export interface MSOPStepBase {
  sequence_order: number;
  measurement_tool_type: string;
  custom_label?: string | null;
  // example_visual_aid_path?: string | null; // V2
  instructions?: string | null;
}
export interface MSOPStepCreate extends MSOPStepBase {}
export interface MSOPStep extends MSOPStepBase {
  id: string;
  msop_id: string;
  example_visual_aid_path?: string | null;
}
export interface MSOPBase {
  name: string;
  target_image_description?: string | null;
}
export interface MSOPCreate extends MSOPBase {
  steps: MSOPStepCreate[];
}
export interface MSOP extends MSOPBase {
  id: string;
  owner_id: string;
  created_at: string; // Assuming string representation from JSON
  updated_at?: string | null;
  steps: MSOPStep[];
}

// Add MSOPListItem type definition (matching backend/app/schemas/msop.py)
export interface MSOPListItem extends MSOPBase {
  id: string;
  owner_id: string;
  created_at: string; // ISO string
  updated_at: string; // ISO string
  step_count: number;
  owner_username: string; // Add owner username
}

// ======================
// API Functions
// ======================

// Add MSOP API Functions
export const createMSOP = async (msopData: MSOPCreate): Promise<MSOP> => {
  try {
    // Correct the path to include the API version prefix
    const response = await apiClient.post<MSOP>('/api/v1/msops/', msopData);
    return response.data;
  } catch (error) {
    console.error("Error creating mSOP:", error);
    // Rethrow or handle error appropriately
    throw error;
  }
};

// TODO: Add functions for getMSOPs, getMSOPById, updateMSOP, deleteMSOP, etc. later

// Function to get a list of MSOPs (summary view)
export const listMSOPs = async (skip: number = 0, limit: number = 100): Promise<ApiResponse<MSOPListItem[]>> => {
  return apiGet<MSOPListItem[]>(`/api/v1/msops/list?skip=${skip}&limit=${limit}`);
};

// Function to get the full details of a single MSOP
export const getMSOPDetails = async (msopId: string): Promise<ApiResponse<MSOP>> => {
  return apiGet<MSOP>(`/api/v1/msops/${msopId}`);
};

// Function to update MSOP details (name, description)
export interface MSOPUpdateData {
  name?: string;
  target_image_description?: string | null;
}
export const updateMSOPDetails = async (msopId: string, updateData: MSOPUpdateData): Promise<ApiResponse<MSOP>> => {
  try {
    const response = await apiClient.put<MSOP>(`/api/v1/msops/${msopId}`, updateData);
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: err.response?.data?.detail || err.message || 'Failed to update mSOP.'
    };
  }
};

// Function to delete an MSOP
export const deleteMSOP = async (msopId: string): Promise<ApiResponse<MSOP>> => {
  return apiDelete<MSOP>(`/api/v1/msops/${msopId}`);
};

// --- MSOP Step API Functions (Placeholders) ---

export const createMSOPStep = async (msopId: string, stepData: MSOPStepCreate): Promise<ApiResponse<MSOPStep>> => {
  console.log(`[API MOCK] Creating step for mSOP ${msopId}:`, stepData);
  // return apiPost<MSOPStep, MSOPStepCreate>(`/api/v1/msops/${msopId}/steps`, stepData);
  
  // Mock response:
  const mockStep: MSOPStep = {
    ...stepData,
    id: `new-step-${Date.now()}`,
    msop_id: msopId,
    example_visual_aid_path: null,
  };
  return Promise.resolve({ success: true, data: mockStep });
};

export const updateMSOPStep = async (stepId: string, stepData: Partial<MSOPStepCreate>): Promise<ApiResponse<MSOPStep>> => {
  console.log(`[API MOCK] Updating step ${stepId}:`, stepData);
  // return apiClient.put<MSOPStep>(`/api/v1/msops/steps/${stepId}`, stepData);

  // Mock response:
  const mockUpdatedStep: MSOPStep = {
    id: stepId,
    msop_id: 'mock-msop-id',
    sequence_order: stepData.sequence_order || 1,
    measurement_tool_type: stepData.measurement_tool_type || 'distance',
    custom_label: stepData.custom_label,
    instructions: stepData.instructions,
    example_visual_aid_path: null,
  };
  return Promise.resolve({ success: true, data: mockUpdatedStep });
};

export const deleteMSOPStep = async (stepId: string): Promise<ApiResponse<any>> => {
  console.log(`[API MOCK] Deleting step ${stepId}`);
  // return apiDelete(`/api/v1/msops/steps/${stepId}`);

  // Mock response:
  return Promise.resolve({ success: true, data: { detail: "Step deleted successfully." } });
};


// --- User Management (Admin) Functions ---

export const listUsers = async (): Promise<ApiResponse<User[]>> => {
  return apiGet<User[]>('/api/v1/users');
};
export const updateUserRole = async (userId: string, role: UserRole): Promise<ApiResponse<User>> => {
  return apiClient.put<User>(`/api/v1/users/${userId}/role`, {
    role
  }).then(res => ({
    success: true,
    data: res.data
  })).catch(err => {
    const error = err as AxiosError<ErrorResponse>;
    return {
      success: false,
      error: error.response?.data?.detail || error.response?.data?.message || error.message || 'Failed to update user role.'
    };
  });
};
export const deleteUser = async (userId: string): Promise<ApiResponse<User>> => {
  return apiDelete<User>(`/api/v1/users/${userId}`);
};

// --- End User Management Functions ---

// New function to convert a polygon to an edge-snapped polygon
export const convertToEdgePolygon = async (measurementId: string): Promise<ApiResponse<Measurement>> => {
  try {
    const response = await apiClient.post<Measurement>(`/api/measurements/${measurementId}/convert-to-edge-polygon`);
    return {
      success: true,
      data: response.data,
    };
  } catch (error) {
    const err = error as AxiosError<ErrorResponse>;
    console.error("API Error converting to edge polygon:", err.response?.data || err.message);
    return {
      success: false,
      error: err.response?.data?.detail || err.response?.data?.message || err.message || 'Unknown error converting to edge polygon',
    };
  }
};

// Function to fetch all users (for sharing dropdown)
export const getAllUsers = async (): Promise<User[]> => {
  try {
    const response = await apiClient.get<User[]>('/api/v1/users/');
    return response.data;
  } catch (error) {
    console.error("Error fetching users:", error);
    throw error;
  }
};

// Function to share a folder
export const shareFolder = async (folderPath: string, granteeUserId: string): Promise<ShareResponse> => {
  try {
    const payload: ShareFolderRequest = {
      folder_path: folderPath,
      grantee_user_id: granteeUserId
    };
    const response = await apiClient.post<ShareResponse>('/api/v1/sharing/folders', payload);
    return response.data;
  } catch (error) {
    console.error("Error sharing folder:", error);
    throw error;
  }
};

// --- Image Rotation --- 
// Renamed from apiRotateImage, now accepts multiple IDs
export const apiRotateImages = async (image_ids: string[], angle: number): Promise<ApiResponse<TaskCreatedResponse>> => {
  const taskData: TaskCreateRequest = {
    task_type: 'rotate',
    image_ids: image_ids, // Use the provided list
    params: { angle }
  };
  return apiStartTask(taskData);
};


export const apiResnapMeasurement = async (
    measurementId: string,
    controlPoints: Point[],
    pointsToResnap?: number[],
    graphParams?: GraphParams,
    toolParameters?: Record<string, any>
): Promise<ApiResponse<Measurement>> => {
    try {
        const requestBody: { control_points: Point[], points_to_resnap?: number[], graph_params?: GraphParams, tool_parameters?: Record<string, any> } = {
            control_points: controlPoints,
        };
        if (pointsToResnap) {
            requestBody.points_to_resnap = pointsToResnap;
        }
        if (graphParams) {
            requestBody.graph_params = graphParams;
        }
        if (toolParameters) {
            requestBody.tool_parameters = toolParameters;
        }
        const response = await apiClient.put<Measurement>(
            `/api/measurements/${measurementId}/resnap`,
            requestBody
        );
        return {
            success: true,
            data: response.data
        };
    } catch (error) {
        const err = error as AxiosError<ErrorResponse>;
        return {
            success: false,
            error: err.response?.data?.detail || err.response?.data?.message || err.message || 'Unknown error resnapping measurement'
        };
    }
};


// --- SAM Polygon Generation ---
export const apiSamGeneratePolygon = async (promptData: SamPromptApiData): Promise<ApiResponse<Measurement>> => {
  // The backend router for processing is mounted at /api, and the specific route is /sam/polygon
  return apiPost<Measurement, SamPromptApiData>('/api/sam/polygon', promptData);
};
// --- End SAM Polygon Generation ---

// Add new API function to fetch image by ID
export const apiGetImageById = async (imageId: string): Promise<ApiResponse<ImageMetadata>> => {
  return apiGet<ImageMetadata>(`/api/images/${imageId}`);
};

// --- Template API Functions ---
export const apiCreateTemplate = async (templateData: TemplateCreatePayload): Promise<ApiResponse<Template>> => {
  return apiPost<Template, TemplateCreatePayload>('/api/templates/', templateData);
};

export const apiGetUserTemplates = async (): Promise<ApiResponse<Template[]>> => {
  return apiGet<Template[]>('/api/templates/');
};

export const apiDeleteTemplate = async (templateId: string): Promise<ApiResponse<Template>> => {
  return apiDelete<Template>(`/api/templates/${templateId}`);
};
// --- End Template API Functions ---

// --- Feature Recognition Task API Function ---
export const apiStartTemplateMatchTask = async (
  payload: RecognizeWithTemplateTaskRequest
): Promise<ApiResponse<TaskCreatedResponse>> => {
  return apiPost<TaskCreatedResponse, RecognizeWithTemplateTaskRequest>(
    '/api/tasks/recognize_features/template_match',
    payload
  );
};
// --- End Feature Recognition Task API Function ---

// ---- Notifications ----
export interface NotificationsListResponse {
  notifications: Notification[];
}

export const apiFetchNotifications = async (skip: number = 0, limit: number = 50) => {
  return apiGet<Notification[]>(`/api/v1/notifications/?skip=${skip}&limit=${limit}`);
};

export const apiMarkNotificationRead = async (notificationId: string) => {
  return apiPost<Notification, {}>(`/api/v1/notifications/${notificationId}/read`, {});
};

export const apiMarkAllNotificationsRead = async () => {
  return apiPost<number, {}>(`/api/v1/notifications/read-all`, {});
};

// --- Label Class API Functions ---
export const apiGetLabelClasses = async (): Promise<ApiResponse<LabelClass[]>> => {
    return apiGet<LabelClass[]>('/api/v1/label-classes/');
};

export const apiCreateLabelClass = async (labelClassData: LabelClassCreate): Promise<ApiResponse<LabelClass>> => {
    return apiPost<LabelClass, LabelClassCreate>('/api/v1/label-classes/', labelClassData);
};

export const apiUpdateLabelClass = async (id: string, labelClassData: LabelClassUpdate): Promise<ApiResponse<LabelClass>> => {
    try {
        const response = await apiClient.put<LabelClass>(`/api/v1/label-classes/${id}`, labelClassData);
        return { success: true, data: response.data };
    } catch (error) {
        const err = error as AxiosError<ErrorResponse>;
        return { success: false, error: err.response?.data?.detail || err.message || 'Failed to update label class.' };
    }
};

export const apiDeleteLabelClass = async (id: string): Promise<ApiResponse<any>> => {
    return apiDelete<any>(`/api/v1/label-classes/${id}`);
};
// --- End Label Class API Functions ---

export default apiClient;