/**
 * timerService.js
 * ---------------------------------------------------------------------------
 * The brain behind ContextPulse. Everything is stored per-user in Forge's
 * Key-Value Store (@forge/kvs) under keys scoped by the user's Atlassian
 * accountId, so the Focus Workspace, the Issue Context panel and the Rovo
 * actions all share one source of truth.
 *
 * Elapsed time is never counted by a ticking client. Instead we persist real
 * timestamps (accumulatedMs + currentSegmentStart) and derive elapsed time on
 * every read, so timers never drift and survive refreshes, tab closes and
 * device switches.
 *
 * Key layout (all prefixed with cp:v1:{accountId}:):
 *   active-timer            -> the currently running/paused timer
 *   session-ref:{id}        -> pointer to a session key
 *   session:{endedAt}:{id}  -> finalized focus session + worklog draft/state
 *   switches                -> recent context switches (max 60, 24h window)
 *   last-focus              -> last issue the user started focusing on
 *   blocked-alerts          -> times a timer was started on a blocked issue
 *   interruptions           -> recent interruptions (manual button + Jira events)
 *   prefs                   -> { timeZone }
 *   daily:{YYYY-MM-DD}      -> long-lived daily aggregates (see insightsService.js)
 */

import { kvs, WhereConditions } from '@forge/kvs';
import { DEFAULT_TIME_ZONE, getDayKey, getDayStartMs, normalizeTimeZone } from './timeUtils.js';
import {
  normalizeReason,
  recordInterruption as recordInterruptionAggregate,
  recordSession as recordSessionAggregate,
  recordSwitch as recordSwitchAggregate,
  recordSwitchReason as recordSwitchReasonAggregate,
} from './insightsService.js';
import {
  JiraApiError,
  addWorklog,
  buildFallbackDraft,
  fetchIssueDetail,
  generateWorklogDraft,
  normalizeIssueKey,
  truncateText,
} from './jiraService.js';

const NS = 'cp:v1';
const SUFFIX = {
  active: 'active-timer',
  switches: 'switches',
  lastFocus: 'last-focus',
  prefs: 'prefs',
  alerts: 'blocked-alerts',
  interruptions: 'interruptions',
  sessionPrefix: 'session:',
  sessionRefPrefix: 'session-ref:',
};

const MAX_SESSIONS = 60;
const MAX_SWITCHES = 60;
const MAX_ALERTS = 40;
const MAX_INTERRUPTIONS = 40;
const INTERRUPTION_DEDUPE_MS = 10 * 60 * 1000;
const SWITCH_WINDOW_MS = 60 * 60 * 1000;
const MIN_SESSION_MS = 1000;
const MIN_WORKLOG_SECONDS = 60;
const MAX_WORKLOG_SECONDS = 86400;
const DEFAULT_FOCUS_MINUTES = 25;

/* -------------------------------------------------------------------------- */
/* Key helpers                                                                */
/* -------------------------------------------------------------------------- */

function keyFor(accountId, suffix) {
  return `${NS}:${accountId}:${suffix}`;
}

function padNumber(value, length) {
  return String(value).padStart(length, '0');
}

function sessionKey(accountId, endedAt, sessionId) {
  return keyFor(accountId, `${SUFFIX.sessionPrefix}${padNumber(Math.trunc(endedAt), 15)}:${sessionId}`);
}

function sessionRefKey(accountId, sessionId) {
  return keyFor(accountId, `${SUFFIX.sessionRefPrefix}${sessionId}`);
}

function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(num)));
}

/* -------------------------------------------------------------------------- */
/* Pure time + stats helpers (exported for reuse and testing)                 */
/* -------------------------------------------------------------------------- */

/** Elapsed milliseconds derived from persisted timestamps. */
export function computeElapsedMs(timer, now = Date.now()) {
  if (!timer) {
    return 0;
  }
  const base = Math.max(0, Number(timer.accumulatedMs) || 0);
  if (timer.status === 'running' && timer.currentSegmentStart) {
    return base + Math.max(0, now - Number(timer.currentSegmentStart));
  }
  return base;
}

/** Target duration for a Pomodoro timer, or null for a stopwatch. */
export function getTargetMs(timer) {
  if (!timer || timer.mode !== 'pomodoro') {
    return null;
  }
  const minutes = Math.max(1, Number(timer.focusMinutes) || DEFAULT_FOCUS_MINUTES);
  return minutes * 60 * 1000;
}

/**
 * Rounds a raw duration to whole minutes, rounding up, never below 1 minute
 * and never above Jira's 24h single-worklog ceiling. Returns seconds.
 */
export function roundWorklogSeconds(durationMs) {
  const ms = Math.max(0, Number(durationMs) || 0);
  return Math.min(MAX_WORKLOG_SECONDS, Math.max(MIN_WORKLOG_SECONDS, Math.ceil(ms / 60000) * 60));
}

/** Formats milliseconds as "2h 05m", "25m" or "42s" for readable summaries. */
export function formatDurationMs(ms) {
  const totalSeconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${padNumber(minutes, 2)}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

/** Focus Health classification from context switches in the last 60 minutes. */
export function computeFocusHealth(switchesLastHourCount) {
  const count = Math.max(0, Number(switchesLastHourCount) || 0);
  if (count <= 1) {
    return {
      level: 'steady',
      label: 'Steady',
      count,
      message:
        count === 0
          ? 'No context switches in the last hour. Deep work is protected.'
          : 'One context switch in the last hour. Focus is holding steady.',
    };
  }
  if (count <= 3) {
    return {
      level: 'fragmented',
      label: 'Fragmented',
      count,
      message: `${count} context switches in the last hour. Try finishing one thread before switching again.`,
    };
  }
  return {
    level: 'scattered',
    label: 'Scattered',
    count,
    message: `${count} context switches in the last hour. Pause, pick one issue and give it a full block.`,
  };
}

export function countSwitchesLastHour(switches, now = Date.now()) {
  if (!Array.isArray(switches)) {
    return [];
  }
  return switches.filter((entry) => entry && now - Number(entry.at || 0) <= SWITCH_WINDOW_MS && Number(entry.at || 0) <= now + 5000);
}

export { getDayKey, getDayStartMs, normalizeTimeZone };

/* -------------------------------------------------------------------------- */
/* Serialization                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Adds derived, read-only fields to a stored timer:
 *  - elapsedMs: live elapsed time computed from persisted timestamps
 *  - targetMs: Pomodoro target (or null)
 *  - pomodoroComplete: focus block finished and waiting to be logged
 *  - isOvertime: user chose to keep going past the Pomodoro target
 */
export function serializeTimer(timer, now = Date.now()) {
  if (!timer) {
    return null;
  }
  const elapsedMs = computeElapsedMs(timer, now);
  const targetMs = getTargetMs(timer);
  const blockedBy = Array.isArray(timer.blockedBy) ? timer.blockedBy : [];
  const reachedTarget = Boolean(targetMs && elapsedMs >= targetMs);
  const overtimeFlag = Boolean(timer.overtime);
  return {
    ...timer,
    blockedBy,
    elapsedMs,
    targetMs,
    pomodoroComplete: Boolean(targetMs && reachedTarget && !overtimeFlag),
    isOvertime: Boolean(targetMs && reachedTarget && overtimeFlag),
    isBlocked: blockedBy.length > 0,
    serverNow: now,
  };
}

/** Removes internal fields before sending a session to the UI. */
export function publicSession(session) {
  if (!session) {
    return null;
  }
  const { _key, ...rest } = session;
  return rest;
}

/* -------------------------------------------------------------------------- */
/* Low-level KVS access                                                       */
/* -------------------------------------------------------------------------- */

export async function getPrefs(accountId) {
  const stored = await kvs.get(keyFor(accountId, SUFFIX.prefs));
  return {
    timeZone: normalizeTimeZone(stored?.timeZone || DEFAULT_TIME_ZONE),
    updatedAt: stored?.updatedAt || null,
  };
}

export async function savePrefs({ accountId, timeZone, now = Date.now() }) {
  const normalized = normalizeTimeZone(timeZone);
  const prefs = { timeZone: normalized, updatedAt: now };
  await kvs.set(keyFor(accountId, SUFFIX.prefs), prefs);
  return prefs;
}

async function resolveTimeZone(accountId, requestedTimeZone) {
  const prefs = await getPrefs(accountId);
  if (typeof requestedTimeZone === 'string' && requestedTimeZone.trim()) {
    const normalized = normalizeTimeZone(requestedTimeZone);
    if (normalized !== prefs.timeZone) {
      await kvs.set(keyFor(accountId, SUFFIX.prefs), { timeZone: normalized, updatedAt: Date.now() });
    }
    return normalized;
  }
  return prefs.timeZone;
}

export async function getActiveTimer(accountId) {
  const value = await kvs.get(keyFor(accountId, SUFFIX.active));
  return value || null;
}

async function saveActiveTimer(accountId, timer) {
  await kvs.set(keyFor(accountId, SUFFIX.active), timer);
}

async function deleteActiveTimer(accountId) {
  await kvs.delete(keyFor(accountId, SUFFIX.active));
}

async function getSwitches(accountId) {
  const value = await kvs.get(keyFor(accountId, SUFFIX.switches));
  return Array.isArray(value) ? value : [];
}

/** Best-effort time zone for aggregates. Never throws - stats must not break timers. */
async function aggregateTimeZone(accountId) {
  try {
    const prefs = await getPrefs(accountId);
    return prefs.timeZone;
  } catch (error) {
    return DEFAULT_TIME_ZONE;
  }
}

/** Runs an aggregate write without ever failing the timer action that triggered it. */
async function safeAggregate(label, task) {
  try {
    await task();
  } catch (error) {
    console.warn(`[ContextPulse] Daily aggregate (${label}) skipped: ${error?.message || error}`);
  }
}

async function getInterruptions(accountId) {
  const value = await kvs.get(keyFor(accountId, SUFFIX.interruptions));
  return Array.isArray(value) ? value : [];
}

async function getBlockedAlerts(accountId) {
  const value = await kvs.get(keyFor(accountId, SUFFIX.alerts));
  return Array.isArray(value) ? value : [];
}

async function recordBlockedAlert(accountId, alert, existingAlerts) {
  const alerts = Array.isArray(existingAlerts) ? [...existingAlerts] : await getBlockedAlerts(accountId);
  alerts.push(alert);
  const pruned = alerts.slice(-MAX_ALERTS);
  await kvs.set(keyFor(accountId, SUFFIX.alerts), pruned);
  return pruned;
}

/**
 * Records a context switch (moving focus from one issue to another). Only
 * switches within the last 24 hours are retained, capped at 60 entries.
 */
async function recordContextSwitch(accountId, fromKey, toKey, at, existingSwitches) {
  const base = Array.isArray(existingSwitches) ? existingSwitches : await getSwitches(accountId);
  const entry = {
    at,
    fromKey: fromKey || null,
    toKey,
  };
  const kept = [...base, entry]
    .filter((item) => item && at - Number(item.at || 0) <= 24 * 60 * 60 * 1000)
    .slice(-MAX_SWITCHES);
  await kvs.set(keyFor(accountId, SUFFIX.switches), kept);
  await safeAggregate('switch', async () =>
    recordSwitchAggregate({ accountId, timeZone: await aggregateTimeZone(accountId), at }),
  );
  return { entry, switches: kept };
}

/* -------------------------------------------------------------------------- */
/* Sessions                                                                   */
/* -------------------------------------------------------------------------- */

/** Persists a session record and its lookup pointer. */
async function saveSessionRecord(accountId, session) {
  const key = sessionKey(accountId, session.endedAt, session.id);
  await Promise.all([
    kvs.set(key, session),
    kvs.set(sessionRefKey(accountId, session.id), key),
  ]);
  return session;
}

/** Looks up a session by id in O(1) KVS gets. */
export async function getSession(accountId, sessionId) {
  if (typeof sessionId !== 'string' || !/^[a-z0-9]{4,40}$/i.test(sessionId)) {
    return null;
  }
  const ref = await kvs.get(sessionRefKey(accountId, sessionId));
  if (!ref || typeof ref !== 'string') {
    return null;
  }
  const session = await kvs.get(ref);
  return session || null;
}

/** Lists the user's sessions, newest first. */
export async function listSessions(accountId, limit = 30) {
  const prefix = keyFor(accountId, SUFFIX.sessionPrefix);
  const rows = [];
  let cursor;
  for (let page = 0; page < 3; page += 1) {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) {
      query = query.cursor(cursor);
    }
    const result = await query.getMany();
    rows.push(...(result?.results || []));
    if (!result?.nextCursor || rows.length >= 300) {
      break;
    }
    cursor = result.nextCursor;
  }
  return rows
    .map((row) => publicSession(row.value))
    .filter((session) => session && session.id)
    .sort((a, b) => (Number(b.endedAt) || 0) - (Number(a.endedAt) || 0))
    .slice(0, limit);
}

/** Keeps the per-user session history bounded (newest MAX_SESSIONS kept). */
async function pruneSessions(accountId) {
  try {
    const prefix = keyFor(accountId, SUFFIX.sessionPrefix);
    const result = await kvs
      .query()
      .where('key', WhereConditions.beginsWith(prefix))
      .limit(100)
      .getMany();
    const rows = (result?.results || []).slice().sort((a, b) => String(a.key).localeCompare(String(b.key)));
    const excess = rows.length - MAX_SESSIONS;
    if (excess <= 0) {
      return;
    }
    const stale = rows.slice(0, excess);
    await Promise.all(
      stale.map(async (row) => {
        const sessionId = row.value?.id;
        await Promise.all([
          kvs.delete(row.key),
          sessionId ? kvs.delete(sessionRefKey(accountId, sessionId)) : Promise.resolve(),
        ]);
      }),
    );
  } catch (error) {
    console.warn(`[ContextPulse] Session pruning skipped: ${error?.message || error}`);
  }
}

/**
 * Turns a finished timer into a persisted session with a pending worklog draft.
 */
async function finalizeIntoSession({ accountId, timer, durationMs, endedAt, draft, switches, autoStopped = null }) {
  const seconds = roundWorklogSeconds(durationMs);
  const switchesLastHour = countSwitchesLastHour(switches, endedAt).length;
  const blockedBy = Array.isArray(timer.blockedBy) ? timer.blockedBy : [];
  const draftComment = truncateText(draft || buildFallbackDraft(timer), 900);
  const session = {
    id: newId(),
    issueKey: timer.issueKey,
    issueSummary: timer.issueSummary || '',
    issueType: timer.issueType || 'Task',
    issueStatus: timer.issueStatus || { name: 'In Progress', categoryKey: 'indeterminate' },
    mode: timer.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch',
    focusMinutes: timer.mode === 'pomodoro' ? timer.focusMinutes || DEFAULT_FOCUS_MINUTES : null,
    startedAt: Number(timer.startedAt) || endedAt,
    endedAt,
    durationMs: Math.max(0, Math.round(durationMs)),
    loggedSeconds: seconds,
    switchesInLastHour: switchesLastHour,
    wasBlocked: blockedBy.length > 0,
    blockedBy,
    autoStopped: autoStopped ? { reason: String(autoStopped.reason || 'auto'), at: endedAt } : null,
    draftComment,
    comment: draftComment,
    worklog: {
      status: 'pending',
      worklogId: null,
      loggedAt: null,
      timeSpentSeconds: seconds,
      timeSpent: null,
      error: null,
    },
    createdAt: endedAt,
    updatedAt: endedAt,
  };
  await saveSessionRecord(accountId, session);
  await pruneSessions(accountId);
  await safeAggregate('session', async () =>
    recordSessionAggregate({
      accountId,
      timeZone: await aggregateTimeZone(accountId),
      endedAt,
      durationMs,
    }),
  );
  return session;
}

/* -------------------------------------------------------------------------- */
/* Timer commands                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Starts a timer for an issue, or switches the active timer to it.
 *
 * - Same issue, already running  -> unchanged
 * - Same issue, paused           -> resumed
 * - Different issue active       -> previous timer is auto-saved as a pending
 *                                   worklog draft session, a context switch is
 *                                   recorded, and the new timer starts
 * - No active timer              -> starts; records a context switch if the
 *                                   last focused issue was different
 */
export async function startTimer({
  accountId,
  issueKey: rawIssueKey,
  mode: rawMode = 'stopwatch',
  focusMinutes: rawFocusMinutes,
  now = Date.now(),
}) {
  const issueKey = normalizeIssueKey(rawIssueKey);
  if (!issueKey) {
    throw new Error(`"${truncateText(rawIssueKey, 40)}" is not a valid Jira issue key. Use a key such as PROJ-123.`);
  }
  const mode = rawMode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
  const focusMinutes = mode === 'pomodoro' ? clampInt(rawFocusMinutes, 5, 120, DEFAULT_FOCUS_MINUTES) : null;

  // Fresh Jira context first: validates access and gives us summary + blockers.
  const detail = await fetchIssueDetail(issueKey, { includeComments: false });

  const [existing, lastFocus, switches, alerts] = await Promise.all([
    getActiveTimer(accountId),
    kvs.get(keyFor(accountId, SUFFIX.lastFocus)),
    getSwitches(accountId),
    getBlockedAlerts(accountId),
  ]);

  const snapshotFields = {
    issueKey,
    issueSummary: detail.summary,
    issueType: detail.issueType,
    issueStatus: { name: detail.status.name, categoryKey: detail.status.categoryKey },
    priority: { name: detail.priority.name, rank: detail.priority.rank },
    blockedBy: detail.blockedBy,
  };

  let finalSwitches = switches;
  let contextSwitchEntry = null;
  let savedSession = null;

  /* ---------- Case 1: same issue already has the active timer ---------- */
  if (existing && existing.issueKey === issueKey) {
    const next = { ...existing, ...snapshotFields };
    let changed = JSON.stringify(existing.blockedBy || []) !== JSON.stringify(snapshotFields.blockedBy);
    let resumed = false;

    if (next.status === 'paused') {
      const target = getTargetMs(next);
      if (next.mode === 'pomodoro' && target && (Number(next.accumulatedMs) || 0) >= target) {
        next.overtime = true; // continue past a finished Pomodoro block as overtime
      }
      next.status = 'running';
      next.currentSegmentStart = now;
      next.resumeCount = (Number(next.resumeCount) || 0) + 1;
      next.updatedAt = now;
      resumed = true;
      changed = true;
    }

    if (changed) {
      await saveActiveTimer(accountId, next);
    }

    let recordedAlert = false;
    if (snapshotFields.blockedBy.length > 0) {
      await recordBlockedAlert(accountId, { at: now, issueKey, blockedBy: snapshotFields.blockedBy.map((b) => b.key) }, alerts);
      recordedAlert = true;
    }

    const lastHour = countSwitchesLastHour(finalSwitches, now);
    return {
      ok: true,
      timer: serializeTimer(next, now),
      resumed,
      unchanged: !resumed,
      savedSession: null,
      contextSwitch: null,
      blockedBy: snapshotFields.blockedBy,
      isBlocked: snapshotFields.blockedBy.length > 0,
      alertRecorded: recordedAlert,
      switchesLastHour: lastHour.length,
      focusHealth: computeFocusHealth(lastHour.length),
    };
  }

  /* ---------- Case 2: switching away from another active issue ---------- */
  if (existing && existing.issueKey !== issueKey) {
    const previousElapsedMs = computeElapsedMs(existing, now);
    if (previousElapsedMs >= MIN_SESSION_MS) {
      let draft;
      try {
        const previousDetail = await fetchIssueDetail(existing.issueKey, { includeLinks: false });
        draft = previousDetail.worklogDraft;
      } catch (error) {
        draft = buildFallbackDraft(existing);
      }
      savedSession = await finalizeIntoSession({
        accountId,
        timer: existing,
        durationMs: previousElapsedMs,
        endedAt: now,
        draft,
        switches,
      });
    }
    const recorded = await recordContextSwitch(accountId, existing.issueKey, issueKey, now, switches);
    finalSwitches = recorded.switches;
    contextSwitchEntry = recorded.entry;
  } else if (!existing && lastFocus?.issueKey && lastFocus.issueKey !== issueKey) {
    /* ---------- Case 3: fresh timer, but user was recently on another issue ---------- */
    const recorded = await recordContextSwitch(accountId, lastFocus.issueKey, issueKey, now, switches);
    finalSwitches = recorded.switches;
    contextSwitchEntry = recorded.entry;
  }

  /* ---------- Create and persist the new timer ---------- */
  const timer = {
    id: newId(),
    ...snapshotFields,
    mode,
    focusMinutes,
    status: 'running',
    startedAt: now,
    currentSegmentStart: now,
    accumulatedMs: 0,
    overtime: false,
    pauseCount: 0,
    resumeCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await saveActiveTimer(accountId, timer);
  await kvs.set(keyFor(accountId, SUFFIX.lastFocus), { issueKey, at: now });

  let alertRecorded = false;
  if (detail.blockedBy.length > 0) {
    await recordBlockedAlert(
      accountId,
      { at: now, issueKey, blockedBy: detail.blockedBy.map((b) => b.key) },
      alerts,
    );
    alertRecorded = true;
  }

  const lastHour = countSwitchesLastHour(finalSwitches, now);
  return {
    ok: true,
    timer: serializeTimer(timer, now),
    resumed: false,
    unchanged: false,
    savedSession: savedSession ? publicSession(savedSession) : null,
    contextSwitch: contextSwitchEntry
      ? { fromKey: contextSwitchEntry.fromKey, toKey: contextSwitchEntry.toKey, at: contextSwitchEntry.at }
      : null,
    blockedBy: detail.blockedBy,
    isBlocked: detail.blockedBy.length > 0,
    alertRecorded,
    switchesLastHour: lastHour.length,
    focusHealth: computeFocusHealth(lastHour.length),
  };
}

/**
 * Pauses the active timer. When `reason === 'pomodoro-complete'` and the
 * elapsed time has just crossed the Pomodoro target, time is clamped exactly
 * to the target so a 25-minute block logs as 25 minutes, never 26.
 */
export async function pauseTimer({ accountId, reason = 'user', now = Date.now() }) {
  const active = await getActiveTimer(accountId);
  if (!active) {
    return { ok: true, timer: null, switchesLastHour: 0, focusHealth: computeFocusHealth(0) };
  }
  if (active.status === 'paused') {
    return { ok: true, timer: serializeTimer(active, now), alreadyPaused: true };
  }

  const elapsedMs = computeElapsedMs(active, now);
  const targetMs = getTargetMs(active);
  let accumulatedMs = elapsedMs;
  let completed = false;
  if (reason === 'pomodoro-complete' && targetMs && elapsedMs >= targetMs && !active.overtime) {
    accumulatedMs = targetMs;
    completed = true;
  }

  const updated = {
    ...active,
    status: 'paused',
    accumulatedMs,
    currentSegmentStart: null,
    pauseCount: (Number(active.pauseCount) || 0) + 1,
    autoPaused: completed,
    updatedAt: now,
  };
  await saveActiveTimer(accountId, updated);

  const switches = await getSwitches(accountId);
  const lastHour = countSwitchesLastHour(switches, now);
  return {
    ok: true,
    timer: serializeTimer(updated, now),
    autoCompleted: completed,
    switchesLastHour: lastHour.length,
    focusHealth: computeFocusHealth(lastHour.length),
  };
}

/**
 * Resumes a paused timer. If a Pomodoro block already reached its target,
 * resuming continues into "overtime" instead of immediately completing again.
 */
export async function resumeTimer({ accountId, now = Date.now() }) {
  const active = await getActiveTimer(accountId);
  if (!active) {
    return { ok: true, timer: null, switchesLastHour: 0, focusHealth: computeFocusHealth(0) };
  }
  if (active.status === 'running') {
    return { ok: true, timer: serializeTimer(active, now), unchanged: true };
  }

  const accumulatedMs = Math.max(0, Number(active.accumulatedMs) || 0);
  const targetMs = getTargetMs(active);
  const updated = {
    ...active,
    status: 'running',
    currentSegmentStart: now,
    overtime: Boolean(active.overtime || (targetMs && accumulatedMs >= targetMs)),
    autoPaused: false,
    resumeCount: (Number(active.resumeCount) || 0) + 1,
    updatedAt: now,
  };
  await saveActiveTimer(accountId, updated);

  const switches = await getSwitches(accountId);
  const lastHour = countSwitchesLastHour(switches, now);
  return {
    ok: true,
    timer: serializeTimer(updated, now),
    switchesLastHour: lastHour.length,
    focusHealth: computeFocusHealth(lastHour.length),
  };
}

/**
 * Stops the active timer and turns it into a persisted session with an
 * auto-generated worklog draft. The worklog itself is only sent to Jira after
 * the user reviews and confirms it (syncWorklog).
 */
export async function stopTimer({ accountId, now = Date.now(), auto = null, asApp = false }) {
  const active = await getActiveTimer(accountId);
  if (!active) {
    return {
      ok: true,
      alreadyStopped: true,
      timer: null,
      session: null,
      switchesLastHour: 0,
      focusHealth: computeFocusHealth(0),
    };
  }

  const elapsedMs = computeElapsedMs(active, now);
  await deleteActiveTimer(accountId);

  const switches = await getSwitches(accountId);
  const lastHour = countSwitchesLastHour(switches, now);

  if (elapsedMs < MIN_SESSION_MS) {
    return {
      ok: true,
      shortSession: true,
      elapsedMs,
      timer: null,
      session: null,
      switchesLastHour: lastHour.length,
      focusHealth: computeFocusHealth(lastHour.length),
    };
  }

  let draft;
  try {
    const detail = await fetchIssueDetail(active.issueKey, { includeLinks: false, asApp });
    draft = detail.worklogDraft || generateWorklogDraft(detail);
  } catch (error) {
    console.warn(`[ContextPulse] Using fallback draft for ${active.issueKey}: ${error?.message || error}`);
    draft = buildFallbackDraft(active);
  }

  const session = await finalizeIntoSession({
    accountId,
    timer: active,
    durationMs: elapsedMs,
    endedAt: now,
    draft,
    switches,
    autoStopped: auto,
  });

  return {
    ok: true,
    timer: null,
    session: publicSession(session),
    switchesLastHour: lastHour.length,
    focusHealth: computeFocusHealth(lastHour.length),
  };
}

/**
 * Logs a finalized session's time to the real Jira issue as a worklog with an
 * ADF comment. Idempotent: an already-logged session is never logged twice.
 * On failure the session stays "pending" and the error is returned for inline
 * display so the user can retry without losing their draft.
 */
export async function syncWorklog({ accountId, sessionId, comment, timeSpentSeconds, now = Date.now() }) {
  const session = await getSession(accountId, sessionId);
  if (!session) {
    return { ok: false, error: 'That focus session could not be found. Refresh and try again.' };
  }
  if (session.worklog?.status === 'logged') {
    return {
      ok: true,
      alreadyLogged: true,
      session: publicSession(session),
      worklog: {
        id: session.worklog.worklogId,
        issueKey: session.issueKey,
        timeSpentSeconds: session.worklog.timeSpentSeconds,
        timeSpent: session.worklog.timeSpent,
      },
    };
  }

  let seconds;
  if (timeSpentSeconds === undefined || timeSpentSeconds === null || timeSpentSeconds === '') {
    seconds = roundWorklogSeconds((Number(session.loggedSeconds) || 60) * 1000);
  } else {
    const requested = Number(timeSpentSeconds);
    if (!Number.isFinite(requested) || requested < MIN_WORKLOG_SECONDS) {
      return { ok: false, error: 'Jira worklogs must be at least 1 minute. Increase the time and try again.' };
    }
    if (requested > MAX_WORKLOG_SECONDS) {
      return { ok: false, error: 'A single Jira worklog cannot exceed 24 hours. Reduce the time or split the session.' };
    }
    seconds = Math.round(requested);
  }

  const cleanedComment = String(comment == null ? '' : comment)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000);
  const finalComment = cleanedComment || session.draftComment || session.comment || 'Worked on this issue.';

  try {
    const worklog = await addWorklog(session.issueKey, {
      timeSpentSeconds: seconds,
      comment: finalComment,
      startedMs: session.startedAt || session.endedAt || now,
    });
    const updated = {
      ...session,
      comment: finalComment,
      loggedSeconds: seconds,
      worklog: {
        status: 'logged',
        worklogId: worklog.id,
        loggedAt: now,
        timeSpentSeconds: worklog.timeSpentSeconds || seconds,
        timeSpent: worklog.timeSpent || '',
        error: null,
      },
      updatedAt: now,
    };
    await saveSessionRecord(accountId, updated);
    return { ok: true, session: publicSession(updated), worklog };
  } catch (error) {
    const message =
      error instanceof JiraApiError
        ? error.message
        : 'Could not add the worklog to Jira right now. Check your connection and try again.';
    console.warn(`[ContextPulse] Worklog sync failed for session ${sessionId}: ${message}`);
    const updated = {
      ...session,
      worklog: { ...session.worklog, error: message, lastAttemptAt: now },
      updatedAt: now,
    };
    try {
      await saveSessionRecord(accountId, updated);
    } catch (saveError) {
      console.warn(`[ContextPulse] Could not persist worklog error: ${saveError?.message || saveError}`);
    }
    return { ok: false, error: message, session: publicSession(updated) };
  }
}

/** Marks a pending session as skipped (not logged to Jira). */
export async function dismissSession({ accountId, sessionId, now = Date.now() }) {
  const session = await getSession(accountId, sessionId);
  if (!session) {
    return { ok: false, error: 'That focus session could not be found.' };
  }
  if (session.worklog?.status === 'logged') {
    return { ok: true, session: publicSession(session), note: 'That session is already logged to Jira.' };
  }
  const updated = {
    ...session,
    worklog: { ...session.worklog, status: 'skipped', dismissedAt: now, error: null },
    updatedAt: now,
  };
  await saveSessionRecord(accountId, updated);
  return { ok: true, session: publicSession(updated) };
}

/**
 * Stops the user's timer when its issue was just resolved (called from the
 * Jira issue-updated trigger, so Jira calls run as the app). The result is a
 * normal pending worklog draft - nothing is ever logged automatically.
 */
export async function autoStopOnResolved({ accountId, issueKey, now = Date.now() }) {
  const active = await getActiveTimer(accountId);
  if (!active || active.issueKey !== issueKey) {
    return { ok: true, stopped: false };
  }
  const result = await stopTimer({ accountId, now, auto: { reason: 'issue-resolved' }, asApp: true });
  return { ...result, stopped: Boolean(result.session) || Boolean(result.shortSession) };
}

/**
 * Tags a recorded context switch with the reason the user gives afterwards
 * ("interruption", "blocked", "priority", "finished"). Changing the reason
 * moves the count in the daily aggregate.
 */
export async function setSwitchReason({ accountId, at, reason }) {
  const normalized = normalizeReason(reason);
  if (!normalized) {
    throw new Error('Choose one of: interruption, blocked, priority changed, finished the task.');
  }
  const switches = await getSwitches(accountId);
  const index = switches.findIndex((entry) => Number(entry?.at) === Number(at));
  if (index === -1) {
    return { ok: false, error: 'That context switch is no longer in your history, so it could not be tagged.' };
  }
  const previous = switches[index].reason || null;
  const updated = switches.map((entry, i) => (i === index ? { ...entry, reason: normalized } : entry));
  await kvs.set(keyFor(accountId, SUFFIX.switches), updated);
  await safeAggregate('switch-reason', async () =>
    recordSwitchReasonAggregate({
      accountId,
      timeZone: await aggregateTimeZone(accountId),
      at: Number(at),
      reason: normalized,
      previousReason: previous,
    }),
  );
  return { ok: true, reason: normalized, previousReason: previous };
}

/**
 * Records an interruption: the manual "I was interrupted" button, or a Jira
 * event (mention / assignment) that arrived while a timer was running.
 * Event-sourced interruptions only count while a timer is running and on a
 * different issue, and are de-duplicated for 10 minutes.
 */
export async function logInterruption({ accountId, source = 'manual', issueKey = null, now = Date.now() }) {
  const kind = ['manual', 'mention', 'assigned'].includes(source) ? source : 'manual';
  const [active, existing] = await Promise.all([getActiveTimer(accountId), getInterruptions(accountId)]);

  if (kind !== 'manual') {
    if (!active || active.status !== 'running') {
      return { ok: true, recorded: false, skipped: 'no-running-timer' };
    }
    if (issueKey && issueKey === active.issueKey) {
      return { ok: true, recorded: false, skipped: 'same-issue' };
    }
    const duplicate = existing.find(
      (entry) =>
        entry.source === kind && entry.issueKey === (issueKey || null) && now - Number(entry.at || 0) < INTERRUPTION_DEDUPE_MS,
    );
    if (duplicate) {
      return { ok: true, recorded: false, skipped: 'duplicate' };
    }
  }

  const entry = {
    at: now,
    source: kind,
    issueKey: issueKey || null,
    activeIssueKey: active?.issueKey || null,
  };
  const kept = [...existing, entry].filter((item) => now - Number(item.at || 0) <= 7 * 24 * 60 * 60 * 1000).slice(-MAX_INTERRUPTIONS);
  await kvs.set(keyFor(accountId, SUFFIX.interruptions), kept);
  await safeAggregate('interruption', async () =>
    recordInterruptionAggregate({ accountId, timeZone: await aggregateTimeZone(accountId), at: now, source: kind }),
  );
  const lastHour = kept.filter((item) => now - Number(item.at || 0) <= SWITCH_WINDOW_MS);
  return { ok: true, recorded: true, entry, interruptionsLastHour: lastHour.length };
}

/* -------------------------------------------------------------------------- */
/* Read models                                                                */
/* -------------------------------------------------------------------------- */

function computeStats({ sessions, activeTimer, switches, alerts, now, timeZone }) {
  const dayStart = getDayStartMs(now, timeZone);
  const todaySessions = sessions.filter(
    (session) => Number(session.endedAt) >= dayStart && Number(session.endedAt) <= now,
  );
  const activeElapsed = activeTimer ? computeElapsedMs(activeTimer, now) : 0;
  // Portion of the active timer that belongs to today (also handles timers
  // that were started before midnight and are still running).
  const activeTodayMs = activeTimer
    ? Number(activeTimer.startedAt) >= dayStart
      ? activeElapsed
      : activeTimer.status === 'running'
        ? Math.max(0, now - dayStart)
        : 0
    : 0;

  const sessionsFocusMs = todaySessions.reduce((sum, session) => sum + (Number(session.durationMs) || 0), 0);
  const todayFocusMs = sessionsFocusMs + activeTodayMs;

  let todayLoggedMs = 0;
  let todayPendingMs = 0;
  let todaySkippedMs = 0;
  let loggedSessionsCount = 0;
  let pendingSessionsCount = 0;
  for (const session of todaySessions) {
    const status = session.worklog?.status || 'pending';
    if (status === 'logged') {
      todayLoggedMs += (Number(session.worklog?.timeSpentSeconds) || Number(session.loggedSeconds) || 0) * 1000;
      loggedSessionsCount += 1;
    } else if (status === 'skipped') {
      todaySkippedMs += (Number(session.loggedSeconds) || 0) * 1000;
    } else {
      todayPendingMs += (Number(session.loggedSeconds) || 0) * 1000;
      pendingSessionsCount += 1;
    }
  }

  const switchesLastHour = countSwitchesLastHour(switches, now);
  const health = computeFocusHealth(switchesLastHour.length);
  const blockedAlertsToday = alerts.filter((alert) => Number(alert.at) >= dayStart && Number(alert.at) <= now + 5000);

  /* ------------------------------------------------------------------------ */
  /* Per-issue "today" rollup. One source of truth for the Today's Focus      */
  /* Breakdown chart and the START / COMPLETE / DURATION columns of the       */
  /* Active Task Queue table.                                                 */
  /* ------------------------------------------------------------------------ */
  const byIssue = new Map();
  const ensureIssue = (issueKey, summary, statusInfo) => {
    let current = byIssue.get(issueKey);
    if (!current) {
      current = {
        issueKey,
        summary: summary || '',
        statusName: statusInfo?.name || '',
        statusCategoryKey: statusInfo?.categoryKey || 'new',
        ms: 0, // focus time today: finalized sessions + active timer portion
        finalizedMs: 0, // finalized (completed) sessions today only - the base for live durations
        sessions: 0, // finalized sessions today + 1 while the active timer is on this issue
        finalizedSessions: 0,
        startedAt: null, // earliest start today (finalized sessions and/or the active timer)
        lastEndedAt: null, // latest finalized session end today
        hasActive: false,
        activeStatus: null,
        pendingSessionId: null, // latest finalized session still awaiting worklog review
        _pendingEndedAt: 0,
      };
      byIssue.set(issueKey, current);
    }
    if (summary) current.summary = summary;
    if (statusInfo?.name) current.statusName = statusInfo.name;
    if (statusInfo?.categoryKey) current.statusCategoryKey = statusInfo.categoryKey;
    return current;
  };

  for (const session of todaySessions) {
    const current = ensureIssue(session.issueKey, session.issueSummary, session.issueStatus);
    const finalizedDuration = Number(session.durationMs) || 0;
    current.ms += finalizedDuration;
    current.finalizedMs += finalizedDuration;
    current.sessions += 1;
    current.finalizedSessions += 1;
    const started = Number(session.startedAt) || Number(session.endedAt) || null;
    if (started && (current.startedAt === null || started < current.startedAt)) {
      current.startedAt = started;
    }
    const ended = Number(session.endedAt) || null;
    if (ended && (current.lastEndedAt === null || ended > current.lastEndedAt)) {
      current.lastEndedAt = ended;
    }
    if ((session.worklog?.status || 'pending') === 'pending' && ended && ended > current._pendingEndedAt) {
      current.pendingSessionId = session.id;
      current._pendingEndedAt = ended;
    }
  }
  if (activeTimer) {
    const current = ensureIssue(activeTimer.issueKey, activeTimer.issueSummary, activeTimer.issueStatus);
    current.ms += activeTodayMs;
    current.sessions += 1;
    current.hasActive = true;
    current.activeStatus = activeTimer.status;
    const started = Number(activeTimer.startedAt) || null;
    if (started && (current.startedAt === null || started < current.startedAt)) {
      current.startedAt = started;
    }
  }

  const breakdown = [...byIssue.values()]
    .map((item) => {
      const { _pendingEndedAt, lastEndedAt, ...rest } = item;
      const isDone = rest.statusCategoryKey === 'done';
      return {
        ...rest,
        isDone,
        // COMPLETE column: only shown once the issue itself is Done.
        completedAt: isDone ? lastEndedAt : null,
      };
    })
    .sort((a, b) => b.ms - a.ms);

  const todayByIssue = {};
  for (const item of breakdown) {
    todayByIssue[item.issueKey] = item;
  }

  return {
    dayStartMs: dayStart,
    todayFocusMs,
    // Finalized (completed) sessions only - the live UI adds the active timer's
    // current elapsed time on top so ticking never depends on refresh timing.
    todayFinalizedFocusMs: sessionsFocusMs,
    todayLoggedMs,
    todayPendingMs,
    todaySkippedMs,
    // Finalized sessions today + 1 when a timer is currently active.
    todaySessionsCount: todaySessions.length + (activeTimer ? 1 : 0),
    // Kept separate so KPIs, the Breakdown chart and Recent Focus Sessions can
    // tell one consistent story ("1 active · 0 sessions" vs a live row).
    todayCompletedSessions: todaySessions.length,
    todayActiveCount: activeTimer ? 1 : 0,
    finalizedSessionsCountToday: todaySessions.length,
    loggedSessionsCount,
    pendingSessionsCount,
    contextSwitchesLastHour: switchesLastHour.length,
    focusHealth: health,
    blockedAlertsToday: blockedAlertsToday.length,
    activeTimerIsBlocked: Boolean(activeTimer && Array.isArray(activeTimer.blockedBy) && activeTimer.blockedBy.length > 0),
    breakdown,
    todayByIssue,
  };
}

/** Small read model of recent interruptions shared by the dashboard and polling snapshot. */
export function summarizeInterruptions(entries, now = Date.now()) {
  const list = Array.isArray(entries) ? entries : [];
  const lastHour = list.filter((entry) => now - Number(entry?.at || 0) <= SWITCH_WINDOW_MS);
  return {
    lastHour: lastHour.length,
    latest: list.length ? list[list.length - 1] : null,
    recent: list.slice(-5).reverse(),
  };
}

/**
 * Full dashboard read model used by the Focus Workspace and the Issue Context
 * panel. Refreshes the active timer's blocker snapshot from Jira (one call)
 * so blocker warnings stay accurate while a timer runs.
 */
export async function getDashboard({ accountId, timeZone, now = Date.now() }) {
  const tz = await resolveTimeZone(accountId, timeZone);
  const [activeRaw, switches, sessions, alerts, interruptions] = await Promise.all([
    getActiveTimer(accountId),
    getSwitches(accountId),
    listSessions(accountId, 60),
    getBlockedAlerts(accountId),
    getInterruptions(accountId),
  ]);

  const warnings = [];
  let activeTimer = activeRaw;

  if (activeRaw) {
    try {
      // Fields + blockers only: the dashboard does not need comments or a draft.
      const detail = await fetchIssueDetail(activeRaw.issueKey, { includeComments: false });
      const nextBlockedBy = detail.blockedBy;
      const changed =
        JSON.stringify(activeRaw.blockedBy || []) !== JSON.stringify(nextBlockedBy) ||
        activeRaw.issueSummary !== detail.summary ||
        activeRaw.issueStatus?.name !== detail.status.name;
      if (changed) {
        activeTimer = {
          ...activeRaw,
          issueSummary: detail.summary,
          issueType: detail.issueType,
          issueStatus: { name: detail.status.name, categoryKey: detail.status.categoryKey },
          priority: { name: detail.priority.name, rank: detail.priority.rank },
          blockedBy: nextBlockedBy,
          updatedAt: activeRaw.updatedAt,
        };
        await saveActiveTimer(accountId, activeTimer);
      }
    } catch (error) {
      // Keep the last known snapshot if Jira cannot be reached right now.
      warnings.push(
        error instanceof JiraApiError
          ? `Blocker check for ${activeRaw.issueKey} could not refresh: ${error.message}`
          : `Blocker check for ${activeRaw.issueKey} could not refresh right now.`,
      );
    }
  }

  const stats = computeStats({ sessions, activeTimer, switches, alerts, now, timeZone: tz });
  const switchesLastHour = countSwitchesLastHour(switches, now);

  return {
    serverNow: now,
    timeZone: tz,
    activeTimer: serializeTimer(activeTimer, now),
    sessions: sessions.slice(0, 30).map(publicSession),
    stats,
    switchesLastHour,
    recentSwitches: switches.slice(-8).reverse(),
    interruptions: summarizeInterruptions(interruptions, now),
    warnings,
    prefs: { timeZone: tz },
  };
}

/**
 * Lightweight polling read model: KVS only, no Jira calls. Used to keep the
 * Focus Workspace and Issue Context panel in sync across tabs and pages.
 */
export async function getActiveSnapshot({ accountId, now = Date.now() }) {
  const [active, switches, interruptions] = await Promise.all([
    getActiveTimer(accountId),
    getSwitches(accountId),
    getInterruptions(accountId),
  ]);
  const lastHour = countSwitchesLastHour(switches, now);
  return {
    serverNow: now,
    activeTimer: serializeTimer(active, now),
    switchesLastHour: lastHour.length,
    focusHealth: computeFocusHealth(lastHour.length),
    recentSwitches: switches.slice(-8).reverse(),
    interruptions: summarizeInterruptions(interruptions, now),
  };
}

/**
 * Issue-focused read model for the Jira Issue Context panel. Combines fresh
 * Jira issue context (blockers, comments, draft) with the user's shared timer.
 */
export async function getIssueFocus({ accountId, issueKey: rawIssueKey, now = Date.now() }) {
  const issueKey = normalizeIssueKey(rawIssueKey);
  if (!issueKey) {
    throw new Error(`"${truncateText(rawIssueKey, 40)}" is not a valid Jira issue key.`);
  }
  const [detail, active, switches, prefs] = await Promise.all([
    fetchIssueDetail(issueKey),
    getActiveTimer(accountId),
    getSwitches(accountId),
    getPrefs(accountId),
  ]);
  const lastHour = countSwitchesLastHour(switches, now);
  return {
    serverNow: now,
    timeZone: prefs.timeZone,
    issue: detail,
    activeTimer: serializeTimer(active, now),
    isActiveIssue: Boolean(active && active.issueKey === detail.key),
    stats: {
      contextSwitchesLastHour: lastHour.length,
      focusHealth: computeFocusHealth(lastHour.length),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Rovo summary                                                               */
/* -------------------------------------------------------------------------- */

function sessionSummary(session, timeZone) {
  const worklog = session.worklog || {};
  return {
    sessionId: session.id,
    issueKey: session.issueKey,
    summary: session.issueSummary || '',
    mode: session.mode,
    date: getDayKey(Number(session.endedAt) || Date.now(), timeZone),
    startedAt: new Date(Number(session.startedAt) || Number(session.endedAt) || Date.now()).toISOString(),
    endedAt: new Date(Number(session.endedAt) || Date.now()).toISOString(),
    durationMs: Number(session.durationMs) || 0,
    durationLabel: formatDurationMs(session.durationMs),
    worklogStatus: worklog.status || 'pending',
    worklogId: worklog.worklogId || null,
    loggedSeconds: Number(session.loggedSeconds) || 0,
    loggedLabel: formatDurationMs((Number(session.worklog?.timeSpentSeconds) || Number(session.loggedSeconds) || 0) * 1000),
    switchesInLastHour: Number(session.switchesInLastHour) || 0,
    wasBlocked: Boolean(session.wasBlocked),
    blockedBy: (session.blockedBy || []).map((blocker) => blocker.key),
  };
}

/**
 * Rich focus summary for the ContextPulse Coach Rovo agent: today's totals,
 * recent sessions with worklog status, 7-day rollup, context switches,
 * blocked-issue alerts, and the active timer.
 */
export async function buildFocusSummary({ accountId, now = Date.now() }) {
  const prefs = await getPrefs(accountId).catch(() => ({ timeZone: DEFAULT_TIME_ZONE }));
  const timeZone = prefs.timeZone || DEFAULT_TIME_ZONE;
  const [active, sessions, switches, alerts] = await Promise.all([
    getActiveTimer(accountId),
    listSessions(accountId, 100),
    getSwitches(accountId),
    getBlockedAlerts(accountId),
  ]);

  const stats = computeStats({ sessions, activeTimer: active, switches, alerts, now, timeZone });
  const dayStart = stats.dayStartMs;
  const todaySessions = sessions.filter((session) => Number(session.endedAt) >= dayStart && Number(session.endedAt) <= now);

  const weekStart = dayStart - 6 * 24 * 60 * 60 * 1000;
  const weekSessions = sessions.filter((session) => Number(session.endedAt) >= weekStart && Number(session.endedAt) <= now);
  const byDayMap = new Map();
  const byIssueMap = new Map();
  let weekFocusMs = 0;
  for (const session of weekSessions) {
    const duration = Number(session.durationMs) || 0;
    weekFocusMs += duration;
    const day = getDayKey(Number(session.endedAt), timeZone);
    byDayMap.set(day, (byDayMap.get(day) || 0) + duration);
    const prev = byIssueMap.get(session.issueKey) || { issueKey: session.issueKey, summary: session.issueSummary || '', ms: 0, sessions: 0 };
    prev.ms += duration;
    prev.sessions += 1;
    byIssueMap.set(session.issueKey, prev);
  }

  const lastHour = countSwitchesLastHour(switches, now);
  const health = computeFocusHealth(lastHour.length);
  const activeElapsed = active ? computeElapsedMs(active, now) : 0;

  return {
    ok: true,
    generatedAt: new Date(now).toISOString(),
    timeZone,
    activeTimer: active
      ? {
          issueKey: active.issueKey,
          summary: active.issueSummary || '',
          mode: active.mode,
          status: active.status,
          elapsedMs: activeElapsed,
          elapsedLabel: formatDurationMs(activeElapsed),
          startedAt: new Date(Number(active.startedAt) || now).toISOString(),
          isBlocked: Array.isArray(active.blockedBy) && active.blockedBy.length > 0,
          blockedBy: (active.blockedBy || []).map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`),
        }
      : null,
    today: {
      date: getDayKey(now, timeZone),
      totalFocusMs: stats.todayFocusMs,
      totalFocusLabel: formatDurationMs(stats.todayFocusMs),
      loggedMs: stats.todayLoggedMs,
      loggedLabel: formatDurationMs(stats.todayLoggedMs),
      pendingWorklogMs: stats.todayPendingMs,
      pendingWorklogLabel: formatDurationMs(stats.todayPendingMs),
      skippedMs: stats.todaySkippedMs,
      sessionsCount: stats.todaySessionsCount,
      completedSessionsCount: stats.todayCompletedSessions,
      activeCount: stats.todayActiveCount,
      loggedSessionsCount: stats.loggedSessionsCount,
      pendingSessionsCount: stats.pendingSessionsCount,
      sessions: todaySessions.map((session) => sessionSummary(session, timeZone)),
    },
    recentSessions: sessions.slice(0, 12).map((session) => sessionSummary(session, timeZone)),
    last7Days: {
      totalFocusMs: weekFocusMs,
      totalFocusLabel: formatDurationMs(weekFocusMs),
      sessionsCount: weekSessions.length,
      byDay: [...byDayMap.entries()]
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .map(([date, ms]) => ({ date, focusMs: ms, focusLabel: formatDurationMs(ms) })),
      byIssue: [...byIssueMap.values()]
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 10)
        .map((item) => ({ issueKey: item.issueKey, summary: item.summary, focusMs: item.ms, focusLabel: formatDurationMs(item.ms), sessions: item.sessions })),
    },
    contextSwitchesLastHour: lastHour.length,
    focusHealth: health,
    blockedAlertsToday: stats.blockedAlertsToday,
  };
}

export const __testing = {
  keyFor,
  sessionKey,
  computeStats,
  MIN_SESSION_MS,
  MAX_SESSIONS,
  DEFAULT_FOCUS_MINUTES,
};
