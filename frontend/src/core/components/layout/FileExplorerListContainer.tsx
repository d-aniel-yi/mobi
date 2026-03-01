import React from 'react';
import { Box, Typography, CircularProgress, useTheme } from '@mui/material';
import { FixedSizeList, ListChildComponentProps } from 'react-window';
import AutoSizer from 'react-virtualized-auto-sizer';
import UploadFileIcon from '@mui/icons-material/UploadFile';

import { TreeNode, FlatTreeItem } from '@core/hooks/useFileExplorerTree';
import { ImageMetadata } from '@app-types/image'; // Import ImageMetadata if needed for props
import { useResponsiveFileExplorer } from '@core/hooks/useResponsiveFileExplorer'; // Phase 4: Import unified hook

interface FileExplorerListContainerProps {
  globalLoading: boolean;
  treeData: TreeNode[]; // Original unfiltered tree to check if *any* data exists
  flattenedData: FlatTreeItem[]; // Data for the list
  searchQuery: string; // For the "no results" message
  images: ImageMetadata[]; // Raw images from Redux for initial empty check
  getRootProps: () => React.HTMLAttributes<HTMLElement>;
  getInputProps: () => React.InputHTMLAttributes<HTMLInputElement>;
  getFolderInputProps: () => React.InputHTMLAttributes<HTMLInputElement>;
  listRef: React.RefObject<FixedSizeList>;
  renderRow: (props: ListChildComponentProps) => React.ReactElement; // The row rendering function
  itemSize?: number; // Optional item size override
  overscanCount?: number; // Optional overscan count override
}

const FileExplorerListContainer: React.FC<FileExplorerListContainerProps> = ({
  globalLoading,
  treeData,
  flattenedData,
  searchQuery,
  images, // Use this to differentiate initial state vs. processing
  getRootProps,
  getInputProps,
  getFolderInputProps,
  listRef,
  renderRow,
  itemSize = 27, // Reduced from 36 (25% smaller)
  overscanCount = 10, // Default overscan count
}) => {
  const theme = useTheme();
  
  // Phase 4: Use unified responsive hook instead of individual queries
  const { breakpoints, sizing } = useResponsiveFileExplorer();

  // Get dropzone props, potentially adding custom styles or event handlers if needed
  const dropZoneProps = getRootProps();
  // Extract specific style properties safely
  const dropZoneStyle = dropZoneProps.style || {};
  const isDragActive = dropZoneStyle.borderColor !== '#666'; // Infer drag state from border color used by react-dropzone

  // Phase 4: Responsive empty state styling using unified system
  const getEmptyStateStyles = () => ({
    height: '100%',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    p: sizing.emptyState.padding,
    opacity: isDragActive ? 0.8 : 0.5,
  });

  const getEmptyStateTextStyles = () => ({
    mt: breakpoints.isVeryNarrow ? 1 : 2,
    fontSize: sizing.emptyState.fontSize,
    lineHeight: breakpoints.isVeryNarrow ? 1.3 : 1.5,
    maxWidth: `${sizing.emptyState.maxWidth}px`,
  });

  // Phase 4: Responsive loading state using unified system
  const getLoadingStateStyles = () => ({
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    height: '100%',
    p: breakpoints.isVeryNarrow ? 1 : 2,
  });

  // Phase 4: Responsive processing state using unified system
  const getProcessingStateStyles = () => ({
    height: '100%',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    p: sizing.emptyState.padding,
    opacity: 0.5,
  });

  const getProcessingTextStyles = () => ({
    fontSize: sizing.emptyState.fontSize,
    lineHeight: breakpoints.isVeryNarrow ? 1.3 : 1.5,
  });

  // Phase 4: Responsive no search results using unified system
  const getNoResultsStyles = () => ({
    p: sizing.emptyState.padding,
    textAlign: 'center' as const,
    opacity: 0.7,
  });

  const getNoResultsTextStyles = () => ({
    fontSize: sizing.emptyState.fontSize,
    lineHeight: breakpoints.isVeryNarrow ? 1.3 : 1.5,
    maxWidth: `${sizing.emptyState.maxWidth}px`,
    mx: 'auto',
  });

  // Phase 4: Smart message generation using unified breakpoints
  const getEmptyStateMessage = () => {
    if (isDragActive) {
      return breakpoints.isVeryNarrow ? 'Drop files here' : 'Drop to upload files/folders';
    }
    
    if (breakpoints.isVeryNarrow) return 'Drag files here';
    if (breakpoints.showMinimalFeatures) return 'Drag and drop files here';
    return 'Drag and drop files or folders here';
  };

  const getProcessingMessage = () => {
    return breakpoints.isVeryNarrow ? 'Processing...' : 'Processing structure...';
  };

  const getNoResultsMessage = () => {
    if (breakpoints.isVeryNarrow) {
      const truncatedQuery = searchQuery.length > 10 ? searchQuery.substring(0, 10) + '...' : searchQuery;
      return `No matches for "${truncatedQuery}"`;
    }
    return `No files found matching "${searchQuery}".`;
  };

  return (
    <Box
      {...getRootProps()} // Spread the dropzone props onto the container
      sx={{
        flexGrow: 1,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        // Apply dynamic styles from dropzone props safely
        backgroundColor: dropZoneStyle.backgroundColor,
        transition: 'all 0.05s ease-in-out',
        outline: 'none', // Ensure focus outline doesn't appear on drag/drop interaction
      }}
    >
      <input {...getInputProps()} /> {/* File input */}
      <input {...getFolderInputProps()} /> {/* Folder input */}
      
      {/* --- Loading State --- Phase 4: Enhanced with unified responsive system */}
      {globalLoading && (
        <Box sx={getLoadingStateStyles()}>
          <CircularProgress size={sizing.uploadStatus.spinnerSize} />
        </Box>
      )}

      {/* --- Initial Empty State --- Phase 4: Enhanced with unified responsive system */}
      {!globalLoading && treeData.length === 0 && images.length === 0 && (
        <Box sx={getEmptyStateStyles()}>
          <UploadFileIcon 
            fontSize={sizing.emptyState.iconSize} 
            color="secondary" 
          />
          <Typography variant="body2" align="center" sx={getEmptyStateTextStyles()}>
            {getEmptyStateMessage()}
          </Typography>
        </Box>
      )}

      {/* --- Processing State --- Phase 4: Enhanced with unified responsive system */}
      {!globalLoading && treeData.length === 0 && images.length > 0 && (
        <Box sx={getProcessingStateStyles()}>
          <CircularProgress size={sizing.uploadStatus.spinnerSize} sx={{ mb: breakpoints.isVeryNarrow ? 1 : 2 }} />
          <Typography variant="body2" align="center" sx={getProcessingTextStyles()}>
            {getProcessingMessage()}
          </Typography>
        </Box>
      )}

      {/* --- No Search Results State --- Phase 4: Enhanced with unified responsive system */}
      {!globalLoading && treeData.length > 0 && flattenedData.length === 0 && searchQuery && (
        <Box sx={getNoResultsStyles()}>
          <Typography variant="body2" sx={getNoResultsTextStyles()}>
            {getNoResultsMessage()}
          </Typography>
        </Box>
      )}

      {/* --- List Rendering State --- Phase 4: Optimized container with minimal padding */}
      {!globalLoading && flattenedData.length > 0 && (
        <Box sx={{ 
          height: '100%', 
          width: '100%',
          // Minimal container padding - reduced to eliminate extra spacing
          pl: 0, 
          pr: 0
        }}>
          <AutoSizer>
            {({ height, width }: { height: number; width: number }) => (
              <FixedSizeList
                ref={listRef}
                height={height}
                width={width}
                itemCount={flattenedData.length}
                itemSize={itemSize}
                overscanCount={overscanCount}
                // itemData is implicitly passed via the closure in renderRow prop
                // itemData={flattenedData} // Not strictly needed if renderRow closes over it
              >
                {renderRow}
              </FixedSizeList>
            )}
          </AutoSizer>
        </Box>
      )}
    </Box>
  );
};

export default FileExplorerListContainer; 