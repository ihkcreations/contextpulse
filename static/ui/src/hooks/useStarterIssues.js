import { useCallback, useEffect, useState } from 'react';
import { callResolver } from '../api';
import { extractErrorMessage } from '../utils/format';

/**
 * First-run fallback: recent open issues from any project the user can see.
 * Only fetched when `enabled` (the assigned queue is empty), so users with
 * assigned work never pay for the extra Jira search.
 */
export function useStarterIssues(enabled) {
  const [state, setState] = useState({ tasks: [], loading: false, error: null, loaded: false });

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await callResolver('getStarterIssues');
      setState({ tasks: Array.isArray(res?.tasks) ? res.tasks : [], loading: false, error: null, loaded: true });
    } catch (error) {
      setState((prev) => ({
        ...prev,
        loading: false,
        loaded: true,
        error: extractErrorMessage(error, 'Could not load recent issues from your Jira projects.'),
      }));
    }
  }, []);

  useEffect(() => {
    if (enabled && !state.loaded && !state.loading) load();
  }, [enabled, state.loaded, state.loading, load]);

  return { ...state, reload: load };
}
