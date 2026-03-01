import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import DataVisualizationPanel from './DataVisualizationPanel'; // Adjust import path if needed
import { Measurement, MeasurementType } from '@app-types/measurement';
import { ContourProfileResponse, IntensityProfileResponse } from '@app-types/plot';
import * as api from '@services/api'; // To mock fetch functions
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import { ImageMetadata } from '@app-types/image'; // Changed from ImageFile to ImageMetadata

// Mock ResizeObserver
class MockResizeObserver {
  observe = jest.fn();
  unobserve = jest.fn();
  disconnect = jest.fn();
  constructor(callback: ResizeObserverCallback) {}
}
global.ResizeObserver = MockResizeObserver;

// Mock API services
jest.mock('@services/api', () => ({
  fetchIntensityProfile: jest.fn(),
  fetchContourProfile: jest.fn(),
}));

// Minimal mock for currentImage slice
const mockCurrentImageInitialState: { currentImage: ImageMetadata | null, loading: boolean, error: string | null } = {
  currentImage: {
    id: 'img-1',
    name: 'Test Image',
    filename: '/test/image.png',
    created_at: new Date().toISOString(),
    user_id: 'user-1',
    width: 100,
    height: 100,
    mime_type: 'image/png',
    file_size: 1024,
    path: '/uploads/test/image.png',
  },
  loading: false,
  error: null,
};

const currentImageSlice = createSlice({
  name: 'currentImage',
  initialState: mockCurrentImageInitialState,
  reducers: {}, // No reducers needed for this mock
});

const mockStore = (preloadedState?: any) => {
  return configureStore({
    reducer: {
      currentImage: currentImageSlice.reducer,
      // Add other reducers if your component/hooks use them
    },
    preloadedState,
  });
};

// Custom render function to include Redux provider
const renderWithProviders = (
  ui: React.ReactElement,
  {
    preloadedState = { currentImage: mockCurrentImageInitialState }, // Default preloaded state
    store = mockStore(preloadedState),
    ...renderOptions
  }: any = {}
) => {
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <Provider store={store}>{children}</Provider>;
  }
  return { store, ...render(ui, { wrapper: Wrapper, ...renderOptions }) };
};

// jest.mock('recharts', () => {
//   const OriginalRecharts = jest.requireActual('recharts');
//   return {
//     ...OriginalRecharts,
//     ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="responsive-container">{children}</div>,
//     LineChart: ({ children }: { children: React.ReactNode }) => <div data-testid="line-chart">{children}</div>,
//     XAxis: () => <div data-testid="x-axis" />,
//     YAxis: () => <div data-testid="y-axis" />,
//     CartesianGrid: () => <div data-testid="cartesian-grid" />,
//     Tooltip: () => <div data-testid="tooltip" />,
//     Legend: () => <div data-testid="legend" />,
//     Line: () => <div data-testid="line" />,
//     ReferenceArea: () => <div data-testid="reference-area" />,
//   };
// });

const mockPathMeasurement: Measurement = {
  id: 'path-meas-1',
  image_id: 'img-1',
  measurement_type: 'path',
  label: 'Test Path',
  points: [{ x: 10, y: 20 }, { x: 30, y: 40 }],
  value: 0, // Not used by contour plot directly
  unit: 'px', // Not used by contour plot directly
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  user_id: 'user-1',
  control_points: [],
  tool_mode: 'standard',
  color: '#FF0000', // Added color
};

const mockDistanceMeasurement: Measurement = {
  id: 'dist-meas-1',
  image_id: 'img-2', // Note: this might need to match the mockCurrentImage.id if calibration logic depends on it.
  measurement_type: 'distance',
  label: 'Test Distance',
  points: [{ x: 5, y: 15 }, { x: 25, y: 35 }],
  value: 25,
  unit: 'px',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  user_id: 'user-1',
  control_points: [],
  tool_mode: 'standard',
  color: '#00FF00', // Added color
};

const mockContourData: ContourProfileResponse = {
  profile: [{ x: 10, y: 20 }, { x: 30, y: 40 }],
  x_axis_unit: 'mm',
  y_axis_unit: 'mm',
};

const mockIntensityData: IntensityProfileResponse = {
  profile: [{ distance: 0, intensity: 100 }, { distance: 10, intensity: 150 }],
  x_axis_unit: 'px',
  y_axis_label: 'Grayscale Intensity',
  original_start_x: 0,
  original_end_x: 10,
};

describe('DataVisualizationPanel', () => {
  beforeEach(() => {
    // Reset mocks before each test
    (api.fetchIntensityProfile as jest.Mock).mockClear();
    (api.fetchContourProfile as jest.Mock).mockClear();
  });

  it('should show "X/Y Contour Plot" option for PATH measurement', async () => {
    (api.fetchContourProfile as jest.Mock).mockResolvedValue({ success: true, data: mockContourData });
    renderWithProviders(<DataVisualizationPanel selectedMeasurement={mockPathMeasurement} selectionStatus="single" />);
    
    fireEvent.mouseDown(screen.getByLabelText(/Plot Type/i)); // Open the select dropdown
    
    await waitFor(() => {
      expect(screen.getByText('X/Y Contour Plot')).toBeInTheDocument();
    });
  });

  it('should automatically call fetchContourProfile when a PATH measurement is initially selected', async () => {
    (api.fetchContourProfile as jest.Mock).mockResolvedValue({ success: true, data: mockContourData });
    
    renderWithProviders(<DataVisualizationPanel selectedMeasurement={mockPathMeasurement} selectionStatus="single" />);

    // The useEffect that fetches data should be triggered on initial render for a PATH measurement,
    // as 'xyContour' is typically the default/only plot type available and selected for it.
    await waitFor(() => {
      expect(api.fetchContourProfile).toHaveBeenCalledWith(mockPathMeasurement.image_id, mockPathMeasurement.id);
    });
    // No need to interact with the dropdown for this specific test case of *automatic* fetching.
  });

  it('should call fetchIntensityProfile when measurement type is DISTANCE', async () => {
    (api.fetchIntensityProfile as jest.Mock).mockResolvedValue({ success: true, data: mockIntensityData });
    
    renderWithProviders(<DataVisualizationPanel selectedMeasurement={mockDistanceMeasurement} selectionStatus="single" />);

    // The useEffect for fetching data should be triggered.
    // For distance, it should default to 'grayscaleIntensity' or similar.
    await waitFor(() => {
      expect(api.fetchIntensityProfile).toHaveBeenCalledWith(mockDistanceMeasurement.image_id, mockDistanceMeasurement.id);
    });
  });
  
  it('should attempt to render contour data when fetched', async () => {
    (api.fetchContourProfile as jest.Mock).mockResolvedValue({ success: true, data: mockContourData });
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {}); // Spy on console.log and mock implementation
    
    renderWithProviders(<DataVisualizationPanel selectedMeasurement={mockPathMeasurement} selectionStatus="single" />);

    await waitFor(() => {
      // Check if fetchContourProfile was called (it should be by default for PATH)
      expect(api.fetchContourProfile).toHaveBeenCalledWith(mockPathMeasurement.image_id, mockPathMeasurement.id);
    });

    // We'll keep the consoleSpy for now, but also consider checking for Recharts elements if this is insufficient.
    // Example: More robust check (if Recharts isn't heavily mocked)
    // await screen.findByTestId('line-chart'); // Assuming LineChart renders something identifiable

    consoleSpy.mockRestore();
  });

  it('should copy contour data to CSV when "Copy to CSV" is clicked', async () => {
    (api.fetchContourProfile as jest.Mock).mockResolvedValue({ success: true, data: mockContourData });
    
    // Mock navigator.clipboard.writeText
    const mockWriteText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: mockWriteText },
      configurable: true,
      writable: true
    });

    renderWithProviders(<DataVisualizationPanel selectedMeasurement={mockPathMeasurement} selectionStatus="single" />);

    // Wait for data to be fetched and plot type to be selected (xyContour is default for PATH)
    await waitFor(() => {
      expect(api.fetchContourProfile).toHaveBeenCalled();
    });

    // Ensure the "Copy to CSV" button is enabled (data is loaded)
    const copyButton = screen.getByRole('button', { name: /Copy to CSV/i });
    expect(copyButton).not.toBeDisabled();
    
    fireEvent.click(copyButton);
    
    // The component calculates derivedContourDisplayData.
    // If currentImage.scale_pixels etc. are null/undefined in mockCurrentImageInitialState,
    // it will use pixel units. The mockContourData has x_axis_unit: 'mm'.
    // The CSV export logic in the component:
    // headers = [`x (${displayXUnit})`, `y (${displayYUnit})`];
    // If calibration is applied, units might change. If not, it defaults to contourPlotData units.
    // Let's assume no calibration data in the mock store for currentImage, so displayXUnit/YUnit = 'mm'.
    const expectedCSV = `x (mm),y (mm)
10.00,20.00
30.00,40.00`;


    await waitFor(() => {
      expect(mockWriteText).toHaveBeenCalledWith(expectedCSV);
    });
    
    // Check for success message
    expect(await screen.findByText('Plot data copied to clipboard!')).toBeInTheDocument();
  });

  it('should switch between fetching contour and intensity profiles when measurement changes', async () => {
    // Initial render with PATH measurement
    (api.fetchContourProfile as jest.Mock).mockResolvedValue({ success: true, data: mockContourData });
    renderWithProviders( // Removed 'const { rerender } = ' as it's not always necessary for this pattern
      <DataVisualizationPanel selectedMeasurement={mockPathMeasurement} selectionStatus="single" />
    );

    await waitFor(() => {
      expect(api.fetchContourProfile).toHaveBeenCalledWith(mockPathMeasurement.image_id, mockPathMeasurement.id);
    });
    expect(api.fetchIntensityProfile).not.toHaveBeenCalled();

    (api.fetchContourProfile as jest.Mock).mockClear(); // Clear after initial call

    // Rerender with DISTANCE measurement
    (api.fetchIntensityProfile as jest.Mock).mockResolvedValue({ success: true, data: mockIntensityData });
    
    const newStore = mockStore({
        currentImage: {
            ...mockCurrentImageInitialState,
            // Ensure currentImage and its id match the measurement if relevant for effects
            currentImage: { ...(mockCurrentImageInitialState.currentImage as ImageMetadata), id: mockDistanceMeasurement.image_id } 
        }
    });

    renderWithProviders( // Use renderWithProviders for the rerender part too
      <DataVisualizationPanel selectedMeasurement={mockDistanceMeasurement} selectionStatus="single" />,
      { store: newStore } // Pass the new store or a store configured for this part of the test
    );


    await waitFor(() => {
      expect(api.fetchIntensityProfile).toHaveBeenCalledWith(mockDistanceMeasurement.image_id, mockDistanceMeasurement.id);
    });
    expect(api.fetchContourProfile).not.toHaveBeenCalled(); // Should not be called for distance
  });

});