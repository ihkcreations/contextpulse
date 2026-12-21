import { useCallback, useEffect, useState } from 'react';
import { callResolver } from '../api';

const DEFAULTS = { onboarded: true, goalMinutes: 90 };

/**
 * Per-user UI state kept in Forge storage (onboarding seen, daily goal).
 * `ready` stays false until the first read so the tour never flashes for
 * returning users; a failed read falls back to "already onboarded".
 */
export function useUiState() {
  const [state, setState] = useState({ ...DEFAULTS, ready: false });

  useEffect(() => {
    let alive = true;
    callResolver('getUiState')
      .then((value) => alive && setState({ ...DEFAULTS, ...value, ready: true }))
      .catch(() => alive && setState({ ...DEFAULTS, ready: true }));
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback((patch) => {
    setState((current) => ({ ...current, ...patch }));
    return callResolver('setUiState', patch).catch(() => null);
  }, []);

  return { ...state, update };
}
