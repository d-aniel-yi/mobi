import { renderHook, act } from '@testing-library/react';
import { useMeasurementLifecycle } from './useMeasurementLifecycle';
import { useAppSelector } from '@core/hooks/redux';
import { selectIsMeasurementActive } from '@core/store/slices/currentImageSlice';
import { MeasurementType } from '@app-types/measurement';

// Mock Redux hooks
jest.mock('@core/hooks/redux', () => ({
  useAppSelector: jest.fn(),
}));

// Mock Redux selectors
jest.mock('@core/store/slices/currentImageSlice', () => ({
  selectIsMeasurementActive: jest.fn(),
}));

describe('useMeasurementLifecycle', () => {
  let mockUseAppSelector: jest.Mock;
  const mockDispatch = jest.fn();
  const mockOnCreateMeasurement = jest.fn();
  const mockFindSnapPoint = jest.fn();
  const mockIsShiftKeyPressedRef = { current: false };

  const defaultArgs = {
    activeTool: 'distance' as MeasurementType,
    pathToolMode: 'path' as 'path' | 'edge_path',
    polygonToolMode: 'polygon' as 'polygon' | 'edge_polygon',
    measurements: [],
    currentImageId: 'img1',
    calibration: null,
    isShiftKeyPressedRef: mockIsShiftKeyPressedRef,
    dispatch: mockDispatch,
    onCreateMeasurement: mockOnCreateMeasurement,
    findSnapPoint: mockFindSnapPoint,
    snapRadius: 10,
    graphParams: {},
  };

  beforeEach(() => {
    mockUseAppSelector = useAppSelector as jest.Mock;
    jest.clearAllMocks();
  });

  // Test Case 3.1
  it('should call resetDrawingState when isMeasurementActiveInStore becomes false and isDrawingInteraction is true', () => {
    // Initial state: measurement is active in store
    mockUseAppSelector.mockReturnValue(true);

    const { result, rerender } = renderHook(
        (props) => useMeasurementLifecycle(props), 
        { initialProps: defaultArgs }
    );

    // Spy on resetDrawingState. Cannot spy before it's created by the hook.
    // So we will spy on its effect by checking points and isDrawingInteraction state.
    // Or, more directly, mock the functions it calls internally if possible,
    // but here resetDrawingState is simple enough to check its outcome.

    // Simulate starting a drawing interaction
    act(() => {
      result.current.setIsDrawingInteraction(true);
      result.current.setPoints([{ x: 1, y: 1 }]); // Add a point to make isDrawingInteraction meaningful
    });

    expect(result.current.isDrawingInteraction).toBe(true);
    expect(result.current.points.length).toBe(1);

    // Now, simulate measurement cancellation in store
    mockUseAppSelector.mockReturnValue(false);
    rerender(defaultArgs); // Rerender to trigger useEffect with new selector value

    // Assert that resetDrawingState was effectively called
    expect(result.current.isDrawingInteraction).toBe(false);
    expect(result.current.points.length).toBe(0);
    expect(result.current._tempPoint).toBeNull(); // _tempPoint is the internal name for tempPoint in the hook
  });

  // Test Case 3.2
  it('should NOT call resetDrawingState if isDrawingInteraction is false, even if isMeasurementActiveInStore becomes false', () => {
     // Initial state: measurement is active in store
     mockUseAppSelector.mockReturnValue(true);

     const { result, rerender } = renderHook(
        (props) => useMeasurementLifecycle(props), 
        { initialProps: defaultArgs }
    );
 
    // Ensure isDrawingInteraction is false (default state)
    expect(result.current.isDrawingInteraction).toBe(false);
    // Add some points to ensure resetDrawingState would have an effect if called
     act(() => {
        result.current.setPoints([{x:1,y:1}]);
     });
    expect(result.current.points.length).toBe(1);


    // Simulate measurement cancellation in store
    mockUseAppSelector.mockReturnValue(false);
    rerender(defaultArgs);

    // Assert that resetDrawingState was NOT effectively called
    expect(result.current.isDrawingInteraction).toBe(false); // Should remain false
    expect(result.current.points.length).toBe(1); // Points should remain as they were not cleared
  });

  it('should NOT call resetDrawingState if isMeasurementActiveInStore remains true, even if isDrawingInteraction is true', () => {
    mockUseAppSelector.mockReturnValue(true); // Measurement active in store

    const { result, rerender } = renderHook(
        (props) => useMeasurementLifecycle(props), 
        { initialProps: defaultArgs }
    );

    act(() => {
      result.current.setIsDrawingInteraction(true);
      result.current.setPoints([{ x: 1, y: 1 }]);
    });

    expect(result.current.isDrawingInteraction).toBe(true);
    expect(result.current.points.length).toBe(1);

    // Rerender, but isMeasurementActiveInStore is still true
    rerender(defaultArgs);

    expect(result.current.isDrawingInteraction).toBe(true); // Should remain true
    expect(result.current.points.length).toBe(1); // Points should remain
  });
});
