import React from 'react';
import { Menu, MenuItem, ListItemIcon, ListItemText, useTheme } from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import ShareIcon from '@mui/icons-material/Share';
import DeleteIcon from '@mui/icons-material/Delete';

import { TreeNode } from '@core/hooks/useFileExplorerTree'; // Import the TreeNode type
import { useResponsiveFileExplorer } from '@core/hooks/useResponsiveFileExplorer'; // Phase 4: Import unified hook

// Define the structure for the context menu state passed as a prop
export interface ContextMenuState {
  mouseX: number;
  mouseY: number;
  node: TreeNode;
}

interface FileExplorerContextMenuProps {
  contextMenu: ContextMenuState | null; // Null when menu is closed
  isRenaming: boolean; // To disable rename when input is active
  isOwnedByCurrentUser: boolean; // To enable/disable Share
  onClose: () => void;
  onStartRename: () => void;
  onShare: () => void;
  onDelete: () => void;
}

const FileExplorerContextMenu: React.FC<FileExplorerContextMenuProps> = ({
  contextMenu,
  isRenaming,
  isOwnedByCurrentUser,
  onClose,
  onStartRename,
  onShare,
  onDelete,
}) => {
  const theme = useTheme();
  
  // Phase 4: Use unified responsive hook instead of individual queries
  const { breakpoints, sizing } = useResponsiveFileExplorer();

  if (!contextMenu) {
    return null; // Don't render anything if the menu shouldn't be open
  }

  const { mouseX, mouseY, node } = contextMenu;
  const nodeType = node.type;

  // Phase 4: Smart positioning using unified responsive system
  const getResponsivePosition = () => {
    const menuWidth = sizing.contextMenu.minWidth;
    const menuHeight = 120; // Estimated menu height (3 items max)
    
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    
    let adjustedX = mouseX;
    let adjustedY = mouseY;
    
    // Prevent horizontal overflow
    if (mouseX + menuWidth > viewportWidth) {
      adjustedX = viewportWidth - menuWidth - 8; // 8px margin from edge
    }
    
    // Prevent vertical overflow  
    if (mouseY + menuHeight > viewportHeight) {
      adjustedY = viewportHeight - menuHeight - 8; // 8px margin from edge
    }
    
    // Ensure minimum distance from edges
    adjustedX = Math.max(8, adjustedX);
    adjustedY = Math.max(8, adjustedY);
    
    return { top: adjustedY, left: adjustedX };
  };

  // Phase 4: Responsive menu item styling using unified sizing
  const getMenuItemStyles = () => ({
    minHeight: `${sizing.contextMenu.itemHeight}px`,
    px: sizing.contextMenu.padding,
    '& .MuiListItemIcon-root': {
      minWidth: breakpoints.isVeryNarrow ? '32px' : '40px',
    },
    '& .MuiListItemText-root': {
      '& .MuiTypography-root': {
        fontSize: sizing.contextMenu.fontSize,
      },
    },
  });

  const handleRenameClick = () => {
    onStartRename();
    onClose(); // Close menu after action is initiated
  };

  const handleShareClick = () => {
    onShare();
    onClose(); // Close menu after action is initiated
  };

  const handleDeleteClick = () => {
    onDelete();
    onClose(); // Close menu after action is initiated
  };

  return (
    <Menu
      open={contextMenu !== null}
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={getResponsivePosition()}
      // Phase 4: Responsive menu container styling using unified system
      PaperProps={{
        sx: {
          minWidth: `${sizing.contextMenu.minWidth}px`,
          maxWidth: `${sizing.contextMenu.maxWidth}px`,
          // Ensure menu stays within viewport bounds
          maxHeight: 'calc(100vh - 16px)',
          overflowY: 'auto',
        },
      }}
      MenuListProps={{
        dense: breakpoints.showMinimalFeatures || breakpoints.showEmergencyMode,
        sx: {
          py: 0.5,
        },
      }}
    >
      {/* RENAME option (only for files currently) */}
      {nodeType === 'file' && (
        <MenuItem onClick={handleRenameClick} disabled={isRenaming} sx={getMenuItemStyles()}>
          <ListItemIcon>
            <EditIcon fontSize={sizing.contextMenu.iconSize} />
          </ListItemIcon>
          <ListItemText>
            {breakpoints.showMinimalFeatures ? "Rename" : "Rename"}
          </ListItemText>
        </MenuItem>
      )}

      {/* SHARE FOLDER option (only for OWNED folders) */}
      {nodeType === 'folder' && isOwnedByCurrentUser && (
        <MenuItem onClick={handleShareClick} disabled={isRenaming} sx={getMenuItemStyles()}>
          <ListItemIcon>
            <ShareIcon fontSize={sizing.contextMenu.iconSize} />
          </ListItemIcon>
          <ListItemText>
            {breakpoints.showMinimalFeatures ? "Share" : "Share Folder..."}
          </ListItemText>
        </MenuItem>
      )}

      {/* DELETE option (for files and folders) */}
      <MenuItem onClick={handleDeleteClick} disabled={isRenaming} sx={getMenuItemStyles()}>
        <ListItemIcon>
          <DeleteIcon fontSize={sizing.contextMenu.iconSize} />
        </ListItemIcon>
        <ListItemText>
          Delete
        </ListItemText>
      </MenuItem>
    </Menu>
  );
};

export default FileExplorerContextMenu; 