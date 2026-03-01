import React from 'react';
import { Box, TextField, InputAdornment, IconButton, useTheme } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import { DropzoneInputProps } from 'react-dropzone';

import { useResponsiveFileExplorer } from '@core/hooks/useResponsiveFileExplorer';

interface FileExplorerHeaderProps {
  globalLoading: boolean;
  searchQuery: string;
  onSearchChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onClearSearch: () => void;
  isUploading: boolean;
  processedFiles: number;
  queuedFiles: number;
  uploadProgressPercent: number;
  sortOrder: "asc" | "desc";
  onCreateFolder: () => void;
  onUploadClick: () => void;
  onSortToggle: () => void;
  getInputProps: <T extends DropzoneInputProps>(props?: T) => T;
  getFolderInputProps: <T extends DropzoneInputProps>(props?: T) => T;
}

const FileExplorerHeader: React.FC<FileExplorerHeaderProps> = ({
  globalLoading,
  searchQuery,
  onSearchChange,
  onClearSearch,
  isUploading,
  processedFiles,
  queuedFiles,
  uploadProgressPercent,
  sortOrder,
  onCreateFolder,
  onUploadClick,
  onSortToggle,
  getInputProps,
  getFolderInputProps,
}) => {
  const theme = useTheme();
  
  const { breakpoints, sizing } = useResponsiveFileExplorer();
  
  const getPlaceholder = () => {
    if (breakpoints.isWide) return "Search files...";
    if (breakpoints.isMedium) return "Search...";
    return ""; // No placeholder on minimal screens
  };

  return (
    <Box sx={{ p: sizing.header.padding !== undefined ? sizing.header.padding : 1 }}>
      <TextField
        fullWidth
        size="small"
        variant="outlined"
        placeholder={getPlaceholder()}
        value={searchQuery}
        onChange={onSearchChange}
        disabled={globalLoading}
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              {searchQuery ? (
                <IconButton aria-label="clear search" onClick={onClearSearch} edge="end" size="small">
                  <ClearIcon fontSize="small" />
                </IconButton>
              ) : (
                <SearchIcon 
                  fontSize="small" 
                  sx={{ 
                    color: 'text.primary',
                    pointerEvents: 'none',
                  }} 
                />
              )}
            </InputAdornment>
          ),
          sx: { 
            fontSize: sizing.header.fontSize,
          }
        }}
      />
    </Box>
  );
};

export default FileExplorerHeader; 