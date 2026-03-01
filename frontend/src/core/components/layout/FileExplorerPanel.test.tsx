import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice, Dispatch } from '@reduxjs/toolkit';

import FileExplorerPanel, { FileExplorerPanelHandle } from './FileExplorerPanel';
import * as imageListSliceActions from '@core/store/slices/imageListSlice';
import * as currentImageSliceActions from '@core/store/slices/currentImageSlice';
import * as folderMeasurementSliceActions from '@core/store/slices/folderMeasurementSlice';
// import * as appSlice from '@core/store/slices/appSlice'; // Assuming an appSlice for global loading - already mocked
// import * as authSlice from '@core/store/slices/authSlice'; // Assuming an authSlice for user - already mocked

import { useImageUpload } from '@core/hooks/useImageUpload';
import { useFileExplorerTree, TreeNode, FlatTreeItem } from '@core/hooks/useFileExplorerTree';
import { ImageMetadata } from '@app-types/image';
import { useToolContext } from '@core/components/layout/Layout';


// Mock Redux hooks
const mockDispatch = jest.fn();
jest.mock('@core/hooks/redux', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: jest.fn(),
}));

// Mock other hooks
jest.mock('@core/hooks/useImageUpload');
jest.mock('@core/hooks/useFileExplorerTree');
jest.mock('@core/components/layout/Layout', () => ({
  useToolContext: jest.fn(),
}));

// Mock ResizeObserver
if (typeof global.ResizeObserver === 'undefined') {
  global.ResizeObserver = class ResizeObserver {
    constructor(callback: ResizeObserverCallback) {}
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
  };
}

// --- Helper types and Parser for Test Structure ---
interface ParsedNesting {
  treeData: TreeNode[];
  flattenedData: FlatTreeItem[];
  allFolderNodeIds: string[];
  allImageIds: string[];
}

function parseNestingStructure(nestingString: string): ParsedNesting {
  const lines = nestingString.trim().split('\n').map(line => line.trim());
  const treeData: TreeNode[] = [];
  const flattenedData: FlatTreeItem[] = [];
  const allFolderNodeIds: string[] = [];
  const allImageIds: string[] = [];

  const parentStack: Array<{ node: TreeNode; depth: number }> = [];
  let currentDepth = 0;
  let idCounter = 0; // To ensure unique IDs

  const generateId = (type: 'file' | 'folder', path: string) => `${type}-${path.replace(/[^a-zA-Z0-9]/g, '_')}-${idCounter++}`;

  for (const line of lines) {
    if (line === '}') {
      if (parentStack.length > 0) {
        parentStack.pop();
        currentDepth = parentStack.length > 0 ? parentStack[parentStack.length - 1].depth + 1 : 0;
      }
      continue;
    }

    const isFolder = line.endsWith('{');
    const name = isFolder ? line.slice(0, -1).trim() : line;
    const parent = parentStack.length > 0 ? parentStack[parentStack.length - 1].node : null;
    const parentPath = parent ? parent.path : '';

    const nodePath = parentPath ? `${parentPath}/${name}` : name;
    const nodeId = generateId(isFolder ? 'folder' : 'file', nodePath);

    const imageMetadata: ImageMetadata | undefined = !isFolder ? ({
      id: `img-${nodeId}`,
      name: name,
      filename: name,
      path: nodePath, // Mock server path or relative path
      created_at: new Date().toISOString(),
      user_id: 'test-user',
      width: 100,
      height: 100,
      mime_type: 'image/png',
      file_size: 1024,
    }) : undefined;

    if (imageMetadata) {
      allImageIds.push(imageMetadata.id);
    }

    const treeNode: TreeNode = {
      id: nodeId,
      name: name,
      type: isFolder ? 'folder' : 'file',
      path: nodePath, // For folders, this is their logical path. For files, could be name or full path.
      children: isFolder ? [] : undefined,
      image: imageMetadata,
    };

    if (parent) {
      parent.children?.push(treeNode);
    } else {
      treeData.push(treeNode);
    }

    flattenedData.push({
      id: nodeId,
      name: name,
      depth: currentDepth,
      parentId: parent ? parent.id : null,
      node: treeNode,
    });

    if (isFolder) {
      parentStack.push({ node: treeNode, depth: currentDepth });
      allFolderNodeIds.push(nodeId);
      currentDepth++;
    }
  }
  return { treeData, flattenedData, allFolderNodeIds, allImageIds };
}
// --- End Helper types and Parser ---


// Minimal mock Redux store setup
const mockImageListInitialState = { images: [], selectedFolder: null, isFolderSelected: false, status: 'idle', error: null, folderItems: {} };
const mockCurrentImageInitialState = { currentImage: null, measurements: [], samViewerIds: [], activeMeasurementId: null, loading: false, error: null, isMeasurementActive: false };
const mockFolderMeasurementInitialState = { measurements: {}, status: 'idle', error: null };
const mockAppInitialState = { loading: false, someOtherAppState: null };
const mockAuthInitialState = { user: { id: 'test-user-id', name: 'Test User', email: 'test@example.com', is_active: true, is_superuser: false, is_verified: true }, token: 'test-token', loading: false, error: null, roles: ['user'] };


const imageListSliceMock = createSlice({ name: 'imageList', initialState: mockImageListInitialState, reducers: {} });
const currentImageSliceMock = createSlice({ name: 'currentImage', initialState: mockCurrentImageInitialState, reducers: {} });
const folderMeasurementSliceMock = createSlice({ name: 'folderMeasurement', initialState: mockFolderMeasurementInitialState, reducers: {} });
const appSliceMock = createSlice({ name: 'app', initialState: mockAppInitialState, reducers: {} });
const authSliceMock = createSlice({ name: 'auth', initialState: mockAuthInitialState, reducers: {} });


const mockStore = (preloadedState?: any) => {
  return configureStore({
    reducer: {
      imageList: imageListSliceMock.reducer,
      currentImage: currentImageSliceMock.reducer,
      folderMeasurement: folderMeasurementSliceMock.reducer,
      app: appSliceMock.reducer,
      auth: authSliceMock.reducer,
    },
    preloadedState,
  });
};

const renderWithProviders = (
  ui: React.ReactElement,
  { preloadedState = {}, store = mockStore(preloadedState), ...renderOptions }: any = {}
) => {
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <Provider store={store}>{children}</Provider>;
  }
  return { store, ...render(ui, { wrapper: Wrapper, ...renderOptions }) };
};

// Default mock implementations from jest.mock
const mockUseImageUpload = useImageUpload as jest.Mock;
const mockUseFileExplorerTree = useFileExplorerTree as jest.Mock;
const mockUseAppSelector = jest.requireMock('@core/hooks/redux').useAppSelector as jest.Mock;
const mockUseToolContext = useToolContext as jest.Mock;


describe('FileExplorerPanel', () => {
  // --- Test Data ---
  const nestingStringInput = `
test_folder_root{
	!@#$%^&().png
	1.png
	Frog Image Duplicate.png
	Testing a longer image filename 123456789000.png
	Test Folder Sub 1{
		!@#$%^&().png
		1.png
		Frog Image Duplicate.png
		Testing a longer image filename 123456789000.png
		Test Folder sub 2{
			1.png
			Frog Image Duplicate.png
			test folder sub 2 testing a longer image filename 123456789000.png
			Test folder sub 2.png
		}	
	}
}
  `.trim();

  const initialParsedStructure = parseNestingStructure(nestingStringInput);
  // --- End Test Data ---

  let mockOpenFolderDialogFn = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks(); // Clear all mocks, including dispatch

    mockOpenFolderDialogFn = jest.fn(); // Reset this specifically if needed for different behaviors

    mockUseImageUpload.mockReturnValue({
      isUploading: false,
      uploadProgressPercent: 0,
      getRootProps: jest.fn(() => ({ style: {} })), // Added style for dropzone
      openFileDialog: jest.fn(),
      openFolderDialog: mockOpenFolderDialogFn, // Use the specific mock instance
      getInputProps: jest.fn(() => ({})),
      getFolderInputProps: jest.fn(() => ({})),
      // Simulate that useImageUpload might internally dispatch fetchAllImages or similar upon completion
      // For this test, we'll handle the tree update directly via useFileExplorerTree mock.
    });

    // Initial state for useFileExplorerTree (empty)
    mockUseFileExplorerTree.mockReturnValue({
      flattenedData: [],
      treeData: [],
      sortOrder: 'asc',
      handleFolderToggle: jest.fn(),
      handleSortToggle: jest.fn(),
      expandedFolders: new Set(),
    });
    
    mockUseAppSelector.mockImplementation(selectorFn => {
      const state = {
        imageList: {...mockImageListInitialState, images: [] }, // Start with no images in Redux state
        currentImage: mockCurrentImageInitialState,
        folderMeasurement: mockFolderMeasurementInitialState,
        app: mockAppInitialState,
        auth: mockAuthInitialState,
      };
      return selectorFn(state);
    });
    
    mockUseToolContext.mockReturnValue({
      activeToolType: 'select', setActiveToolType: jest.fn(),
      showMagnifier: false, setShowMagnifier: jest.fn(),
      magnifierPosition: {x:0, y:0}, setMagnifierPosition: jest.fn(),
      magnifierPixelValue: null, setMagnifierPixelValue: jest.fn(),
    });

    // Spy on actions that might be dispatched by the component itself
    // These are spied on, not given mockReturnValue, so we can check if they are called.
    jest.spyOn(imageListSliceActions, 'fetchAllImages');
    jest.spyOn(imageListSliceActions, 'deleteImages');
    jest.spyOn(imageListSliceActions, 'renameImage');
    jest.spyOn(imageListSliceActions, 'setSelectedFolder');
    jest.spyOn(imageListSliceActions, 'clearFolderSelection');
    jest.spyOn(imageListSliceActions, 'fetchFolderItems');
    jest.spyOn(currentImageSliceActions, 'setCurrentImage');
    jest.spyOn(currentImageSliceActions, 'fetchMeasurementsForImage');
    jest.spyOn(folderMeasurementSliceActions, 'fetchFolderMeasurements');
  });


  test('Directory Upload Nesting Test', async () => {
    jest.useFakeTimers(); 

    const panelRef = React.createRef<FileExplorerPanelHandle>();
    let rendered: ReturnType<typeof renderWithProviders>;

    // This function will be called ONCE by triggerUploadFolder
    mockOpenFolderDialogFn.mockImplementationOnce(() => { 
      mockUseFileExplorerTree.mockReturnValue({
        flattenedData: initialParsedStructure.flattenedData,
        treeData: initialParsedStructure.treeData,
        sortOrder: 'asc',
        handleFolderToggle: jest.fn(), 
        handleSortToggle: jest.fn(),
        expandedFolders: new Set(initialParsedStructure.allFolderNodeIds),
      });
      mockUseAppSelector.mockImplementation(selectorFn => {
        const state = {
          imageList: { ...mockImageListInitialState, images: initialParsedStructure.allImageIds.map(id => {
            const flatItem = initialParsedStructure.flattenedData.find(f => f.node.image?.id === id);
            return flatItem!.node.image!;
          }) },
          currentImage: mockCurrentImageInitialState,
          folderMeasurement: mockFolderMeasurementInitialState,
          app: mockAppInitialState,
          auth: mockAuthInitialState,
        };
        return selectorFn(state);
      });

      if (rendered) { 
        act(() => {
          const latestImageListState = { 
            ...mockImageListInitialState, 
            images: initialParsedStructure.allImageIds.map(id => {
              const flatItem = initialParsedStructure.flattenedData.find(f => f.node.image?.id === id);
              return flatItem!.node.image!;
            })
          };
          rendered.rerender(
            <Provider store={mockStore({ 
              imageList: latestImageListState, 
              currentImage: mockCurrentImageInitialState, 
              folderMeasurement: mockFolderMeasurementInitialState, 
              app: mockAppInitialState, 
              auth: mockAuthInitialState 
            })}>
              <FileExplorerPanel ref={panelRef} />
            </Provider>
          );
        });
        jest.runOnlyPendingTimers(); 
      }
    });
    
    // Initial mocks before render: Ensure FileExplorerPanel starts empty
    mockUseFileExplorerTree.mockReturnValue({ 
      flattenedData: [], 
      treeData: [], 
      sortOrder: 'asc', 
      handleFolderToggle: jest.fn(), 
      handleSortToggle: jest.fn(), 
      expandedFolders: new Set() 
    });
    mockUseAppSelector.mockImplementation(selectorFn => selectorFn({ 
        imageList: { ...mockImageListInitialState, images: [] }, 
        currentImage: mockCurrentImageInitialState,
        folderMeasurement: mockFolderMeasurementInitialState,
        app: mockAppInitialState,
        auth: mockAuthInitialState
    }));

    rendered = renderWithProviders(<FileExplorerPanel ref={panelRef} />);    
    expect(screen.queryByText('test_folder_root')).not.toBeInTheDocument();

    act(() => {
      panelRef.current?.triggerUploadFolder(); // This invokes the mockImplementationOnce
    });

    await waitFor(() => { expect(screen.getByText('test_folder_root')).toBeInTheDocument(); });

    for (const item of initialParsedStructure.flattenedData) {
      await waitFor(() => {
        const elements = screen.getAllByText(item.name);
        expect(elements.length).toBeGreaterThan(0);
      });
    }
    const subFolder1 = screen.getByText('Test Folder Sub 1');
    expect(subFolder1).toBeInTheDocument();
    const subFolder2 = screen.getByText('Test Folder sub 2');
    expect(subFolder2).toBeInTheDocument();
    const deepFile = initialParsedStructure.flattenedData.find(it => it.name === 'test folder sub 2 testing a longer image filename 123456789000.png');
    expect(deepFile).toBeDefined();
    if (deepFile) { expect(screen.getByText(deepFile.name)).toBeInTheDocument(); }

    jest.useRealTimers(); // Restore real timers
  });

  // --- Deletion Tests --- 
  describe('FileExplorerPanel Deletion Tests', () => {
    jest.useFakeTimers(); // Use fake timers for all deletion tests

    let currentTreeData: TreeNode[];
    let currentFlattenedData: FlatTreeItem[];
    let currentImageList: ImageMetadata[];
    let panelRef: React.RefObject<FileExplorerPanelHandle>;
    let renderedResult: ReturnType<typeof renderWithProviders>;

    const deepCopy = <T extends unknown>(obj: T): T => JSON.parse(JSON.stringify(obj));

    const updateMocksWithCurrentData = () => {
      mockUseFileExplorerTree.mockReturnValue({
        flattenedData: deepCopy(currentFlattenedData),
        treeData: deepCopy(currentTreeData),
        sortOrder: 'asc',
        handleFolderToggle: jest.fn(),
        handleSortToggle: jest.fn(),
        expandedFolders: new Set(currentFlattenedData.filter(f => f.node.type === 'folder').map(f => f.node.id)),
      });
      mockUseAppSelector.mockImplementation(selectorFn => {
        const state = {
          imageList: { ...mockImageListInitialState, images: deepCopy(currentImageList) },
          currentImage: mockCurrentImageInitialState,
          folderMeasurement: mockFolderMeasurementInitialState,
          app: mockAppInitialState,
          auth: mockAuthInitialState,
        };
        return selectorFn(state);
      });
      act(() => {
        if (renderedResult) {
          renderedResult.rerender(
            <Provider store={mockStore({ imageList: { ...mockImageListInitialState, images: deepCopy(currentImageList) }})}>
              <FileExplorerPanel ref={panelRef} />
            </Provider>
          );
        }
      });
      jest.runOnlyPendingTimers(); // Add timer flush here
    };

    const performDelete = (itemToDeleteId: string) => {
      const itemInFlatList = currentFlattenedData.find(f => f.id === itemToDeleteId);
      if (!itemInFlatList) return []; 

      const nodeToDelete = itemInFlatList.node;
      let imageIdsAffectedByDelete: string[] = [];
      const descendantIdsToDelete = new Set<string>();

      function collectDescendantInfo(currentNodeId: string) {
        descendantIdsToDelete.add(currentNodeId);
        const node = currentFlattenedData.find(f=>f.id === currentNodeId)?.node;
        if(node?.type === 'file' && node.image) {
          imageIdsAffectedByDelete.push(node.image.id);
        }
        currentFlattenedData.forEach(childItem => {
          if (childItem.parentId === currentNodeId) {
            collectDescendantInfo(childItem.id);
          }
        });
      }
      collectDescendantInfo(nodeToDelete.id);

      currentFlattenedData = currentFlattenedData.filter(f => !descendantIdsToDelete.has(f.id));
      currentImageList = currentImageList.filter(img => !imageIdsAffectedByDelete.includes(img.id));
      
      const buildTreeFromFlat = (flatData: FlatTreeItem[], parentId: string | null = null): TreeNode[] => {
        return flatData
          .filter(item => item.parentId === parentId)
          .map(item => ({
            ...item.node, 
            children: item.node.type === 'folder' ? buildTreeFromFlat(flatData, item.id) : undefined,
          }));
      };
      currentTreeData = buildTreeFromFlat(currentFlattenedData);

      updateMocksWithCurrentData();
      return imageIdsAffectedByDelete.filter((id, index, self) => self.indexOf(id) === index); // Unique IDs
    };

    beforeEach(async () => {
      panelRef = React.createRef<FileExplorerPanelHandle>();
      currentTreeData = deepCopy(initialParsedStructure.treeData);
      currentFlattenedData = deepCopy(initialParsedStructure.flattenedData);
      currentImageList = deepCopy(initialParsedStructure.allImageIds.map(id => {
        const flatItem = initialParsedStructure.flattenedData.find(f => f.node.image?.id === id);
        return flatItem!.node.image!;
      }));

      mockOpenFolderDialogFn.mockImplementationOnce(() => {
        updateMocksWithCurrentData(); // Use this to set the initial full tree
      });
      
      mockUseImageUpload.mockReturnValue({
        isUploading: false, uploadProgressPercent: 0, getRootProps: jest.fn(() => ({ style:{} })), openFileDialog: jest.fn(),
        openFolderDialog: mockOpenFolderDialogFn, getInputProps: jest.fn(() => ({})), getFolderInputProps: jest.fn(() => ({}))
      });
      mockUseFileExplorerTree.mockReturnValue({ flattenedData: [], treeData: [], sortOrder: 'asc', handleFolderToggle: jest.fn(), handleSortToggle: jest.fn(), expandedFolders: new Set() });
      mockUseAppSelector.mockImplementation(selectorFn => selectorFn({ imageList: {...mockImageListInitialState, images: []}, currentImage: mockCurrentImageInitialState, folderMeasurement: mockFolderMeasurementInitialState, app: mockAppInitialState, auth: mockAuthInitialState }));

      renderedResult = renderWithProviders(<FileExplorerPanel ref={panelRef} />);
      act(() => { panelRef.current?.triggerUploadFolder(); });
      await waitFor(() => { 
        if (initialParsedStructure.treeData.length > 0) {
          expect(screen.getByText(initialParsedStructure.treeData[0].name)).toBeInTheDocument(); 
        } else {
          // Handle case where initial structure might be empty for some reason, though not for this test
          expect(screen.getByText(/Drag 'n' drop some files here/i)).toBeInTheDocument();
        }
      });
    });

    test('Scenario 1: Delete files one by one, then folders, bottom-up', async () => {
      const itemsToDeleteOrder = [...currentFlattenedData] // Operate on a copy of the current state for ordering
        .sort((a, b) => {
          if (a.depth !== b.depth) return b.depth - a.depth; // Deepest first
          if (a.node.type === 'file' && b.node.type !== 'file') return -1; // Files before folders at same depth
          if (a.node.type !== 'file' && b.node.type === 'file') return 1;  // Folders after files at same depth
          return 0;
        })
        .map(item => item.id);

      for (const itemId of itemsToDeleteOrder) {
        const itemBeforeDelete = currentFlattenedData.find(f => f.id === itemId);
        if (!itemBeforeDelete) continue; 

        // Simulate user right-clicking and selecting delete from ContextMenu.
        // This would normally set contextMenu state and then call handleDeleteNode internally.
        // Here, we directly call performDelete and then check for dispatch.
        // The FileExplorerPanel's handleDeleteNode -> collectImageIds -> dispatch(deleteImages(ids))
        
        // We are testing the component's reaction to data changes and its dispatch calls.
        // The actual deletion logic is mocked by performDelete updating the data source for hooks.

        const dispatchedImageIds = performDelete(itemId);

        if (dispatchedImageIds && dispatchedImageIds.length > 0) {
            // The component should dispatch deleteImages with these IDs.
            // This requires the FileExplorerPanel to actually call dispatch.
            // For this test, we assume if we were to simulate the click that leads to deletion,
            // it would use these IDs. For a more integrated test, we'd need to simulate context menu clicks.
             expect(mockDispatch).toHaveBeenCalledWith(imageListSliceActions.deleteImages(dispatchedImageIds));
             mockDispatch.mockClear(); // Clear for next iteration
        }

        await waitFor(() => {
          expect(screen.queryByText(itemBeforeDelete.name)).not.toBeInTheDocument();
        });
      }

      await waitFor(() => {
        // Assuming an empty state message is shown
        expect(screen.getByText(/Drag 'n' drop some files here/i)).toBeInTheDocument();
        // Also check that currentFlattenedData is empty
        expect(currentFlattenedData.length).toBe(0);
      });
    });

    test('Scenario 2: Delete all folders, bottom-up', async () => {
      let foldersToDelete = currentFlattenedData
        .filter(item => item.node.type === 'folder')
        .sort((a, b) => b.depth - a.depth) // Deepest first
        .map(item => item.id);

      while (foldersToDelete.length > 0) {
        const folderIdToDelete = foldersToDelete[0]; // Get the current deepest folder
        const folderBeforeDelete = currentFlattenedData.find(f => f.id === folderIdToDelete);

        if (!folderBeforeDelete) {
          // Folder might have been deleted as a child of another folder, refresh list and continue
          foldersToDelete = currentFlattenedData
            .filter(item => item.node.type === 'folder')
            .sort((a, b) => b.depth - a.depth)
            .map(item => item.id);
          if (foldersToDelete.length === 0) break;
          continue;
        }

        const dispatchedImageIds = performDelete(folderIdToDelete);

        if (dispatchedImageIds && dispatchedImageIds.length > 0) {
          expect(mockDispatch).toHaveBeenCalledWith(imageListSliceActions.deleteImages(dispatchedImageIds));
          mockDispatch.mockClear();
        }

        await waitFor(() => {
          expect(screen.queryByText(folderBeforeDelete.name)).not.toBeInTheDocument();
        });

        // Refresh the list of folders to delete for the next iteration
        foldersToDelete = currentFlattenedData
          .filter(item => item.node.type === 'folder')
          .sort((a, b) => b.depth - a.depth)
          .map(item => item.id);
      }

      await waitFor(() => {
        expect(screen.getByText(/Drag 'n' drop some files here/i)).toBeInTheDocument();
        expect(currentFlattenedData.length).toBe(0);
        expect(currentImageList.length).toBe(0);
      });
    });

    test('Scenario 3: Random delete until empty', async () => {
      while (currentFlattenedData.length > 0) {
        const randomIndex = Math.floor(Math.random() * currentFlattenedData.length);
        const itemToDelete = currentFlattenedData[randomIndex];

        if (!itemToDelete) continue; // Should not happen if length > 0

        const dispatchedImageIds = performDelete(itemToDelete.id);

        if (dispatchedImageIds && dispatchedImageIds.length > 0) {
          expect(mockDispatch).toHaveBeenCalledWith(imageListSliceActions.deleteImages(dispatchedImageIds));
          mockDispatch.mockClear();
        }

        await waitFor(() => {
          expect(screen.queryByText(itemToDelete.name)).not.toBeInTheDocument();
        });
      }

      await waitFor(() => {
        expect(screen.getByText(/Drag 'n' drop some files here/i)).toBeInTheDocument();
        expect(currentFlattenedData.length).toBe(0);
        expect(currentImageList.length).toBe(0);
      });
    });

    afterAll(() => {
        jest.useRealTimers(); // Restore real timers after all deletion tests
    });
  });
}); 