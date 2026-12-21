import { useCallback, useRef, useState } from 'react';

/**
 * Lightweight in-app toast store. Toasts auto-dismiss unless `sticky: true`.
 * Keeps at most 4 visible at once so the UI never gets crowded.
 */
export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const notify = useCallback(
    (message, options = {}) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const toast = {
        id,
        message: String(message || ''),
        title: options.title || '',
        tone: options.tone || 'info',
        sticky: Boolean(options.sticky),
      };
      setToasts((list) => [...list.slice(-3), toast]);
      if (!toast.sticky) {
        const timer = setTimeout(() => dismiss(id), Number(options.duration) || 5500);
        timersRef.current.set(id, timer);
      }
      return id;
    },
    [dismiss],
  );

  return { toasts, notify, dismiss };
}
