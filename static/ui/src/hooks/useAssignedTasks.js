import { useCallback, useEffect, useRef, useState } from 'react';
import { callResolver } from '../api';
import { extractErrorMessage } from '../utils/format';

/**
 * Loads the user's assigned, not-Done Jira issues (with blockers + priority
 * ranking) from the backend. Never throws - exposes `error` for inline UI.
 */
export function useAssignedTasks() {
  const [state, setState] = useState({
    tasks: [],
    jql: '',
    total: 0,
    loading: true,
    refreshing: false,
    error: null,
  });
  const requestRef = useRef(0);

  const reload = useCallback(async ({ silent = false } = {}) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setState((prev) => ({
      ...prev,
      loading: prev.tasks.length === 0 && !silent,
      refreshing: silent,
    }));
    try {
      const res = await callResolver('getAssignedTasks');
      if (requestRef.current !== requestId) return;
      setState({
        tasks: Array.isArray(res?.tasks) ? res.tasks : [],
        jql: res?.jql || '',
        total: Number(res?.total) || 0,
        loading: false,
        refreshing: false,
        error: null,
      });
    } catch (error) {
      if (requestRef.current !== requestId) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        refreshing: false,
        error: extractErrorMessage(error, 'Could not load your assigned Jira issues.'),
      }));
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { ...state, reload };
}
