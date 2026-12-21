/**
 * insightsService.js
 * ---------------------------------------------------------------------------
 * Long-lived, privacy-friendly statistics for ContextPulse.
 *
 * Why this exists: individual focus sessions are pruned (newest 60 kept), so
 * they cannot answer "is my focus improving week over week?". This module keeps
 * one tiny aggregate record per user per local day:
 *
 *   cp:v1:{accountId}:daily:{YYYY-MM-DD}
 *     { day, focusMs, sessions, switches, interruptions, interruptionSources,
 *       reasons, demo }
 *
 * - No issue keys, summaries or comments are stored in these records.
 * - Records are kept for RETENTION_DAYS and then deleted.
 * - Sample data (demo: true) is only ever written for past days that have no
 *   real data, and real activity always replaces it.
 *
 * Team view (opt-in): users who share aggregates are listed in one registry
 * key. The team summary only ever returns sums, medians and issue keys of
 * blockers - never per-person rows.
 *
 * Only @forge/kvs and the pure time helpers are used (no Jira calls), so this
 * module is safe to call from resolvers, Rovo actions and event triggers.
 */

import { kvs, WhereConditions } from '@forge/kvs';
import { getDayKey, getDayStartMs, normalizeTimeZone } from './timeUtils.js';

const NS = 'cp:v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const RETENTION_DAYS = 35;
export const TREND_DAYS = 14;
const MIN_FOCUS_FOR_RATE_MS = 10 * 60 * 1000;
const TEAM_REGISTRY_KEY = `${NS}:team:members`;
const MAX_TEAM_MEMBERS = 100;
const SMALL_GROUP_THRESHOLD = 3;

export const SWITCH_REASONS = ['interruption', 'blocked', 'priority', 'finished'];
export const REASON_LABELS = {
  interruption: 'Interruption',
  blocked: 'Blocked',
  priority: 'Priority changed',
  finished: 'Finished the task',
};

/* -------------------------------------------------------------------------- */
/* Keys + small helpers                                                       */
/* -------------------------------------------------------------------------- */

function dailyPrefix(accountId) {
  return `${NS}:${accountId}:daily:`;
}

function dailyKey(accountId, day) {
  return `${dailyPrefix(accountId)}${day}`;
}

function uiKey(accountId) {
  return `${NS}:${accountId}:ui`;
}

function shareKey(accountId) {
  return `${NS}:${accountId}:share`;
}

export function normalizeReason(raw) {
  const value = String(raw == null ? '' : raw)
    .trim()
    .toLowerCase();
  return SWITCH_REASONS.includes(value) ? value : null;
}

function emptyDay(day) {
  return {
    day,
    focusMs: 0,
    longestMs: 0,
    sessions: 0,
    switches: 0,
    interruptions: 0,
    interruptionSources: { manual: 0, mention: 0, assigned: 0 },
    reasons: {},
    demo: false,
  };
}

function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/** Returns day keys (oldest first) for the last `count` local days. */
export function lastDayKeys(now, timeZone, count) {
  const tz = normalizeTimeZone(timeZone);
  const todayStart = getDayStartMs(now, tz);
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    // Noon offset keeps the key stable across daylight-saving changes.
    keys.push(getDayKey(todayStart - i * DAY_MS + DAY_MS / 2, tz));
  }
  return keys;
}

function sanitizeDay(record) {
  const base = emptyDay(record?.day || '');
  return {
    day: String(record?.day || ''),
    focusMs: safeNumber(record?.focusMs),
    longestMs: safeNumber(record?.longestMs),
    sessions: Math.round(safeNumber(record?.sessions)),
    switches: Math.round(safeNumber(record?.switches)),
    interruptions: Math.round(safeNumber(record?.interruptions)),
    interruptionSources: {
      manual: Math.round(safeNumber(record?.interruptionSources?.manual)),
      mention: Math.round(safeNumber(record?.interruptionSources?.mention)),
      assigned: Math.round(safeNumber(record?.interruptionSources?.assigned)),
    },
    reasons: SWITCH_REASONS.reduce((acc, reason) => {
      const count = Math.round(safeNumber(record?.reasons?.[reason]));
      if (count > 0) acc[reason] = count;
      return acc;
    }, base.reasons),
    demo: Boolean(record?.demo),
  };
}

/* -------------------------------------------------------------------------- */
/* Writes (called from the timer service)                                     */
/* -------------------------------------------------------------------------- */

/** Read-modify-write of one day record. Real activity replaces sample data. */
async function bumpDay(accountId, day, apply) {
  const key = dailyKey(accountId, day);
  const existing = await kvs.get(key);
  const record = existing && !existing.demo ? sanitizeDay(existing) : emptyDay(day);
  record.day = day;
  apply(record);
  await kvs.set(key, record);
  return record;
}

export async function recordSession({ accountId, timeZone, endedAt, durationMs }) {
  const day = getDayKey(Number(endedAt) || Date.now(), timeZone);
  return bumpDay(accountId, day, (record) => {
    const ms = Math.max(0, Math.round(Number(durationMs) || 0));
    record.focusMs += ms;
    record.longestMs = Math.max(safeNumber(record.longestMs), ms);
    record.sessions += 1;
  });
}

export async function recordSwitch({ accountId, timeZone, at, reason }) {
  const day = getDayKey(Number(at) || Date.now(), timeZone);
  const normalized = normalizeReason(reason);
  return bumpDay(accountId, day, (record) => {
    record.switches += 1;
    if (normalized) {
      record.reasons[normalized] = (record.reasons[normalized] || 0) + 1;
    }
  });
}

/** Sets (or changes) the reason of an already recorded switch. */
export async function recordSwitchReason({ accountId, timeZone, at, reason, previousReason }) {
  const day = getDayKey(Number(at) || Date.now(), timeZone);
  const next = normalizeReason(reason);
  const prev = normalizeReason(previousReason);
  if (next === prev) {
    return null;
  }
  return bumpDay(accountId, day, (record) => {
    if (prev && record.reasons[prev]) {
      record.reasons[prev] = Math.max(0, record.reasons[prev] - 1);
      if (record.reasons[prev] === 0) delete record.reasons[prev];
    }
    if (next) {
      record.reasons[next] = (record.reasons[next] || 0) + 1;
    }
  });
}

export async function recordInterruption({ accountId, timeZone, at, source = 'manual' }) {
  const day = getDayKey(Number(at) || Date.now(), timeZone);
  const key = ['manual', 'mention', 'assigned'].includes(source) ? source : 'manual';
  return bumpDay(accountId, day, (record) => {
    record.interruptions += 1;
    record.interruptionSources[key] = (record.interruptionSources[key] || 0) + 1;
  });
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                      */
/* -------------------------------------------------------------------------- */

/** Lists a user's daily records (newest keys last). Best-effort prunes old ones. */
export async function listDailyRecords(accountId, { prune = false, now = Date.now() } = {}) {
  const prefix = dailyPrefix(accountId);
  const rows = [];
  let cursor;
  for (let page = 0; page < 3; page += 1) {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) {
      query = query.cursor(cursor);
    }
    const result = await query.getMany();
    rows.push(...(result?.results || []));
    if (!result?.nextCursor) break;
    cursor = result.nextCursor;
  }

  const cutoff = now - RETENTION_DAYS * DAY_MS;
  const records = [];
  const stale = [];
  for (const row of rows) {
    const day = String(row?.value?.day || String(row.key).slice(prefix.length));
    const time = Date.parse(`${day}T12:00:00Z`);
    if (!Number.isFinite(time)) continue;
    if (time < cutoff) {
      stale.push(row.key);
      continue;
    }
    records.push(sanitizeDay({ ...row.value, day }));
  }
  if (prune && stale.length > 0) {
    await Promise.all(stale.slice(0, 10).map((key) => kvs.delete(key).catch(() => null)));
  }
  return records.sort((a, b) => (a.day < b.day ? -1 : 1));
}

function rate(switches, focusMs) {
  if (focusMs < MIN_FOCUS_FOR_RATE_MS) return null;
  return Math.round((switches / (focusMs / HOUR_MS)) * 10) / 10;
}

function summarize(days) {
  const totals = days.reduce(
    (acc, day) => {
      acc.focusMs += day.focusMs;
      acc.sessions += day.sessions;
      acc.switches += day.switches;
      acc.interruptions += day.interruptions;
      return acc;
    },
    { focusMs: 0, sessions: 0, switches: 0, interruptions: 0 },
  );
  return { ...totals, switchesPerFocusHour: rate(totals.switches, totals.focusMs) };
}

/**
 * Builds the personal trend read model: 14 days of points, this week vs last
 * week, and a breakdown of why the user switched.
 */
export function buildTrend({ records, now = Date.now(), timeZone }) {
  const tz = normalizeTimeZone(timeZone);
  const byDay = new Map(records.map((record) => [record.day, record]));
  const keys = lastDayKeys(now, tz, TREND_DAYS);
  const days = keys.map((day) => {
    const record = byDay.get(day) || emptyDay(day);
    return {
      day,
      focusMs: record.focusMs,
      sessions: record.sessions,
      switches: record.switches,
      interruptions: record.interruptions,
      switchesPerFocusHour: rate(record.switches, record.focusMs),
      demo: Boolean(record.demo),
    };
  });

  const previous = days.slice(0, 7);
  const current = days.slice(7);
  const thisWeek = summarize(current);
  const lastWeek = summarize(previous);

  const reasonTotals = { interruption: 0, blocked: 0, priority: 0, finished: 0 };
  for (const day of keys.slice(7)) {
    const record = byDay.get(day);
    if (!record) continue;
    for (const reason of SWITCH_REASONS) {
      reasonTotals[reason] += record.reasons[reason] || 0;
    }
  }
  const tagged = SWITCH_REASONS.reduce((sum, reason) => sum + reasonTotals[reason], 0);
  const reasons = SWITCH_REASONS.map((reason) => ({
    reason,
    label: REASON_LABELS[reason],
    count: reasonTotals[reason],
  })).sort((a, b) => b.count - a.count);
  const unspecified = Math.max(0, thisWeek.switches - tagged);

  const hasData = days.some((day) => day.focusMs > 0 || day.switches > 0 || day.interruptions > 0);
  const hasDemo = days.some((day) => day.demo);
  const hasReal = days.some((day) => !day.demo && (day.focusMs > 0 || day.switches > 0));

  let comparison = null;
  if (thisWeek.switchesPerFocusHour !== null && lastWeek.switchesPerFocusHour !== null) {
    const change = Math.round((thisWeek.switchesPerFocusHour - lastWeek.switchesPerFocusHour) * 10) / 10;
    comparison = {
      switchesPerFocusHourChange: change,
      direction: change < -0.2 ? 'better' : change > 0.2 ? 'worse' : 'flat',
      focusMsChange: thisWeek.focusMs - lastWeek.focusMs,
    };
  }

  return {
    timeZone: tz,
    days,
    thisWeek,
    lastWeek,
    comparison,
    reasons,
    reasonsUnspecified: unspecified,
    reasonsTagged: tagged,
    hasData,
    hasDemo,
    hasReal,
  };
}

export async function getTrend({ accountId, timeZone, now = Date.now() }) {
  const records = await listDailyRecords(accountId, { prune: true, now });
  return buildTrend({ records, now, timeZone });
}

/* -------------------------------------------------------------------------- */
/* Sample data (clearly labelled, never mixed with real data)                 */
/* -------------------------------------------------------------------------- */

function seeded(day, salt) {
  let hash = 2166136261;
  const text = `${day}:${salt}`;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

/** Builds the sample record for one past day. `progress` runs 0 -> 1 over the window. */
export function buildDemoDay(day, progress) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) {
    return null; // weekends stay empty so the chart looks like real work patterns
  }
  const focusHours = Math.max(0.6, 1.4 + 2.2 * progress + (seeded(day, 'focus') - 0.5) * 0.8);
  const switchRate = Math.max(0.8, 5.4 - 3.4 * progress + (seeded(day, 'rate') - 0.5) * 1.0);
  const focusMs = Math.round(focusHours * HOUR_MS);
  const switches = Math.max(1, Math.round(switchRate * focusHours));
  const weights = { interruption: 0.38, blocked: 0.17, priority: 0.2, finished: 0.25 };
  const reasons = {};
  let tagged = 0;
  for (const reason of SWITCH_REASONS) {
    const count = Math.floor(switches * weights[reason] * 0.9);
    if (count > 0) {
      reasons[reason] = count;
      tagged += count;
    }
  }
  const interruptions = Math.max(0, Math.round(switches * 0.4));
  const mentions = Math.round(interruptions * 0.3);
  return {
    day,
    focusMs,
    longestMs: Math.round(focusMs * 0.45),
    sessions: Math.max(1, Math.round(focusHours * 1.6)),
    switches,
    interruptions,
    interruptionSources: { manual: interruptions - mentions, mention: mentions, assigned: 0 },
    reasons,
    demo: true,
  };
}

/** Writes sample data for the last 13 completed days that have no real data. */
export async function seedDemoData({ accountId, timeZone, now = Date.now() }) {
  const keys = lastDayKeys(now, timeZone, 14).slice(0, 13); // never today
  let written = 0;
  for (let index = 0; index < keys.length; index += 1) {
    const day = keys[index];
    const existing = await kvs.get(dailyKey(accountId, day));
    if (existing && !existing.demo) continue;
    const record = buildDemoDay(day, index / (keys.length - 1));
    if (!record) continue;
    await kvs.set(dailyKey(accountId, day), record);
    written += 1;
  }
  return { written };
}

export async function clearDemoData({ accountId }) {
  const records = await listDailyRecords(accountId);
  const demo = records.filter((record) => record.demo);
  await Promise.all(demo.map((record) => kvs.delete(dailyKey(accountId, record.day))));
  return { removed: demo.length };
}

/* -------------------------------------------------------------------------- */
/* Team view (opt-in, aggregate only)                                         */
/* -------------------------------------------------------------------------- */

async function readRegistry() {
  const value = await kvs.get(TEAM_REGISTRY_KEY);
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string' && id) : [];
}

export async function getSharing(accountId) {
  const value = await kvs.get(shareKey(accountId));
  return Boolean(value && value.share);
}

export async function setSharing({ accountId, share, now = Date.now() }) {
  const enabled = Boolean(share);
  await kvs.set(shareKey(accountId), { share: enabled, updatedAt: now });
  const registry = await readRegistry();
  const without = registry.filter((id) => id !== accountId);
  const next = enabled ? [...without, accountId].slice(-MAX_TEAM_MEMBERS) : without;
  if (next.length !== registry.length || enabled !== registry.includes(accountId)) {
    await kvs.set(TEAM_REGISTRY_KEY, next);
  }
  return { share: enabled, members: next.length };
}

function median(values) {
  const sorted = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

/**
 * Aggregate team summary for the last `days` days. Requires the caller to have
 * opted in themselves (reciprocity). Never returns per-person rows.
 */
export async function getTeamSummary({ accountId, timeZone, days = 7, now = Date.now() }) {
  const optedIn = await getSharing(accountId);
  if (!optedIn) {
    return { optedIn: false };
  }
  const tz = normalizeTimeZone(timeZone);
  const keys = lastDayKeys(now, tz, days);
  const since = keys[0];
  const sinceMs = getDayStartMs(now, tz) - (days - 1) * DAY_MS;
  const registry = (await readRegistry()).slice(0, MAX_TEAM_MEMBERS);

  const totals = { focusMs: 0, sessions: 0, switches: 0, interruptions: 0 };
  const reasonTotals = { interruption: 0, blocked: 0, priority: 0, finished: 0 };
  const series = new Map(keys.map((day) => [day, 0]));
  const memberRates = [];
  const blockerCounts = new Map();
  let membersWithData = 0;
  let hasDemo = false;

  await Promise.all(
    registry.map(async (memberId) => {
      const [records, alerts] = await Promise.all([
        listDailyRecords(memberId, { now }),
        kvs.get(`${NS}:${memberId}:blocked-alerts`).catch(() => null),
      ]);
      const recent = records.filter((record) => record.day >= since && series.has(record.day));
      const focusMs = recent.reduce((sum, record) => sum + record.focusMs, 0);
      const switches = recent.reduce((sum, record) => sum + record.switches, 0);
      if (focusMs > 0 || switches > 0) membersWithData += 1;
      for (const record of recent) {
        totals.focusMs += record.focusMs;
        totals.sessions += record.sessions;
        totals.switches += record.switches;
        totals.interruptions += record.interruptions;
        series.set(record.day, (series.get(record.day) || 0) + record.focusMs);
        if (record.demo) hasDemo = true;
        for (const reason of SWITCH_REASONS) {
          reasonTotals[reason] += record.reasons[reason] || 0;
        }
      }
      const memberRate = rate(switches, focusMs);
      if (memberRate !== null) memberRates.push(memberRate);
      for (const alert of Array.isArray(alerts) ? alerts : []) {
        if (Number(alert?.at) < sinceMs) continue;
        for (const blockerKey of Array.isArray(alert?.blockedBy) ? alert.blockedBy : []) {
          if (typeof blockerKey === 'string' && blockerKey) {
            blockerCounts.set(blockerKey, (blockerCounts.get(blockerKey) || 0) + 1);
          }
        }
      }
    }),
  );

  const topBlockers = [...blockerCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 5)
    .map(([issueKey, count]) => ({ issueKey, count }));

  return {
    optedIn: true,
    days,
    members: registry.length,
    membersWithData,
    smallGroup: registry.length < SMALL_GROUP_THRESHOLD,
    totals: { ...totals, switchesPerFocusHour: rate(totals.switches, totals.focusMs) },
    medianSwitchesPerFocusHour: median(memberRates),
    reasons: SWITCH_REASONS.map((reason) => ({ reason, label: REASON_LABELS[reason], count: reasonTotals[reason] })).sort(
      (a, b) => b.count - a.count,
    ),
    series: keys.map((day) => ({ day, focusMs: series.get(day) || 0 })),
    topBlockers,
    hasDemo,
  };
}

/* -------------------------------------------------------------------------- */
/* Delete my data                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Deletes everything ContextPulse stores for one user (timer, sessions,
 * switches, daily aggregates, preferences, sharing) and removes them from the
 * team registry. Returns the number of keys deleted.
 */
export async function deleteAllUserData(accountId) {
  const prefix = `${NS}:${accountId}:`;
  let deleted = 0;
  for (let round = 0; round < 40; round += 1) {
    const result = await kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100).getMany();
    const rows = result?.results || [];
    if (rows.length === 0) break;
    await Promise.all(rows.map((row) => kvs.delete(row.key)));
    deleted += rows.length;
  }
  const registry = await readRegistry();
  if (registry.includes(accountId)) {
    await kvs.set(
      TEAM_REGISTRY_KEY,
      registry.filter((id) => id !== accountId),
    );
  }
  return { deleted };
}

export const __testing = { dailyKey, emptyDay, rate, summarize, median };

/* -------------------------------------------------------------------------- */
/* UI state: onboarding seen + daily focus goal (private to the user)         */
/* -------------------------------------------------------------------------- */

const DEFAULT_GOAL_MINUTES = 90;

export async function getUiState(accountId) {
  const value = (await kvs.get(uiKey(accountId))) || {};
  const goal = Number(value.goalMinutes);
  return {
    onboarded: Boolean(value.onboarded),
    goalMinutes: Number.isFinite(goal) && goal >= 15 && goal <= 600 ? Math.round(goal) : DEFAULT_GOAL_MINUTES,
  };
}

export async function setUiState({ accountId, onboarded, goalMinutes }) {
  const current = await getUiState(accountId);
  const next = { ...current };
  if (typeof onboarded === 'boolean') next.onboarded = onboarded;
  if (goalMinutes !== undefined) {
    const goal = Number(goalMinutes);
    if (Number.isFinite(goal) && goal >= 15 && goal <= 600) next.goalMinutes = Math.round(goal);
  }
  await kvs.set(uiKey(accountId), next);
  return next;
}
