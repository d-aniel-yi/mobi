import { useEffect, useCallback, RefObject } from 'react';
import { useAppSelector } from '@core/hooks/redux';
import { useToolContext } from '@core/components/layout/Layout'; // For setActiveToolType
import { selectAllShortcuts } from '@core/store/slices/shortcutSlice';

// Helper to format key event to string (consistent with ShortcutInput)
const formatShortcutKey = (event: KeyboardEvent): string => {
  if (!event.key) return '';
  const parts = [];
  // Order: Ctrl, Alt, Shift, Key
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  const keyNameToAdd = event.key.toLowerCase();
  // Avoid adding modifiers if they are the key itself or represent the modifier key press
  if (keyNameToAdd !== 'control' && keyNameToAdd !== 'alt' && keyNameToAdd !== 'shift' && keyNameToAdd !== 'meta') {
    // For single characters, use uppercase. For others (like 'ArrowDown'), use as is.
    parts.push(event.key.length === 1 ? event.key.toUpperCase() : event.key);
  } else if (parts.length === 0 && ['control', 'alt', 'shift', 'meta'].includes(keyNameToAdd)) {
    // If ONLY a modifier key is pressed and released, formatShortcutKey might return just "Ctrl", "Alt", etc.
    // This is generally not a valid shortcut, so the handler should ignore it.
    // However, if it's the *only* thing, parts will be empty, so push it.
    // This case is less likely for tool activation but good for completeness.
    parts.push(event.key);
  }

  if (parts.length === 0) return ''; // e.g. only Meta was pressed
  if (parts.length === 1 && ['Ctrl', 'Alt', 'Shift'].includes(parts[0]) && event.key.toLowerCase() === parts[0].toLowerCase()) {
      // Handles case where only a modifier is pressed (e.g. user presses and releases 'Shift')
      // These are not valid shortcuts for tool activation.
      return '';
  }

  return parts.join('+');
};

interface UseGlobalToolShortcutsProps {
  // Ref to the container where shortcuts should be active (e.g., ImageEditorPage main div)
  // This helps ensure shortcuts don't fire when focus is outside this area.
  // targetRef: RefObject<HTMLElement>; // This is no longer needed as we want truly global shortcuts on the page.
  // Optional: allow disabling shortcuts programmatically
  disabled?: boolean;
}

export const useGlobalToolShortcuts = ({ disabled = false }: UseGlobalToolShortcutsProps) => {
  const dispatch = useAppSelector; // Only used for selectAllShortcuts, so direct useAppSelector is fine
  const allShortcuts = useAppSelector(selectAllShortcuts);
  const { setActiveToolType } = useToolContext();

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (disabled) return;

    // 1. Check if focus is within an input, textarea, or select element
    const activeElement = document.activeElement;
    if (activeElement) {
      const tagName = activeElement.tagName.toLowerCase();
      if (tagName === 'input' || tagName === 'textarea' || tagName === 'select' || (activeElement as HTMLElement).isContentEditable) {
        // If it's an input field, check if it's one of our shortcut input fields in settings
        if (activeElement.closest && activeElement.closest('.MuiModal-root')) {
            // If inside any MUI modal (dialogs, etc.), generally allow typing.
            // More specific checks could be added if needed (e.g. data-ignore-shortcuts attribute)
            return;
        }
        // Allow specific keys for navigation/editing even in inputs (e.g. Arrow keys, Backspace, Delete)
        // This list can be expanded if necessary.
        const allowedKeysInInputs = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'backspace', 'delete', 'tab', 'enter', 'escape'];
        if (!allowedKeysInInputs.includes(event.key.toLowerCase())) {
            // If it's a text input field and not an allowed key, don't process as a global shortcut
            // unless it's specifically our shortcut input component trying to record
            const shortcutDisplayParent = (activeElement as HTMLElement).closest('[class*="ShortcutDisplayField"]');
             if (!shortcutDisplayParent) { // If not our shortcut input field
                // Check for Ctrl/Meta combinations like Ctrl+C, Ctrl+V, Ctrl+A for inputs
                if (event.ctrlKey || event.metaKey) {
                    if (['c', 'v', 'x', 'a', 'z', 'y'].includes(event.key.toLowerCase())) {
                        return; // Allow standard text editing shortcuts
                    }
                } else if (event.key.length === 1 || ['backspace', 'delete', 'enter', 'space'].includes(event.key.toLowerCase()) ) {
                     // Allow typing single characters or standard editing keys
                    return;
                }
            }
        }
      }
    }

    const pressedKey = formatShortcutKey(event);
    if (!pressedKey) return; // Empty if only modifier or invalid combo

    // Find if this key matches any configured tool shortcut
    for (const toolId in allShortcuts) {
      if (allShortcuts[toolId]?.toLowerCase() === pressedKey.toLowerCase()) {
        event.preventDefault(); // Prevent default browser action if a tool shortcut is matched
        event.stopPropagation(); // Stop propagation to prevent other listeners
        setActiveToolType(toolId);
        // console.log(`Activated tool: ${toolId} with shortcut: ${pressedKey}`);
        return; // Shortcut found and action taken
      }
    }
  }, [allShortcuts, setActiveToolType, disabled]);

  useEffect(() => {
    // Attach to the document or a specific container if provided and valid.
    // Using document and then checking targetRef/activeElement inside handler
    // is often more robust for capturing all key events.
    const eventTarget = document; // Could be targetRef.current if always available and preferred scope

    eventTarget.addEventListener('keydown', handleKeyDown, true); // Use capture phase
    return () => {
      eventTarget.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [handleKeyDown]);

  // This hook primarily sets up an event listener and doesn't need to return values
  // unless providing a way to manually trigger or inspect state.
};
