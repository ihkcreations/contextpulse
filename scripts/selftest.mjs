// Local sanity tests for ContextPulse backend logic (run with: node scripts/selftest.mjs)
// Uses dynamic imports so pure ESM modules from src/services can be exercised
// outside the Forge runtime. KVS/Jira network calls are not made here.

import assert from 'node:assert/strict';

const jira = await import('../src/services/jiraService.js');
const timer = await import('../src/services/timerService.js');
const uiFormat = await import('../static/ui/src/utils/format.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
}

console.log('jiraService');

test('normalizeIssueKey accepts and normalises keys', () => {
  assert.equal(jira.normalizeIssueKey(' proj-123 '), 'PROJ-123');
  assert.equal(jira.normalizeIssueKey('#ABC_2-9'), 'ABC_2-9');
  assert.equal(jira.normalizeIssueKey('not a key'), null);
  assert.equal(jira.normalizeIssueKey(''), null);
  assert.equal(jira.normalizeIssueKey(null), null);
  assert.equal(jira.normalizeIssueKey('123-4'), null);
});

test('priorityRank maps Jira priorities', () => {
  assert.equal(jira.priorityRank('Highest'), 1);
  assert.equal(jira.priorityRank('High'), 2);
  assert.equal(jira.priorityRank('Medium'), 3);
  assert.equal(jira.priorityRank('Low'), 4);
  assert.equal(jira.priorityRank('Lowest'), 5);
  assert.equal(jira.priorityRank('Weird custom'), 6);
});

test('formatJiraTimestamp produces Jira started format', () => {
  const formatted = jira.formatJiraTimestamp(Date.UTC(2026, 11, 21, 9, 5, 7, 42));
  assert.equal(formatted, '2026-12-21T09:05:07.042+0000');
});

test('extractBlockers finds unresolved inward "is blocked by" links only', () => {
  const links = [
    // X is blocked by PR-3 (inward issue, unresolved) -> blocker
    {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { key: 'PR-3', fields: { summary: 'API down', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }, priority: { name: 'High' } } },
    },
    // X is blocked by OLD-1 which is Done -> resolved, ignored
    {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { key: 'OLD-1', fields: { summary: 'Old', status: { name: 'Done', statusCategory: { key: 'done' } } } },
    },
    // X blocks PR-9 (outward issue) -> not a blocker for X
    {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: { key: 'PR-9', fields: { summary: 'Other', status: { name: 'Open', statusCategory: { key: 'new' } } } },
    },
    // "Relates to" inward -> not a blocker
    {
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      inwardIssue: { key: 'REL-1', fields: { summary: 'Related', status: { name: 'Open', statusCategory: { key: 'new' } } } },
    },
    // duplicate PR-3 -> deduped
    {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { key: 'PR-3', fields: { summary: 'API down', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } } },
    },
  ];
  const blockers = jira.extractBlockers(links);
  assert.equal(blockers.length, 1);
  assert.equal(blockers[0].key, 'PR-3');
  assert.equal(blockers[0].status.name, 'In Progress');
  assert.equal(jira.extractBlockers(undefined).length, 0);
});

test('adfToPlainText flattens nested ADF + mentions + hardBreaks', () => {
  const adf = {
    type: 'doc',
    version: 1,
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Root cause found.' }, { type: 'hardBreak' }, { type: 'mention', attrs: { text: '@Priya' } }, { type: 'text', text: ' please review.' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Refresh token bug' }] }] }] },
    ],
  };
  const text = jira.adfToPlainText(adf).replace(/\s+/g, ' ').trim();
  assert.equal(text, 'Root cause found. @Priya please review. Refresh token bug');
  assert.equal(jira.adfToPlainText('plain string'), 'plain string');
  assert.equal(jira.adfToPlainText(null), '');
});

test('buildAdfDocument returns a valid single-paragraph ADF doc', () => {
  const doc = jira.buildAdfDocument('Worked on PROJ-1.\nSecond line.');
  assert.equal(doc.type, 'doc');
  assert.equal(doc.version, 1);
  assert.equal(doc.content.length, 1);
  assert.equal(doc.content[0].type, 'paragraph');
  assert.equal(doc.content[0].content[0].type, 'text');
  assert.equal(doc.content[0].content[0].text, 'Worked on PROJ-1. Second line.');
  assert.equal(jira.buildAdfDocument('   ').content[0].content[0].text, 'Worked on this issue.');
});

test('generateWorklogDraft follows the documented deterministic format', () => {
  const issue = {
    key: 'PROJ-123',
    summary: 'Fix session timeout on login',
    status: { name: 'In Progress' },
    latestComment: { author: 'Priya', body: 'Reproduced on staging with expired refresh tokens.' },
    blockedBy: [{ key: 'PROJ-98', status: { name: 'In Progress' } }],
  };
  const draft = jira.generateWorklogDraft(issue);
  assert.equal(
    draft,
    'Worked on PROJ-123 (In Progress): Fix session timeout on login. Recent context: "Reproduced on staging with expired refresh tokens." — Priya. Flagged blocker: PROJ-98 (In Progress).',
  );
});

test('generateWorklogDraft omits missing comment/blockers and truncates long text', () => {
  const draft = jira.generateWorklogDraft({ key: 'A-1', summary: 'Short task', status: { name: 'To Do' } });
  assert.equal(draft, 'Worked on A-1 (To Do): Short task.');
  const long = jira.generateWorklogDraft({
    key: 'A-2',
    summary: 'x'.repeat(400),
    status: { name: 'Open' },
    latestComment: { author: 'Bob', body: 'y'.repeat(400) },
  });
  assert.ok(long.length <= 900);
  assert.ok(long.includes('\u2026'));
  assert.ok(!long.includes('x'.repeat(200)));
  assert.ok(!long.includes('y'.repeat(200)));
});

test('pickNextBestIssue skips blocked tasks and respects priority order', () => {
  const tasks = [
    { key: 'A-1', isBlocked: true, priority: { rank: 1 }, dueDate: null, updated: '2026-01-01T00:00:00.000+0000' },
    { key: 'A-2', isBlocked: false, priority: { rank: 3 }, dueDate: null, updated: '2026-01-01T00:00:00.000+0000' },
    { key: 'A-3', isBlocked: false, priority: { rank: 2 }, dueDate: '2026-12-30', updated: '2026-01-01T00:00:00.000+0000' },
  ];
  assert.equal(jira.pickNextBestIssue(tasks).key, 'A-3');
  assert.equal(jira.pickNextBestIssue([{ key: 'B-1', isBlocked: true, priority: { rank: 1 } }]), null);
});

console.log('timerService');

test('computeElapsedMs derives elapsed time from persisted timestamps', () => {
  const t0 = 1_000_000;
  const running = { status: 'running', accumulatedMs: 5000, currentSegmentStart: t0 };
  assert.equal(timer.computeElapsedMs(running, t0 + 3000), 8000);
  const paused = { status: 'paused', accumulatedMs: 5000, currentSegmentStart: t0 };
  assert.equal(timer.computeElapsedMs(paused, t0 + 999999), 5000);
  assert.equal(timer.computeElapsedMs(null), 0);
});

test('serializeTimer marks pomodoro completion and overtime correctly', () => {
  const t0 = 2_000_000;
  const timerObj = {
    id: 't1',
    issueKey: 'A-1',
    mode: 'pomodoro',
    focusMinutes: 25,
    status: 'running',
    accumulatedMs: 0,
    currentSegmentStart: t0,
    overtime: false,
    blockedBy: [],
  };
  const before = timer.serializeTimer(timerObj, t0 + 10 * 60 * 1000);
  assert.equal(before.pomodoroComplete, false);
  const atTarget = timer.serializeTimer(timerObj, t0 + 25 * 60 * 1000);
  assert.equal(atTarget.pomodoroComplete, true);
  assert.equal(atTarget.isOvertime, false);
  const overtime = timer.serializeTimer({ ...timerObj, overtime: true }, t0 + 30 * 60 * 1000);
  assert.equal(overtime.pomodoroComplete, false);
  assert.equal(overtime.isOvertime, true);
  const stopwatch = timer.serializeTimer({ ...timerObj, mode: 'stopwatch', focusMinutes: null }, t0 + 30 * 60 * 1000);
  assert.equal(stopwatch.targetMs, null);
  assert.equal(stopwatch.pomodoroComplete, false);
});

test('roundWorklogSeconds rounds up to whole minutes, min 1 minute, max 24h', () => {
  assert.equal(timer.roundWorklogSeconds(0), 60);
  assert.equal(timer.roundWorklogSeconds(1000), 60);
  assert.equal(timer.roundWorklogSeconds(60000), 60);
  assert.equal(timer.roundWorklogSeconds(60001), 120);
  assert.equal(timer.roundWorklogSeconds(24 * 60 * 1000 + 5000), 1500);
  assert.equal(timer.roundWorklogSeconds(25 * 60 * 1000), 1500);
  assert.equal(timer.roundWorklogSeconds(30 * 60 * 60 * 1000), 86400);
});

test('formatDurationMs formats readable durations', () => {
  assert.equal(timer.formatDurationMs(42 * 1000), '42s');
  assert.equal(timer.formatDurationMs(25 * 60 * 1000), '25m');
  assert.equal(timer.formatDurationMs(65 * 60 * 1000), '1h 05m');
  assert.equal(timer.formatDurationMs(120 * 60 * 1000), '2h');
});

test('computeFocusHealth classifies switches per hour', () => {
  assert.equal(timer.computeFocusHealth(0).level, 'steady');
  assert.equal(timer.computeFocusHealth(1).level, 'steady');
  assert.equal(timer.computeFocusHealth(2).level, 'fragmented');
  assert.equal(timer.computeFocusHealth(3).level, 'fragmented');
  assert.equal(timer.computeFocusHealth(4).level, 'scattered');
});

test('getDayStartMs returns local midnight in the given time zone', () => {
  const now = Date.UTC(2026, 11, 21, 15, 30, 0); // 2026-12-21 15:30 UTC
  assert.equal(timer.getDayStartMs(now, 'UTC'), Date.UTC(2026, 11, 21, 0, 0, 0));
  // Asia/Dhaka is UTC+6 -> local day started at 2026-12-20T18:00:00Z
  assert.equal(timer.getDayStartMs(now, 'Asia/Dhaka'), Date.UTC(2026, 11, 20, 18, 0, 0));
  // America/New_York is UTC-5 in December -> local day started at 2026-12-21T05:00:00Z
  assert.equal(timer.getDayStartMs(now, 'America/New_York'), Date.UTC(2026, 11, 21, 5, 0, 0));
  assert.equal(timer.getDayKey(now, 'Asia/Dhaka'), '2026-12-21');
  assert.equal(timer.getDayKey(Date.UTC(2026, 11, 21, 20, 0, 0), 'Asia/Dhaka'), '2026-12-22');
});

test('countSwitchesLastHour filters by 60-minute window', () => {
  const now = 10_000_000;
  const switches = [
    { at: now - 61 * 60 * 1000, fromKey: 'A-1', toKey: 'A-2' },
    { at: now - 10 * 60 * 1000, fromKey: 'A-2', toKey: 'A-3' },
    { at: now - 1000, fromKey: 'A-3', toKey: 'A-1' },
  ];
  const recent = timer.countSwitchesLastHour(switches, now);
  assert.equal(recent.length, 2);
});

test('computeStats aggregates today sessions, pending/logged worklogs and breakdown', () => {
  const now = Date.UTC(2026, 11, 21, 15, 0, 0);
  const dayStart = timer.getDayStartMs(now, 'UTC');
  const sessions = [
    {
      id: 's1', issueKey: 'A-1', issueSummary: 'Done today', issueStatus: { name: 'In Progress', categoryKey: 'indeterminate' },
      startedAt: dayStart + 2 * 3600 * 1000, endedAt: dayStart + 2.5 * 3600 * 1000, durationMs: 30 * 60 * 1000, loggedSeconds: 1800,
      worklog: { status: 'logged', timeSpentSeconds: 1800 },
    },
    {
      id: 's2', issueKey: 'A-2', issueSummary: 'Pending today', issueStatus: { name: 'In Progress', categoryKey: 'indeterminate' },
      startedAt: dayStart + 3 * 3600 * 1000, endedAt: dayStart + 3.25 * 3600 * 1000, durationMs: 15 * 60 * 1000, loggedSeconds: 900,
      worklog: { status: 'pending' },
    },
    {
      id: 's3', issueKey: 'A-1', issueSummary: 'Yesterday', issueStatus: { name: 'To Do', categoryKey: 'new' },
      startedAt: dayStart - 3600 * 1000, endedAt: dayStart - 1800 * 1000, durationMs: 30 * 60 * 1000, loggedSeconds: 1800,
      worklog: { status: 'logged', timeSpentSeconds: 1800 },
    },
  ];
  const activeTimer = {
    id: 't1', issueKey: 'A-2', issueSummary: 'Pending today', issueStatus: { name: 'In Progress', categoryKey: 'indeterminate' },
    status: 'running', startedAt: now - 10 * 60 * 1000, accumulatedMs: 0, currentSegmentStart: now - 10 * 60 * 1000, mode: 'stopwatch',
  };
  const switches = [
    { at: now - 5 * 60 * 1000, fromKey: 'A-1', toKey: 'A-2' },
    { at: now - 4 * 60 * 1000, fromKey: 'A-2', toKey: 'A-1' },
  ];
  const alerts = [{ at: now - 3 * 60 * 1000, issueKey: 'A-2', blockedBy: ['A-9'] }];
  const stats = timer.__testing.computeStats({ sessions, activeTimer, switches, alerts, now, timeZone: 'UTC' });
  assert.equal(stats.todayFocusMs, (30 + 15 + 10) * 60 * 1000);
  assert.equal(stats.todayLoggedMs, 30 * 60 * 1000);
  assert.equal(stats.todayPendingMs, 15 * 60 * 1000);
  assert.equal(stats.finalizedSessionsCountToday, 2);
  assert.equal(stats.todaySessionsCount, 3);
  assert.equal(stats.contextSwitchesLastHour, 2);
  assert.equal(stats.focusHealth.level, 'fragmented');
  assert.equal(stats.blockedAlertsToday, 1);
  const a2 = stats.breakdown.find((item) => item.issueKey === 'A-2');
  assert.equal(a2.ms, 25 * 60 * 1000);
  assert.equal(stats.breakdown[0].issueKey, 'A-1'); // 30m > 25m
  assert.equal(stats.breakdown[0].ms, 30 * 60 * 1000);
  // Active vs finalized rollups (live session row + task table)
  assert.equal(stats.todayCompletedSessions, 2);
  assert.equal(stats.todayActiveCount, 1);
  assert.equal(stats.todayFinalizedFocusMs, 45 * 60 * 1000);
  assert.equal(stats.todayByIssue['A-2'].finalizedMs, 15 * 60 * 1000);
  assert.equal(stats.todayByIssue['A-2'].hasActive, true);
  assert.equal(stats.todayByIssue['A-2'].activeStatus, 'running');
  assert.equal(stats.todayByIssue['A-2'].ms, 25 * 60 * 1000);
  assert.equal(stats.todayByIssue['A-2'].completedAt, null);
  assert.equal(stats.todayByIssue['A-1'].finalizedMs, 30 * 60 * 1000);
  assert.equal(stats.todayByIssue['A-1'].hasActive, false);
  assert.equal(stats.todayByIssue['A-1'].pendingSessionId, null);
});

test('computeStats exposes a pendingSessionId and COMPLETE time only for Done issues', () => {
  const now = Date.UTC(2026, 11, 21, 15, 0, 0);
  const dayStart = timer.getDayStartMs(now, 'UTC');
  const sessions = [
    {
      id: 'd1', issueKey: 'D-1', issueSummary: 'Done issue', issueStatus: { name: 'Done', categoryKey: 'done' },
      startedAt: dayStart + 8 * 3600000, endedAt: dayStart + 8.5 * 3600000, durationMs: 30 * 60000, loggedSeconds: 1800,
      worklog: { status: 'pending' },
    },
  ];
  const stats = timer.__testing.computeStats({ sessions, activeTimer: null, switches: [], alerts: [], now, timeZone: 'UTC' });
  assert.equal(stats.todayByIssue['D-1'].isDone, true);
  assert.equal(stats.todayByIssue['D-1'].completedAt, dayStart + 8.5 * 3600000);
  assert.equal(stats.todayByIssue['D-1'].pendingSessionId, 'd1');
});

console.log('ui format + live helpers');

test('formatHms pads hours and ticks HH:MM:SS', () => {
  assert.equal(uiFormat.formatHms(0), '00:00:00');
  assert.equal(uiFormat.formatHms(3 * 1000 + 999), '00:00:03');
  assert.equal(uiFormat.formatHms(62 * 60 * 1000 + 5000), '01:02:05');
  assert.equal(uiFormat.formatHms(25 * 3600 * 1000), '25:00:00');
  assert.equal(uiFormat.formatHms(-5), '00:00:00');
});

test('formatTime12 renders 12-hour clock times', () => {
  const at = (h, m) => new Date(2026, 11, 21, h, m, 0, 0).getTime();
  assert.equal(uiFormat.formatTime12(at(0, 40)), '12:40 AM');
  assert.equal(uiFormat.formatTime12(at(9, 5)), '9:05 AM');
  assert.equal(uiFormat.formatTime12(at(12, 0)), '12:00 PM');
  assert.equal(uiFormat.formatTime12(at(23, 59)), '11:59 PM');
  assert.equal(uiFormat.formatTime12(null), '');
});

test('issueAgeDay starts at Day 1 on the creation date', () => {
  const now = new Date(2026, 11, 21, 15, 0, 0).getTime();
  assert.equal(uiFormat.issueAgeDay(new Date(2026, 11, 21, 9, 0, 0).getTime(), now), 1);
  assert.equal(uiFormat.issueAgeDay(new Date(2026, 11, 20, 23, 0, 0).getTime(), now), 2);
  assert.equal(uiFormat.issueAgeDay(new Date(2026, 11, 15, 1, 0, 0).getTime(), now), 7);
  assert.equal(uiFormat.issueAgeDay(null, now), null);
});

test('initialsOf produces avatar fallbacks', () => {
  assert.equal(uiFormat.initialsOf('Priya Nair'), 'PN');
  assert.equal(uiFormat.initialsOf('Iftekhar Hossain Khan'), 'IH');
  assert.equal(uiFormat.initialsOf('madonna'), 'M');
  assert.equal(uiFormat.initialsOf('   '), '?');
});

test('liveActiveTodayMs counts active time toward today without dropping', () => {
  const dayStart = new Date(2026, 11, 21, 0, 0, 0).getTime();
  const now = new Date(2026, 11, 21, 10, 0, 0).getTime();
  assert.equal(uiFormat.liveActiveTodayMs({ startedAt: now - 5000, status: 'running' }, 9000, dayStart, now), 9000);
  assert.equal(
    uiFormat.liveActiveTodayMs({ startedAt: dayStart - 3600000, status: 'running' }, 5 * 3600000, dayStart, now),
    now - dayStart,
  );
  assert.equal(uiFormat.liveActiveTodayMs({ startedAt: dayStart - 3600000, status: 'paused' }, 5 * 3600000, dayStart, now), 0);
  assert.equal(uiFormat.liveActiveTodayMs(null, 5000, dayStart, now), 0);
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures)' : ''}.`);
