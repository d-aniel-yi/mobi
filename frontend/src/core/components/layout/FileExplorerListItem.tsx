import React from 'react';
import { Box, Typography, ListItemIcon, IconButton, Tooltip, ListItem, ListItemText, ListItemButton, Badge, TextField, useTheme } from '@mui/material';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import ImageIcon from '@mui/icons-material/Image';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import GroupIcon from '@mui/icons-material/Group';

import { FlatTreeItem, TreeNode } from '@core/hooks/useFileExplorerTree'; // Assuming types are exported from hook file
import { useResponsiveFileExplorer } from '@core/hooks/useResponsiveFileExplorer'; // Phase 4: Import unified hook
import { useResponsiveAccessibility } from '@core/hooks/useResponsiveAccessibility'; // Phase 4: Import accessibility hook

interface FileExplorerListItemProps {
  item: FlatTreeItem;
  style: React.CSSProperties; // Style object from react-window
  isSelected: boolean;
  isActive?: boolean; // Added for distinct active styling
  isExpanded: boolean;
  isRenaming: boolean;
  renameValue: string;
  renameInputRef: React.RefObject<HTMLInputElement>;
  isSharedByMe: boolean;
  isSharedWithMe: boolean;
  onItemClick: (node: TreeNode, event: React.MouseEvent) => void; // Modified to include event
  onExpandClick: (e: React.MouseEvent, nodeId: string) => void;
  onContextMenu: (e: React.MouseEvent, node: TreeNode) => void;
  onRenameChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onRenameKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onRenameBlur: () => void;
}

const FileExplorerListItem: React.FC<FileExplorerListItemProps> = ({
  item,
  style,
  isSelected,
  isActive, // Added
  isExpanded,
  isRenaming,
  renameValue,
  renameInputRef,
  isSharedByMe,
  isSharedWithMe,
  onItemClick,
  onExpandClick,
  onContextMenu,
  onRenameChange,
  onRenameKeyDown,
  onRenameBlur,
}) => {
  const theme = useTheme();
  const { node, depth } = item;
  const hasChildren = node.type === 'folder' && Array.isArray(node.children) && node.children.length > 0;
  
  // Phase 4: Use unified responsive and accessibility hooks
  const { breakpoints, sizing } = useResponsiveFileExplorer();
  const { getListItemAriaLabel, getResponsiveAriaLabel, announceFocusChange } = useResponsiveAccessibility();

  // Phase 4: Optimized indentation calculation for tree structure
  const getIndentation = () => {
    if (depth === 0) return 6; // Reduced from 8px (25% smaller)
    // Reduced indentation: 9px per level instead of 12px (25% smaller)
    return 6 + (depth * 9);
  };

  // Optimized tree line rendering with tighter spacing
  const renderTreeLines = () => {
    if (depth === 0) return null;
    
    const lines = [];
    const lineHeight = sizing.listItem.minHeight * 0.75; // 25% smaller line height
    const indentStep = 9; // Reduced from 12px (25% smaller)
    
    // Render vertical connecting lines for each depth level
    for (let i = 0; i < depth; i++) {
      const leftPosition = 6 + (i * indentStep) + 4.5; // Adjusted for smaller spacing
      
      lines.push(
        <Box
          key={`tree-line-${i}`}
          sx={{
            position: 'absolute',
            left: leftPosition,
            top: 0,
            bottom: 0,
            width: '1px',
            backgroundColor: 'divider',
            opacity: 0.25,
          }}
        />
      );
    }
    
    // Horizontal line to the current item
    const horizontalLineLeft = 6 + ((depth - 1) * indentStep) + 4.5;
    lines.push(
      <Box
        key="horizontal-line"
        sx={{
          position: 'absolute',
          left: horizontalLineLeft,
          top: lineHeight / 2,
          width: 4.5, // Reduced from 6px (25% smaller)
          height: '1px',
          backgroundColor: 'divider',
          opacity: 0.25,
        }}
      />
    );
    
    return lines;
  };

  // Optimized chevron button styling with reduced spacing
  const getChevronButtonInnerStyle = () => ({
    minWidth: '15px',
    width: '15px',
    height: '15px',
    padding: '1.5px',
  });

  const handleExpandClickInternal = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent item click from firing
    onExpandClick(e, node.id);
    
    // Phase 4: Announce expansion state change for accessibility
    if (breakpoints.showMinimalFeatures) {
      announceFocusChange('folder', `${node.name} ${isExpanded ? 'collapsed' : 'expanded'}`);
    }
  };

  const handleItemClickInternal = (event: React.MouseEvent) => { // Modified to accept event
    onItemClick(node, event); // Pass event up
    
    // Phase 4: Announce selection for accessibility
    if (breakpoints.showMinimalFeatures) {
      announceFocusChange(node.type, `${node.name} selected`);
    }
  };

  const handleContextMenuInternal = (e: React.MouseEvent) => {
    onContextMenu(e, node);
    
    // Phase 4: Announce context menu opening for accessibility
    if (breakpoints.showMinimalFeatures) {
      announceFocusChange('context menu', `opened for ${node.name}`);
    }
  };

  // Phase 4: Enhanced keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isRenaming) return; // Don't handle keys during rename
    
    switch (e.key) {
      case 'Enter':
        if (node.type === 'folder' && hasChildren) {
          e.preventDefault();
          handleExpandClickInternal(e as any);
        } else {
          handleItemClickInternal(e as React.MouseEvent);
        }
        break;
        
      case 'ArrowRight':
        if (node.type === 'folder' && hasChildren && !isExpanded) {
          e.preventDefault();
          handleExpandClickInternal(e as any);
        }
        break;
        
      case 'ArrowLeft':
        if (node.type === 'folder' && hasChildren && isExpanded) {
          e.preventDefault();
          handleExpandClickInternal(e as any);
        }
        break;
        
      case 'F10':
        if (e.shiftKey) {
          e.preventDefault();
          handleContextMenuInternal(e as any);
        }
        break;
    }
  };

  // Phase 4: Generate comprehensive ARIA label
  const getItemAriaLabel = () => {
    const baseLabel = getListItemAriaLabel(node.name, node.type, isExpanded, hasChildren);
    let context = '';
    
    if (isSharedByMe) context += 'Shared by you. ';
    if (isSharedWithMe) context += 'Shared with you. ';
    if (depth > 0) context += `Nested level ${depth}. `;
    
    return getResponsiveAriaLabel(baseLabel, context);
  };

  return (
    <ListItem
      disablePadding
      component={ListItemButton}
      onClick={handleItemClickInternal} // Pass the event from here
      onKeyDown={handleKeyDown}
      selected={isSelected} // This will be true if item is in multiSelectedIds
      onContextMenu={handleContextMenuInternal}
      // Phase 4: Enhanced accessibility attributes
      aria-label={getItemAriaLabel()}
      aria-expanded={node.type === 'folder' && hasChildren ? isExpanded : undefined}
      aria-level={depth + 1}
      role="treeitem"
      tabIndex={isSelected ? 0 : -1}
      sx={{
        position: 'relative', // Enable absolute positioning for tree lines
        pl: `${getIndentation()}px`, // Use pixel values for precise control
        pr: 0, // Remove right padding since container handles it
        py: 0, // Remove vertical padding for tighter spacing
        borderLeft: isActive ? '3px solid' : (isSelected ? '3px solid' : '3px solid transparent'), // Use isActive first, then isSelected
        borderLeftColor: isActive ? theme.palette.secondary.main : (isSelected ? theme.palette.primary.main : 'transparent'), // Different color for active
        // Provide a subtle background for active rows so highlight persists visually after reload
        backgroundColor: isActive ? theme.palette.action.selected : undefined,
        minHeight: sizing.listItem.minHeight * 0.75, // 25% smaller height
        // Aggressive Material-UI overrides to eliminate default spacing
        '& .MuiListItemButton-root': {
          paddingLeft: 0,
          paddingRight: 0,
          paddingTop: 0,
          paddingBottom: 0,
          minHeight: 'auto',
        },
        '& .MuiListItem-root': {
          paddingLeft: 0,
          paddingRight: 0,
          paddingTop: 0,
          paddingBottom: 0,
        },
        // Phase 4: Enhanced focus indicators for accessibility
        '&:focus': {
          outline: breakpoints.showMinimalFeatures ? '2px solid' : '1px solid',
          outlineColor: 'primary.main',
          outlineOffset: '-2px',
        },
        ...style // Important: Merge virtualization styles
      }}
    >
      {/* Render tree connecting lines */}
      {renderTreeLines()}

      {/* Wrapper Box to create a consistent slot for the chevron */}
      <Box
        sx={{
          minWidth: '15px', // From original getChevronButtonStyle
          width: '15px',    // From original getChevronButtonStyle
          height: '15px',   // From original getChevronButtonStyle
          mr: 0.2,          // Margin moved here from IconButton style
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Phase 4: Smart Chevron Management with enhanced accessibility */}
        {node.type === 'folder' && hasChildren && (
          <IconButton
            size="small"
            onClick={handleExpandClickInternal}
            sx={getChevronButtonInnerStyle()} // Use the inner style without margin
            aria-label={getResponsiveAriaLabel(
              `${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`,
              breakpoints.showMinimalFeatures ? 'Use Enter key as alternative' : undefined
            )}
            tabIndex={-1} // Prevent tab stops on chevron, handle via parent item
          >
            {isExpanded ? (
              <ExpandMoreIcon fontSize="small" sx={{ fontSize: '1.125rem' }} />
            ) : (
              <ChevronRightIcon fontSize="small" sx={{ fontSize: '1.125rem' }} />
            )}
          </IconButton>
        )}
      </Box>

      {/* Phase 4: Type Icon with optimized spacing */}
      <ListItemIcon 
        sx={{ 
          minWidth: 'auto', 
          mr: 0.375, // Reduced from 0.5 (25% smaller)
          ml: 0, // Ensure no left margin
        }}
        aria-hidden="true" // Icon is decorative, real info is in aria-label
      >
        {node.type === 'folder' ? (
          <Badge
            overlap="circular"
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            badgeContent={
              isSharedByMe ? (
                <PersonAddIcon 
                  sx={{ fontSize: '0.6rem', color: 'primary.main', backgroundColor: 'background.paper', borderRadius: '50%' }} // Reduced from 0.8rem
                  aria-label="Shared by you"
                />
              ) : isSharedWithMe ? (
                <GroupIcon 
                  sx={{ fontSize: '0.6rem', color: 'text.secondary', backgroundColor: 'background.paper', borderRadius: '50%' }} // Reduced from 0.8rem
                  aria-label="Shared with you"
                />
              ) : null
            }
          >
            {isSelected || isActive ? <FolderOpenIcon fontSize="small" color="primary" sx={{ fontSize: '1.125rem' }} /> : <FolderIcon fontSize="small" color="primary" sx={{ fontSize: '1.125rem' }} />}
          </Badge>
        ) : (
          <ImageIcon fontSize="small" color={isActive ? "secondary" : "info"} sx={{ fontSize: '1.125rem' }} /> // Active image icon different color
        )}
      </ListItemIcon>

      {/* Phase 4: Enhanced responsive text handling with accessibility */}
      {isRenaming ? (
        <TextField
          inputRef={renameInputRef}
          variant="standard"
          size="small"
          value={renameValue}
          onChange={onRenameChange}
          onKeyDown={onRenameKeyDown}
          onBlur={onRenameBlur}
          autoFocus
          fullWidth
          onClick={e => e.stopPropagation()}
          // Phase 4: Enhanced accessibility for rename field
          aria-label={getResponsiveAriaLabel(
            `Rename ${node.type} ${node.name}`,
            'Press Enter to save, Escape to cancel'
          )}
          sx={{
            flexGrow: 1,
            mx: 0, // Removed horizontal margin to match text spacing
            '& .MuiInput-root': {
              mt: '1.5px', // Reduced from 2px (25% smaller)
              fontSize: `calc(${sizing.listItem.fontSize} * 0.75)`, // 25% smaller to match text
            },
            '& .MuiInputBase-input': {
              padding: '1.5px 0px', // Reduced from 2px (25% smaller)
              fontSize: 'inherit'
            }
          }}
          InputProps={{ disableUnderline: true }}
        />
      ) : (
        <Tooltip 
          title={node.name} 
          placement={sizing.tooltip.placement} 
          enterDelay={sizing.tooltip.enterDelay} 
          arrow
          // Phase 4: Enhanced tooltip behavior using unified responsive system
          disableHoverListener={sizing.tooltip.disabled && node.name.length < 15}
          PopperProps={{
            sx: {
              '& .MuiTooltip-tooltip': {
                fontSize: sizing.tooltip.fontSize,
                maxWidth: sizing.tooltip.maxWidth,
              },
            },
          }}
        >
          <ListItemText
            primary={node.name}
            primaryTypographyProps={{ 
              variant: 'body2', 
              noWrap: true,
              sx: {
                fontSize: `calc(${sizing.listItem.fontSize} * 0.75)` // 25% smaller text
              }
            }}
            sx={{ 
              flexGrow: 1, 
              overflow: 'hidden',
              mx: 0, // Removed horizontal margin to tighten spacing
              my: 0, // Removed vertical margin
            }}
          />
        </Tooltip>
      )}
    </ListItem>
  );
};

export default FileExplorerListItem; 