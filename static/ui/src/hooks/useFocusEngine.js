import { useCallback, useEffect, useRef, useState } from 'react';
import { callResolver } from '../api';
import { emitAppEvent, onAppEvent } from '../utils/bridge';
import { extractErrorMessage } from '../utils/format';

const DEFAULT_POLL_MS = 8000;

function timerSignature(timer) {
  if (!timer) return 'none';
  return [
    timer.id,
    timer.issueKey,
    timer.status,
    timer.mode,
    timer.currentSegmentStart || 0,
    timer.accumulatedMs || 0,
    timer.overtime ? 1 : 0,
  ].join('|');
}

/**
 * useFocusEngine
 * ---------------------------------------------------------------------------
 * One hook that powers both the Focus Workspace (jira:globalPage) and the
 * Issue Context panel (jira:issueContext). It:
 *  - loads the shared dashboard state from @forge/kvs via resolvers
 *  - ticks a live elapsed clock locally from the server snapshot (the server
 *    stores real timestamps, so the clock never drifts or loses time)
 *  - auto-completes Pomodoro blocks exactly at the target duration
 *  - polls a lightweight KVS-only snapshot every 8s (and on tab focus) so
 *    timers started/paused/stopped in another tab or on an issue page show up
 *    here automatically
 *  - exposes mutation helpers that return `{ ok, error }` without throwing
 */
export function useFocusEngine({ timeZone, notify, source = 'workspace', pollMs = DEFAULT_POLL_MS }) {
  const [dashboard, setDashboard] = useState(null);
  const [timerSnap, setTimerSnap] = useState({ timer: null, syncedAt: Date.now() });
  const [tick, setTick] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');

  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const timerRef = useRef(timerSnap.timer);
  useEffect(() => {
    timerRef.current = timerSnap.timer;
  }, [timerSnap.timer]);

  const inFlightRef = useRef(0);
  const opSeqRef = useRef(0);
  const pollingRef = useRef(false);
  const pollingPausedRef = useRef(false);
  const completingRef = useRef(false);

  /**
   * Temporarily suspends background polling. The Focus Workspace pauses polling
   * while a dialog is open so native <select> dropdowns inside dialogs are
   * never disturbed by background state refreshes.
   */
  const setPollingPaused = useCallback((paused) => {
    pollingPausedRef.current = Boolean(paused);
  }, []);

  const applyTimer = useCallback((timer) => {
    setTimerSnap({ timer: timer || null, syncedAt: Date.now() });
    setTick(Date.now());
  }, []);

  const refreshDashboard = useCallback(
    async ({ silent = false } = {}) => {
      const seqAtStart = opSeqRef.current;
      try {
        const data = await callResolver('getDashboard', { timeZone });
        if (!data || opSeqRef.current !== seqAtStart) {
          return null; // a newer mutation started while this read was in flight
        }
        setDashboard(data);
        setTimerSnap({ timer: data.activeTimer || null, syncedAt: Date.now() });
        setTick(Date.now());
        setError(null);
        return data;
      } catch (err) {
        if (!silent && opSeqRef.current === seqAtStart) {
          setError(extractErrorMessage(err, 'Could not load your focus dashboard.'));
        }
        return null;
      } finally {
        setLoading(false);
      }
    },
    [timeZone],
  );

  /* --------------------------- Mount: first load --------------------------- */
  useEffect(() => {
    refreshDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeZone]);

  /* ------------------------------- Live tick ------------------------------- */
  const rawTimer = timerSnap.timer;
  const shouldTickFast = Boolean(rawTimer && (rawTimer.status === 'running' || rawTimer.pomodoroComplete));
  useEffect(() => {
    const interval = setInterval(() => setTick(Date.now()), shouldTickFast ? 500 : 5000);
    return () => clearInterval(interval);
  }, [shouldTickFast]);

  const baseElapsed = rawTimer ? Number(rawTimer.elapsedMs) || 0 : 0;
  const liveElapsedMs = rawTimer
    ? Math.max(0, baseElapsed + (rawTimer.status === 'running' ? Math.max(0, tick - timerSnap.syncedAt) : 0))
    : 0;
  const liveDeltaMs = rawTimer && rawTimer.status === 'running' ? Math.max(0, liveElapsedMs - baseElapsed) : 0;

  let activeTimer = null;
  if (rawTimer) {
    const targetMs = Number(rawTimer.targetMs) || 0;
    const reachedTarget = Boolean(targetMs && liveElapsedMs >= targetMs);
    activeTimer = {
      ...rawTimer,
      elapsedMs: liveElapsedMs,
      pomodoroComplete: Boolean(targetMs && reachedTarget && !rawTimer.overtime),
      isOvertime: Boolean(targetMs && reachedTarget && rawTimer.overtime),
    };
  }

  /* --------------------- Pomodoro auto-complete (exact) -------------------- */
  useEffect(() => {
    if (!rawTimer) return;
    if (rawTimer.mode !== 'pomodoro' || rawTimer.status !== 'running' || rawTimer.overtime) return;
    const target = Number(rawTimer.targetMs) || 0;
    if (!target || liveElapsedMs < target) return;
    if (completingRef.current) return;

    completingRef.current = true;
    opSeqRef.current += 1; // invalidate any poll response captured before this pause
    (async () => {
      try {
        const res = await callResolver('pauseTimer', { reason: 'pomodoro-complete' });
        if (res && res.ok && res.timer) {
          applyTimer(res.timer);
          const minutes = Math.round((Number(res.timer.targetMs) || target) / 60000);
          notifyRef.current?.(
            `Pomodoro block complete on ${res.timer.issueKey} - ${minutes} min ready to log. Take a 5-minute break!`,
            { tone: 'success', title: 'Focus block complete' },
          );
          emitAppEvent('contextpulse:state-changed', { source, action: 'pomodoro-complete' });
          refreshDashboard({ silent: true });
        }
      } catch (err) {
        /* polling will resync the timer on the next tick */
      } finally {
        completingRef.current = false;
      }
    })();
  }, [rawTimer, liveElapsedMs, applyTimer, refreshDashboard, source]);

  /* -------------------------------- Polling -------------------------------- */
  const pollNow = useCallback(async () => {
    if (pollingPausedRef.current) return;
    if (pollingRef.current || inFlightRef.current > 0) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    pollingRef.current = true;
    const seqAtStart = opSeqRef.current;
    try {
      const snap = await callResolver('getActiveSnapshot');
      if (!snap || opSeqRef.current !== seqAtStart) return;
      const changed = timerSignature(timerRef.current) !== timerSignature(snap.activeTimer);
      setTimerSnap({ timer: snap.activeTimer || null, syncedAt: Date.now() });
      setTick(Date.now());
      if (changed) {
        emitAppEvent('contextpulse:state-changed', { source, action: 'remote-sync' });
        refreshDashboard({ silent: true });
      } else if (snap.focusHealth) {
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                switchesLastHour: snap.switchesLastHour,
                recentSwitches: snap.recentSwitches || prev.recentSwitches,
                interruptions: snap.interruptions || prev.interruptions,
                stats: {
                  ...prev.stats,
                  contextSwitchesLastHour: snap.switchesLastHour,
                  focusHealth: snap.focusHealth,
                },
              }
            : prev,
        );
      }
    } catch (err) {
      /* silent: polling retries on the next interval */
    } finally {
      pollingRef.current = false;
    }
  }, [refreshDashboard, source]);

  useEffect(() => {
    const interval = setInterval(() => {
      pollNow();
    }, pollMs);
    const onWake = () => {
      if (document.visibilityState === 'visible') pollNow();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [pollNow, pollMs]);

  /* --------------- Instant sync via global background script --------------- */
  useEffect(() => {
    return onAppEvent('contextpulse:sync', () => {
      pollNow();
    });
  }, [pollNow]);

  /* ------------------------------- Mutations ------------------------------- */
  const afterChange = useCallback(
    (payload = {}) => {
      emitAppEvent('contextpulse:state-changed', { source, ...payload });
      refreshDashboard({ silent: true });
    },
    [refreshDashboard, source],
  );

  const startTimer = useCallback(
    async ({ issueKey, mode = 'stopwatch', focusMinutes = 25 }) => {
      opSeqRef.current += 1;
      inFlightRef.current += 1;
      setBusy(`start:${issueKey}`);
      try {
        const res = await callResolver('startTimer', { issueKey, mode, focusMinutes });
        if (res && res.ok && res.timer) {
          applyTimer(res.timer);
          afterChange({ action: 'start' });
        }
        return res;
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err, 'Could not start the timer.') };
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setBusy('');
      }
    },
    [applyTimer, afterChange],
  );

  const pauseTimer = useCallback(
    async ({ reason = 'user' } = {}) => {
      opSeqRef.current += 1;
      inFlightRef.current += 1;
      setBusy('pause');
      try {
        const res = await callResolver('pauseTimer', { reason });
        if (res && res.ok) {
          applyTimer(res.timer || null);
          afterChange({ action: 'pause' });
        }
        return res;
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err, 'Could not pause the timer.') };
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setBusy('');
      }
    },
    [applyTimer, afterChange],
  );

  const resumeTimer = useCallback(async () => {
    opSeqRef.current += 1;
    inFlightRef.current += 1;
    setBusy('resume');
    try {
      const res = await callResolver('resumeTimer');
      if (res && res.ok) {
        applyTimer(res.timer || null);
        afterChange({ action: 'resume' });
      }
      return res;
    } catch (err) {
      return { ok: false, error: extractErrorMessage(err, 'Could not resume the timer.') };
    } finally {
      inFlightRef.current = Math.max(0, inFlightRef.current - 1);
      setBusy('');
    }
  }, [applyTimer, afterChange]);

  const stopTimer = useCallback(async () => {
    opSeqRef.current += 1;
    inFlightRef.current += 1;
    setBusy('stop');
    try {
      const res = await callResolver('stopTimer');
      if (res && res.ok) {
        applyTimer(null);
        afterChange({ action: 'stop' });
      }
      return res;
    } catch (err) {
      return { ok: false, error: extractErrorMessage(err, 'Could not stop the timer.') };
    } finally {
      inFlightRef.current = Math.max(0, inFlightRef.current - 1);
      setBusy('');
    }
  }, [applyTimer, afterChange]);

  const syncWorklog = useCallback(
    async ({ sessionId, comment, timeSpentSeconds }) => {
      inFlightRef.current += 1;
      setBusy('syncWorklog');
      try {
        const res = await callResolver('syncWorklog', { sessionId, comment, timeSpentSeconds });
        if (res && res.ok) {
          afterChange({ action: 'sync-worklog' });
        }
        return res;
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err, 'Could not log the worklog to Jira.') };
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setBusy('');
      }
    },
    [afterChange],
  );

  const dismissSession = useCallback(
    async (sessionId) => {
      inFlightRef.current += 1;
      setBusy('dismissSession');
      try {
        const res = await callResolver('dismissSession', { sessionId });
        if (res && res.ok) {
          afterChange({ action: 'dismiss-session' });
        }
        return res;
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err, 'Could not dismiss that session.') };
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        setBusy('');
      }
    },
    [afterChange],
  );

  return {
    dashboard,
    activeTimer,
    liveElapsedMs,
    liveDeltaMs,
    now: tick,
    loading,
    error,
    busy,
    refreshDashboard,
    pollNow,
    setPollingPaused,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    syncWorklog,
    dismissSession,
  };
}
