import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { callResolver, getTimeZone } from '../api';
import { useAssignedTasks } from '../hooks/useAssignedTasks';
import { useFocusEngine } from '../hooks/useFocusEngine';
import { useUiState } from '../hooks/useUiState';
import { useStarterIssues } from '../hooks/useStarterIssues';
import { useToasts } from '../hooks/useToasts';
import { showJiraFlag } from '../utils/bridge';
import { extractErrorMessage, formatClock, formatDuration, liveActiveTodayMs, pluralize, truncate } from '../utils/format';
import { DEFAULT_COACH_PROMPT, TREND_PROMPT_CHIPS, openContextPulseCoach } from '../utils/rovo';
import { openJiraIssue } from '../utils/navigation';
import AppTabs from './AppTabs';
import Onboarding from './Onboarding';
import CoachPage from './CoachPage';
import Progress from './Progress';
import { startTour } from '../utils/tour';
import BlockerConfirmDialog from './BlockerConfirmDialog';
import CreateTaskModal from './CreateTaskModal';
import FloatingTimer from './FloatingTimer';
import FocusBreakdownChart from './FocusBreakdownChart';
import FocusInsights from './FocusInsights';
import FocusTrend from './FocusTrend';
import PrivacyCard from './PrivacyCard';
import SwitchReasonPrompt from './SwitchReasonPrompt';
import TeamFocus from './TeamFocus';
import Icon from './Icons';
import Logo from './Logo';
import KpiBar from './KpiBar';
import RecentSessions from './RecentSessions';
import TaskQueue from './TaskQueue';
import Toasts from './Toasts';
import WorklogDraftModal from './WorklogDraftModal';
import { EmptyState, ErrorBanner, FocusHealthPill, InfoBanner, Spinner } from './ui';

/**
 * Focus Workspace - the Jira Global Page (jira:globalPage "focus-workspace-page").
 * Houses the KPI bar, Active Task Queue, draggable Floating Timer HUD, daily
 * breakdown chart, recent sessions log, Focus Insights and the Rovo Coach
 * launcher. All state comes from @forge/kvs via resolvers, kept fresh by
 * polling + the optional global background script event relay.
 */
export default function FocusWorkspace({ context }) {
  const timeZone = useMemo(() => getTimeZone(context?.timezone), [context]);
  const { toasts, notify, dismiss } = useToasts();
  const engine = useFocusEngine({ timeZone, notify, source: 'workspace' });
  const taskState = useAssignedTasks();
  const { reload: reloadTasks } = taskState;

  const {
    dashboard,
    activeTimer,
    liveElapsedMs,
    now,
    loading,
    error,
    busy,
    refreshDashboard,
    setPollingPaused,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    syncWorklog,
    dismissSession,
  } = engine;

  const ui = useUiState();
  const [tab, setTab] = useState('today');
  const [progress, setProgress] = useState({ data: null, loading: true, error: null });
  const [tourOpen, setTourOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [draftSession, setDraftSession] = useState(null);
  const [blockerPrompt, setBlockerPrompt] = useState(null);
  const [coachNote, setCoachNote] = useState('');
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOptions, setCreateOptions] = useState(null);
  const [createOptionsLoading, setCreateOptionsLoading] = useState(false);
  const [createOptionsError, setCreateOptionsError] = useState(null);

  const [reasonPrompt, setReasonPrompt] = useState(null);
  const [reasonBusy, setReasonBusy] = useState(false);
  const [trend, setTrend] = useState({ data: null, loading: true, error: null });
  const [trendBusy, setTrendBusy] = useState(false);
  const [sharing, setSharing] = useState({ share: false, busy: false });
  const [team, setTeam] = useState({ data: null, loading: false });
  const [deleting, setDeleting] = useState(false);
  const [interruptBusy, setInterruptBusy] = useState(false);
  const lastInterruptionRef = useRef(null);

  const localStartIdRef = useRef(null);
  const seenTimerIdRef = useRef(null);

  // First run: with nothing assigned, fall back to recent open issues so a
  // timer can start within a minute. Assigned work always wins when it exists.
  const assignedTasks = taskState.tasks;
  const starter = useStarterIssues(!taskState.loading && !taskState.error && assignedTasks.length === 0);
  const tasks = assignedTasks.length > 0 ? assignedTasks : starter.tasks;
  const stats = dashboard?.stats || null;

  // Live "today" figures shared by the KPI card, the Task Queue table and the
  // Breakdown chart: finalized sessions today + the active timer's live portion.
  const dayStartMs = Number(stats?.dayStartMs) || 0;
  const activeTodayMsLive = liveActiveTodayMs(activeTimer, liveElapsedMs, dayStartMs, now);
  const todayFocusLiveMs = stats ? (Number(stats.todayFinalizedFocusMs) || 0) + activeTodayMsLive : 0;

  /* Warn when a blocked timer appears from elsewhere (another tab, Rovo action). */
  useEffect(() => {
    const id = activeTimer?.id || null;
    if (id && seenTimerIdRef.current !== id) {
      seenTimerIdRef.current = id;
      if (activeTimer.isBlocked && localStartIdRef.current !== id) {
        const blockers = (activeTimer.blockedBy || [])
          .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
          .join(', ');
        notify(`${activeTimer.issueKey} was started while blocked by ${blockers}.`, {
          tone: 'warning',
          title: 'Blocked issue in focus',
          duration: 7000,
        });
      }
    }
    if (!id) {
      seenTimerIdRef.current = null;
    }
  }, [activeTimer, notify]);

  /* ------------------------------ Start / switch ----------------------------- */
  const doStart = useCallback(
    async (issue, options = {}) => {
      if (!issue) return { ok: false };
      const mode = options.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
      const focusMinutes = options.focusMinutes || 25;
      const res = await startTimer({ issueKey: issue.key, mode, focusMinutes });
      if (!res || res.ok === false) {
        notify(res?.error || 'Could not start the timer.', { tone: 'error', title: 'Timer not started' });
        return res || { ok: false };
      }
      localStartIdRef.current = res.timer.id;

      if (res.unchanged) {
        notify(`${issue.key} is already your active focus.`, { tone: 'info' });
      } else if (res.resumed) {
        notify(`Resumed your ${res.timer.mode} timer on ${issue.key}.`, { tone: 'success' });
      } else {
        notify(
          `${res.timer.mode === 'pomodoro' ? `Pomodoro (${focusMinutes} min)` : 'Stopwatch'} started on ${issue.key}.`,
          { tone: 'success', title: 'Focus started' },
        );
      }

      if (res.savedSession) {
        notify(
          `${res.savedSession.issueKey} (${formatDuration(res.savedSession.durationMs)}) was saved as a draft worklog - it is waiting under Recent Focus Sessions.`,
          { tone: 'info', title: `Switched from ${res.savedSession.issueKey}`, duration: 6500 },
        );
      }

      if (res.isBlocked) {
        const blockers = (res.blockedBy || [])
          .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
          .join(', ');
        notify(`${issue.key} is blocked by ${blockers}. Consider unblocking before deep work.`, {
          tone: 'warning',
          title: 'Blocked issue in focus',
          duration: 7000,
        });
        showJiraFlag({
          id: `cp-blocked-${res.timer.id}`,
          title: 'Blocked issue in focus',
          description: `${issue.key} is blocked by ${blockers}.`,
          type: 'warning',
        });
      }

      if (res.contextSwitch && res.contextSwitch.at) {
        setReasonPrompt({
          at: res.contextSwitch.at,
          fromKey: res.contextSwitch.fromKey,
          toKey: res.contextSwitch.toKey,
        });
      }

      if (res.contextSwitch && res.switchesLastHour >= 2) {
        notify(
          `${pluralize(res.switchesLastHour, 'context switch', 'context switches')} in the last hour (${res.contextSwitch.fromKey} -> ${res.contextSwitch.toKey}) - Focus Health: ${res.focusHealth.label}.`,
          { tone: 'warning', title: 'Context switching detected', duration: 6500 },
        );
      }

      return res;
    },
    [notify, startTimer],
  );

  const handleFocus = useCallback(
    async (issue) => {
      if (!issue || busy) return;
      if (activeTimer && activeTimer.issueKey === issue.key) {
        if (activeTimer.status === 'paused') {
          const res = await resumeTimer();
          if (res && res.ok) notify(`Resumed your timer on ${issue.key}.`, { tone: 'success' });
          else notify(res?.error || 'Could not resume the timer.', { tone: 'error' });
        }
        return;
      }
      if (issue.isBlocked) {
        // Suggest the best unblocked alternative that is not this issue or the
        // issue that already has the active timer.
        const suggestion =
          tasks.find(
            (task) => !task.isBlocked && task.key !== issue.key && (!activeTimer || task.key !== activeTimer.issueKey),
          ) ||
          tasks.find((task) => !task.isBlocked && task.key !== issue.key) ||
          null;
        setBlockerPrompt({ issue, mode: 'stopwatch', focusMinutes: 25, suggestion });
        return;
      }
      await doStart(issue);
    },
    [activeTimer, busy, doStart, notify, resumeTimer, tasks],
  );

  const handleStartIdle = useCallback(
    async (issueKey, mode, focusMinutes) => {
      const task = tasks.find((item) => item.key === issueKey);
      if (!task) {
        notify('That issue is not in your assigned queue anymore. Refresh the queue and try again.', { tone: 'error' });
        return;
      }
      if (task.isBlocked) {
        setBlockerPrompt({
          issue: task,
          mode,
          focusMinutes,
          suggestion: tasks.find((item) => !item.isBlocked && item.key !== task.key) || null,
        });
        return;
      }
      await doStart(task, { mode, focusMinutes });
    },
    [doStart, notify, tasks],
  );

  const handleSelectIssue = useCallback(
    async (issueKey) => {
      if (!activeTimer || issueKey === activeTimer.issueKey || busy) return;
      const task = tasks.find((item) => item.key === issueKey);
      if (!task) {
        notify('Could not find that issue in your assigned queue.', { tone: 'error' });
        return;
      }
      const mode = activeTimer.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
      const focusMinutes = activeTimer.focusMinutes || 25;
      if (task.isBlocked) {
        setBlockerPrompt({
          issue: task,
          mode,
          focusMinutes,
          suggestion:
            tasks.find((item) => !item.isBlocked && item.key !== task.key && item.key !== activeTimer.issueKey) ||
            tasks.find((item) => !item.isBlocked && item.key !== task.key) ||
            null,
        });
        return;
      }
      await doStart(task, { mode, focusMinutes });
    },
    [activeTimer, busy, doStart, notify, tasks],
  );

  const handleConfirmBlocked = useCallback(async () => {
    const prompt = blockerPrompt;
    if (!prompt) return;
    setBlockerPrompt(null);
    await doStart(prompt.issue, { mode: prompt.mode, focusMinutes: prompt.focusMinutes });
  }, [blockerPrompt, doStart]);

  const handlePickSuggestion = useCallback(async () => {
    const prompt = blockerPrompt;
    if (!prompt || !prompt.suggestion) return;
    setBlockerPrompt(null);
    await doStart(prompt.suggestion, { mode: prompt.mode, focusMinutes: prompt.focusMinutes });
  }, [blockerPrompt, doStart]);

  /* ------------------------------ Pause / resume ----------------------------- */
  const handlePause = useCallback(async () => {
    const key = activeTimer?.issueKey;
    const res = await pauseTimer();
    if (res && res.ok) {
      notify(`Timer paused${key ? ` on ${key}` : ''}. Your elapsed time is safe.`, { tone: 'info' });
    } else {
      notify(res?.error || 'Could not pause the timer.', { tone: 'error' });
    }
  }, [activeTimer, notify, pauseTimer]);

  const handleResume = useCallback(async () => {
    const res = await resumeTimer();
    if (res && res.ok && res.timer) {
      if (res.timer.isOvertime) {
        notify(`Continuing ${res.timer.issueKey} as overtime - stop and log whenever you are ready.`, {
          tone: 'info',
          title: 'Overtime',
        });
      } else {
        notify(`Resumed your ${res.timer.mode} timer on ${res.timer.issueKey}.`, { tone: 'success' });
      }
    } else {
      notify(res?.error || 'Could not resume the timer.', { tone: 'error' });
    }
  }, [notify, resumeTimer]);

  /* -------------------------------- Stop & log ------------------------------- */
  const handleStop = useCallback(async () => {
    const res = await stopTimer();
    if (!res || res.ok === false) {
      notify(res?.error || 'Could not stop the timer.', { tone: 'error' });
      return;
    }
    if (res.session) {
      setDraftSession(res.session);
      return;
    }
    if (res.shortSession) {
      notify('Timer stopped - sessions shorter than one second are not saved.', { tone: 'info' });
    } else if (res.alreadyStopped) {
      notify('There is no active timer to stop.', { tone: 'info' });
    }
  }, [notify, stopTimer]);

  const handleSubmitWorklog = useCallback(
    async ({ sessionId, comment, timeSpentSeconds }) => {
      const res = await syncWorklog({ sessionId, comment, timeSpentSeconds });
      if (res && res.ok) {
        const session = res.session || {};
        const seconds =
          Number(res.worklog?.timeSpentSeconds) || Number(session.worklog?.timeSpentSeconds) || timeSpentSeconds || 60;
        const issueKey = res.worklog?.issueKey || session.issueKey || '';
        notify(
          `Logged ${formatDuration(seconds * 1000)} to ${issueKey}${res.worklog?.id ? ` (worklog #${res.worklog.id})` : ''}. Open the issue's Work log tab to see it.`,
          { tone: 'success', title: 'Worklog logged to Jira', duration: 7000 },
        );
        showJiraFlag({
          id: `cp-worklog-${sessionId}`,
          title: 'Worklog logged to Jira',
          description: `${formatDuration(seconds * 1000)} added to ${issueKey}.`,
          type: 'success',
        });
        setDraftSession((current) => (current && current.id === sessionId ? null : current));
        taskState.reload({ silent: true });
        return { ok: true };
      }
      return { ok: false, error: res?.error || 'Could not log the worklog to Jira.' };
    },
    [notify, syncWorklog, taskState],
  );

  const handleSkipSession = useCallback(
    async (sessionId, fromModal = false) => {
      const res = await dismissSession(sessionId);
      if (res && res.ok) {
        notify(res.note || 'Session kept in your history, but not logged to Jira.', { tone: 'info' });
        if (fromModal) {
          setDraftSession((current) => (current && current.id === sessionId ? null : current));
        }
        return { ok: true };
      }
      return { ok: false, error: res?.error || 'Could not skip this session.' };
    },
    [dismissSession, notify],
  );

  const handleDismissRow = useCallback(
    async (session) => {
      const res = await handleSkipSession(session.id, false);
      if (!res.ok) notify(res.error, { tone: 'error' });
    },
    [handleSkipSession, notify],
  );

  /* ------------------------------ Create a task ----------------------------- */
  const loadCreateOptions = useCallback(async () => {
    setCreateOptionsLoading(true);
    setCreateOptionsError(null);
    try {
      const res = await callResolver('getCreateTaskOptions');
      setCreateOptions(res);
    } catch (err) {
      setCreateOptionsError(extractErrorMessage(err, 'Could not load Jira projects.'));
    } finally {
      setCreateOptionsLoading(false);
    }
  }, []);

  /** Loads the real creatable issue types of a project (createmeta). Stable reference. */
  const loadIssueTypes = useCallback(async (projectKey) => {
    try {
      const res = await callResolver('getProjectIssueTypes', { projectKey });
      return { ok: true, issueTypes: Array.isArray(res?.issueTypes) ? res.issueTypes : [] };
    } catch (err) {
      return { ok: false, error: extractErrorMessage(err, 'Could not load issue types for this project.') };
    }
  }, []);

  const closeCreateTask = useCallback(() => setCreateOpen(false), []);

  const openCreateTask = useCallback(() => {
    setCreateOpen(true);
    if (!createOptions) {
      loadCreateOptions();
    }
  }, [createOptions, loadCreateOptions]);

  // Pause background polling while any dialog is open. This keeps native
  // <select> dropdowns inside the create-task dialog from ever being closed
  // by a background refresh.
  const anyDialogOpen = createOpen || Boolean(draftSession) || Boolean(blockerPrompt);
  useEffect(() => {
    setPollingPaused(anyDialogOpen);
    return () => setPollingPaused(false);
  }, [anyDialogOpen, setPollingPaused]);

  const defaultCreateProjectKey = useMemo(() => {
    const fromActive = activeTimer ? String(activeTimer.issueKey || '').split('-')[0] : '';
    const fromTask = tasks[0]?.project?.key || '';
    return fromActive || fromTask || '';
  }, [activeTimer, tasks]);

  const handleCreateTask = useCallback(
    async (payload) => {
      let res;
      try {
        res = await callResolver('createTask', {
          projectKey: payload.projectKey,
          issueType: payload.issueType,
          summary: payload.summary,
          description: payload.description,
          priority: payload.priority,
          assignToMe: payload.assignToMe,
        });
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err, 'Could not create the task.') };
      }
      if (!res || res.ok === false || !res.issue) {
        return { ok: false, error: res?.error || 'Could not create the task.' };
      }

      const issue = res.issue;
      notify(`Created ${issue.key}: ${truncate(issue.summary, 90)}${issue.assignedToMe ? ' — assigned to you' : ''}.`, {
        tone: 'success',
        title: 'Task created in Jira',
        duration: 6000,
      });
      if (issue.note) {
        notify(issue.note, { tone: 'info', duration: 7500 });
      }
      showJiraFlag({
        id: `cp-created-${issue.key}`,
        title: 'Task created in Jira',
        description: `${issue.key}: ${truncate(issue.summary, 90)}`,
        type: 'success',
      });

      setCreateOpen(false);
      reloadTasks({ silent: true });
      // Jira's enhanced search can take a moment to index a brand-new issue.
      window.setTimeout(() => reloadTasks({ silent: true }), 2500);

      if (payload.startFocus) {
        await doStart(
          {
            key: issue.key,
            summary: issue.summary,
            project: { key: issue.projectKey, name: '' },
            isBlocked: false,
            blockedBy: [],
            priority: { name: issue.priority || 'Medium', rank: 3 },
          },
          { mode: 'stopwatch', focusMinutes: 25 },
        );
      }
      return { ok: true, issue };
    },
    [doStart, notify, reloadTasks],
  );

  /* --------------------------- Row actions (table) -------------------------- */
  const handleOpenIssue = useCallback(
    async (issueKey) => {
      const res = await openJiraIssue(issueKey);
      if (!res.ok) {
        notify(res.error || 'Could not open that issue in Jira.', { tone: 'error' });
      }
    },
    [notify],
  );

  /** STATUS column: start (idle), pause (running on this row) or resume (paused on this row). */
  const handleRowStatus = useCallback(
    async (issue) => {
      if (!issue || busy) return;
      if (activeTimer && activeTimer.issueKey === issue.key) {
        if (activeTimer.status === 'running') {
          await handlePause();
        } else {
          await handleResume();
        }
        return;
      }
      await handleFocus(issue);
    },
    [activeTimer, busy, handleFocus, handlePause, handleResume],
  );

  /** ACTIONS clock button: stop & log when active, open pending draft, or start focus. */
  const handleRowClock = useCallback(
    async (issue) => {
      if (!issue || busy) return;
      if (activeTimer && activeTimer.issueKey === issue.key) {
        await handleStop();
        return;
      }
      const pendingSession = (dashboard?.sessions || []).find(
        (session) => session.issueKey === issue.key && (session.worklog?.status || 'pending') === 'pending',
      );
      if (pendingSession) {
        setDraftSession(pendingSession);
        return;
      }
      await handleFocus(issue);
    },
    [activeTimer, busy, dashboard, handleFocus, handleStop],
  );

  /* --------------------------------- Refresh -------------------------------- */
  const handleRefreshAll = useCallback(async () => {
    setRefreshingAll(true);
    try {
      await Promise.all([refreshDashboard(), taskState.reload({ silent: true })]);
    } finally {
      setRefreshingAll(false);
    }
  }, [refreshDashboard, taskState]);

  /* ------------------------ Trend, reasons, interruptions ------------------------ */
  const loadTrend = useCallback(async () => {
    callResolver('getProgress', { timeZone })
      .then((data) => setProgress({ data, loading: false, error: null }))
      .catch((err) =>
        setProgress((prev) => ({ ...prev, loading: false, error: extractErrorMessage(err, 'Could not load your progress.') })),
      );
    try {
      const data = await callResolver('getFocusTrend', { timeZone });
      setTrend({ data, loading: false, error: null });
    } catch (err) {
      setTrend((prev) => ({ ...prev, loading: false, error: extractErrorMessage(err, 'Could not load your focus trend.') }));
    }
  }, [timeZone]);

  const loadTeam = useCallback(async () => {
    setTeam((prev) => ({ ...prev, loading: true }));
    try {
      const data = await callResolver('getTeamSummary', { timeZone, days: 7 });
      setTeam({ data, loading: false });
    } catch (err) {
      setTeam({ data: null, loading: false });
    }
  }, [timeZone]);

  useEffect(() => {
    loadTrend();
    (async () => {
      try {
        const res = await callResolver('getSharing');
        setSharing({ share: Boolean(res?.share), busy: false });
        if (res?.share) loadTeam();
      } catch (err) {
        /* sharing stays off when it cannot be read */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeZone]);

  // Keep the trend current as sessions finish or a timer starts/stops.
  const sessionCount = dashboard?.sessions?.length || 0;
  const timerId = activeTimer?.id || '';
  useEffect(() => {
    if (!loading) loadTrend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionCount, timerId]);

  // Surface interruptions that arrive from Jira events (mentions, assignments).
  const latestInterruption = dashboard?.interruptions?.latest || null;
  useEffect(() => {
    const at = latestInterruption?.at || null;
    if (!at) return;
    if (lastInterruptionRef.current === null) {
      lastInterruptionRef.current = at;
      return;
    }
    if (at !== lastInterruptionRef.current) {
      lastInterruptionRef.current = at;
      if (latestInterruption.source === 'mention' || latestInterruption.source === 'assigned') {
        const what = latestInterruption.source === 'mention' ? 'You were mentioned on' : 'You were assigned';
        notify(`${what} ${latestInterruption.issueKey || 'an issue'} while focusing on ${latestInterruption.activeIssueKey || 'another issue'}. Logged as a possible interruption.`, {
          tone: 'info',
          title: 'Possible interruption',
          duration: 7000,
        });
      }
    }
  }, [latestInterruption, notify]);

  const handlePickReason = useCallback(
    async (reason) => {
      if (!reasonPrompt) return;
      setReasonBusy(true);
      try {
        const res = await callResolver('setSwitchReason', { at: reasonPrompt.at, reason });
        if (res && res.ok === false) {
          notify(res.error || 'Could not save the reason for that switch.', { tone: 'warning' });
        } else {
          notify('Thanks. That reason is part of your weekly trend.', { tone: 'success', duration: 3000 });
          loadTrend();
        }
      } catch (err) {
        notify(extractErrorMessage(err, 'Could not save the reason for that switch.'), { tone: 'error' });
      } finally {
        setReasonBusy(false);
        setReasonPrompt(null);
      }
    },
    [reasonPrompt, notify, loadTrend],
  );

  const handleInterrupted = useCallback(async () => {
    setInterruptBusy(true);
    try {
      await callResolver('logInterruption');
      notify(`Logged an interruption${activeTimer ? ` during ${activeTimer.issueKey}` : ''}. Your timer keeps running.`, {
        tone: 'info',
        title: 'Interruption logged',
        duration: 4000,
      });
      refreshDashboard({ silent: true });
      loadTrend();
    } catch (err) {
      notify(extractErrorMessage(err, 'Could not log the interruption.'), { tone: 'error' });
    } finally {
      setInterruptBusy(false);
    }
  }, [activeTimer, notify, refreshDashboard, loadTrend]);

  const handleSeedDemo = useCallback(async () => {
    setTrendBusy(true);
    try {
      await callResolver('seedDemoData', { timeZone });
      await loadTrend();
      notify('Sample data loaded and labelled. Remove it any time from the trend card.', { tone: 'info', title: 'Sample data' });
    } catch (err) {
      notify(extractErrorMessage(err, 'Could not load sample data.'), { tone: 'error' });
    } finally {
      setTrendBusy(false);
    }
  }, [timeZone, loadTrend, notify]);

  const handleClearDemo = useCallback(async () => {
    setTrendBusy(true);
    try {
      await callResolver('clearDemoData');
      await loadTrend();
      if (sharing.share) loadTeam();
      notify('Sample data removed.', { tone: 'success', duration: 3000 });
    } catch (err) {
      notify(extractErrorMessage(err, 'Could not remove sample data.'), { tone: 'error' });
    } finally {
      setTrendBusy(false);
    }
  }, [loadTrend, loadTeam, sharing.share, notify]);

  const handleToggleSharing = useCallback(
    async (share) => {
      setSharing((prev) => ({ ...prev, busy: true }));
      try {
        const res = await callResolver('setSharing', { share });
        if (res && res.ok === false) throw new Error(res.error || 'Could not update your sharing preference.');
        setSharing({ share, busy: false });
        if (share) {
          loadTeam();
          notify('You are sharing anonymous daily totals. Turn it off any time.', { tone: 'success', title: 'Team sharing on' });
        } else {
          setTeam({ data: null, loading: false });
          notify('Sharing is off and your totals no longer count toward the team view.', { tone: 'info', title: 'Team sharing off' });
        }
      } catch (err) {
        setSharing((prev) => ({ ...prev, busy: false }));
        notify(extractErrorMessage(err, 'Could not update your sharing preference.'), { tone: 'error' });
      }
    },
    [loadTeam, notify],
  );

  const handleDeleteData = useCallback(async () => {
    setDeleting(true);
    try {
      const res = await callResolver('deleteMyData', { confirm: true });
      if (res && res.ok === false) throw new Error(res.error || 'Could not delete your data.');
      setSharing({ share: false, busy: false });
      setTeam({ data: null, loading: false });
      setReasonPrompt(null);
      await Promise.all([refreshDashboard(), loadTrend()]);
      notify('All of your ContextPulse data was deleted from Forge storage.', { tone: 'success', title: 'Data deleted' });
    } catch (err) {
      notify(extractErrorMessage(err, 'Could not delete your data.'), { tone: 'error' });
    } finally {
      setDeleting(false);
    }
  }, [loadTrend, notify, refreshDashboard]);

  /* ---------------------------------- Coach --------------------------------- */
  const handleOpenCoach = useCallback(
    async (prompt) => {
      const res = await openContextPulseCoach(prompt || DEFAULT_COACH_PROMPT);
      if (res.ok) {
        setCoachNote('');
        return;
      }
      setCoachNote(res.reason);
      notify(res.reason, { tone: 'warning', title: 'Rovo Coach unavailable here', duration: 9000 });
    },
    [notify],
  );

  const suggestion = useMemo(() => {
    const ready = tasks.filter((task) => !task.isBlocked && (!activeTimer || task.key !== activeTimer.issueKey));
    return ready[0] || null;
  }, [tasks, activeTimer]);

  const pendingCount = (dashboard?.sessions || []).filter((session) => (session.worklog?.status || 'pending') === 'pending').length;

  const tabs = useMemo(
    () => [
      { id: 'today', label: 'Today' },
      { id: 'sessions', label: 'Sessions', badge: pendingCount > 0 ? String(pendingCount) : '' },
      { id: 'trends', label: 'Trends' },
      { id: 'progress', label: 'Progress' },
      { id: 'team', label: 'Team' },
      { id: 'coach', label: 'Coach', badge: 'AI' },
      { id: 'settings', label: 'Settings' },
    ],
    [pendingCount],
  );

  const closeTour = useCallback(() => {
    ui.update({ onboarded: true });
    setTourOpen(false);
  }, [ui]);

  const runGuidedTour = useCallback(() => {
    ui.update({ onboarded: true });
    setTourOpen(false);
    setTab('today');
    window.setTimeout(() => startTour(), 300);
  }, [ui]);

  const emptyStart = useCallback(() => {
    setTab('today');
    if (suggestion) handleFocus(suggestion);
    else openCreateTask();
  }, [suggestion, handleFocus, openCreateTask]);
  const emptyStartLabel = suggestion ? `Start focus on ${suggestion.key}` : 'Create a task';

  const showTour = tourOpen || (ui.ready && !ui.onboarded);

  return (
    <div className="ws-page">
      <header className="ws-topbar">
        <div className="ws-topbar__inner">
          <div className="ws-brand">
            <span className="ws-brand__mark">
              <Logo size={36} />
            </span>
            <h1 className="ws-title">Focus Workspace</h1>
          </div>
          <div className="ws-chips">
            {stats?.focusHealth ? <FocusHealthPill health={stats.focusHealth} /> : null}
            {activeTimer ? (
              <button type="button" className="ws-chip ws-chip--live" onClick={() => setTab('today')} title="Go to the running timer">
                <span className={`kpi-dot kpi-dot--${activeTimer.status === 'running' ? 'running' : 'paused'}`} aria-hidden="true" />
                {activeTimer.issueKey} {formatClock(liveElapsedMs)}
              </button>
            ) : null}
          </div>
          <div className="ws-header__actions">
            <button type="button" className="cp-btn cp-btn--ghost" onClick={() => setTourOpen(true)}>
              <Icon name="compass" size={15} />
              How it works
            </button>
            <button
              type="button"
              className="cp-btn cp-btn--secondary"
              onClick={handleRefreshAll}
              disabled={refreshingAll || loading}
              title="Refresh sessions, blockers and assigned issues from Jira"
            >
              {refreshingAll ? <Spinner size={14} /> : <Icon name="refresh" size={15} />}
              Refresh
            </button>
            <button type="button" data-tour="coach" className="cp-btn cp-btn--secondary" onClick={() => handleOpenCoach()}>
              <Icon name="sparkle" size={15} />
              Ask Coach
            </button>
          </div>
        </div>
        <AppTabs tabs={tabs} active={tab} onChange={setTab} />
      </header>

      <div className="ws-shell">
        {dashboard?.warnings?.length ? (
          <div className="ws-warnings">
            {dashboard.warnings.map((warning, index) => (
              <InfoBanner key={index} tone="warning" icon="alert">
                {warning}
              </InfoBanner>
            ))}
          </div>
        ) : null}

        {error && !dashboard ? (
          <div className="cp-card ws-fatal">
            <ErrorBanner
              title="Could not load Focus Workspace"
              message={error}
              onRetry={() => refreshDashboard()}
              retryLabel="Try again"
            />
          </div>
        ) : (
          <div role="tabpanel" id={`ws-panel-${tab}`} aria-labelledby={`ws-tab-${tab}`} className="ws-panel" key={tab}>
            {tab === 'today' ? (
              <>
                <KpiBar
                  activeTimer={activeTimer}
                  todayFocusLiveMs={todayFocusLiveMs}
                  stats={stats}
                  loading={loading}
                  busy={busy}
                  goalMinutes={ui.goalMinutes}
                  suggestion={suggestion}
                  onStartSuggestion={handleFocus}
                  onPause={handlePause}
                  onResume={handleResume}
                  onStop={handleStop}
                  onInterrupted={handleInterrupted}
                  interruptBusy={interruptBusy}
                  onOpenIssue={handleOpenIssue}
                  onOpenSettings={() => setTab('settings')}
                />
                <TaskQueue
                  tasks={assignedTasks}
                  starter={starter}
                  onStartStarter={handleFocus}
                  loading={taskState.loading}
                  refreshing={taskState.refreshing}
                  error={taskState.error}
                  activeTimer={activeTimer}
                  activeTodayMs={activeTodayMsLive}
                  todayByIssue={stats?.todayByIssue || {}}
                  now={now}
                  busy={busy}
                  filter={filter}
                  onFilterChange={setFilter}
                  onStatusAction={handleRowStatus}
                  onClockAction={handleRowClock}
                  onOpenIssue={handleOpenIssue}
                  onRetry={() => taskState.reload({ silent: taskState.tasks.length > 0 })}
                  onCreateTask={openCreateTask}
                />
                <FocusBreakdownChart
                  onStartFocus={emptyStart}
                  startLabel={emptyStartLabel}
                  breakdown={stats?.breakdown || []}
                  totalMs={todayFocusLiveMs}
                  loading={loading}
                  onOpenIssue={handleOpenIssue}
                  activeKey={activeTimer?.issueKey || ''}
                  activeTodayMs={activeTodayMsLive}
                />
                <section className="cp-card co-strip" aria-label="ContextPulse Coach">
                  <span className="td-ico td-ico--purple"><Icon name="sparkle" size={16} /></span>
                  <div className="co-strip__text">
                    <strong>Ask the Coach</strong>
                    <span>What should I work on next? Am I blocked? Plan my day.</span>
                  </div>
                  <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setTab('coach')}>
                    Open Coach
                  </button>
                </section>
              </>
            ) : null}

            {tab === 'sessions' ? (
              <RecentSessions
                onStartFocus={emptyStart}
                startLabel={emptyStartLabel}
                sessions={dashboard?.sessions || []}
                activeTimer={activeTimer}
                liveElapsedMs={liveElapsedMs}
                now={now}
                busy={busy}
                onStop={handleStop}
                onOpenIssue={handleOpenIssue}
                onLogWorklog={(session) => setDraftSession(session)}
                onDismissSession={handleDismissRow}
              />
            ) : null}

            {tab === 'trends' ? (
              <div className="ws-grid">
                <main className="ws-main">
                  <FocusTrend
                    onStartFocus={emptyStart}
                    startLabel={emptyStartLabel}
                    trend={trend.data}
                    loading={trend.loading}
                    error={trend.error}
                    busy={trendBusy}
                    onSeed={handleSeedDemo}
                    onClear={handleClearDemo}
                    onRetry={loadTrend}
                  />
                </main>
                <aside className="ws-side" aria-label="Focus insights">
                  <FocusInsights
                    stats={stats}
                    recentSwitches={dashboard?.recentSwitches || []}
                    now={now}
                    loading={loading}
                    coachNote={coachNote}
                    onOpenCoach={handleOpenCoach}
                    chips={TREND_PROMPT_CHIPS}
                  />
                </aside>
              </div>
            ) : null}

            {tab === 'progress' ? (
              <Progress
                progress={progress.data}
                loading={progress.loading}
                error={progress.error}
                onRetry={loadTrend}
                onStartFocus={emptyStart}
                onSeed={handleSeedDemo}
                seedBusy={trendBusy}
                todayFocusMs={todayFocusLiveMs}
              />
            ) : null}

            {tab === 'team' ? (
              sharing.share ? (
                <TeamFocus summary={team.data} loading={team.loading} />
              ) : (
                <div className="cp-card ws-team-off">
                  <EmptyState
                    art="team"
                    title="Team focus is off"
                    action={
                      <button type="button" className="cp-btn cp-btn--primary" onClick={() => setTab('settings')}>
                        Turn on in Settings
                      </button>
                    }
                  >
                    Team focus shows anonymous totals from people who opt in. Nothing is shared until you turn it on in
                    Settings.
                  </EmptyState>
                </div>
              )
            ) : null}

            {tab === 'coach' ? <CoachPage onOpenCoach={handleOpenCoach} coachNote={coachNote} /> : null}

            {tab === 'settings' ? (
              <div className="ws-settings">
                <section className="cp-card ws-goalcard">
                  <h2 className="ws-h2">Daily focus goal</h2>
                  <p className="ws-muted">The ring on Today fills toward this goal. Pick a target that fits your day.</p>
                  <div className="ws-goalopts" role="radiogroup" aria-label="Daily focus goal">
                    {[30, 60, 90, 120, 180].map((minutes) => (
                      <button
                        key={minutes}
                        type="button"
                        role="radio"
                        aria-checked={ui.goalMinutes === minutes}
                        className={`ws-goalopt ${ui.goalMinutes === minutes ? 'is-active' : ''}`}
                        onClick={() => ui.update({ goalMinutes: minutes })}
                      >
                        {minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}m`}
                      </button>
                    ))}
                  </div>
                  <div className="ws-goalfoot">
                    <div>
                      <h3 className="ws-h3">New here, or need a refresher?</h3>
                      <p className="ws-muted">A short welcome plus a guided walk through the screen.</p>
                    </div>
                    <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setTourOpen(true)}>
                      <Icon name="compass" size={15} />
                      Replay the tour
                    </button>
                  </div>
                </section>
                <PrivacyCard
                  sharing={sharing.share}
                  sharingBusy={sharing.busy}
                  onToggleSharing={handleToggleSharing}
                  onDelete={handleDeleteData}
                  deleting={deleting}
                />
              </div>
            ) : null}

            {error && dashboard ? (
              <ErrorBanner title="Refresh failed" message={error} onRetry={() => refreshDashboard()} retryLabel="Retry" />
            ) : null}
          </div>
        )}
      </div>

      {showTour ? <Onboarding onTour={runGuidedTour} onSkip={closeTour} /> : null}

      <FloatingTimer
        activeTimer={activeTimer}
        liveElapsedMs={liveElapsedMs}
        now={now}
        tasks={tasks}
        tasksLoading={taskState.loading}
        tasksError={taskState.error}
        busy={busy}
        onStart={handleStartIdle}
        onPause={handlePause}
        onResume={handleResume}
        onStop={handleStop}
        onSelectIssue={handleSelectIssue}
        onRetryTasks={() => taskState.reload({ silent: false })}
      />

      {draftSession ? (
        <WorklogDraftModal
          session={draftSession}
          busy={busy === 'syncWorklog' || busy === 'dismissSession'}
          onSubmit={handleSubmitWorklog}
          onSkip={(sessionId) => handleSkipSession(sessionId, true)}
          onCancel={() => setDraftSession(null)}
        />
      ) : null}

      {createOpen ? (
        <CreateTaskModal
          options={createOptions}
          optionsLoading={createOptionsLoading}
          optionsError={createOptionsError}
          defaultProjectKey={defaultCreateProjectKey}
          onRetryOptions={loadCreateOptions}
          loadIssueTypes={loadIssueTypes}
          onCancel={closeCreateTask}
          onCreate={handleCreateTask}
        />
      ) : null}

      {blockerPrompt ? (
        <BlockerConfirmDialog
          prompt={blockerPrompt}
          busy={Boolean(busy)}
          onCancel={() => setBlockerPrompt(null)}
          onConfirm={handleConfirmBlocked}
          onPickSuggestion={handlePickSuggestion}
        />
      ) : null}

      <SwitchReasonPrompt
        prompt={reasonPrompt}
        busy={reasonBusy}
        onPick={handlePickReason}
        onDismiss={() => setReasonPrompt(null)}
      />

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
