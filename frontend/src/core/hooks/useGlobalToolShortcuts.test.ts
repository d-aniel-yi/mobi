import { renderHook, act } from '@testing-library/react-hooks'; // For testing hooks
import { useGlobalToolShortcuts } from './useGlobalToolShortcuts'; // Adjust path
import { ToolContext, ToolContextType } from '@core/components/layout/Layout'; // Adjust path
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store'; // For mocking Redux store
import React, { ReactNode, useRef } from 'react';

// Mock the Redux store and selectors
const mockStore = configureStore([]);
const mockSetActiveToolType = jest.fn();

// Default shortcuts for testing
const defaultTestShortcuts = {
  'select': 's',
  'pan': 'h',
  'crop': 'ctrl+c',
};

const createMockStore = (shortcuts: any) => mockStore({
  shortcuts: { shortcuts }, // Matches structure of RootState.shortcuts.shortcuts
});

// Wrapper component to provide context and store
const AllTheProviders: React.FC<{ store: any, children: ReactNode }> = ({ store, children }) => {
  return (
    <Provider store={store}>
      <ToolContext.Provider value={{ setActiveToolType: mockSetActiveToolType } as any}>
        {children}
      </ToolContext.Provider>
    </Provider>
  );
};


describe('useGlobalToolShortcuts', () => {
  let store: any;
  // const targetRef = { current: document.createElement('div') }; // targetRef is no longer used

  // Helper to dispatch keydown event
  const dispatchKeyDown = (key: string, options: { ctrlKey?: boolean, shiftKey?: boolean, altKey?: boolean, target?: HTMLElement } = {}) => {
    const event = new KeyboardEvent('keydown', {
      key,
      ctrlKey: !!options.ctrlKey,
      shiftKey: !!options.shiftKey,
      altKey: !!options.altKey,
      bubbles: true,
      cancelable: true,
    });
    // If a specific target is given (e.g. an input), dispatch on it. Otherwise, document.
    const dispatchTarget = options.target || document;
    act(() => { // Ensure updates related to event dispatch are processed
        dispatchTarget.dispatchEvent(event);
    });
    return event; // Return event to check preventDefault etc.
  };

  beforeEach(() => {
    mockSetActiveToolType.mockClear();
    store = createMockStore(defaultTestShortcuts);
    // No need to manage a targetRef in the DOM anymore
  });

  afterEach(() => {
     // No targetRef to clean up
  });

  test('should activate tool on matching shortcut', () => {
    renderHook(() => useGlobalToolShortcuts({}), {
      wrapper: ({ children }) => <AllTheProviders store={store}>{children}</AllTheProviders>,
    });

    // No specific focus needed, should work globally
    dispatchKeyDown('s');
    expect(mockSetActiveToolType).toHaveBeenCalledWith('select');
  });

  test('should activate tool with modifier keys', () => {
     renderHook(() => useGlobalToolShortcuts({}), {
      wrapper: ({ children }) => <AllTheProviders store={store}>{children}</AllTheProviders>,
    });
    const event = dispatchKeyDown('c', { ctrlKey: true });
    expect(mockSetActiveToolType).toHaveBeenCalledWith('crop');
    expect(event.defaultPrevented).toBe(true); // Check preventDefault
  });

  test('should not activate tool if shortcut is disabled', () => {
    renderHook(() => useGlobalToolShortcuts({ disabled: true }), {
      wrapper: ({ children }) => <AllTheProviders store={store}>{children}</AllTheProviders>,
    });
    dispatchKeyDown('s');
    expect(mockSetActiveToolType).not.toHaveBeenCalled();
  });

  test('should not activate tool if focus is in an input field', () => {
    renderHook(() => useGlobalToolShortcuts({}), {
      wrapper: ({ children }) => <AllTheProviders store={store}>{children}</AllTheProviders>,
    });

    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);
    input.focus(); // Focus the input

    dispatchKeyDown('s', { target: input });
    expect(mockSetActiveToolType).not.toHaveBeenCalled();

    document.body.removeChild(input);
  });

  test('should allow standard editing shortcuts (Ctrl+C) in input field', () => {
    renderHook(() => useGlobalToolShortcuts({}), {
      wrapper: ({ children }) => <AllTheProviders store={store}>{children}</AllTheProviders>,
    });
    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);
    input.focus();

    // 'ctrl+c' is a shortcut for 'crop' tool but should be allowed for text editing
    const event = dispatchKeyDown('c', { ctrlKey: true, target: input });
    expect(mockSetActiveToolType).not.toHaveBeenCalled(); // Should not call tool activation
    expect(event.defaultPrevented).toBe(false); // Should not preventDefault for text editing

    document.body.removeChild(input);
  });

  // This test is no longer valid as the hook is global and not restricted by a targetRef.
  // test('should not activate tool if focus is outside targetRef', () => { ... });

  test('should correctly format various key events for matching', () => {
    // This part tests the internal formatShortcutKey logic via the hook's behavior
    // More direct tests of formatShortcutKey could be in its own file if exported
    const specialCharStore = createMockStore({ 'tool1': 'Ctrl+Shift+@', 'tool2': 'Alt+ArrowDown' });
    renderHook(() => useGlobalToolShortcuts({}), {
      wrapper: ({ children }) => <AllTheProviders store={specialCharStore}>{children}</AllTheProviders>,
    });
    
    dispatchKeyDown('@', { ctrlKey: true, shiftKey: true });
    expect(mockSetActiveToolType).toHaveBeenCalledWith('tool1');
    mockSetActiveToolType.mockClear();

    dispatchKeyDown('ArrowDown', { altKey: true });
    expect(mockSetActiveToolType).toHaveBeenCalledWith('tool2');
  });
});
