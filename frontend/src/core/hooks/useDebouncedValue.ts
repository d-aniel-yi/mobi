import { useState, useEffect } from 'react';

/**
 * Custom hook that debounces a value.
 * Useful for delaying expensive calculations until input stops changing.
 * 
 * @param value The value to debounce.
 * @param delay The debounce delay in milliseconds.
 * @returns The debounced value.
 */
function useDebouncedValue<T>(value: T, delay: number): T {
  // State and setters for debounced value
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    // Set up a timer to update the debounced value after the delay
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    // Clear the timeout if the value changes (or effect re-runs)
    // This is how the debounce works: resetting the timer on change.
    return () => {
      clearTimeout(handler);
    };
  }, 
  // Only re-call effect if value or delay changes
  [value, delay]); 

  return debouncedValue;
}

export default useDebouncedValue; 