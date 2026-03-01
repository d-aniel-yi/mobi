import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import ShortcutInput from './ShortcutInput'; // Adjust path

// Mock the formatShortcutKey helper if it's complex or to control its output directly
// For this test, we'll assume the actual formatShortcutKey is used.

describe('ShortcutInput', () => {
  const mockOnSetShortcut = jest.fn();
  const defaultProps = {
    toolId: 'pan',
    toolLabel: 'Pan Tool',
    currentShortcut: 'h',
    onSetShortcut: mockOnSetShortcut,
    allShortcuts: { 'pan': 'h', 'select': 's' },
  };

  beforeEach(() => {
    mockOnSetShortcut.mockClear();
  });

  test('renders tool label and current shortcut', () => {
    render(<ShortcutInput {...defaultProps} />);
    expect(screen.getByText('Pan Tool')).toBeInTheDocument();
    expect(screen.getByDisplayValue('h')).toBeInTheDocument(); // TextField value
  });

  test('renders "None" if currentShortcut is undefined', () => {
    render(<ShortcutInput {...defaultProps} currentShortcut={undefined} />);
    expect(screen.getByDisplayValue('None')).toBeInTheDocument();
  });

  test('clicking "Change" button enters recording mode', () => {
    render(<ShortcutInput {...defaultProps} />);
    const changeButton = screen.getByRole('button', { name: /change/i });
    fireEvent.click(changeButton);
    expect(screen.getByDisplayValue('Press a key...')).toBeInTheDocument();
    expect(changeButton).toHaveTextContent('Cancel');
  });

  test('clicking "Cancel" button exits recording mode', () => {
    render(<ShortcutInput {...defaultProps} />);
    const changeButton = screen.getByRole('button', { name: /change/i });
    fireEvent.click(changeButton); // Enter recording
    expect(screen.getByDisplayValue('Press a key...')).toBeInTheDocument();
    fireEvent.click(changeButton); // Click again to cancel
    expect(screen.getByDisplayValue('h')).toBeInTheDocument(); // Reverts to original
    expect(changeButton).toHaveTextContent('Change');
  });

  test('records and calls onSetShortcut on valid key press', () => {
    render(<ShortcutInput {...defaultProps} />);
    const changeButton = screen.getByRole('button', { name: /change/i });
    fireEvent.click(changeButton); // Enter recording

    // Simulate key press
    act(() => {
      // The event listener is on `document` in ShortcutInput
      const keyEvent = new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true });
      document.dispatchEvent(keyEvent);
    });

    expect(mockOnSetShortcut).toHaveBeenCalledWith('pan', 'P');
    expect(screen.getByDisplayValue('P')).toBeInTheDocument(); // UI updates
    expect(screen.getByRole('button', { name: /change/i })).toBeInTheDocument(); // Back to "Change"
  });

  test('records shortcut with modifier keys', () => {
    render(<ShortcutInput {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /change/i }));
    act(() => {
      const keyEvent = new KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
      document.dispatchEvent(keyEvent);
    });
    expect(mockOnSetShortcut).toHaveBeenCalledWith('pan', 'Ctrl+Shift+K');
    expect(screen.getByDisplayValue('Ctrl+Shift+K')).toBeInTheDocument();
  });

  test('displays error on conflicting shortcut', () => {
    render(<ShortcutInput {...defaultProps} allShortcuts={{ ...defaultProps.allShortcuts, 'crop': 's' }} />);
    fireEvent.click(screen.getByRole('button', { name: /change/i }));
    act(() => {
      // 's' is already used by 'select' in defaultProps.allShortcuts
      const keyEvent = new KeyboardEvent('keydown', { key: 's', bubbles: true, cancelable: true });
      document.dispatchEvent(keyEvent);
    });
    expect(mockOnSetShortcut).not.toHaveBeenCalled();
    expect(screen.getByText(/shortcut "S" is already in use/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('h')).toBeInTheDocument(); // Reverts to original on error
  });

  test('does not set shortcut if only modifier is pressed (e.g., Shift)', () => {
    render(<ShortcutInput {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /change/i }));
    act(() => {
      const keyEvent = new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true, cancelable: true });
      document.dispatchEvent(keyEvent);
    });
    expect(mockOnSetShortcut).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('h')).toBeInTheDocument(); // Reverts
    expect(screen.getByText(/invalid shortcut/i)).toBeInTheDocument();
  });
});
