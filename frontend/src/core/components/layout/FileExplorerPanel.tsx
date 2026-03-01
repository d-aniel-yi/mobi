import React, { useState, useEffect, useMemo, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Box, Paper, LinearProgress } from '@mui/material'; // Keep imports minimal for this structural edit
import { FixedSizeList, ListChildComponentProps } from 'react-window';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { fetchAllImages, deleteImages, renameImage, setSelectedFolder, clearFolderSelection, fetchFolderItems } from '@core/store/slices/imageListSlice';
import { setCurrentImage, fetchMeasurementsForImage } from '@core/store/slices/currentImageSlice';
import { fetchFolderMeasurements } from '@core/store/slices/folderMeasurementSlice';
import { useImageUpload } from '@core/hooks/useImageUpload';
import { ImageMetadata } from '@app-types/image';
import { useToolContext } from '@core/components/layout/Layout';
import ShareFolderDialog from '@core/components/dialogs/ShareFolderDialog';
import { useFileExplorerTree, TreeNode, FlatTreeItem } from '@core/hooks/useFileExplorerTree';
import FileExplorerListItem from './FileExplorerListItem';
import FileExplorerContextMenu, { ContextMenuState } from './FileExplorerContextMenu';
// import FileExplorerUploadStatus from './FileExplorerUploadStatus'; // Temporarily remove for simplicity
import FileExplorerListContainer from './FileExplorerListContainer';
import FileExplorerHeader from './FileExplorerHeader';

export interface FileExplorerPanelHandle {
  triggerUploadFile: () => void;
  triggerUploadFolder: () => void;
  triggerCreateFolder: () => void;
  triggerSortToggle: () => void;
}

interface FileExplorerPanelProps {
  expandedFolderIds: string[];
  onExpandedFolderIdsChange: (ids: string[]) => void;
}

const FileExplorerPanel = forwardRef<FileExplorerPanelHandle, FileExplorerPanelProps>((props, ref) => {
  const dispatch = useAppDispatch();
  const { images, selectedFolder, isFolderSelected } = useAppSelector(state => state.imageList);
  const { currentImage } = useAppSelector(state => state.currentImage);
  const { user: currentUser } = useAppSelector(state => state.auth);
  const { loading: globalLoading } = useAppSelector(state => state.app);
  const { activeToolType, setActiveToolType } = useToolContext();
  const listRef = useRef<FixedSizeList>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  
  const [searchQuery, setSearchQuery] = useState<string>('');
  const isHandlingImageSelectionRef = useRef(false); // Added ref to track image selection
  
  // State for multi-select
  const [multiSelectedIds, setMultiSelectedIds] = useState<Set<string>>(new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);

  const expandedFoldersSet = useMemo(() => new Set(props.expandedFolderIds), [props.expandedFolderIds]);
  const handleExpandedFoldersChange = useCallback((newSet: Set<string>) => {
    props.onExpandedFolderIdsChange(Array.from(newSet));
  }, [props.onExpandedFolderIdsChange]);

  const { 
    flattenedData, 
    sortOrder, /* Not used directly by exposed funcs, but part of hook */
    handleFolderToggle, 
    handleSortToggle, // Needed for triggerSortToggle
    treeData, 
    expandedFolders 
  } = useFileExplorerTree(
    images || [], 
    searchQuery, 
    expandedFoldersSet,
    handleExpandedFoldersChange,
    currentImage?.id
  );
  
  const {
    isUploading, 
    uploadProgressPercent, 
    getRootProps, 
    openFileDialog,    
    openFolderDialog,   
    getInputProps,
    getFolderInputProps
  } = useImageUpload();
  
  // const [uploadSnackbarOpen, setUploadSnackbarOpen] = useState(false); // Temporarily removed
  const [renamingItemId, setRenamingItemId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState<string>('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState<boolean>(false);
  const [folderToShare, setFolderToShare] = useState<TreeNode | null>(null);
  const [sharedFolderPaths, setSharedFolderPaths] = useState<Set<string>>(() => {
    try {
      const savedPaths = localStorage.getItem('mobi_shared_folders');
      if (savedPaths) return new Set(JSON.parse(savedPaths));
    } catch (e) { console.error('Error loading shared folders:', e); }
    return new Set();
  });

  const handleDeleteSelected = () => {
    if (multiSelectedIds.size === 0) return;

    const confirmMessage = `Are you sure you want to delete ${multiSelectedIds.size} selected item(s)? This action cannot be undone.`;
    if (window.confirm(confirmMessage)) {
      const imageIdsToDelete = new Set<string>();
      
      multiSelectedIds.forEach(selectedId => {
        const node = flattenedData.find(item => item.node.id === selectedId)?.node;
        if (node) {
          const ids = collectImageIds(node);
          ids.forEach(id => imageIdsToDelete.add(id));
        }
      });

      if (imageIdsToDelete.size > 0) {
        dispatch(deleteImages(Array.from(imageIdsToDelete))).then(() => {
            // Clear selections after deletion
            setMultiSelectedIds(new Set());
            setSelectionAnchorId(null);
            dispatch(setCurrentImage(null));
            dispatch(clearFolderSelection());
        });
      }
    }
  };

  useEffect(() => {
    try { localStorage.setItem('mobi_shared_folders', JSON.stringify(Array.from(sharedFolderPaths))); }
    catch (e) { console.error('Error saving shared folders:', e); }
  }, [sharedFolderPaths]);

  // useEffect for uploadSnackbarOpen is temporarily removed
  // useEffect(() => {
  //   if (isUploading) setUploadSnackbarOpen(true);
  //   else if (uploadSnackbarOpen) {
  //     const timer = setTimeout(() => setUploadSnackbarOpen(false), 3000);
  //     return () => clearTimeout(timer);
  //   }
  // }, [isUploading /*, uploadSnackbarOpen */]);


  useEffect(() => { dispatch(fetchAllImages()); }, [dispatch]);

  const selectedItem = useMemo(() => {
    // This is a simplified placeholder. Your actual logic might be more complex.
    if (currentImage && !isFolderSelected) {
      const findNodeRecursive = (nodes: TreeNode[], imageId: string): TreeNode | null => {
        for (const node of nodes) {
          if (node.type === 'file' && node.image?.id === imageId) return node;
          if (node.children) {
            const found = findNodeRecursive(node.children, imageId);
            if (found) return found;
          }
        }
        return null;
      };
      const node = findNodeRecursive(treeData, currentImage.id);
      return node ? { type: 'file', node } as { type: 'file', node: TreeNode } : null;
    }
    if (isFolderSelected && selectedFolder) {
      const findNodeRecursive = (nodes: TreeNode[], path: string): TreeNode | null => {
        for (const node of nodes) {
          if (node.type === 'folder' && node.path === path) return node;
          if (node.children) {
            const found = findNodeRecursive(node.children, path);
            if (found) return found;
          }
        }
        return null;
      };
      const node = findNodeRecursive(treeData, selectedFolder);
      return node ? { type: 'folder', node } as { type: 'folder', node: TreeNode } : null;
    }
    return null;
  }, [currentImage, isFolderSelected, selectedFolder, treeData]);

  useEffect(() => {
    if (listRef.current) {
      if (isHandlingImageSelectionRef.current) {
        // If change is due to image selection, do not reset scroll.
        // Rely on react-window to update selected rows.
        isHandlingImageSelectionRef.current = false; // Reset the flag
      } else {
        // Original behavior for other changes (search, sort, initial load, etc.)
        requestAnimationFrame(() => {
            if (listRef.current) {
                try {
                  if ('resetAfterIndex' in listRef.current) (listRef.current as any).resetAfterIndex(0, true);
                  else {
                    const list = listRef.current as any;
                    if (list && typeof list.scrollTo === 'function') list.scrollTo(0);
                  }
                }
                catch (e) { console.error('Error resetting list:', e); }
            }
        });
      }
    }
  }, [flattenedData]);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const handleItemClick = useCallback((
    node: TreeNode,
    event: React.MouseEvent 
  ) => {
    const clickedItemId = node.id;
    const isCtrlPressed = event.ctrlKey || event.metaKey; 
    const isShiftPressed = event.shiftKey;

    let newSelectedIds = new Set(multiSelectedIds);
    let newActiveImageToSet: ImageMetadata | null = currentImage || null; // Keep current active image by default
    let newSelectedFolderPathToSet: string | null = selectedFolder || null; // Keep current active folder
    let newAnchorId = selectionAnchorId;

    if (isShiftPressed && selectionAnchorId && flattenedData.length > 0) {
        const anchorIndex = flattenedData.findIndex(item => item.node.id === selectionAnchorId);
        const clickedIndex = flattenedData.findIndex(item => item.node.id === clickedItemId);

        if (anchorIndex !== -1 && clickedIndex !== -1) {
            const start = Math.min(anchorIndex, clickedIndex);
            const end = Math.max(anchorIndex, clickedIndex);
            newSelectedIds = new Set(); 
            for (let i = start; i <= end; i++) {
                if (flattenedData[i]) { // Ensure item exists
                    newSelectedIds.add(flattenedData[i].node.id);
                }
            }
            // The clicked item in a shift-select becomes the "active" one for display
            if (node.type === 'file' && node.image) {
                newActiveImageToSet = node.image;
                newSelectedFolderPathToSet = null; 
            } else if (node.type === 'folder') {
                newSelectedFolderPathToSet = node.path;
                newActiveImageToSet = null; 
            }
            // anchorId does not change during shift selection
        }
    } else if (isCtrlPressed) {
        if (newSelectedIds.has(clickedItemId)) {
            newSelectedIds.delete(clickedItemId);
            if (node.type === 'file' && currentImage?.id === clickedItemId) { // If the deselected was active
                const firstSelectedFileNode = Array.from(newSelectedIds).map(id => flattenedData.find(item => item.node.id === id)?.node).find(n => n?.type === 'file');
                newActiveImageToSet = firstSelectedFileNode?.image || null;
            } else if (node.type === 'folder' && selectedFolder === node.path) { // If the deselected was active
                const firstSelectedFolderNode = Array.from(newSelectedIds).map(id => flattenedData.find(item => item.node.id === id)?.node).find(n => n?.type === 'folder');
                newSelectedFolderPathToSet = firstSelectedFolderNode?.path || null;
            }
        } else {
            newSelectedIds.add(clickedItemId);
            if (node.type === 'file' && node.image) {
                newActiveImageToSet = node.image; 
                newSelectedFolderPathToSet = null;
            } else if (node.type === 'folder') {
                newSelectedFolderPathToSet = node.path;
                newActiveImageToSet = null;
            }
        }
        newAnchorId = clickedItemId; 
    } else { // Normal click
        newSelectedIds = new Set([clickedItemId]);
        newAnchorId = clickedItemId;
        if (node.type === 'file' && node.image) {
            newActiveImageToSet = node.image;
            newSelectedFolderPathToSet = null;
        } else if (node.type === 'folder') {
            newSelectedFolderPathToSet = node.path;
            newActiveImageToSet = null;
        }
    }

    setMultiSelectedIds(newSelectedIds);
    setSelectionAnchorId(newAnchorId);
    isHandlingImageSelectionRef.current = true;

    // Dispatch actions to update Redux for the "active" item (for viewer)
    if (newActiveImageToSet && newActiveImageToSet.id !== currentImage?.id) {
        if(isFolderSelected) dispatch(clearFolderSelection());
        dispatch(setCurrentImage(newActiveImageToSet));
        dispatch(fetchMeasurementsForImage(newActiveImageToSet.id!)).catch(err => console.error("Err fetch measurements:", err));
        if (activeToolType === 'contrastbrightness') setActiveToolType('select');
    } else if (newActiveImageToSet === null && currentImage !== null) {
        dispatch(setCurrentImage(null));
         if (activeToolType === 'contrastbrightness') setActiveToolType('select');
    }

    if (newSelectedFolderPathToSet && newSelectedFolderPathToSet !== selectedFolder) {
        if(currentImage) dispatch(setCurrentImage(null));
        dispatch(setSelectedFolder(newSelectedFolderPathToSet));
        dispatch(fetchFolderItems(newSelectedFolderPathToSet)).unwrap()
          .then((items) => {
            if (items.length === 0) { /* Handle empty folder potentially by clearing selection */ } 
            else { dispatch(fetchFolderMeasurements(newSelectedFolderPathToSet!)); }
          })
          .catch(err => console.error("Err fetch folder items:", err));
        if (activeToolType === 'contrastbrightness') setActiveToolType('select');
    } else if (newSelectedFolderPathToSet === null && selectedFolder !== null) {
        dispatch(clearFolderSelection());
        if (activeToolType === 'contrastbrightness') setActiveToolType('select');
    }
    
    // If after all logic, nothing is active, ensure both are cleared.
    if (newActiveImageToSet === null && newSelectedFolderPathToSet === null) {
        if (currentImage) dispatch(setCurrentImage(null));
        if (selectedFolder) dispatch(clearFolderSelection());
    }

    setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 0);
  }, [
    dispatch, currentImage, selectedFolder, isFolderSelected, 
    multiSelectedIds, selectionAnchorId, flattenedData, 
    activeToolType, setActiveToolType, panelRef // Ensure all dependencies are listed
  ]);

  const handleCreateFolder = () => {
    console.log("[FileExplorerPanel] handleCreateFolder called internally");
    const folderName = prompt("Enter new folder name:");
    if (folderName) {
      alert("Folder creation action for: " + folderName + " (Not yet fully implemented)");
    }
  };
  
  const collectImageIds = useCallback((node: TreeNode): string[] => { 
    let ids: string[] = [];
    if (node.type === 'file' && node.image?.id) ids.push(node.image.id);
    else if (node.type === 'folder' && node.children) {
      node.children.forEach(child => { ids = ids.concat(collectImageIds(child)); });
    }
    return ids;
  }, []);

  const handleContextMenu = (event: React.MouseEvent, node: TreeNode) => { 
    event.preventDefault(); 
    event.stopPropagation(); 
    setContextMenu(prev => prev === null ? { mouseX: event.clientX + 2, mouseY: event.clientY - 6, node } : null); 
  };
  const handleContextMenuClose = () => { setContextMenu(null); };
  const handleStartRename = () => { if (contextMenu?.node) { setRenamingItemId(contextMenu.node.id); setRenameValue(contextMenu.node.name); } /* ContextMenu closes itself */ };
  const handleRenameInputChange = (event: React.ChangeEvent<HTMLInputElement>) => { setRenameValue(event.target.value); };
  const handleConfirmRename = () => { /* Full logic for rename confirmation */ 
    if (!renamingItemId || !renameValue.trim()) { handleCancelRename(); return; }
    
    const findNodeById = (nodes: TreeNode[], id: string): TreeNode | null => {
      for (const node of nodes) {
        if (node.id === id) return node;
        if (node.type === 'folder' && node.children) {
          const found = findNodeById(node.children, id);
          if (found) return found;
        }
      }
      return null;
    };
    const originalNode = findNodeById(treeData, renamingItemId);
    if (originalNode && originalNode.name !== renameValue.trim()) {
      if (originalNode.type === 'file' && originalNode.image) {
        dispatch(renameImage({
          imageId: originalNode.image.id,
          newFilename: renameValue.trim()
        }));
      } else if (originalNode.type === 'folder') {
        // TODO: Implement folder renaming
        console.warn("Folder renaming not implemented yet.");
      }
    }
    setRenamingItemId(null); setRenameValue('');
  };
  const handleCancelRename = () => { setRenamingItemId(null); setRenameValue(''); };
  const handleRenameKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); handleConfirmRename(); } else if (event.key === 'Escape') { event.preventDefault(); handleCancelRename(); } };
  
  const handleDeleteNode = useCallback((nodeToDelete: TreeNode) => {
    const currentFlattenedData = flattenedData; 
    let didDispatch = false;
    let operationPromise: Promise<any> = Promise.resolve(); 

    // If the deleted node is the currently selected folder, clear selection and current image immediately.
    if (nodeToDelete.type === 'folder' && isFolderSelected && selectedFolder === nodeToDelete.path) {
      dispatch(clearFolderSelection());
      dispatch(setCurrentImage(null)); 
      if (activeToolType === 'contrastbrightness') { // Also reset tool if it was folder-specific
          setActiveToolType('select');
      }
    }

    const listLength = currentFlattenedData.length;
    const deletedNodeOriginalIndex = currentFlattenedData.findIndex(item => item.node.id === nodeToDelete.id);
    let nextNodeToSelect: TreeNode | null = null;
    if (deletedNodeOriginalIndex !== -1) {
      if (deletedNodeOriginalIndex < listLength - 1) {
        nextNodeToSelect = currentFlattenedData[deletedNodeOriginalIndex + 1].node;
      } else if (deletedNodeOriginalIndex > 0) {
        nextNodeToSelect = currentFlattenedData[deletedNodeOriginalIndex - 1].node;
      }
    }

    if (nodeToDelete.type === 'file' && nodeToDelete.image?.id) {
      operationPromise = dispatch(deleteImages([nodeToDelete.image.id]));
      didDispatch = true;
    } else if (nodeToDelete.type === 'folder') {
      const imageIdsToDelete = collectImageIds(nodeToDelete);
      if (imageIdsToDelete.length > 0) { 
        operationPromise = dispatch(deleteImages(imageIdsToDelete));
        setSharedFolderPaths(prev => {
          const updated = new Set(prev);
          updated.delete(nodeToDelete.path);
          return updated;
        });
        didDispatch = true;
      } else {
         operationPromise = dispatch(fetchAllImages()); 
         didDispatch = true; 
      }
    }

    if (didDispatch) {
      operationPromise
        .then(() => {
          if (!(nodeToDelete.type === 'folder' && collectImageIds(nodeToDelete).length === 0)) {
            return dispatch(fetchAllImages()); 
          }
          return Promise.resolve(undefined); 
        })
        .catch((error) => {
          console.error("Error during delete operation or subsequent fetchAllImages:", error);
          return Promise.reject(error);
        })
        .finally(() => {
          // Logic moved from useEffect to here
          const findNodeByIdOrPath = (nodes: FlatTreeItem[], idOrPath: string): TreeNode | null => {
              const foundItem = nodes.find(item => item.node.id === idOrPath || item.node.path === idOrPath);
              return foundItem ? foundItem.node : null;
          };

          // IMPORTANT: 'flattenedData' here is the one from the outer scope of handleDeleteNode,
          // which is a snapshot from when the callback was created.
          // For the selection to work reliably with the *updated* list,
          // this logic ideally needs access to the fresh 'flattenedData' after re-render.
          // This direct move might lead to selection based on a potentially stale list.
          if (nextNodeToSelect) {
              const identifier = nextNodeToSelect.type === 'file' ? nextNodeToSelect.id : nextNodeToSelect.path;
              // Attempt to find the node in the 'flattenedData' available in this closure.
              const nodeToActuallySelect = findNodeByIdOrPath(flattenedData, identifier);

              if (nodeToActuallySelect) {
                  if (nodeToActuallySelect.type === 'file' && nodeToActuallySelect.image) {
                      // Synthesize a minimal MouseEvent-like object for our handler
                      handleItemClick(nodeToActuallySelect, ({ ctrlKey: false, metaKey: false, shiftKey: false } as unknown) as React.MouseEvent);
                  } else if (nodeToActuallySelect.type === 'folder') {
                      handleItemClick(nodeToActuallySelect, ({ ctrlKey: false, metaKey: false, shiftKey: false } as unknown) as React.MouseEvent);
                  }
              } else {
                  dispatch(clearFolderSelection());
                  dispatch(setCurrentImage(null));
                  if (activeToolType === 'contrastbrightness') {
                      setActiveToolType('select');
                  }
              }
          } else {
              dispatch(clearFolderSelection());
              dispatch(setCurrentImage(null));
              if (activeToolType === 'contrastbrightness') {
                  setActiveToolType('select');
              }
          }
        });
    }
   }, [dispatch, collectImageIds, setSharedFolderPaths, flattenedData, handleItemClick, activeToolType, setActiveToolType]);

  const handleDeleteFromContextMenu: () => void = () => { 
    if (contextMenu?.node) { 
      const node = contextMenu.node;
      const confirmMessage = `Are you sure you want to delete ${node.type} "${node.name}"?`;
      if (window.confirm(confirmMessage)) {
        handleDeleteNode(node);
      }
      handleContextMenuClose();
    }
  };
  const handleOpenShareDialog = () => { if (contextMenu?.node && contextMenu.node.type === 'folder') { setFolderToShare(contextMenu.node); setShareDialogOpen(true); } handleContextMenuClose(); };
  const handleCloseShareDialog = (result?: any) => { 
    setShareDialogOpen(false); 
    if (result && result.shares_created && result.shares_created > 0 && folderToShare) {
      setSharedFolderPaths(prev => { const updated = new Set(prev); updated.add(folderToShare.path); return updated; });
    }
    setFolderToShare(null); 
  };
  // const handleCloseErrorSnackbar = () => { /* Temporarily removed */ };
  const isFolderOwnedByCurrentUser = useCallback((folderNode: TreeNode, currentUserId?: string): boolean => {
    if (!folderNode || folderNode.type !== 'folder' || !currentUserId) return false;
    const stack: TreeNode[] = [...(folderNode.children || [])];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node.type === 'file' && node.image) {
        const ownedFlag = (node.image as any).is_owned as boolean | undefined;
        const ownerId = (node.image as any).user_id as string | undefined;
        if (ownedFlag === true || (ownerId && ownerId === currentUserId)) return true;
      } else if (node.type === 'folder' && node.children && node.children.length > 0) {
        stack.push(...node.children);
      }
    }
    return false;
  }, []);

  const isFolderSharedByOwner = useCallback((folderNode: TreeNode, currentUserId?: string): boolean => {
    if (!folderNode || folderNode.type !== 'folder') return false;
    const stack: TreeNode[] = [...(folderNode.children || [])];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node.type === 'file' && node.image) {
        const sharedByMe = (node.image as any).is_shared_by_me as boolean | undefined;
        if (sharedByMe) return true;
      } else if (node.type === 'folder' && node.children && node.children.length > 0) {
        stack.push(...node.children);
      }
    }
    return false;
  }, []);

  const isFolderSharedWithGuest = useCallback((folderNode: TreeNode, currentUserId?: string): boolean => {
    if (!folderNode || folderNode.type !== 'folder') return false;
    const stack: TreeNode[] = [...(folderNode.children || [])];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node.type === 'file' && node.image) {
        const ownedFlag = (node.image as any).is_owned as boolean | undefined;
        const ownerId = (node.image as any).user_id as string | undefined;
        if (ownedFlag === false && ownerId && ownerId !== currentUserId) return true;
      } else if (node.type === 'folder' && node.children && node.children.length > 0) {
        stack.push(...node.children);
      }
    }
    return false;
  }, []);

  const isFolderInSharedMode = useCallback((folderPath?: string): boolean => {
    // Placeholder aggregator if needed later; currently unused in this component.
    return false;
  }, []);
  
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    const targetElement = event.target as HTMLElement;
    if (targetElement.tagName === 'INPUT' || targetElement.tagName === 'TEXTAREA') return;

    const isPanelFocused = panelRef.current === document.activeElement || panelRef.current?.contains(document.activeElement);
    if (!isPanelFocused) return;

    // Use the multi-select delete handler when delete is pressed and items are selected
    if (event.key === 'Delete' && multiSelectedIds.size > 0) {
      event.preventDefault();
      event.stopPropagation();
      handleDeleteSelected();
    } else if (event.key === 'F2' && selectedItem && selectedItem.type === 'file') { // Rename on F2 for files
      event.preventDefault();
      event.stopPropagation();
      setRenamingItemId(selectedItem.node.id);
      setRenameValue(selectedItem.node.name);
      setTimeout(() => renameInputRef.current?.focus(), 50);
    }
  }, [selectedItem, multiSelectedIds, handleDeleteSelected, setRenamingItemId, setRenameValue, renameInputRef]);

  useEffect(() => { const el = panelRef.current; if (el) { el.addEventListener('keydown', handleKeyDown); return () => el.removeEventListener('keydown', handleKeyDown); } }, [handleKeyDown]);
  
  useImperativeHandle(ref, () => ({
    triggerUploadFile: () => {
      console.log("[FileExplorerPanel] triggerUploadFile called via ref");
      if (openFileDialog) {
        openFileDialog();
      } else {
        console.error("openFileDialog function not available from useImageUpload.");
      }
    },
    triggerUploadFolder: () => {
      console.log("[FileExplorerPanel] triggerUploadFolder called via ref");
      if (openFolderDialog) {
        openFolderDialog();
      } else {
        console.error("openFolderDialog function not available from useImageUpload.");
      }
    },
    triggerCreateFolder: () => {
      console.log("[FileExplorerPanel] triggerCreateFolder called via ref");
      handleCreateFolder();
    },
    triggerSortToggle: () => {
      console.log("[FileExplorerPanel] triggerSortToggle called via ref");
      if (handleSortToggle) {
        handleSortToggle();
      } else {
         console.error("handleSortToggle function not available from useFileExplorerTree.");
      }
    }
  }));

  const renderRow = ({ index, style }: ListChildComponentProps): React.ReactElement => {
    const item = flattenedData[index];
    if (!item) return <div style={style} key={`empty-${index}`}>Error: Item not found</div>; // Added key
    const { node } = item;
    
    const isNodeSelected = multiSelectedIds.has(node.id);
    // Helper to determine if a folder subtree contains the currently active image
    const doesFolderContainActiveImage = (folderNode: TreeNode): boolean => {
      if (!currentImage) return false; // No active image, quick exit
      if (!folderNode.children || folderNode.children.length === 0) return false;
      for (const child of folderNode.children) {
        if (child.type === 'file' && child.image?.id === currentImage.id) {
          return true;
        }
        if (child.type === 'folder' && doesFolderContainActiveImage(child)) {
          return true;
        }
      }
      return false;
    };

    const folderContainsActive = node.type === 'folder' ? doesFolderContainActiveImage(node) : false;

    const isNodeActive =
      (node.type === 'file' && currentImage?.id === node.image?.id) ||
      (node.type === 'folder' &&
        (
          (isFolderSelected && selectedFolder === node.path) ||
          (!expandedFolders.has(node.id) && folderContainsActive) // Highlight collapsed folder that holds active image
        )
      );

    const isRenaming = renamingItemId === node.id;
    const itemIsSharedByMe = node.type === 'folder' && isFolderSharedByOwner(node, currentUser?.id);
    const itemIsSharedWithMe = node.type === 'folder' && !itemIsSharedByMe && isFolderSharedWithGuest(node, currentUser?.id);

    return (
      <FileExplorerListItem
        key={node.id} // Added key for list items
        item={item} style={style} 
        isSelected={isNodeSelected} 
        isActive={isNodeActive}
        isExpanded={expandedFolders.has(node.id)}
        isRenaming={isRenaming} renameValue={renameValue} renameInputRef={renameInputRef}
        isSharedByMe={itemIsSharedByMe} isSharedWithMe={itemIsSharedWithMe}
        onItemClick={(clickedNode, event) => handleItemClick(clickedNode, event as React.MouseEvent)}
        onExpandClick={(e, nodeId) => {
            // Stop propagation to prevent item click when expanding
            e.stopPropagation();
            handleFolderToggle(nodeId);
        }} 
        onContextMenu={(e, contextNode) => {
            // Stop propagation to prevent item click
            e.stopPropagation();
            handleContextMenu(e, contextNode);
        }}
        onRenameChange={handleRenameInputChange} onRenameKeyDown={handleRenameKeyDown} onRenameBlur={handleCancelRename}
      />
    );
  };

  // Add handlers for search
  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(event.target.value);
    if (listRef.current) {
      listRef.current.scrollToItem(0); // Reset scroll to see results from top
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    if (listRef.current) {
      listRef.current.scrollToItem(0);
    }
  };

  return (
    <Paper ref={panelRef} tabIndex={0} sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', outline: 'none' }}>
      {isUploading && <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 }}><LinearProgress variant="determinate" value={uploadProgressPercent} color="primary" /></Box>}
      <FileExplorerHeader
        globalLoading={globalLoading}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        onClearSearch={handleClearSearch}
        isUploading={isUploading}
        processedFiles={0}
        queuedFiles={0}
        uploadProgressPercent={uploadProgressPercent}
        sortOrder={sortOrder}
        onCreateFolder={handleCreateFolder}
        onUploadClick={() => openFileDialog?.()}
        onSortToggle={handleSortToggle}
        getInputProps={getInputProps as any}
        getFolderInputProps={getFolderInputProps as any}
      />
      <FileExplorerListContainer
        globalLoading={globalLoading} treeData={treeData} flattenedData={flattenedData}
        searchQuery={searchQuery} images={images || []} 
        getRootProps={getRootProps} 
        getInputProps={getInputProps}
        getFolderInputProps={getFolderInputProps}
        listRef={listRef} renderRow={renderRow}
      />
      <FileExplorerContextMenu contextMenu={contextMenu} isRenaming={!!renamingItemId} isOwnedByCurrentUser={!!contextMenu?.node && isFolderOwnedByCurrentUser(contextMenu.node, currentUser?.id)} onClose={handleContextMenuClose} onStartRename={handleStartRename} onShare={handleOpenShareDialog} onDelete={handleDeleteFromContextMenu} />
      {/* <FileExplorerUploadStatus ... /> Temporarily removed */}
      <ShareFolderDialog open={shareDialogOpen} onClose={handleCloseShareDialog} folderNode={folderToShare} /> 
    </Paper>
  );
});

FileExplorerPanel.displayName = 'FileExplorerPanel';
export default FileExplorerPanel;