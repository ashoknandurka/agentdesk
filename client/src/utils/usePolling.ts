import { useEffect, useRef } from 'react';

/**
 * Calls `callback` every `intervalMs` while `enabled`, but skips ticks while the browser
 * tab is hidden (no point refreshing a screen nobody is looking at).
 * Polling is the simple choice here; Server-Sent Events or WebSockets would push updates
 * instantly, at the cost of more moving parts.
 */
export function usePolling(callback: () => void, intervalMs: number, enabled = true) {
  const saved = useRef(callback);
  useEffect(() => {
    saved.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') saved.current();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, enabled]);
}
