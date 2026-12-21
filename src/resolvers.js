/**
 * resolvers.js
 * ---------------------------------------------------------------------------
 * Forge @forge/resolver endpoints used by the ContextPulse Custom UI
 * (Focus Workspace global page + Issue Context panel).
 *
 * Conventions:
 *  - Every resolver derives the user from `context.accountId` (never from
 *    client payload) and scopes KVS data by that accountId.
 *  - Read resolvers return data directly; unexpected failures are returned as
 *    `{ __error: "friendly message" }` so the UI can always show a clear error.
 *  - Mutation resolvers return `{ ok: true, ... }` or `{ ok: false, error }`.
 */

import Resolver from '@forge/resolver';
import {
  SUPPORTED_PRIORITIES,
  createIssue,
  fetchAssignedTasks,
  fetchCreatableProjects,
  fetchIssueTypes,
  fetchStarterIssues,
} from './services/jiraService.js';
import { getProgress } from './services/progressService.js';
import {
  clearDemoData,
  deleteAllUserData,
  getSharing,
  getUiState,
  setUiState,
  getTeamSummary,
  getTrend,
  seedDemoData,
  setSharing,
} from './services/insightsService.js';
import {
  dismissSession,
  getActiveSnapshot,
  getDashboard,
  getIssueFocus,
  getPrefs,
  logInterruption,
  pauseTimer,
  resumeTimer,
  savePrefs,
  setSwitchReason,
  startTimer,
  stopTimer,
  syncWorklog,
} from './services/timerService.js';

const resolver = new Resolver();

function requireAccountId(context) {
  const accountId = context?.accountId;
  if (typeof accountId !== 'string' || !accountId) {
    throw new Error('Unable to identify your Atlassian account. Refresh Jira and try again.');
  }
  return accountId;
}

function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error && typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

/** Wraps a read handler so failures arrive in the UI as `{ __error }`. */
function read(handler, fallback) {
  return async (request) => {
    try {
      return await handler(request || {});
    } catch (error) {
      console.error(`[ContextPulse] Resolver read failed: ${errorMessage(error)}`, error);
      return { __error: errorMessage(error, fallback) };
    }
  };
}

/** Wraps a mutation handler so failures arrive in the UI as `{ ok:false }`. */
function write(handler, fallback) {
  return async (request) => {
    try {
      return await handler(request || {});
    } catch (error) {
      console.error(`[ContextPulse] Resolver write failed: ${errorMessage(error)}`, error);
      return { ok: false, error: errorMessage(error, fallback) };
    }
  };
}

/* ------------------------------- Reads ---------------------------------- */

resolver.define(
  'getDashboard',
  read(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return getDashboard({ accountId, timeZone: payload?.timeZone });
  }, 'Could not load your focus dashboard.'),
);

resolver.define(
  'getAssignedTasks',
  read(async ({ context }) => {
    requireAccountId(context);
    return fetchAssignedTasks();
  }, 'Could not load your assigned Jira issues.'),
);

resolver.define(
  'getIssueFocus',
  read(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return getIssueFocus({ accountId, issueKey: payload?.issueKey });
  }, 'Could not load the ContextPulse panel for this issue.'),
);

resolver.define(
  'getActiveSnapshot',
  read(async ({ context }) => {
    const accountId = requireAccountId(context);
    return getActiveSnapshot({ accountId });
  }, 'Could not refresh the timer state.'),
);

resolver.define(
  'getCreateTaskOptions',
  read(async ({ context }) => {
    requireAccountId(context);
    const projects = await fetchCreatableProjects();
    return {
      projects,
      priorities: SUPPORTED_PRIORITIES,
    };
  }, 'Could not load Jira projects for task creation.'),
);

resolver.define(
  'getProjectIssueTypes',
  read(async ({ payload, context }) => {
    requireAccountId(context);
    return fetchIssueTypes(payload?.projectKey);
  }, 'Could not load the issue types for this project.'),
);

resolver.define(
  'getStarterIssues',
  read(async ({ context }) => {
    requireAccountId(context);
    return fetchStarterIssues(8);
  }, 'Could not load recent issues from your Jira projects.'),
);

resolver.define(
  'getFocusTrend',
  read(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const prefs = await getPrefs(accountId);
    return getTrend({ accountId, timeZone: payload?.timeZone || prefs.timeZone });
  }, 'Could not load your focus trend.'),
);

resolver.define(
  'getSharing',
  read(async ({ context }) => {
    const accountId = requireAccountId(context);
    return { share: await getSharing(accountId) };
  }, 'Could not load your sharing preference.'),
);

resolver.define(
  'getProgress',
  read(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const prefs = await getPrefs(accountId);
    return getProgress({ accountId, timeZone: payload?.timeZone || prefs.timeZone });
  }, 'Could not load your progress.'),
);

resolver.define(
  'getUiState',
  read(async ({ context }) => getUiState(requireAccountId(context)), 'Could not load your settings.'),
);

resolver.define(
  'setUiState',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const state = await setUiState({
      accountId,
      onboarded: typeof payload?.onboarded === 'boolean' ? payload.onboarded : undefined,
      goalMinutes: payload?.goalMinutes,
    });
    return { ok: true, ...state };
  }, 'Could not save your settings.'),
);

resolver.define(
  'getTeamSummary',
  read(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const prefs = await getPrefs(accountId);
    return getTeamSummary({ accountId, timeZone: payload?.timeZone || prefs.timeZone, days: payload?.days === 14 ? 14 : 7 });
  }, 'Could not load the team focus summary.'),
);

/* ------------------------------ Writes ---------------------------------- */

resolver.define(
  'setSwitchReason',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return setSwitchReason({ accountId, at: payload?.at, reason: payload?.reason });
  }, 'Could not save the reason for that switch.'),
);

resolver.define(
  'logInterruption',
  write(async ({ context }) => {
    const accountId = requireAccountId(context);
    return logInterruption({ accountId, source: 'manual' });
  }, 'Could not log the interruption.'),
);

resolver.define(
  'seedDemoData',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const prefs = await getPrefs(accountId);
    const result = await seedDemoData({ accountId, timeZone: payload?.timeZone || prefs.timeZone });
    return { ok: true, ...result };
  }, 'Could not load sample data.'),
);

resolver.define(
  'clearDemoData',
  write(async ({ context }) => {
    const accountId = requireAccountId(context);
    const result = await clearDemoData({ accountId });
    return { ok: true, ...result };
  }, 'Could not remove sample data.'),
);

resolver.define(
  'setSharing',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const result = await setSharing({ accountId, share: Boolean(payload?.share) });
    return { ok: true, ...result };
  }, 'Could not update your sharing preference.'),
);

resolver.define(
  'deleteMyData',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    if (payload?.confirm !== true) {
      return { ok: false, error: 'Confirm that you want to delete all of your ContextPulse data.' };
    }
    const result = await deleteAllUserData(accountId);
    return { ok: true, ...result };
  }, 'Could not delete your data.'),
);

resolver.define(
  'startTimer',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return startTimer({
      accountId,
      issueKey: payload?.issueKey,
      mode: payload?.mode,
      focusMinutes: payload?.focusMinutes,
    });
  }, 'Could not start the timer.'),
);

resolver.define(
  'pauseTimer',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return pauseTimer({ accountId, reason: payload?.reason || 'user' });
  }, 'Could not pause the timer.'),
);

resolver.define(
  'resumeTimer',
  write(async ({ context }) => {
    const accountId = requireAccountId(context);
    return resumeTimer({ accountId });
  }, 'Could not resume the timer.'),
);

resolver.define(
  'stopTimer',
  write(async ({ context }) => {
    const accountId = requireAccountId(context);
    return stopTimer({ accountId });
  }, 'Could not stop the timer.'),
);

resolver.define(
  'syncWorklog',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return syncWorklog({
      accountId,
      sessionId: payload?.sessionId,
      comment: payload?.comment,
      timeSpentSeconds: payload?.timeSpentSeconds,
    });
  }, 'Could not log the worklog to Jira.'),
);

resolver.define(
  'dismissSession',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    return dismissSession({ accountId, sessionId: payload?.sessionId });
  }, 'Could not dismiss that session.'),
);

resolver.define(
  'savePrefs',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const prefs = await savePrefs({ accountId, timeZone: payload?.timeZone });
    return { ok: true, prefs };
  }, 'Could not save your preferences.'),
);

resolver.define(
  'createTask',
  write(async ({ payload, context }) => {
    const accountId = requireAccountId(context);
    const issue = await createIssue({
      projectKey: payload?.projectKey,
      issueType: payload?.issueType,
      summary: payload?.summary,
      description: payload?.description,
      priority: payload?.priority,
      assigneeAccountId: payload?.assignToMe === false ? null : accountId,
    });
    return { ok: true, issue };
  }, 'Could not create the Jira task.'),
);

export const handler = resolver.getDefinitions();
