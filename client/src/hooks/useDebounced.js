/**
 * FILE: client/src/hooks/useDebounced.js
 *
 * WHAT:  useDebounced(value, 300) returns `value`, but only after it has stopped changing
 *        for 300 ms.
 * WHY:   While you type in the search box we do not want a server request on every
 *        keystroke. We wait until you pause, then search once.
 * HOW:   every change starts a timer; a new change cancels the old timer (the cleanup).
 */
import { useEffect, useState } from 'react';

export function useDebounced(value, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}
