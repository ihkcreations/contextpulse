/**
 * eventHandlers.js
 * ---------------------------------------------------------------------------
 * Forge `trigger` handler for Jira issue events (see manifest.yml ->
 * modules.trigger). Delivery can be delayed by up to ~3 minutes, so everything
 * here is best-effort and idempotent.
 *
 *  - avi:jira:updated:issue   -> when an issue moves to a Done status category,
 *                                stop that user's running timer and keep the
 *                                time as a PENDING worklog draft (never logged).
 *  - avi:jira:mentioned:issue -> a teammate mentioned you while a timer runs on
 *                                a different issue: log a possible interruption.
 *  - avi:jira:assigned:issue  -> someone assigned an issue to you while a timer
 *                                runs on a different issue: log an interruption.
 *
 * Only Jira-originated interruptions are visible to Forge. Slack, email and
 * meetings are not, and the UI says so.
 */

import { autoStopOnResolved, logInterruption } from './timerService.js';

function accountIdOf(value) {
  const id = typeof value === 'string' ? value : value?.accountId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

function uniqueAccountIds(values) {
  return [...new Set(values.map(accountIdOf).filter(Boolean))];
}

export function isResolvedTransition(event) {
  const category = String(event?.issue?.fields?.status?.statusCategory?.key || '').toLowerCase();
  if (category !== 'done') {
    return false;
  }
  const items = Array.isArray(event?.changelog?.items) ? event.changelog.items : [];
  return items.some((item) => item?.field === 'status' || item?.field === 'resolution' || item?.fieldId === 'status');
}

async function handleUpdated(event) {
  if (!isResolvedTransition(event)) {
    return { handled: false };
  }
  const issueKey = event.issue?.key;
  if (!issueKey) {
    return { handled: false };
  }
  const candidates = uniqueAccountIds([
    event.issue?.fields?.assignee,
    event.atlassianId,
    ...(Array.isArray(event.associatedUsers) ? event.associatedUsers : []),
  ]);
  const stopped = [];
  for (const accountId of candidates) {
    try {
      const result = await autoStopOnResolved({ accountId, issueKey, now: Date.now() });
      if (result.stopped) {
        stopped.push(accountId);
      }
    } catch (error) {
      console.warn(`[ContextPulse] Auto-stop skipped for ${issueKey}: ${error?.message || error}`);
    }
  }
  return { handled: true, issueKey, stopped: stopped.length };
}

async function handleMentioned(event) {
  const issueKey = event.issue?.key || null;
  const mentioned = uniqueAccountIds(Array.isArray(event.mentionedAccountIds) ? event.mentionedAccountIds : []);
  const author = accountIdOf(event.atlassianId);
  let recorded = 0;
  for (const accountId of mentioned) {
    if (accountId === author) continue;
    const result = await logInterruption({ accountId, source: 'mention', issueKey, now: Date.now() });
    if (result.recorded) recorded += 1;
  }
  return { handled: true, recorded };
}

async function handleAssigned(event) {
  const issueKey = event.issue?.key || null;
  const author = accountIdOf(event.atlassianId);
  const items = Array.isArray(event.changelog?.items) ? event.changelog.items : [];
  const change = items.find((item) => item?.field === 'assignee' || item?.fieldId === 'assignee');
  const assignee = accountIdOf(change?.to) || accountIdOf(change?.tmpToAccountId);
  if (!assignee || assignee === author) {
    return { handled: true, recorded: 0 };
  }
  const result = await logInterruption({ accountId: assignee, source: 'assigned', issueKey, now: Date.now() });
  return { handled: true, recorded: result.recorded ? 1 : 0 };
}

/** Forge trigger entry point. Never throws, so a bad event cannot cause retries. */
export async function issueEventHandler(event) {
  try {
    switch (event?.eventType) {
      case 'avi:jira:updated:issue':
        return await handleUpdated(event);
      case 'avi:jira:mentioned:issue':
        return await handleMentioned(event);
      case 'avi:jira:assigned:issue':
        return await handleAssigned(event);
      default:
        return { handled: false };
    }
  } catch (error) {
    console.error(`[ContextPulse] Issue event handler failed: ${error?.message || error}`, error);
    return { handled: false, error: String(error?.message || error) };
  }
}
