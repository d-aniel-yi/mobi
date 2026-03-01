import { renderHook } from '@testing-library/react';
import { useCanvasKeyboardShortcuts } from './useCanvasKeyboardShortcuts';
import { useAppDispatch, useAppSelector } from './redux';
import {
  deleteMeasurements,
  cancelActiveMeasurement,
  selectIsMeasurementActive,
} from '@core/store/slices/currentImageSlice';
import { Measurement } from '@app-types/measurement';

// Mock Redux hooks
jest.mock('./redux', () => ({
  useAppDispatch: jest.fn(),
  useAppSelector: jest.fn(),
}));

// Mock Redux actions/selectors
jest.mock('@core/store/slices/currentImageSlice', () => ({
  deleteMeasurements: jest.fn(), // Keep other existing mocks if any
  cancelActiveMeasurement: jest.fn(),
  selectIsMeasurementActive: jest.fn(),
}));

describe('useCanvasKeyboardShortcuts', () => {
  let mockDispatch: jest.Mock;
  let mockUseAppSelector: jest.Mock;

  const mockSelectionContext = {
    selectedMeasurementIds: [] as string[],
    clearMeasurementSelection: jest.fn(),
  };
  const mockMeasurements: Measurement[] = [];
  const mockCurrentImageId = 'img1';
  const mockLastMouseSvgPos = { x: 0, y: 0 };
  const mockContainerRef = { current: document.createElement('div') };

  beforeEach(() => {
    mockDispatch = jest.fn();
    (useAppDispatch as jest.Mock).mockReturnValue(mockDispatch);
    mockUseAppSelector = useAppSelector as jest.Mock;
    // Focus the container element so that delete can be tested if needed
    mockContainerRef.current.focus(); 
  });

  afterEach(() => {
    jest.clearAllMocks();
    // Blur the container element
    if (document.activeElement === mockContainerRef.current) {
        (document.activeElement as HTMLElement).blur();
    }
  });

  const getHookResult = () => {
    const { result } = renderHook(() => useCanvasKeyboardShortcuts({
      selectionContext: mockSelectionContext,
      measurements: mockMeasurements,
      currentImageId: mockCurrentImageId,
      lastMouseSvgPos: mockLastMouseSvgPos,
      containerRef: mockContainerRef,
    }));
    return result.current;
  };

  // Test Case 1.1
  it('should dispatch cancelActiveMeasurement and preventDefault when Escape is pressed and a measurement is active', () => {
    mockUseAppSelector.mockImplementation(selector => {
      if (selector === selectIsMeasurementActive) {
        return true;
      }
      return undefined;
    });

    const { handleKeyDown } = getHookResult();
    const mockEvent = {
      key: 'Escape',
      preventDefault: jest.fn(),
      ctrlKey: false,
      metaKey: false,
    } as unknown as React.KeyboardEvent<Element>;

    handleKeyDown(mockEvent);

    expect(mockEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(cancelActiveMeasurement());
  });

  // Test Case 1.2
  it('should NOT dispatch cancelActiveMeasurement when Escape is pressed and no measurement is active', () => {
    mockUseAppSelector.mockImplementation(selector => {
      if (selector === selectIsMeasurementActive) {
        return false;
      }
      return undefined;
    });

    const { handleKeyDown } = getHookResult();
    const mockEvent = {
      key: 'Escape',
      preventDefault: jest.fn(),
      ctrlKey: false,
      metaKey: false,
    } as unknown as React.KeyboardEvent<Element>;

    handleKeyDown(mockEvent);

    expect(mockEvent.preventDefault).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  // Test Case 1.3
  it('should NOT dispatch cancelActiveMeasurement when a different key is pressed and a measurement is active', () => {
    mockUseAppSelector.mockImplementation(selector => {
      if (selector === selectIsMeasurementActive) {
        return true;
      }
      return undefined;
    });

    const { handleKeyDown } = getHookResult();
    const mockEvent = {
      key: 'a', // Different key
      preventDefault: jest.fn(),
      ctrlKey: false,
      metaKey: false,
    } as unknown as React.KeyboardEvent<Element>;

    handleKeyDown(mockEvent);

    expect(mockEvent.preventDefault).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
  });
  
  // Example of how other tests might exist (e.g., for delete)
  it('should dispatch deleteMeasurements when Delete is pressed and measurements are selected', () => {
    const localMockSelectionContext = {
        selectedMeasurementIds: ['m1'], // Has a selected measurement
        clearMeasurementSelection: jest.fn(),
    };

    const originalActiveElement = document.activeElement;
    // Mock document.activeElement to simulate focus within the container
    Object.defineProperty(document, 'activeElement', {
        value: mockContainerRef.current, // Make the container itself the active element
        writable: false,
        configurable: true,
    });

    try {
        const { result } = renderHook(() => useCanvasKeyboardShortcuts({
            selectionContext: localMockSelectionContext,
            measurements: mockMeasurements,
            currentImageId: mockCurrentImageId,
            lastMouseSvgPos: mockLastMouseSvgPos,
            containerRef: mockContainerRef,
        }));
        const { handleKeyDown } = result.current;

        const mockEvent = {
            key: 'Delete',
            preventDefault: jest.fn(),
            ctrlKey: false,
            metaKey: false,
        } as unknown as React.KeyboardEvent<Element>;

        // mockContainerRef.current.focus(); // Calling focus() in JSDOM might not reliably set document.activeElement

        handleKeyDown(mockEvent);
        
        expect(mockEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(deleteMeasurements).toHaveBeenCalledWith(['m1']);
        expect(mockDispatch).toHaveBeenCalledTimes(1);
        expect(localMockSelectionContext.clearMeasurementSelection).toHaveBeenCalledTimes(1);
    } finally {
        // Restore original activeElement
        Object.defineProperty(document, 'activeElement', {
            value: originalActiveElement,
            writable: false, // Match original writability if known, or true for safety
            configurable: true,
        });
    }
  });

});
