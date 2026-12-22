/**
 * Progress: streaks, points, levels and achievements.
 *
 * Everything is derived deterministically from the per-day focus aggregates
 * (35 days retained). Lifetime numbers that must outlive that window (points
 * ledger, unlocked achievements, best streak) are kept in one small private
 * record per user. Sample data counts for display only, never for the saved
 * record. Nothing here is a measure of work quality; it rewards using the
 * timer and keeping a goal, and says so.
 */

import { kvs } from '@forge/kvs';
import { getUiState, lastDayKeys, listDailyRecords } from './insightsService.js';

const NS = 'cp:v1';
const MIN_MS = 60 * 1000;
const WINDOW = 35;

export const LEVEL_TITLES = ['Spark', 'Steady Hand', 'Deep Diver', 'Flow Keeper', 'Context Master', 'Focus Legend'];

export const ACHIEVEMENTS = [
  { id: 'first-spark', title: 'First Spark', description: 'Finish your first focus session' },
  { id: 'warming-up', title: 'Warming Up', description: 'Reach a 3-day streak' },
  { id: 'week-of-flow', title: 'Week of Flow', description: 'Reach a 7-day streak' },
  { id: 'deep-diver', title: 'Deep Diver', description: 'Stay on one issue for 50+ minutes' },
  { id: 'clean-slate', title: 'Clean Slate', description: '30+ focused minutes in a day with zero switches' },
  { id: 'self-aware', title: 'Self-Aware', description: 'Tag the reason for 3 context switches' },
];

function progressKey(accountId) {
  return `${NS}:${accountId}:progress`;
}

/** XP needed to go from level L to L+1. */
function levelSize(level) {
  return 150 * level;
}

export function levelFor(points) {
  let level = 1;
  let floor = 0;
  while (points >= floor + levelSize(level)) {
    floor += levelSize(level);
    level += 1;
  }
  return {
    level,
    title: LEVEL_TITLES[Math.min(level, LEVEL_TITLES.length) - 1],
    pointsIntoLevel: points - floor,
    pointsForLevel: levelSize(level),
    nextTitle: LEVEL_TITLES[Math.min(level + 1, LEVEL_TITLES.length) - 1],
  };
}

function isWeekend(day) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function dayPoints(record, goalMs) {
  if (!record || record.focusMs <= 0) return 0;
  const tagged = Object.values(record.reasons || {}).reduce((sum, n) => sum + n, 0);
  let points = Math.floor(record.focusMs / MIN_MS);
  if (record.focusMs >= goalMs) points += 25;
  if (record.sessions > 0 && record.switches === 0) points += 15;
  points += 5 * tagged;
  return points;
}

/** Pure computation, exported for tests. */
export function computeProgress({ records, stored = {}, goalMinutes = 90, now = Date.now(), timeZone }) {
  const goalMs = goalMinutes * MIN_MS;
  const byDay = new Map(records.map((r) => [r.day, r]));
  const keys = lastDayKeys(now, timeZone, WINDOW).reverse(); // newest first
  const today = keys[0];

  const info = keys.map((day) => {
    const record = byDay.get(day) || { day, focusMs: 0, longestMs: 0, sessions: 0, switches: 0, reasons: {} };
    const met = record.focusMs >= goalMs;
    const rest = !met && record.focusMs === 0 && isWeekend(day);
    return { day, record, met, rest, demo: Boolean(record.demo) };
  });

  // Current streak: count back from today. Today does not break it while still open.
  let current = 0;
  for (let i = 0; i < info.length; i += 1) {
    const d = info[i];
    if (d.met) current += 1;
    else if (d.rest) continue;
    else if (i === 0) continue;
    else break;
  }
  // Best streak in the retained window (oldest to newest).
  let run = 0;
  let bestWindow = 0;
  for (let i = info.length - 1; i >= 0; i -= 1) {
    const d = info[i];
    if (d.met) {
      run += 1;
      bestWindow = Math.max(bestWindow, run);
    } else if (d.rest || (i === 0 && !d.met)) continue;
    else run = 0;
  }

  // Points ledger: real days are saved, sample days are display-only.
  const ledger = { ...(stored.ledger || {}) };
  let samplePoints = 0;
  let ledgerChanged = false;
  for (const d of info) {
    const pts = dayPoints(d.record, goalMs);
    if (d.demo) {
      samplePoints += pts;
    } else if (pts > 0 && (d.day === today || ledger[d.day] === undefined)) {
      if (ledger[d.day] !== pts) ledgerChanged = true;
      ledger[d.day] = pts;
    }
  }
  const ledgerTotal = Object.values(ledger).reduce((sum, n) => sum + n, 0);
  const points = ledgerTotal + samplePoints;

  const totals = (list) => ({
    sessions: list.reduce((sum, d) => sum + d.record.sessions, 0),
    longest: list.reduce((max, d) => Math.max(max, d.record.longestMs || 0), 0),
    clean: list.some((d) => d.record.focusMs >= 30 * MIN_MS && d.record.switches === 0),
    tagged: list.reduce((sum, d) => sum + Object.values(d.record.reasons || {}).reduce((a, b) => a + b, 0), 0),
  });
  const earnedFor = (list, best) => {
    const t = totals(list);
    return {
      'first-spark': t.sessions > 0,
      'warming-up': best >= 3,
      'week-of-flow': best >= 7,
      'deep-diver': t.longest >= 50 * MIN_MS,
      'clean-slate': t.clean,
      'self-aware': t.tagged >= 3,
    };
  };
  const realList = info.filter((d) => !d.demo);
  let realBest = 0;
  {
    let r = 0;
    for (let i = realList.length - 1; i >= 0; i -= 1) {
      const d = realList[i];
      if (d.met) {
        r += 1;
        realBest = Math.max(realBest, r);
      } else if (d.rest || (d.day === today && !d.met)) continue;
      else r = 0;
    }
  }
  const unlocked = { ...(stored.unlocked || {}) };
  const realEarned = earnedFor(realList, Math.max(realBest, stored.bestStreak || 0));
  let unlockedChanged = false;
  for (const [id, ok] of Object.entries(realEarned)) {
    if (ok && !unlocked[id]) {
      unlocked[id] = now;
      unlockedChanged = true;
    }
  }
  const displayEarned = earnedFor(info, Math.max(bestWindow, stored.bestStreak || 0));
  const achievements = ACHIEVEMENTS.map((a) => ({
    ...a,
    earned: Boolean(unlocked[a.id] || displayEarned[a.id]),
    sample: !unlocked[a.id] && Boolean(displayEarned[a.id]),
    earnedAt: unlocked[a.id] || null,
  }));

  const bestStreak = Math.max(stored.bestStreak || 0, realBest, 0);
  const bestChanged = bestStreak !== (stored.bestStreak || 0);
  const bestDisplay = Math.max(bestStreak, bestWindow);

  // Last 14 days for the consistency row, oldest first.
  const days = info
    .slice(0, 14)
    .reverse()
    .map((d) => ({
      day: d.day,
      label: Number(d.day.slice(8, 10)),
      status: d.day === today ? 'today' : d.met ? 'met' : d.rest ? 'rest' : 'missed',
      met: d.met,
      focusMs: d.record.focusMs,
      sample: d.demo,
    }));

  const weekMs = info.slice(0, 7).reduce((sum, d) => sum + d.record.focusMs, 0);
  const level = levelFor(points);

  return {
    result: {
      goalMinutes,
      streak: { current, best: bestDisplay },
      points,
      level,
      weekMs,
      days,
      achievements,
      unlockedCount: achievements.filter((a) => a.earned).length,
      hasSample: info.some((d) => d.demo && d.record.focusMs > 0),
      isEmpty: info.every((d) => d.record.focusMs === 0),
    },
    toStore: ledgerChanged || unlockedChanged || bestChanged ? { ledger, unlocked, bestStreak } : null,
  };
}

export async function getProgress({ accountId, timeZone, now = Date.now() }) {
  const [records, ui, stored] = await Promise.all([
    listDailyRecords(accountId, { now }),
    getUiState(accountId),
    kvs.get(progressKey(accountId)),
  ]);
  const { result, toStore } = computeProgress({
    records,
    stored: stored || {},
    goalMinutes: ui.goalMinutes,
    now,
    timeZone,
  });
  if (toStore) await kvs.set(progressKey(accountId), toStore);
  return result;
}
