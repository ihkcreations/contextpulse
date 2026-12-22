/**
 * LOCAL PREVIEW ONLY - mock of @forge/bridge.
 * This file is used exclusively by vite.preview.config.js to render the
 * ContextPulse UI in a normal browser without Jira. It is never bundled into
 * the deployed Custom UI build (static/ui/dist).
 */

/* ------------------------------- mock data ---------------------------------- */

const now0 = Date.now();
const BLOCKER_110 = { key: 'CP-110', summary: 'Upgrade Redis client to v5', status: { name: 'In Progress', categoryKey: 'indeterminate' }, priority: { name: 'High' }, issueType: 'Task' };
const BLOCKER_111 = { key: 'CP-111', summary: 'Rotate staging API keys', status: { name: 'To Do', categoryKey: 'new' }, priority: { name: 'Medium' }, issueType: 'Task' };

const PREVIEW_AVATAR = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' rx='24' fill='#0052CC'/><text x='24' y='31' font-family='Arial, sans-serif' font-size='18' font-weight='700' fill='#fff' text-anchor='middle'>IK</text></svg>",
)}`;

function makeTask(key, summary, issueType, status, categoryKey, priority, rank, dueDate, blockedBy, assignee, daysOld = 0) {
  const createdDate = new Date(now0 - daysOld * 86400000);
  createdDate.setHours(10, 0, 0, 0);
  return {
    id: key,
    key,
    summary,
    issueType,
    status: { name: status, categoryKey, categoryName: '' },
    priority: { name: priority, id: null, rank },
    assignee: assignee
      ? { displayName: assignee, accountId: 'mock-user', avatarUrls: { '48x48': PREVIEW_AVATAR, '24x24': PREVIEW_AVATAR } }
      : null,
    reporter: { displayName: 'Priya Nair' },
    project: { key: key.split('-')[0], name: 'ContextPulse' },
    labels: [],
    dueDate,
    created: createdDate.toISOString(),
    updated: new Date(now0 - 3600000).toISOString(),
    blockedBy,
    isBlocked: blockedBy.length > 0,
    timeTracking: null,
  };
}

const iso = (days) => new Date(now0 + days * 86400000).toISOString().slice(0, 10);

const DETAILS = {
  'CP-101': {
    ...makeTask('CP-101', 'Fix session timeout on login', 'Bug', 'In Progress', 'indeterminate', 'High', 2, iso(2), [], 'Iftekhar Khan', 2),
    latestComment: { id: 'c1', author: 'Priya Nair', created: new Date(now0 - 3 * 3600000).toISOString(), body: 'Reproduced on staging with expired refresh tokens. The retry path never clears the stale cookie, so the second attempt fails too.' },
    worklogDraft: 'Worked on CP-101 (In Progress): Fix session timeout on login. Recent context: "Reproduced on staging with expired refresh tokens. The retry path never clears the stale cookie, so the second attempt fails too." \u2014 Priya Nair.',
  },
  'CP-102': {
    ...makeTask('CP-102', 'Add Slack notification for failed deploys', 'Task', 'To Do', 'new', 'Medium', 3, iso(5), [BLOCKER_110, BLOCKER_111], 'Iftekhar Khan', 4),
    latestComment: null,
    worklogDraft: 'Worked on CP-102 (To Do): Add Slack notification for failed deploys. Flagged blocker: CP-110 (In Progress), CP-111 (To Do).',
  },
  'CP-103': {
    ...makeTask('CP-103', 'Refactor billing webhook retries', 'Story', 'In Progress', 'indeterminate', 'Highest', 1, iso(1), [], 'Iftekhar Khan', 1),
    latestComment: { id: 'c2', author: 'Marco Silva', created: new Date(now0 - 26 * 3600000).toISOString(), body: 'Please make sure idempotency keys are stored before the Stripe call so retries cannot double-charge.' },
    worklogDraft: 'Worked on CP-103 (In Progress): Refactor billing webhook retries. Recent context: "Please make sure idempotency keys are stored before the Stripe call so retries cannot double-charge." \u2014 Marco Silva.',
  },
  'CP-104': {
    ...makeTask('CP-104', 'Update onboarding docs', 'Task', 'To Do', 'new', 'Low', 4, null, [], null, 0),
    latestComment: null,
    worklogDraft: 'Worked on CP-104 (To Do): Update onboarding docs.',
  },
  'CP-105': {
    ...makeTask('CP-105', 'Investigate memory leak in worker', 'Bug', 'In Progress', 'indeterminate', 'Medium', 3, iso(4), [BLOCKER_110], 'Iftekhar Khan', 6),
    latestComment: { id: 'c3', author: 'Dana Wu', created: new Date(now0 - 8 * 3600000).toISOString(), body: 'Heap snapshot points at the job cache growing without eviction after every retry.' },
    worklogDraft: 'Worked on CP-105 (In Progress): Investigate memory leak in worker. Recent context: "Heap snapshot points at the job cache growing without eviction after every retry." \u2014 Dana Wu. Flagged blocker: CP-110 (In Progress).',
  },
  'CP-110': {
    ...makeTask('CP-110', 'Upgrade Redis client to v5', 'Task', 'In Progress', 'indeterminate', 'High', 2, null, [], 'Priya Nair'),
    latestComment: null,
    worklogDraft: 'Worked on CP-110 (In Progress): Upgrade Redis client to v5.',
  },
  'CP-111': {
    ...makeTask('CP-111', 'Rotate staging API keys', 'Task', 'To Do', 'new', 'Medium', 3, null, [], 'Marco Silva'),
    latestComment: null,
    worklogDraft: 'Worked on CP-111 (To Do): Rotate staging API keys.',
  },
};

const TASKS = ['CP-103', 'CP-101', 'CP-102', 'CP-105', 'CP-104'].map((key) => {
  const { latestComment, worklogDraft, ...task } = DETAILS[key];
  return task;
});

function draftFor(key) {
  return DETAILS[key]?.worklogDraft || `Worked on ${key}: Focused work session.`;
}

function minutesAgo(mins) {
  return now0 - mins * 60000;
}

/* ------------------------------ mock state ---------------------------------- */

function createSeedState() {
  return {
    active: null,
    nextId: 1,
    sessions: [
    {
      id: 'seed1', issueKey: 'CP-103', issueSummary: DETAILS['CP-103'].summary, issueType: 'Story', issueStatus: { name: 'In Progress', categoryKey: 'indeterminate' },
      mode: 'pomodoro', focusMinutes: 25, startedAt: minutesAgo(215), endedAt: minutesAgo(190), durationMs: 25 * 60000, loggedSeconds: 1500,
      switchesInLastHour: 0, wasBlocked: false, blockedBy: [], draftComment: DETAILS['CP-103'].worklogDraft, comment: DETAILS['CP-103'].worklogDraft,
      worklog: { status: 'logged', worklogId: '10482', loggedAt: minutesAgo(188), timeSpentSeconds: 1500, timeSpent: '25m', error: null }, createdAt: minutesAgo(190), updatedAt: minutesAgo(188),
    },
    {
      id: 'seed2', issueKey: 'CP-105', issueSummary: DETAILS['CP-105'].summary, issueType: 'Bug', issueStatus: { name: 'In Progress', categoryKey: 'indeterminate' },
      mode: 'stopwatch', focusMinutes: null, startedAt: minutesAgo(160), endedAt: minutesAgo(131), durationMs: 29 * 60000, loggedSeconds: 1740,
      switchesInLastHour: 2, wasBlocked: true, blockedBy: [BLOCKER_110], draftComment: DETAILS['CP-105'].worklogDraft, comment: DETAILS['CP-105'].worklogDraft,
      worklog: { status: 'pending', worklogId: null, loggedAt: null, timeSpentSeconds: 1740, timeSpent: null, error: null }, createdAt: minutesAgo(131), updatedAt: minutesAgo(131),
    },
  ],
  switches: [
    { at: minutesAgo(170), fromKey: 'CP-103', toKey: 'CP-105' },
    { at: minutesAgo(120), fromKey: 'CP-105', toKey: 'CP-101' },
    { at: minutesAgo(95), fromKey: 'CP-101', toKey: 'CP-103' },
  ],
    alerts: [{ at: minutesAgo(171), issueKey: 'CP-105', blockedBy: ['CP-110'] }],
  };
}

// Preview-only: share mock state across tabs via localStorage so the
// Focus Workspace tab and Issue Context tab can be tested for sync (the real
// app shares state through @forge/kvs instead).
const STATE_KEY = 'contextpulse.preview.state.v1';
let state = createSeedState();

function hydrate() {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    state = raw ? JSON.parse(raw) : createSeedState();
  } catch (error) {
    state = createSeedState();
  }
}

function persist() {
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (error) {
    /* ignore */
  }
}

function getTargetMs(t) {
  return t && t.mode === 'pomodoro' ? (t.focusMinutes || 25) * 60000 : null;
}

function elapsed(t) {
  if (!t) return 0;
  const base = t.accumulatedMs || 0;
  return t.status === 'running' && t.currentSegmentStart ? base + Math.max(0, Date.now() - t.currentSegmentStart) : base;
}

function serialize(t) {
  if (!t) return null;
  const targetMs = getTargetMs(t);
  const e = elapsed(t);
  const reached = Boolean(targetMs && e >= targetMs);
  return { ...t, elapsedMs: e, targetMs, pomodoroComplete: Boolean(targetMs && reached && !t.overtime), isOvertime: Boolean(targetMs && reached && t.overtime), isBlocked: (t.blockedBy || []).length > 0, serverNow: Date.now() };
}

function health(count) {
  if (count <= 1) return { level: 'steady', label: 'Steady', count, message: count === 0 ? 'No context switches in the last hour. Deep work is protected.' : 'One context switch in the last hour. Focus is holding steady.' };
  if (count <= 3) return { level: 'fragmented', label: 'Fragmented', count, message: `${count} context switches in the last hour. Try finishing one thread before switching again.` };
  return { level: 'scattered', label: 'Scattered', count, message: `${count} context switches in the last hour. Pause, pick one issue and give it a full block.` };
}

function switchesLastHour() {
  const now = Date.now();
  return state.switches.filter((s) => now - s.at <= 3600000);
}

function startOfToday() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function computeStats() {
  const now = Date.now();
  const dayStart = startOfToday();
  const today = state.sessions.filter((s) => s.endedAt >= dayStart && s.endedAt <= now);
  const activeElapsed = state.active ? elapsed(state.active) : 0;
  const activeToday = state.active
    ? state.active.startedAt >= dayStart
      ? activeElapsed
      : state.active.status === 'running'
        ? Math.max(0, now - dayStart)
        : 0
    : 0;
  let logged = 0, pending = 0, skipped = 0, loggedCount = 0, pendingCount = 0;
  for (const s of today) {
    const st = s.worklog?.status || 'pending';
    if (st === 'logged') { logged += (s.worklog.timeSpentSeconds || s.loggedSeconds) * 1000; loggedCount += 1; }
    else if (st === 'skipped') skipped += s.loggedSeconds * 1000;
    else { pending += s.loggedSeconds * 1000; pendingCount += 1; }
  }
  const byIssue = new Map();
  const ensure = (key, summary, status) => {
    let cur = byIssue.get(key);
    if (!cur) {
      cur = { issueKey: key, summary: summary || '', statusName: status?.name || '', statusCategoryKey: status?.categoryKey || 'new', ms: 0, finalizedMs: 0, sessions: 0, finalizedSessions: 0, startedAt: null, lastEndedAt: null, hasActive: false, activeStatus: null, pendingSessionId: null, _pendingEndedAt: 0 };
      byIssue.set(key, cur);
    }
    if (summary) cur.summary = summary;
    if (status?.name) cur.statusName = status.name;
    if (status?.categoryKey) cur.statusCategoryKey = status.categoryKey;
    return cur;
  };
  for (const s of today) {
    const cur = ensure(s.issueKey, s.issueSummary, s.issueStatus);
    cur.ms += s.durationMs; cur.finalizedMs += s.durationMs; cur.sessions += 1; cur.finalizedSessions += 1;
    const started = s.startedAt || s.endedAt || null;
    if (started && (cur.startedAt === null || started < cur.startedAt)) cur.startedAt = started;
    if (s.endedAt && (cur.lastEndedAt === null || s.endedAt > cur.lastEndedAt)) cur.lastEndedAt = s.endedAt;
    if ((s.worklog?.status || 'pending') === 'pending' && s.endedAt > cur._pendingEndedAt) { cur.pendingSessionId = s.id; cur._pendingEndedAt = s.endedAt; }
  }
  if (state.active) {
    const cur = ensure(state.active.issueKey, state.active.issueSummary, state.active.issueStatus);
    cur.ms += activeToday; cur.sessions += 1; cur.hasActive = true; cur.activeStatus = state.active.status;
    const started = state.active.startedAt || null;
    if (started && (cur.startedAt === null || started < cur.startedAt)) cur.startedAt = started;
  }
  const breakdown = [...byIssue.values()].map((item) => {
    const { _pendingEndedAt, lastEndedAt, ...rest } = item;
    const isDone = rest.statusCategoryKey === 'done';
    return { ...rest, isDone, completedAt: isDone ? lastEndedAt : null };
  }).sort((a, b) => b.ms - a.ms);
  const todayByIssue = {};
  for (const item of breakdown) todayByIssue[item.issueKey] = item;
  const lastHour = switchesLastHour();
  return {
    dayStartMs: dayStart,
    todayFocusMs: today.reduce((sum, s) => sum + s.durationMs, 0) + activeToday,
    todayFinalizedFocusMs: today.reduce((sum, s) => sum + s.durationMs, 0),
    todayLoggedMs: logged,
    todayPendingMs: pending,
    todaySkippedMs: skipped,
    todaySessionsCount: today.length + (state.active ? 1 : 0),
    todayCompletedSessions: today.length,
    todayActiveCount: state.active ? 1 : 0,
    finalizedSessionsCountToday: today.length,
    loggedSessionsCount: loggedCount,
    pendingSessionsCount: pendingCount,
    contextSwitchesLastHour: lastHour.length,
    focusHealth: health(lastHour.length),
    blockedAlertsToday: state.alerts.filter((a) => a.at >= dayStart).length,
    activeTimerIsBlocked: Boolean(state.active?.blockedBy?.length),
    breakdown,
    todayByIssue,
  };
}

function activeSnapshot() {
  const lastHour = switchesLastHour();
  return { serverNow: Date.now(), activeTimer: serialize(state.active), switchesLastHour: lastHour.length, focusHealth: health(lastHour.length), recentSwitches: state.switches.slice(-8).reverse() };
}

function suppress(...keys) {
  return keys.length ? { suppressed: keys } : {};
}

function finalizeTimer(t, draft, endedAt) {
  const durationMs = elapsed(t);
  if (durationMs < 1000) return null;
  const loggedSeconds = Math.max(60, Math.ceil(durationMs / 60000) * 60);
  const session = {
    id: `s${Date.now().toString(36)}${state.nextId++}`,
    issueKey: t.issueKey, issueSummary: t.issueSummary, issueType: t.issueType, issueStatus: t.issueStatus,
    mode: t.mode, focusMinutes: t.focusMinutes, startedAt: t.startedAt, endedAt, durationMs, loggedSeconds,
    switchesInLastHour: switchesLastHour().length, wasBlocked: (t.blockedBy || []).length > 0, blockedBy: t.blockedBy || [],
    draftComment: draft, comment: draft,
    worklog: { status: 'pending', worklogId: null, loggedAt: null, timeSpentSeconds: loggedSeconds, timeSpent: null, error: null },
    createdAt: endedAt, updatedAt: endedAt,
  };
  state.sessions.unshift(session);
  return session;
}

function recordSwitch(fromKey, toKey) {
  const entry = { at: Date.now(), fromKey, toKey };
  state.switches.push(entry);
  state.switches = state.switches.slice(-60);
  return entry;
}

const resolvers = {
  async getFocusTrend() {
    const base = [[0, 0, 0], [118, 4, 2], [96, 6, 3], [140, 5, 2], [75, 8, 5], [0, 0, 0], [0, 0, 0], [132, 3, 1], [150, 4, 1], [105, 3, 2], [160, 2, 1], [124, 3, 1], [0, 0, 0], [0, 0, 0]];
    const days = base.map(([min, sw, intr], i) => {
      const d = new Date(now0 - (13 - i) * 86400000);
      const focusMs = min * 60000;
      return { day: d.toISOString().slice(0, 10), focusMs, sessions: min ? 3 : 0, switches: sw, interruptions: intr, switchesPerFocusHour: focusMs ? Math.round((sw / (focusMs / 3600000)) * 10) / 10 : null, demo: false };
    });
    const sum = (a) => a.reduce((t, d) => ({ focusMs: t.focusMs + d.focusMs, sessions: t.sessions + d.sessions, switches: t.switches + d.switches, interruptions: t.interruptions + d.interruptions }), { focusMs: 0, sessions: 0, switches: 0, interruptions: 0 });
    const fin = (t) => ({ ...t, switchesPerFocusHour: Math.round((t.switches / (t.focusMs / 3600000)) * 10) / 10 });
    const lastWeek = fin(sum(days.slice(0, 7)));
    const thisWeek = fin(sum(days.slice(7)));
    return {
      timeZone: 'UTC', days, thisWeek, lastWeek,
      comparison: { switchesPerFocusHourChange: Math.round((thisWeek.switchesPerFocusHour - lastWeek.switchesPerFocusHour) * 10) / 10, direction: 'better', focusMsChange: thisWeek.focusMs - lastWeek.focusMs },
      reasons: [{ reason: 'interruption', label: 'Interrupted', count: 5 }, { reason: 'blocked', label: 'Blocked', count: 4 }, { reason: 'priority', label: 'Priority changed', count: 3 }, { reason: 'finished', label: 'Finished the task', count: 2 }],
      reasonsUnspecified: 0, reasonsTagged: 14, hasData: true, hasDemo: false, hasReal: true,
    };
  },
  async getProgress() {
    const days = [];
    const pattern = 'mmrrmmxmmmmmmt';
    for (let i = 0; i < 14; i += 1) {
      const c = pattern[i];
      days.push({ day: `2026-12-${String(9 + i).padStart(2, '0')}`, label: 9 + i, status: { m: 'met', r: 'rest', x: 'missed', t: 'today' }[c], met: c === 'm', focusMs: c === 'm' ? 6000000 : 0, sample: false });
    }
    const names = [['first-spark', 'First Spark', 'Finish your first focus session', 1], ['warming-up', 'Warming Up', 'Reach a 3-day streak', 1], ['week-of-flow', 'Week of Flow', 'Reach a 7-day streak', 0], ['deep-diver', 'Deep Diver', 'Stay on one issue for 50+ minutes', 1], ['clean-slate', 'Clean Slate', '30+ focused minutes in a day with zero switches', 0], ['self-aware', 'Self-Aware', 'Tag the reason for 3 context switches', 0]];
    const achievements = names.map(([id, title, description, e]) => ({ id, title, description, earned: Boolean(e), sample: false, earnedAt: e ? 1 : null }));
    return { goalMinutes: 90, streak: { current: 5, best: 12 }, points: 240, level: { level: 2, title: 'Steady Hand', pointsIntoLevel: 90, pointsForLevel: 300, nextTitle: 'Deep Diver' }, weekMs: 24000000, days, achievements, unlockedCount: 3, hasSample: false, isEmpty: new URLSearchParams(window.location.search).get('empty') === '1' };
  },
  async getUiState() {
    state.ui = state.ui || { onboarded: new URLSearchParams(window.location.search).get('tour') !== '1', goalMinutes: 90 };
    return state.ui;
  },
  async setUiState(payload = {}) {
    state.ui = state.ui || { onboarded: true, goalMinutes: 90 };
    if (typeof payload.onboarded === 'boolean') state.ui.onboarded = payload.onboarded;
    if (payload.goalMinutes) state.ui.goalMinutes = Number(payload.goalMinutes);
    return { ok: true, ...state.ui };
  },
  async getDashboard() {
    return {
      serverNow: Date.now(), timeZone: 'UTC', activeTimer: serialize(state.active), sessions: [...state.sessions].sort((a, b) => b.endedAt - a.endedAt).slice(0, 30),
      stats: computeStats(), switchesLastHour: switchesLastHour().length, recentSwitches: state.switches.slice(-8).reverse(), warnings: [], prefs: { timeZone: 'UTC' },
    };
  },
  async getAssignedTasks() {
    return { jql: 'assignee = currentUser() AND statusCategory != Done ORDER BY priority DESC, duedate ASC, updated DESC', total: TASKS.length, tasks: TASKS.map((t) => ({ ...t })) };
  },
  async getActiveSnapshot() {
    return activeSnapshot();
  },
  async getIssueFocus({ issueKey }) {
    const issue = DETAILS[issueKey];
    if (!issue) return { __error: 'The Jira issue was not found, or you do not have permission to view it.' };
    const lastHour = switchesLastHour();
    return {
      serverNow: Date.now(), timeZone: 'UTC', issue: { ...issue },
      activeTimer: serialize(state.active), isActiveIssue: Boolean(state.active && state.active.issueKey === issueKey),
      stats: { contextSwitchesLastHour: lastHour.length, focusHealth: health(lastHour.length) },
    };
  },
  async startTimer({ issueKey, mode = 'stopwatch', focusMinutes = 25 }) {
    const detail = DETAILS[issueKey];
    if (!detail) return { ok: false, error: 'The Jira issue was not found, or you do not have permission to view it.' };
    const now = Date.now();
    const snapshotFields = { issueKey, issueSummary: detail.summary, issueType: detail.issueType, issueStatus: { name: detail.status.name, categoryKey: detail.status.categoryKey }, priority: { name: detail.priority.name, rank: detail.priority.rank }, blockedBy: detail.blockedBy };
    if (state.active && state.active.issueKey === issueKey) {
      let resumed = false;
      if (state.active.status === 'paused') {
        const target = getTargetMs(state.active);
        if (target && (state.active.accumulatedMs || 0) >= target) state.active.overtime = true;
        state.active.status = 'running'; state.active.currentSegmentStart = now; state.active.updatedAt = now; resumed = true;
      }
      state.active = { ...state.active, ...snapshotFields };
      if (detail.blockedBy.length) state.alerts.push({ at: now, issueKey, blockedBy: detail.blockedBy.map((b) => b.key) });
      const lastHour = switchesLastHour();
      return { ok: true, timer: serialize(state.active), resumed, unchanged: !resumed, savedSession: null, contextSwitch: null, blockedBy: detail.blockedBy, isBlocked: detail.blockedBy.length > 0, switchesLastHour: lastHour.length, focusHealth: health(lastHour.length) };
    }
    let savedSession = null;
    let switchEntry = null;
    if (state.active) {
      savedSession = finalizeTimer(state.active, draftFor(state.active.issueKey), now);
      switchEntry = recordSwitch(state.active.issueKey, issueKey);
    }
    const timer = {
      id: `t${Date.now().toString(36)}${state.nextId++}`, ...snapshotFields, mode: mode === 'pomodoro' ? 'pomodoro' : 'stopwatch', focusMinutes: mode === 'pomodoro' ? focusMinutes : null,
      status: 'running', startedAt: now, currentSegmentStart: now, accumulatedMs: 0, overtime: false, pauseCount: 0, resumeCount: 0, createdAt: now, updatedAt: now,
    };
    state.active = timer;
    if (detail.blockedBy.length) state.alerts.push({ at: now, issueKey, blockedBy: detail.blockedBy.map((b) => b.key) });
    const lastHour = switchesLastHour();
    return { ok: true, timer: serialize(timer), resumed: false, unchanged: false, savedSession: savedSession ? { ...savedSession } : null, contextSwitch: switchEntry ? { fromKey: switchEntry.fromKey, toKey: switchEntry.toKey, at: switchEntry.at } : null, blockedBy: detail.blockedBy, isBlocked: detail.blockedBy.length > 0, switchesLastHour: lastHour.length, focusHealth: health(lastHour.length) };
  },
  async pauseTimer({ reason = 'user' } = {}) {
    if (!state.active) return { ok: true, timer: null };
    if (state.active.status === 'paused') return { ok: true, timer: serialize(state.active), alreadyPaused: true };
    const now = Date.now();
    const e = elapsed(state.active);
    const target = getTargetMs(state.active);
    let accumulatedMs = e;
    if (reason === 'pomodoro-complete' && target && e >= target && !state.active.overtime) accumulatedMs = target;
    state.active = { ...state.active, status: 'paused', accumulatedMs, currentSegmentStart: null, autoPaused: reason === 'pomodoro-complete', updatedAt: now };
    return { ok: true, timer: serialize(state.active) };
  },
  async resumeTimer() {
    if (!state.active) return { ok: true, timer: null };
    if (state.active.status === 'running') return { ok: true, timer: serialize(state.active), unchanged: true };
    const now = Date.now();
    const target = getTargetMs(state.active);
    state.active = { ...state.active, status: 'running', currentSegmentStart: now, overtime: Boolean(state.active.overtime || (target && (state.active.accumulatedMs || 0) >= target)), autoPaused: false, updatedAt: now };
    return { ok: true, timer: serialize(state.active) };
  },
  async stopTimer() {
    if (!state.active) return { ok: true, alreadyStopped: true, timer: null, session: null };
    const active = state.active;
    const issueKey = active.issueKey;
    const e = elapsed(active);
    state.active = null;
    if (e < 1000) return { ok: true, shortSession: true, elapsedMs: e, timer: null, session: null };
    const session = finalizeTimer(active, draftFor(issueKey), Date.now());
    return { ok: true, timer: null, session: { ...session } };
  },
  async syncWorklog({ sessionId, comment, timeSpentSeconds }) {
    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, error: 'That focus session could not be found. Refresh and try again.' };
    if (session.worklog?.status === 'logged') return { ok: true, alreadyLogged: true, session: { ...session }, worklog: { id: session.worklog.worklogId, issueKey: session.issueKey, timeSpentSeconds: session.worklog.timeSpentSeconds, timeSpent: session.worklog.timeSpent } };
    const requested = Number(timeSpentSeconds);
    if (!Number.isFinite(requested) || requested < 60) return { ok: false, error: 'Jira worklogs must be at least 1 minute. Increase the time and try again.' };
    const seconds = Math.round(requested);
    const worklogId = String(20000 + state.nextId++);
    session.comment = comment || session.draftComment;
    session.loggedSeconds = seconds;
    session.worklog = { status: 'logged', worklogId, loggedAt: Date.now(), timeSpentSeconds: seconds, timeSpent: `${Math.round(seconds / 60)}m`, error: null };
    return { ok: true, session: { ...session }, worklog: { id: worklogId, issueKey: session.issueKey, timeSpentSeconds: seconds, timeSpent: session.worklog.timeSpent } };
  },
  async dismissSession({ sessionId }) {
    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, error: 'That focus session could not be found.' };
    if (session.worklog?.status === 'logged') return { ok: true, session: { ...session }, note: 'That session is already logged to Jira.' };
    session.worklog = { ...session.worklog, status: 'skipped', dismissedAt: Date.now() };
    return { ok: true, session: { ...session } };
  },
  async savePrefs({ timeZone }) {
    return { ok: true, prefs: { timeZone } };
  },
  async getCreateTaskOptions() {
    return {
      projects: [
        { key: 'CP', name: 'ContextPulse' },
        { key: 'MOB', name: 'Mobile Application' },
        { key: 'OPS', name: 'Operations' },
      ],
      priorities: ['Highest', 'High', 'Medium', 'Low', 'Lowest'],
    };
  },
  async getProjectIssueTypes({ projectKey }) {
    const typesByProject = {
      CP: [
        { id: '1', name: 'Task' },
        { id: '2', name: 'Story' },
        { id: '3', name: 'Bug' },
        { id: '4', name: 'Epic' },
      ],
      OPS: [
        { id: '11', name: 'Bug' },
        { id: '12', name: 'Task' },
        { id: '13', name: 'Service Request' },
      ],
      MOB: [
        { id: '21', name: 'Service Request' },
        { id: '22', name: 'Incident' },
      ],
    };
    await new Promise((resolve) => setTimeout(resolve, 180));
    const issueTypes = typesByProject[projectKey];
    if (!issueTypes) return { __error: 'That Jira project was not found, or you do not have permission to create issues in it.' };
    return { projectKey, issueTypes };
  },
  async createTask({ projectKey, issueType = 'Task', summary, description, priority, assignToMe = true }) {
    const clean = String(summary || '').trim();
    if (!projectKey) return { ok: false, error: 'Choose a valid Jira project for the new task.' };
    if (!clean) return { ok: false, error: 'Enter a short summary for the new task.' };
    if (clean.toLowerCase().includes('fail')) {
      return { ok: false, error: 'Jira could not create the task: summary: Summary contains a forbidden word (preview simulation).' };
    }
    const allowed = { CP: ['Task', 'Story', 'Bug', 'Epic'], OPS: ['Bug', 'Task', 'Service Request'], MOB: ['Service Request', 'Incident'] };
    if (!(allowed[projectKey] || []).includes(issueType)) {
      return { ok: false, error: 'Jira could not create the task: issuetype: Specify a valid issue type' };
    }
    state.nextTaskId = state.nextTaskId || 106;
    const key = `${projectKey}-${state.nextTaskId}`;
    state.nextTaskId += 1;
    const rank = { Highest: 1, High: 2, Medium: 3, Low: 4, Lowest: 5 }[priority] || 3;
    const task = makeTask(key, clean, issueType, 'To Do', 'new', priority || 'Medium', rank, null, [], assignToMe ? 'Iftekhar Khan' : null);
    DETAILS[key] = { ...task, latestComment: null, worklogDraft: `Worked on ${key} (To Do): ${clean}${description ? `. ${description}` : '.'}` };
    if (assignToMe) TASKS.unshift({ ...task });
    return { ok: true, issue: { id: key, key, summary: clean, projectKey, issueType, priority: priority || null, assignedToMe: Boolean(assignToMe), note: assignToMe ? '' : 'The task was created but could not be assigned to you automatically.' } };
  },
};

/* ------------------------------ mock bridge --------------------------------- */

const listeners = new Map();

export async function invoke(name, payload = {}) {
  await new Promise((resolve) => setTimeout(resolve, 140));
  try {
    window.__mockCalls = window.__mockCalls || [];
    window.__mockCalls.push({ name, at: Date.now() });
  } catch (error) {
    /* ignore */
  }
  if (!resolvers[name]) {
    return { __error: `Mock resolver "${name}" is not implemented in preview mode.` };
  }
  hydrate();
  const result = await resolvers[name](payload);
  persist();
  return result;
}

export const view = {
  async getContext() {
    const params = new URLSearchParams(window.location.search);
    const module = params.get('module') || 'workspace';
    if (module === 'issue') {
      const issueKey = params.get('issueKey') || 'CP-101';
      return { accountId: 'mock-user', moduleKey: 'issue-focus-context', timezone: 'UTC', extension: { type: 'jira:issueContext', issue: { id: issueKey, key: issueKey, type: 'Bug' }, project: { key: 'CP', id: '1' } } };
    }
    return { accountId: 'mock-user', moduleKey: 'focus-workspace-page', timezone: 'UTC', extension: { type: 'jira:globalPage', location: window.location.href } };
  },
};

export const events = {
  emit(name, payload) {
    (listeners.get(name) || []).forEach((fn) => fn(payload));
  },
  on(name, handler) {
    if (!listeners.has(name)) listeners.set(name, []);
    listeners.get(name).push(handler);
    return Promise.resolve({ unsubscribe: () => { listeners.set(name, (listeners.get(name) || []).filter((fn) => fn !== handler)); } });
  },
};

export function showFlag(flag) {
  // eslint-disable-next-line no-console
  console.log('[mock showFlag]', flag);
  return { close: async () => true };
}

export const rovo = {
  async isEnabled() {
    return true;
  },
  async open(payload) {
    // eslint-disable-next-line no-console
    console.log('[mock rovo.open]', payload);
    window.dispatchEvent(new CustomEvent('contextpulse-mock-rovo', { detail: payload }));
  },
};

// Preview stand-in for @forge/bridge router: records calls so tests can verify
// that issue keys/titles request /browse/<KEY>.
export const router = {
  async open(location) {
    window.__mockRouterCalls = window.__mockRouterCalls || [];
    window.__mockRouterCalls.push({ method: 'open', location });
  },
  async navigate(location) {
    window.__mockRouterCalls = window.__mockRouterCalls || [];
    window.__mockRouterCalls.push({ method: 'navigate', location });
  },
};
