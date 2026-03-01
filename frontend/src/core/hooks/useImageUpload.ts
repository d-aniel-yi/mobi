import React, { useState, useCallback, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { setLoading, setError } from '@core/store/slices/appSlice';
import { addImages, fetchAllImages } from '@core/store/slices/imageListSlice';
import { apiUpload } from '@services/api';
import { ImageMetadata } from '@app-types/image';

// Interface for file data including relative path
export interface FileWithPath {
  file: File;
  relativePath: string;
}

interface UseImageUploadProps {
  // Add any custom props here if needed
}

interface UseImageUploadReturn {
  isUploading: boolean;
  uploadProgress: string | null;
  uploadProgressPercent: number; // Progress percentage (0-100)
  partialError: string | null;
  queuedFiles: number; // Number of files queued for upload
  processedFiles: number; // Number of files already processed
  getRootProps: () => Record<string, any>; // For dropzone element
  getInputProps: () => Record<string, any>; // For input element (files only)
  getFolderInputProps: () => Record<string, any>; // For input element (folders only)
  openFileDialog: () => void; // Open dialog for individual files
  openFolderDialog: () => void; // Open dialog for folders
}

// Maximum batch size for uploading files
const MAX_BATCH_SIZE = 10;

/**
 * Normalize path to use forward slashes and remove leading/trailing slashes
 * This ensures consistent path format across different operating systems
 */
const normalizePath = (path: string): string => {
  if (!path || typeof path !== 'string') {
    return '';
  }
  
  // Convert backslashes to forward slashes
  let normalized = path.replace(/\\/g, '/');
  
  // Remove leading slash
  normalized = normalized.replace(/^\/+/, '');
  
  // Remove trailing slash
  normalized = normalized.replace(/\/+$/, '');
  
  // Clean up multiple consecutive slashes
  normalized = normalized.replace(/\/+/g, '/');
  
  return normalized;
};

/**
 * Unified path construction function used by both drag & drop and file dialog uploads
 * Ensures consistent relative path handling across all upload methods
 */
const constructRelativePath = (
  file: File,
  directoryPath?: string,
  webkitRelativePath?: string,
  selectedFolder?: string | null
): string => {
  // Priority order:
  // 1. directoryPath (from drag & drop directory traversal)
  // 2. webkitRelativePath (from file dialog folder selection)
  // 3. selectedFolder (from UI state for individual file uploads)
  
  let relativePath = '';
  let source = '';
  
  if (directoryPath !== undefined) {
    // Drag & drop directory traversal case
    // directoryPath is already processed (leading slash removed)
    relativePath = directoryPath;
    source = 'directoryPath';
  } else if (webkitRelativePath) {
    // File dialog folder selection case
    // webkitRelativePath includes the filename, so we need to extract just the directory
    const lastSlashIndex = webkitRelativePath.lastIndexOf('/');
    if (lastSlashIndex !== -1) {
      relativePath = webkitRelativePath.substring(0, lastSlashIndex);
    } else {
      relativePath = ''; // File is in root of selected folder
    }
    source = 'webkitRelativePath';
  } else if (selectedFolder) {
    // UI state folder selection case
    relativePath = selectedFolder;
    source = 'selectedFolder';
  } else {
    // Default case - root level
    relativePath = '';
    source = 'default';
  }
  
  // CRITICAL: Normalize the path to ensure consistent slash usage
  const normalizedPath = normalizePath(relativePath);
  
  console.log(`[PATH DEBUG] File: ${file.name}`);
  console.log(`[PATH DEBUG]   Source: ${source}`);
  console.log(`[PATH DEBUG]   Raw path: "${relativePath}"`);
  console.log(`[PATH DEBUG]   Normalized path: "${normalizedPath}"`);
  
  return normalizedPath;
};

export const useImageUpload = (props?: UseImageUploadProps): UseImageUploadReturn => {
  const dispatch = useAppDispatch();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null); // Add ref for folder input
  // Access selectedFolder from the Redux store
  const { selectedFolder } = useAppSelector(state => state.imageList);

  // State moved from components
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadProgressPercent, setUploadProgressPercent] = useState<number>(0);
  const [partialError, setPartialError] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [queuedFiles, setQueuedFiles] = useState<number>(0);
  const [processedFiles, setProcessedFiles] = useState<number>(0);

  // Upload function now uses batching for better performance
  const uploadFiles = useCallback(async (filesToUpload: FileWithPath[]) => {
    const totalFiles = filesToUpload.length;
    if (totalFiles === 0) return;
    
    // Debug logging: Show all files and their paths before upload
    console.log(`[uploadFiles] Starting upload of ${totalFiles} files:`);
    filesToUpload.forEach((fileWithPath, index) => {
      console.log(`  ${index + 1}. ${fileWithPath.file.name} -> "${fileWithPath.relativePath}"`);
    });
    
    setIsUploading(true);
    setUploadProgress(`Preparing to upload ${totalFiles} files...`);
    setUploadProgressPercent(0);
    setPartialError(null);
    setQueuedFiles(totalFiles);
    setProcessedFiles(0);

    // Don't set global loading for uploads anymore - keep UI responsive
    dispatch(setError(null));
    try {
      const successfulUploads: ImageMetadata[] = [];
      const errors: string[] = [];
      let processed = 0;

      // Process files in smaller batches to avoid overwhelming the API
      for (let i = 0; i < totalFiles; i += MAX_BATCH_SIZE) {
        const batchFiles = filesToUpload.slice(i, i + MAX_BATCH_SIZE);
        const batchSize = batchFiles.length;
        setUploadProgress(`Uploading batch ${Math.floor(i / MAX_BATCH_SIZE) + 1}/${Math.ceil(totalFiles / MAX_BATCH_SIZE)} (${processed}/${totalFiles} files)`);

        // Use batch upload for current slice of files
        const result = await apiUpload('/api/images/upload', batchFiles);
        if (result.success && result.data) {
          const batchResults = result.data.results;
          batchResults.forEach(fileResult => {
            processed++;
            setProcessedFiles(processed);

            // Calculate and update progress
            const progressPercent = Math.round(processed / totalFiles * 100);
            setUploadProgressPercent(progressPercent);
            setUploadProgress(`Uploading files: ${processed}/${totalFiles} (${progressPercent}%)`);
            if (fileResult.status_code === 201 && fileResult.data) {
              // Explicitly type fileResult.data to include thumbnail_path
              const resultData = fileResult.data as (ImageMetadata & {
                thumbnail_path?: string | null;
              });
              const {
                id,
                filename: originalFilename,
                relative_path,
                width,
                height,
                path: urlPath,
                file_size,
                mime_type,
                created_at,
                scale_pixels,
                scale_real_world_value,
                scale_unit,
                thumbnail_path // Now correctly recognized
              } = resultData;
              successfulUploads.push({
                id,
                filename: originalFilename,
                // This should be the generated unique name
                original_filename: originalFilename,
                // Keep original name for display
                relative_path: relative_path ?? undefined,
                // Handle null from backend
                path: urlPath,
                thumbnail_path: thumbnail_path,
                // Add thumbnail path
                file_size: file_size,
                width,
                height,
                mime_type,
                created_at,
                scale_pixels,
                scale_real_world_value,
                scale_unit
              });
            } else {
              // Handle single file upload error within batch
              errors.push(`${fileResult.filename} (${fileResult.relative_path || 'root'}): ${fileResult.detail || 'Upload failed'}`);
            }
          });
        } else {
          // Handle batch upload failure
          for (let j = 0; j < batchSize; j++) {
            processed++;
            setProcessedFiles(processed);
            errors.push(`Batch upload failed: ${result.error || 'Unknown error'}`);
          }
        }

        // Periodic UI update - add files to redux as we go rather than waiting for all
        if (successfulUploads.length > 0) {
          dispatch(addImages([...successfulUploads]));
          successfulUploads.length = 0; // Clear the array for next batch
        }
      }

      // Final fetch to ensure all images are properly loaded in the UI
      dispatch(fetchAllImages());

      // Set partial error if some files failed
      if (errors.length > 0) {
        setPartialError(`${errors.length} of ${totalFiles} files failed to upload. Check console for details.`);
        console.error('Upload errors:', errors);
      }

      // Final progress update
      setUploadProgress(`Completed: ${totalFiles - errors.length}/${totalFiles} files uploaded successfully`);
      setTimeout(() => {
        setIsUploading(false);
        setUploadProgress(null);
        setUploadProgressPercent(0);
      }, 3000); // Keep success message visible for 3 seconds
    } catch (error) {
      console.error('[Hook] Error during batch upload:', error);
      setPartialError('Error during upload: ' + (error instanceof Error ? error.message : String(error)));
      setIsUploading(false);
      setUploadProgress(null);
      setUploadProgressPercent(0);
    }
  }, [dispatch]);

  // Directory Traversal (Updated to use unified path construction)
  const traverseDirectory = useCallback(async (entry: FileSystemDirectoryEntry): Promise<FileWithPath[]> => {
    const reader = entry.createReader();
    let allEntries: FileSystemEntry[] = [];

    // readEntries() might need to be called multiple times
    const readBatch = (): Promise<FileSystemEntry[]> => {
      return new Promise((resolve, reject) => {
        reader.readEntries(entries => {
          if (entries.length > 0) {
            allEntries = allEntries.concat(entries);
            // Recursively call readBatch until no more entries are returned
            readBatch().then(resolve).catch(reject);
          } else {
            resolve(allEntries); // No more entries
          }
        }, reject);
      });
    };
    try {
      await readBatch(); // Wait for all entries in this directory to be read

      const filesWithPath: FileWithPath[] = [];
      const subDirPromises: Promise<FileWithPath[]>[] = [];
      
      // Process the directory path once for this directory level
      const directoryPath = entry.fullPath.startsWith('/') ? entry.fullPath.substring(1) : entry.fullPath;
      
      for (const currentEntry of allEntries) {
        if (currentEntry.isFile) {
          // Get File object for file entries
          await new Promise<void>((resolve, reject) => {
            (currentEntry as FileSystemFileEntry).file(file => {
              if (file.type.match('image.*')) {
                // Use unified path construction
                const relativePath = constructRelativePath(file, directoryPath);
                filesWithPath.push({
                  file,
                  relativePath
                });
              }
              resolve();
            }, reject);
          });
        } else if (currentEntry.isDirectory) {
          // Recursively call traverseDirectory for subdirectories
          subDirPromises.push(traverseDirectory(currentEntry as FileSystemDirectoryEntry));
        }
      }

      // Wait for all subdirectories to be traversed
      const subDirFiles = await Promise.all(subDirPromises);
      // Combine files found in this directory with files from subdirectories
      return filesWithPath.concat(subDirFiles.flat());
    } catch (error) {
      console.error(`[Hook] Error traversing directory ${entry.name}:`, error);
      dispatch(setError(`Error reading directory ${entry.name}. Some files may be skipped.`));
      return []; // Return empty array on error for this branch
    }
  }, [dispatch]);

  // Process dropped items (Updated to use unified path construction)
  const processDroppedItems = useCallback(async (items: DataTransferItemList) => {
    const filesToUpload: FileWithPath[] = [];
    const promises: Promise<FileWithPath[]>[] = []; // Collect arrays of files

    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry();
      if (entry) {
        if (entry.isFile) {
          promises.push(new Promise<FileWithPath[]>((resolve, reject) => {
            (entry as FileSystemFileEntry).file(file => {
              if (file.type.match('image.*')) {
                // Use unified path construction for individual files dropped directly
                const relativePath = constructRelativePath(file, '', undefined, selectedFolder);
                resolve([{
                  file: file,
                  relativePath
                }]);
              } else {
                resolve([]); // Empty array if not image
              }
            }, err => reject(err));
          }));
        } else if (entry.isDirectory) {
          // Call the traversal function
          promises.push(traverseDirectory(entry as FileSystemDirectoryEntry));
        }
      }
    }
    try {
      setUploadProgress('Scanning files...');
      setIsUploading(true);
      const results = await Promise.all(promises);
      const allFiles = results.flat(); // Combine arrays from all promises

      if (allFiles.length > 0) {
        await uploadFiles(allFiles);
      } else {
        setIsUploading(false);
        setUploadProgress(null);
      }
    } catch (error) {
      console.error('[Hook] Error processing dropped items:', error);
      dispatch(setError('Failed to process dropped items.'));
      setIsUploading(false);
      setUploadProgress(null);
    }
  }, [dispatch, traverseDirectory, uploadFiles, selectedFolder]);

  // Handle files from input element (Updated to use unified path construction)
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = e.target.files;
      const filesToUpload: FileWithPath[] = [];
      
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        if (file.type.match('image.*')) {
          // Use unified path construction
          const webkitPath = (file as any).webkitRelativePath || '';
          const relativePath = constructRelativePath(file, undefined, webkitPath, selectedFolder);
          
          filesToUpload.push({
            file,
            relativePath
          });
        }
      }
      
      if (filesToUpload.length > 0) {
        uploadFiles(filesToUpload);
      }
      e.target.value = ''; // Reset input
    }
  }, [uploadFiles, selectedFolder]);

  // --- Event Handlers for Dropzone ---
  const handleDragEnter = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(true);
  }, []);
  const handleDragOver = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    setIsDragActive(true); // Ensure it stays active
  }, []);
  const handleDragLeave = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Add a small delay or check relatedTarget to prevent flickering
    // For simplicity now, just set inactive
    setIsDragActive(false);
  }, []);
  const handleDrop = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    const items = e.dataTransfer.items;
    if (items && items.length > 0) {
      processDroppedItems(items);
    }
  }, [processDroppedItems]);

  // Function to programmatically open the file dialog
  const openFileDialog = useCallback(() => {
    inputRef.current?.click();
  }, []);

  // Function to programmatically open the folder dialog
  const openFolderDialog = useCallback(() => {
    folderInputRef.current?.click();
  }, []);

  // Props for the root dropzone element
  const getRootProps = useCallback(() => ({
    onDragEnter: handleDragEnter,
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
    // Add ARIA attributes for accessibility if desired
    role: 'button',
    // If clickable
    tabIndex: 0,
    // If clickable
    style: {
      // Pass dragActive state for styling in the component
      borderColor: isDragActive ? '#90caf9' : '#666',
      // Example
      backgroundColor: isDragActive ? 'rgba(144, 202, 249, 0.1)' : 'transparent' // Example
    }
  }), [handleDragEnter, handleDragOver, handleDragLeave, handleDrop, isDragActive]);

  // Props for the hidden input element
  const getInputProps = useCallback(() => ({
    ref: inputRef,
    type: 'file',
    accept: 'image/*',
    style: {
      display: 'none'
    },
    onChange: handleInputChange,
    multiple: true
  }), [handleInputChange]);

  // Props for the folder input element
  const getFolderInputProps = useCallback(() => ({
    ref: folderInputRef,
    type: 'file',
    accept: 'image/*',
    style: {
      display: 'none'
    },
    onChange: handleInputChange,
    multiple: true,
    webkitdirectory: '' // Enable folder selection for this input
  }), [handleInputChange]);

  return {
    isUploading,
    uploadProgress,
    uploadProgressPercent,
    partialError,
    queuedFiles,
    processedFiles,
    getRootProps,
    getInputProps,
    getFolderInputProps,
    openFileDialog,
    openFolderDialog
  };
};