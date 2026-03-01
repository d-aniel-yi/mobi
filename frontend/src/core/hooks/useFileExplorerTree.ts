import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { ImageMetadata } from '@app-types/image';

// Interfaces (copied from FileExplorerPanel)
export interface TreeNode {
  id: string;
  name: string;
  type: 'folder' | 'file';
  children?: TreeNode[];
  image?: ImageMetadata;
  path: string;
}

export interface FlatTreeItem {
  node: TreeNode;
  depth: number;
  isVisible: boolean; // Retained for potential future use, though flattenTree logic determines final list
  index: number; // Index within the flattened list
}

// Helper functions (copied and adapted from FileExplorerPanel)
const sortTreeNodes = (nodes: TreeNode[], order: 'asc' | 'desc'): TreeNode[] => {
  if (!nodes) return [];
  return [...nodes].sort((a, b) => {
    // Prioritize folders over files when names are the same
    if (a.type !== b.type) {
        return a.type === 'folder' ? -1 : 1;
    }
    const comparison = a.name.localeCompare(b.name);
    return order === 'asc' ? comparison : -comparison;
  });
};

const buildTree = (images: (ImageMetadata & { type?: 'image' | 'folder' })[], sortOrder: 'asc' | 'desc'): TreeNode[] => {
  const root: TreeNode = {
    id: 'root',
    name: 'root',
    type: 'folder',
    children: [],
    path: ''
  };
  const nodeMap = new Map<string, TreeNode>();
  nodeMap.set('', root);
  if (!images || images.length === 0) {
    return [];
  }
  // Sort images initially by path to ensure deterministic parent creation order
  const sortedImages = [...images].sort((a, b) => {
      // Adjust path property for sorting based on likely structure of mixed types
      const pathA = (a.type === 'folder' ? a.path : a.relative_path) || a.original_filename || a.filename || '';
      const pathB = (b.type === 'folder' ? b.path : b.relative_path) || b.original_filename || b.filename || '';
      return pathA.localeCompare(pathB);
  });

  sortedImages.forEach(item => { // Changed 'image' to 'item'
    // Use item.path for explicit folder items from list_images,
    // or item.relative_path for actual image files.
    // Fallback if one is missing. The existing sort key also uses a similar logic.
    const basePath = (item.type === 'folder' && typeof item.path === 'string') ? item.path : item.relative_path;
    const path = basePath || '';

    const pathParts = path.split('/').filter(p => p && p.trim() !== ''); // Ensure parts are valid
    
    let parentNode = root;
    let currentCumulativePath = '';

    // Create/ensure folder structure from pathParts
    pathParts.forEach(part => {
      currentCumulativePath = currentCumulativePath ? `${currentCumulativePath}/${part}` : part;
      let folderNode = nodeMap.get(currentCumulativePath);

      if (!folderNode) {
        folderNode = {
          id: `folder-${currentCumulativePath}`, // Synthetic ID for folder TreeNodes
          name: part,
          type: 'folder',
          children: [],
          path: currentCumulativePath
        };
        if (!parentNode.children) parentNode.children = [];
        if (!parentNode.children.some(child => child.id === folderNode!.id)) {
           parentNode.children!.push(folderNode);
        }
        nodeMap.set(currentCumulativePath, folderNode);
      }
      parentNode = folderNode;
    });

    // Determine if the item.id looks like a synthetic folder ID from our backend service.
    const isSyntheticFolderId = typeof item.id === 'string' && item.id.startsWith('folder-');

    // We create a 'file' TreeNode only if the item from list_images is typed as 'image' 
    // AND its ID does not look like one of our synthetic folder IDs.
    if (item.type === 'image' && !isSyntheticFolderId) {
      const filename = item.original_filename || item.filename || 'Unnamed Image';

      const fileNode: TreeNode = {
        id: item.id, // Should be a UUID from an actual image record
        name: filename,
        type: 'file', // Correctly 'file'
        image: item as ImageMetadata, // Store the full image metadata
        path: item.relative_path || '' // Store its directory path
      };

      if (!parentNode.children) parentNode.children = [];
      if (!parentNode.children.some(child => child.id === fileNode.id)) {
        parentNode.children!.push(fileNode);
      }
    }
    // If item.type === 'folder', or if item.id starts with 'folder-', 
    // its role is to define folder structure, which is handled by the pathParts loop above.
    // It should not become a 'file' TreeNode itself, as that was the source of the ghost entry.
  });

  // Recursively sort all folder children
  const sortChildrenRecursive = (node: TreeNode) => {
    if (node.type === 'folder' && node.children && node.children.length > 0) {
      node.children = sortTreeNodes(node.children, sortOrder);
      node.children.forEach(sortChildrenRecursive);
    }
  };
  sortChildrenRecursive(root);
  return root.children!; // Return only the children of the virtual root
};


const filterTree = (nodes: TreeNode[], query: string): TreeNode[] => {
  if (!query) {
    return nodes;
  }
  const lowerCaseQuery = query.toLowerCase();

  const filterNodes = (nodes: TreeNode[]): TreeNode[] => {
    return nodes.reduce((acc, node) => {
      if (node.type === 'folder') {
        const filteredChildren = node.children ? filterNodes(node.children) : [];
        if (node.name.toLowerCase().includes(lowerCaseQuery) || filteredChildren.length > 0) {
          acc.push({
            ...node,
            children: filteredChildren // Keep filtered children
          });
        }
      } else if (node.type === 'file') {
        if (node.name.toLowerCase().includes(lowerCaseQuery)) {
          acc.push(node);
        }
      }
      return acc;
    }, [] as TreeNode[]);
  };

  return filterNodes(nodes);
};

const flattenTree = (
    nodes: TreeNode[],
    depth: number = 0,
    expandedFolders: Set<string>,
    result: FlatTreeItem[] = [],
    isParentVisible: boolean = true // Start with root items visible
): FlatTreeItem[] => {
    if (!nodes) return result;

    nodes.forEach((node, localIndex) => {
        // Only add the node if its parent chain is visible
        if (isParentVisible) {
            result.push({
                node,
                depth,
                isVisible: true, // If we add it, it's considered visible in the flat list
                index: result.length // Assign index based on current result length
            });
        }

        // Determine if children should be processed:
        // - Node must be a folder
        // - Node must have children
        // - Node must be expanded
        // - The node itself must be visible (added to the list) to make children potentially visible
        const shouldProcessChildren = node.type === 'folder' &&
                                    node.children &&
                                    node.children.length > 0 &&
                                    expandedFolders.has(node.id) &&
                                    isParentVisible;

        if (shouldProcessChildren) {
            // Recursively add children. Children are visible if this parent is expanded and visible.
            flattenTree(node.children!, depth + 1, expandedFolders, result, true);
        }
    });
    return result;
};

// --- The Custom Hook ---
export const useFileExplorerTree = (
    images: (ImageMetadata & { type?: 'image' | 'folder' })[], 
    searchQuery: string, 
    expandedFolders: Set<string>,
    onExpandedFoldersChange: (newExpanded: Set<string>) => void,
    currentImageId?: string
) => {
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Build the tree structure, memoized
  const treeData = useMemo(() => {
    console.log("[useFileExplorerTree] Building tree data...");
    return buildTree(images, sortOrder);
  }, [images, sortOrder]);

  // Keep track of the last image id that triggered an auto-expand so
  // we don't continuously re-expand the same folder path if the user
  // manually collapses it. This allows users to fold the folder (or
  // any parent folders) that contain the currently active file.
  const lastAutoExpandedImageIdRef = useRef<string | undefined>();

  // Auto-expand folders containing the current image **only when the
  // active image actually changes**. This prevents re-expansion after
  // the user manually collapses a folder.
  useEffect(() => {
    if (!currentImageId || treeData.length === 0) {
      return;
    }

    // Skip if we already expanded for this image id
    if (lastAutoExpandedImageIdRef.current === currentImageId) {
      return;
    }

    lastAutoExpandedImageIdRef.current = currentImageId;

    // Proceed to find the folder path and expand it once
    const findImagePath = (nodes: TreeNode[], imageId: string, path: string[] = []): string[] | null => {
      for (const node of nodes) {
        if (node.type === 'file' && node.image?.id === imageId) {
          return path; // Return the path to the parent folder
        }
        if (node.type === 'folder' && node.children) {
          const result = findImagePath(node.children, imageId, [...path, node.id]);
          if (result) return result;
        }
      }
      return null;
    };

    const pathToImage = findImagePath(treeData, currentImageId);
    if (pathToImage && pathToImage.length > 0) {
      const newSet = new Set(expandedFolders);
      let changed = false;
      // Expand all folders in the path to the current image
      pathToImage.forEach(folderId => {
        if (!newSet.has(folderId)) {
          newSet.add(folderId);
          changed = true;
        }
      });
      if (changed) {
        onExpandedFoldersChange(newSet);
      }
    }
  }, [currentImageId, treeData, expandedFolders, onExpandedFoldersChange]);

  // Effect to clean up expandedFolders if IDs no longer exist in treeData
  useEffect(() => {
    if (treeData.length === 0 && expandedFolders.size > 0) {
      // If tree is empty, no folders can be expanded
      onExpandedFoldersChange(new Set());
      return;
    }

    const existingFolderIdsInTree = new Set<string>();
    const collectFolderIdsFromTree = (nodes: TreeNode[]) => {
      nodes.forEach(node => {
        if (node.type === 'folder') {
          existingFolderIdsInTree.add(node.id);
          if (node.children) {
            collectFolderIdsFromTree(node.children);
          }
        }
      });
    };
    collectFolderIdsFromTree(treeData); // Check against the current treeData

    let changed = false;
    const newExpandedSet = new Set<string>();
    // Iterate over prevExpanded using forEach to avoid downlevelIteration issues
    expandedFolders.forEach(id => {
      if (existingFolderIdsInTree.has(id)) {
        newExpandedSet.add(id);
      } else {
        changed = true; // An ID in prevExpanded is no longer a valid folder ID in treeData
      }
    });
    
    // Only update state if there was an actual change to avoid infinite loops
    if (changed) {
      onExpandedFoldersChange(newExpandedSet);
    }
  }, [treeData, expandedFolders, onExpandedFoldersChange]);

  // Filter the tree based on the search query, memoized
  const filteredTreeData = useMemo(() => {
     console.log("[useFileExplorerTree] Filtering tree data...");
    return filterTree(treeData, searchQuery);
  }, [treeData, searchQuery]);

  // Flatten the filtered tree for rendering, memoized
  const flattenedData = useMemo(() => {
     console.log("[useFileExplorerTree] Flattening tree data...");
    // When filtering, automatically expand all folders that contain matches
    // or folders that themselves match the search query.
    const autoExpandedFolders = new Set<string>();
    if (searchQuery) {
      const collectFolderIds = (nodes: TreeNode[]) => {
        nodes.forEach(node => {
          if (node.type === 'folder') {
            // Expand if the folder name matches or if it has children (meaning children matched)
            if (node.name.toLowerCase().includes(searchQuery.toLowerCase()) || (node.children && node.children.length > 0)) {
                 autoExpandedFolders.add(node.id);
            }
            if (node.children) {
              collectFolderIds(node.children); // Recurse even if parent doesn't match directly
            }
          }
        });
      };
      collectFolderIds(filteredTreeData); // Use filtered data to find folders to auto-expand
    }

    // Use manually expanded folders if no search, otherwise use auto-expanded
    const foldersToExpand = searchQuery ? autoExpandedFolders : expandedFolders;
    // Reset result array for each run
    return flattenTree(filteredTreeData, 0, foldersToExpand, []);
  }, [filteredTreeData, expandedFolders, searchQuery]);

  // Handler to toggle folder expansion
  const handleFolderToggle = useCallback((folderId: string) => {
    const newSet = new Set(expandedFolders);
    if (newSet.has(folderId)) {
      newSet.delete(folderId); // Collapse
    } else {
      newSet.add(folderId); // Expand
    }
    onExpandedFoldersChange(newSet);
  }, [expandedFolders, onExpandedFoldersChange]);

  // Handler to toggle sort order
  const handleSortToggle = useCallback(() => {
    setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
  }, []); // No dependencies, setSortOrder is stable

  return {
    flattenedData,
    sortOrder,
    handleFolderToggle,
    handleSortToggle,
    // Also return expandedFolders if needed externally, though likely not
    // expandedFolders,
    // We might need the original treeData if components need to traverse the unfiltered structure
     treeData,
     // Return expandedFolders set needed for renderRow logic
     expandedFolders
  };
}; 