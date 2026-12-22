/**
 * jiraService.js
 * ---------------------------------------------------------------------------
 * All Jira REST API v3 access for ContextPulse lives here.
 *
 * Design principles:
 *  - Every call runs as the interacting user via `api.asUser().requestJira(...)`
 *    so Jira itself enforces project / issue permissions.
 *  - Errors are converted into short, human-readable messages (never raw JSON).
 *  - Search uses the current enhanced JQL search endpoint `/rest/api/3/search/jql`
 *    (the legacy `/rest/api/3/search` endpoint is deprecated and not used).
 *  - Worklog comments are sent strictly as Atlassian Document Format (ADF).
 *  - Worklog drafts are generated deterministically from live Jira data. No
 *    external AI service or API key is involved.
 */

// NOTE: @forge/api requires every requestJira path to be built with the
// `route` tagged template (plain strings are rejected at runtime with
// "You must create your route using the 'route' export from '@forge/api'").
import api, { route } from '@forge/api';

const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]*-\d+$/;

/** Field list used when searching for the user's assigned work. */
const TASK_FIELDS = [
  'summary',
  'issuetype',
  'status',
  'priority',
  'issuelinks',
  'assignee',
  'created',
  'duedate',
  'updated',
  'project',
  'labels',
  'timetracking',
  'parent',
];

/** Additional fields fetched for a single issue context brief. */
const DETAIL_FIELDS = [...TASK_FIELDS, 'assignee', 'reporter', 'created', 'description'];

const MAX_COMMENT_LENGTH = 2000;
const MAX_DRAFT_LENGTH = 900;
const MIN_WORKLOG_SECONDS = 60;
const MAX_WORKLOG_SECONDS = 86400; // 24h - Jira's per-worklog ceiling

export class JiraApiError extends Error {
  constructor(message, status = 0, detail = '') {
    super(message);
    this.name = 'JiraApiError';
    this.status = status;
    this.detail = detail;
  }
}

/* -------------------------------------------------------------------------- */
/* Small utilities                                                            */
/* -------------------------------------------------------------------------- */

/** Normalises and validates a Jira issue key. Returns null when invalid. */
export function normalizeIssueKey(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const cleaned = raw
    .trim()
    .replace(/^#/, '')
    .replace(/[\s\u00a0]+/g, '')
    .toUpperCase();
  return ISSUE_KEY_PATTERN.test(cleaned) ? cleaned : null;
}

/** Collapses whitespace and truncates text with a single ellipsis character. */
export function truncateText(value, maxLength = 160) {
  const text = String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, Math.max(1, maxLength - 1)).trimEnd()}\u2026`;
}

function ensureSentence(value) {
  const text = String(value || '').trim();
  if (!text) {
    return '';
  }
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Maps Jira priority names to a deterministic sort rank (1 = highest). */
export function priorityRank(priorityName) {
  const name = String(priorityName || '').trim().toLowerCase();
  if (!name) return 6;
  if (/\b(highest|blocker|critical|urgent|p0|p1|sev\s?1|sev1)\b/.test(name)) return 1;
  if (/\b(high|major|p2|sev\s?2|sev2)\b/.test(name)) return 2;
  if (/\b(medium|normal|moderate|p3)\b/.test(name)) return 3;
  if (/\b(low|minor|p4)\b/.test(name)) return 4;
  if (/\b(lowest|trivial|p5)\b/.test(name)) return 5;
  return 6;
}

/**
 * Formats an epoch timestamp as a Jira `started` value:
 * yyyy-MM-dd'T'HH:mm:ss.SSSZ (for example 2026-12-21T09:15:00.000+0000).
 */
export function formatJiraTimestamp(epochMs) {
  const date = new Date(Number.isFinite(Number(epochMs)) ? Number(epochMs) : Date.now());
  const pad = (value, length = 2) => String(value).padStart(length, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${pad(date.getUTCMilliseconds(), 3)}+0000`
  );
}

/** Converts a Jira error response into a clear, user-facing message. */
async function readJiraErrorDetail(response) {
  try {
    const data = await response.json();
    const parts = [];
    if (Array.isArray(data?.errorMessages)) {
      parts.push(...data.errorMessages.filter(Boolean).map(String));
    }
    if (data?.errors && typeof data.errors === 'object') {
      // Include the field name (the key) so callers can detect field-specific
      // failures even when the message itself does not repeat the field name
      // (e.g. { assignee: "You do not have permission to assign issues" }).
      parts.push(
        ...Object.entries(data.errors)
          .filter(([, message]) => Boolean(message))
          .map(([field, message]) => `${field}: ${message}`),
      );
    }
    return parts.join(' ').trim();
  } catch (error) {
    return '';
  }
}

function describeJiraFailure(status, detail) {
  const suffix = detail ? ` (${truncateText(detail, 220)})` : '';
  switch (status) {
    case 400:
      return `Jira rejected the request${suffix || ' because some data was not valid'}.`;
    case 401:
      return 'Your Jira session could not be verified. Refresh the page and try again.';
    case 403:
      return `You do not have permission to do that in Jira${suffix}.`;
    case 404:
      return 'The Jira issue was not found, or you do not have permission to view it.';
    case 429:
      return 'Jira is receiving too many requests right now. Wait a moment and try again.';
    default:
      return detail
        ? `Jira request failed: ${truncateText(detail, 240)}`
        : `Jira request failed with status ${status || 'unknown'}.`;
  }
}

async function requestJiraJson(routePath, options = {}) {
  const { method = 'GET', body, asApp = false } = options;
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  let response;
  try {
    const client = asApp ? api.asApp() : api.asUser();
    response = await client.requestJira(routePath, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    const detail = String(error?.message || '').split('\n')[0].trim();
    console.error(`[ContextPulse] Jira request to ${routePath?.value || routePath} failed`, error);
    const friendly =
      detail && !/(fetch failed|network|econn|enotfound|socket|timeout|abort)/i.test(detail)
        ? `Jira request failed: ${truncateText(detail, 180)}`
        : 'Could not reach Jira right now. Check your connection and try again.';
    throw new JiraApiError(friendly, 0, detail);
  }
  return response;
}

function assertOk(response, detail) {
  if (response.ok) {
    return;
  }
  throw new JiraApiError(
    describeJiraFailure(response.status, detail),
    response.status,
    detail || '',
  );
}

/* -------------------------------------------------------------------------- */
/* Blocker detection                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Returns true when a Jira issue-link type represents a "blocked by"
 * relationship. For Jira's default "Blocks" link type, the inward description
 * is "is blocked by" and the inward issue is the one doing the blocking.
 */
function isBlockingLinkType(type) {
  const name = String(type?.name || '').trim().toLowerCase();
  const inward = String(type?.inward || '').trim().toLowerCase();
  const outward = String(type?.outward || '').trim().toLowerCase();
  if (inward.includes('blocked by') || inward.includes('is blocked')) {
    return true;
  }
  if (name === 'blocks' || name === 'blocker' || name === 'blocked by' || name === 'is blocked by') {
    return true;
  }
  if (name.includes('block') && (outward === 'blocks' || outward === 'is blocking')) {
    return true;
  }
  return false;
}

/**
 * Extracts unresolved blockers for an issue from its `issuelinks` field.
 * A blocker is an `inwardIssue` on a "blocked by" link whose status category
 * is not "done".
 */
export function extractBlockers(issueLinks) {
  if (!Array.isArray(issueLinks)) {
    return [];
  }
  const blockers = [];
  const seen = new Set();
  for (const link of issueLinks) {
    const linked = link?.inwardIssue;
    if (!linked || !linked.key) {
      continue;
    }
    if (!isBlockingLinkType(link?.type)) {
      continue;
    }
    const statusCategoryKey = String(linked.fields?.status?.statusCategory?.key || 'new').toLowerCase();
    if (statusCategoryKey === 'done') {
      continue; // resolved blocker - no longer blocking
    }
    if (seen.has(linked.key)) {
      continue;
    }
    seen.add(linked.key);
    blockers.push({
      key: linked.key,
      summary: linked.fields?.summary || '',
      status: {
        name: linked.fields?.status?.name || 'Unknown',
        categoryKey: statusCategoryKey,
      },
      priority: { name: linked.fields?.priority?.name || '' },
      issueType: linked.fields?.issuetype?.name || '',
    });
  }
  return blockers;
}

/* -------------------------------------------------------------------------- */
/* ADF helpers                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Recursively flattens an Atlassian Document Format node (or plain string)
 * into readable plain text. Used for "latest comment" context.
 */
export function adfToPlainText(node) {
  if (node == null) {
    return '';
  }
  if (typeof node === 'string') {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map(adfToPlainText).join('');
  }
  if (typeof node !== 'object') {
    return '';
  }

  let output = '';
  switch (node.type) {
    case 'text':
      output += node.text || '';
      break;
    case 'hardBreak':
      output += ' ';
      break;
    case 'mention': {
      // Jira ADF mention nodes normally carry text like "@Priya"; add "@" only
      // when a display name without it is provided.
      const mention = String(node.attrs?.text || node.attrs?.displayName || 'user');
      output += mention.startsWith('@') ? mention : `@${mention}`;
      break;
    }
    case 'emoji':
      output += node.attrs?.text || node.attrs?.shortName || '';
      break;
    case 'inlineCard':
    case 'blockCard':
      output += node.attrs?.url ? ` ${node.attrs.url} ` : '';
      break;
    case 'status':
      output += node.attrs?.text ? ` ${node.attrs.text} ` : '';
      break;
    default:
      if (Array.isArray(node.content)) {
        output += node.content.map(adfToPlainText).join('');
      }
  }

  // Add a space between block-level nodes so sentences do not run together.
  if (
    Array.isArray(node.content) &&
    ['paragraph', 'heading', 'listItem', 'bulletList', 'orderedList', 'codeBlock', 'blockquote', 'tableRow', 'tableCell'].includes(node.type)
  ) {
    output += ' ';
  }
  return output;
}

/**
 * Builds a minimal, valid ADF document containing a single paragraph with the
 * provided text - the exact shape Jira REST API v3 expects for worklog comments.
 */
export function buildAdfDocument(text) {
  const normalized = String(text == null ? '' : text)
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_COMMENT_LENGTH);
  const safeText = normalized || 'Worked on this issue.';
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: safeText }],
      },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Issue mapping                                                              */
/* -------------------------------------------------------------------------- */

function mapBaseIssue(issue) {
  const fields = issue?.fields || {};
  const blockers = extractBlockers(fields.issuelinks);
  const timeTracking = fields.timetracking || null;
  return {
    id: issue?.id || '',
    key: issue?.key || '',
    summary: fields.summary || '(No summary)',
    issueType: fields.issuetype?.name || 'Task',
    status: {
      name: fields.status?.name || 'Unknown',
      categoryKey: String(fields.status?.statusCategory?.key || 'new').toLowerCase(),
      categoryName: fields.status?.statusCategory?.name || '',
    },
    priority: {
      name: fields.priority?.name || 'Medium',
      id: fields.priority?.id || null,
      rank: priorityRank(fields.priority?.name),
    },
    assignee: fields.assignee
      ? {
          displayName: fields.assignee.displayName || 'Unassigned',
          accountId: fields.assignee.accountId || '',
          // Avatar URLs power the single assignee avatar in the Active Task Queue table.
          avatarUrls: {
            '48x48': fields.assignee.avatarUrls?.['48x48'] || '',
            '24x24': fields.assignee.avatarUrls?.['24x24'] || '',
          },
        }
      : null,
    reporter: fields.reporter ? { displayName: fields.reporter.displayName || '' } : null,
    project: {
      key: fields.project?.key || String(issue?.key || '').split('-')[0] || '',
      name: fields.project?.name || '',
    },
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    dueDate: fields.duedate || null,
    created: fields.created || null,
    updated: fields.updated || null,
    blockedBy: blockers,
    isBlocked: blockers.length > 0,
    timeTracking: timeTracking
      ? {
          originalEstimateSeconds: timeTracking.originalEstimateSeconds ?? null,
          remainingEstimateSeconds: timeTracking.remainingEstimateSeconds ?? null,
          timeSpentSeconds: timeTracking.timeSpentSeconds ?? null,
        }
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic smart worklog draft                                          */
/* -------------------------------------------------------------------------- */

/**
 * Generates a concise, human-readable worklog comment draft from live issue
 * context: status, summary, newest comment and unresolved blockers.
 *
 * Example output:
 *   Worked on PROJ-123 (In Progress): Fix session timeout on login. Recent
 *   context: "Reproduced on staging with expired refresh tokens." - Priya.
 *   Flagged blocker: PROJ-98 (In Progress).
 */
export function generateWorklogDraft(issue) {
  const key = issue?.key || 'the issue';
  const statusName = issue?.status?.name || 'In Progress';
  const summary = ensureSentence(truncateText(issue?.summary || 'Continued work on the task', 180));
  const parts = [`Worked on ${key} (${statusName}): ${summary}`];

  const latest = issue?.latestComment;
  if (latest?.body) {
    const snippet = truncateText(latest.body, 160).replace(/"/g, "'");
    const author = latest.author && latest.author !== 'Unknown' ? ` \u2014 ${latest.author}` : '';
    parts.push(`Recent context: "${snippet}"${author}.`);
  }

  const blockers = Array.isArray(issue?.blockedBy) ? issue.blockedBy : [];
  if (blockers.length > 0) {
    const names = blockers
      .slice(0, 3)
      .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
      .join(', ');
    parts.push(`Flagged blocker: ${names}.`);
  }

  return truncateText(parts.filter(Boolean).join(' '), MAX_DRAFT_LENGTH);
}

/** Builds a conservative fallback draft when live Jira context cannot be read. */
export function buildFallbackDraft(timer) {
  const key = timer?.issueKey || 'the issue';
  const summary = ensureSentence(truncateText(timer?.issueSummary || 'Focused work session', 160));
  const parts = [`Worked on ${key}: ${summary}`];
  const blockers = Array.isArray(timer?.blockedBy) ? timer.blockedBy : [];
  if (blockers.length > 0) {
    const names = blockers
      .slice(0, 3)
      .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
      .join(', ');
    parts.push(`Flagged blocker: ${names}.`);
  }
  return truncateText(parts.join(' '), MAX_DRAFT_LENGTH);
}

/* -------------------------------------------------------------------------- */
/* Public Jira API functions                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Searches the user's assigned, not-Done issues using the enhanced JQL search
 * endpoint (POST /rest/api/3/search/jql). Returns normalised tasks with
 * blocker detection applied, sorted for focus.
 */
export async function fetchAssignedTasks() {
  const jql =
    'assignee = currentUser() AND statusCategory != Done ORDER BY priority DESC, duedate ASC, updated DESC';
  const rawIssues = [];
  let nextPageToken;

  for (let page = 0; page < 3; page += 1) {
    const body = {
      jql,
      fields: TASK_FIELDS,
      maxResults: 50,
    };
    if (nextPageToken) {
      body.nextPageToken = nextPageToken;
    }
    const response = await requestJiraJson(route`/rest/api/3/search/jql`, { method: 'POST', body });
    if (!response.ok) {
      const detail = await readJiraErrorDetail(response);
      throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
    }
    const data = await response.json();
    if (Array.isArray(data?.issues)) {
      rawIssues.push(...data.issues);
    }
    if (data?.isLast || !data?.nextPageToken) {
      break;
    }
    nextPageToken = data.nextPageToken;
  }

  const tasks = rawIssues.map(mapBaseIssue);
  return {
    jql,
    total: tasks.length,
    tasks: sortTasksForFocus(tasks),
  };
}

/** Sorts tasks by priority rank, soonest due date, then most recently updated. */
export function sortTasksForFocus(tasks) {
  return [...tasks].sort((a, b) => {
    const rankDiff = (a.priority?.rank || 6) - (b.priority?.rank || 6);
    if (rankDiff !== 0) return rankDiff;
    const dueA = a.dueDate ? Date.parse(a.dueDate) : Number.POSITIVE_INFINITY;
    const dueB = b.dueDate ? Date.parse(b.dueDate) : Number.POSITIVE_INFINITY;
    if (dueA !== dueB) return dueA - dueB;
    const updatedA = a.updated ? Date.parse(a.updated) : 0;
    const updatedB = b.updated ? Date.parse(b.updated) : 0;
    return updatedB - updatedA;
  });
}

/**
 * Fetches up to `maxResults` newest comments for an issue. Comments are
 * requested newest-first via `orderBy=-created`. Failures are swallowed so a
 * comment permission problem never blocks the timer or worklog workflow.
 */
export async function fetchLatestComments(issueKey, maxResults = 5, { asApp = false } = {}) {
  try {
    const response = await requestJiraJson(
      route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=${maxResults}`,
      { asApp },
    );
    if (!response.ok) {
      return [];
    }
    const data = await response.json();
    const comments = Array.isArray(data?.comments) ? data.comments : [];
    return comments
      .map((comment) => ({
        id: String(comment.id || ''),
        author: comment.author?.displayName || 'Unknown',
        created: comment.created || null,
        updated: comment.updated || null,
        body: truncateText(adfToPlainText(comment.body), 600),
      }))
      .filter((comment) => Boolean(comment.body))
      .slice(0, maxResults);
  } catch (error) {
    console.warn(`[ContextPulse] Could not load comments for ${issueKey}: ${error?.message || error}`);
    return [];
  }
}

/**
 * Fetches full context for one issue: fields, unresolved blockers, newest
 * comments and a freshly generated worklog draft. Pass `includeComments: false`
 * when only fields + blockers are needed (saves one Jira REST call).
 */
export async function fetchIssueDetail(issueKey, { includeComments = true, includeLinks, asApp = false } = {}) {
  const key = normalizeIssueKey(issueKey);
  if (!key) {
    throw new JiraApiError(
      `"${truncateText(issueKey, 40)}" is not a valid Jira issue key. Use a key such as PROJ-123.`,
      400,
    );
  }
  const response = await requestJiraJson(route`/rest/api/3/issue/${key}?fields=${DETAIL_FIELDS.join(',')}`, { asApp });
  if (!response.ok) {
    const detail = await readJiraErrorDetail(response);
    throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
  }
  const issue = await response.json();
  const context = mapBaseIssue(issue);
  const wantLinks = includeLinks === undefined ? includeComments : Boolean(includeLinks);
  context.linkedPages = [];
  context.externalLinks = [];
  if (wantLinks) {
    const links = await fetchRemoteLinks(key, { asApp });
    context.linkedPages = links.confluencePages;
    context.externalLinks = links.otherLinks;
  }
  if (includeComments) {
    const comments = await fetchLatestComments(key, 5, { asApp });
    context.latestComment = comments[0] || null;
    context.recentComments = comments;
    context.worklogDraft = generateWorklogDraft(context);
  } else {
    context.latestComment = null;
    context.recentComments = [];
    context.worklogDraft = '';
  }
  return context;
}

/**
 * Remote links on an issue (Confluence pages, design docs, pull requests...).
 * Confluence links are separated so the context brief can say "2 linked pages".
 * Failures return empty lists - links are context, never required.
 */
export async function fetchRemoteLinks(issueKey, { asApp = false } = {}) {
  const empty = { confluencePages: [], otherLinks: [] };
  try {
    const response = await requestJiraJson(route`/rest/api/3/issue/${issueKey}/remotelink`, { asApp });
    if (!response.ok) {
      return empty;
    }
    const data = await response.json();
    const links = Array.isArray(data) ? data : [];
    const confluencePages = [];
    const otherLinks = [];
    for (const link of links) {
      const url = String(link?.object?.url || '');
      const title = truncateText(link?.object?.title || url, 120);
      if (!url) continue;
      const appType = String(link?.application?.type || '').toLowerCase();
      const appName = String(link?.application?.name || '').toLowerCase();
      const isConfluence =
        appType.includes('confluence') || appName.includes('confluence') || /\/wiki\/(spaces|pages|x)\//.test(url);
      const entry = { id: String(link?.id ?? ''), title, url, application: link?.application?.name || '' };
      (isConfluence ? confluencePages : otherLinks).push(entry);
    }
    return { confluencePages: confluencePages.slice(0, 5), otherLinks: otherLinks.slice(0, 5) };
  } catch (error) {
    console.warn(`[ContextPulse] Could not load links for ${issueKey}: ${error?.message || error}`);
    return empty;
  }
}

/**
 * Issues the user can see that are not Done, newest first. Used on first run so
 * a brand-new site (nothing assigned yet) can still start a focus session in
 * seconds. These are NOT assigned to the user and are labelled that way.
 */
export async function fetchStarterIssues(limit = 8) {
  const jql = 'statusCategory != Done ORDER BY updated DESC';
  const response = await requestJiraJson(route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: { jql, fields: TASK_FIELDS, maxResults: Math.min(20, Math.max(1, limit)) },
  });
  if (!response.ok) {
    const detail = await readJiraErrorDetail(response);
    throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
  }
  const data = await response.json();
  const tasks = (Array.isArray(data?.issues) ? data.issues : []).map(mapBaseIssue);
  return { jql, tasks: sortTasksForFocus(tasks).slice(0, limit) };
}

/**
 * Builds an ADF comment from plain-text parts. A part is either a string or
 * `{ mention: { accountId, text } }` so a teammate can be @mentioned for real.
 */
export function buildAdfComment(parts) {
  const content = [];
  for (const part of Array.isArray(parts) ? parts : [parts]) {
    if (part && typeof part === 'object' && part.mention?.accountId) {
      content.push({
        type: 'mention',
        attrs: { id: String(part.mention.accountId), text: `@${truncateText(part.mention.text || 'teammate', 60)}` },
      });
      continue;
    }
    const text = String(part == null ? '' : part);
    if (text) {
      content.push({ type: 'text', text: text.slice(0, MAX_COMMENT_LENGTH) });
    }
  }
  if (content.length === 0) {
    content.push({ type: 'text', text: '-' });
  }
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content }] };
}

/** Posts a comment (as the user) and returns its id. Throws JiraApiError on failure. */
export async function addIssueComment(issueKey, parts) {
  const key = normalizeIssueKey(issueKey);
  if (!key) {
    throw new JiraApiError('Cannot comment because the issue key is invalid.', 400);
  }
  const response = await requestJiraJson(route`/rest/api/3/issue/${key}/comment`, {
    method: 'POST',
    body: { body: buildAdfComment(parts) },
  });
  if (!response.ok) {
    const detail = await readJiraErrorDetail(response);
    throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
  }
  const data = await response.json();
  return { id: String(data?.id || ''), issueKey: key };
}

/**
 * Creates a real Jira worklog (REST API v3) with an ADF comment and returns
 * the created worklog summary. Throws JiraApiError on failure.
 */
export async function addWorklog(issueKey, { timeSpentSeconds, comment, startedMs } = {}) {
  const key = normalizeIssueKey(issueKey);
  if (!key) {
    throw new JiraApiError('Cannot log a worklog because the issue key is invalid.', 400);
  }
  const requested = Math.round(Number(timeSpentSeconds));
  if (!Number.isFinite(requested) || requested <= 0) {
    throw new JiraApiError('Enter how much time to log (at least 1 minute).', 400);
  }
  const seconds = Math.min(MAX_WORKLOG_SECONDS, Math.max(MIN_WORKLOG_SECONDS, requested));
  const payload = {
    timeSpentSeconds: seconds,
    started: formatJiraTimestamp(startedMs || Date.now()),
    comment: buildAdfDocument(comment),
  };

  const response = await requestJiraJson(route`/rest/api/3/issue/${key}/worklog`, {
    method: 'POST',
    body: payload,
  });
  if (!response.ok) {
    const detail = await readJiraErrorDetail(response);
    let message = describeJiraFailure(response.status, detail);
    if (/time tracking/i.test(detail) && /(not enabled|disabled|not configured)/i.test(detail)) {
      message =
        'Time tracking is not enabled on this Jira site, so the worklog could not be added. Enable time tracking in Jira settings, or copy the draft manually.';
    } else if (/worklog/i.test(detail) && /(not enabled|disabled|permission)/i.test(detail)) {
      message = `Jira would not accept the worklog: ${truncateText(detail, 200)}`;
    }
    throw new JiraApiError(message, response.status, detail);
  }

  const data = await response.json();
  return {
    id: String(data.id || ''),
    issueKey: key,
    timeSpent: data.timeSpent || '',
    timeSpentSeconds: data.timeSpentSeconds || seconds,
    started: data.started || payload.started,
    author: data.author?.displayName || null,
  };
}

/* -------------------------------------------------------------------------- */
/* Task creation                                                              */
/* -------------------------------------------------------------------------- */

export const SUPPORTED_ISSUE_TYPES = ['Task', 'Story', 'Bug', 'Epic'];
export const SUPPORTED_PRIORITIES = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

/**
 * Normalises a free-text issue type ("bug", "feature", "chore"...) to one of
 * the four standard Jira issue types. Used only as a fallback when a project's
 * creatable issue types cannot be loaded. Throws a friendly error otherwise.
 */
export function normalizeIssueType(raw) {
  const value = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!value) return 'Task';
  if (/^(task|chore|work item|to ?do)$/.test(value) || /\btask\b/.test(value)) return 'Task';
  if (/^(story|feature|enhancement)$/.test(value) || /\b(story|feature)\b/.test(value)) return 'Story';
  if (/^(bug|defect|error|issue)$/.test(value) || /\b(bug|defect)\b/.test(value)) return 'Bug';
  if (/^epic$/.test(value) || /\bepic\b/.test(value)) return 'Epic';
  const direct = SUPPORTED_ISSUE_TYPES.find((type) => type.toLowerCase() === value);
  if (direct) return direct;
  throw new JiraApiError(
    `Unsupported issue type "${truncateText(raw, 30)}". Use Task, Story, Bug or Epic.`,
    400,
  );
}

/**
 * Maps free-text issue type wording to the intent family Jira's standard
 * types use. Returns null when the text cannot be mapped to a family.
 */
export function issueTypeIntent(raw) {
  const value = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!value) return 'task';
  if (SUPPORTED_ISSUE_TYPES.some((type) => type.toLowerCase() === value)) {
    return value;
  }
  if (/\b(bug|defect|error|fault|crash)\b/.test(value) || value === 'issue') return 'bug';
  if (/\b(story|feature|enhancement)\b/.test(value)) return 'story';
  if (/\bepic\b/.test(value)) return 'epic';
  if (/\b(task|chore|work item|to ?do|action)\b/.test(value)) return 'task';
  return null;
}

/**
 * Picks the issue type to create for a project from the project's real,
 * creatable issue types (returned by Jira's createmeta endpoint):
 *  1. exact name match (case-insensitive) - including project-specific types
 *     such as "Service Request" or "Incident"
 *  2. intent match (feature -> Story, defect -> Bug, ...), preferring an exact
 *     type name, then a type whose name contains the intent
 *  3. otherwise Jira's first creatable non-subtask type, with an explanatory note
 * Unknown wording (e.g. "Wizardry") throws a clear error listing valid types.
 */
export function resolveIssueTypeForProject(requestedRaw, availableTypes, projectKey) {
  const requested = String(requestedRaw == null ? '' : requestedRaw).trim();
  if (!Array.isArray(availableTypes) || availableTypes.length === 0) {
    return { name: normalizeIssueType(requested || 'Task'), note: '', mapped: false };
  }

  const lower = (value) => String(value || '').trim().toLowerCase();

  if (requested) {
    const exact = availableTypes.find((type) => lower(type.name) === lower(requested));
    if (exact) {
      return { name: exact.name, note: '', mapped: false };
    }
  }

  const intent = issueTypeIntent(requested);
  if (!intent) {
    throw new JiraApiError(
      `Unsupported issue type "${truncateText(requested, 30)}" for project ${projectKey}. Available types: ${availableTypes
        .map((type) => type.name)
        .join(', ')}.`,
      400,
    );
  }

  const preferred = requested ? intent : 'task';
  const match =
    availableTypes.find((type) => lower(type.name) === preferred) ||
    availableTypes.find((type) => lower(type.name).includes(preferred));

  if (match) {
    const mapped = Boolean(requested) && lower(requested) !== lower(match.name);
    return {
      name: match.name,
      note: mapped ? `Created as "${match.name}" (mapped from "${truncateText(requested, 30)}").` : '',
      mapped,
    };
  }

  // The project has no equivalent of the requested type: use its first
  // creatable issue type so the task can still be created, and say so.
  const first = availableTypes[0];
  return {
    name: first.name,
    note: `Project ${projectKey} does not offer a "${preferred}" issue type, so the task was created as "${first.name}".`,
    mapped: true,
  };
}

/** Normalises a priority name to Jira's standard names, or returns null. */
export function normalizePriority(raw) {
  const value = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!value) return null;
  if (/(highest|blocker|critical|urgent)/.test(value)) return 'Highest';
  if (/(lowest|trivial)/.test(value)) return 'Lowest';
  if (/\bhigh\b/.test(value)) return 'High';
  if (/\bmedium\b|\bnormal\b/.test(value)) return 'Medium';
  if (/\blow\b/.test(value)) return 'Low';
  return null;
}

/**
 * Builds an ADF description document: one paragraph per non-empty line so
 * multi-line descriptions and acceptance criteria keep their structure.
 */
export function buildAdfDescription(text) {
  const lines = String(text == null ? '' : text)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 30);
  if (lines.length === 0) {
    return null;
  }
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line.slice(0, 1500) }],
    })),
  };
}

/** Lists Jira projects the user can see (for the New Task picker). */
export async function fetchCreatableProjects() {
  const response = await requestJiraJson(route`/rest/api/3/project/search?maxResults=50`);
  if (!response.ok) {
    const detail = await readJiraErrorDetail(response);
    throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
  }
  const data = await response.json();
  const rawProjects = Array.isArray(data?.values) ? data.values : Array.isArray(data) ? data : [];
  return rawProjects
    .filter((project) => project && project.key && !project.archived)
    .map((project) => ({
      key: project.key,
      name: project.name || project.key,
      projectTypeKey: project.projectTypeKey || '',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Lists the issue types the user can actually create in a project, using
 * Jira's project-scoped create metadata endpoint:
 *   GET /rest/api/3/issue/createmeta/{projectIdOrKey}/issuetypes
 * Subtasks are excluded. Handles both `issueTypes` and legacy `values` shapes.
 */
export async function fetchIssueTypes(projectKey) {
  const key = String(projectKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) {
    throw new JiraApiError('Choose a valid Jira project.', 400);
  }
  const response = await requestJiraJson(route`/rest/api/3/issue/createmeta/${key}/issuetypes?maxResults=50`);
  if (!response.ok) {
    const detail = await readJiraErrorDetail(response);
    if (response.status === 404) {
      throw new JiraApiError(
        'That Jira project was not found, or you do not have permission to create issues in it.',
        404,
        detail,
      );
    }
    if (response.status === 403) {
      throw new JiraApiError('You do not have permission to create issues in that Jira project.', 403, detail);
    }
    throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
  }
  const data = await response.json();
  const rawTypes = Array.isArray(data?.issueTypes)
    ? data.issueTypes
    : Array.isArray(data?.values)
      ? data.values
      : Array.isArray(data)
        ? data
        : [];
  const issueTypes = rawTypes
    .filter((type) => type && type.name && !type.subtask)
    .map((type) => ({
      id: String(type.id || ''),
      name: String(type.name),
      description: truncateText(type.description || '', 120),
    }));
  return { projectKey: key, issueTypes };
}

/**
 * Creates a real Jira issue as the user (POST /rest/api/3/issue).
 * Resilient by design:
 *  - the issue type is resolved against the project's real creatable issue
 *    types (so projects with custom type schemes still work);
 *  - if the project's priority scheme rejects the requested priority, the
 *    issue is retried without a priority;
 *  - if the user may not assign issues on create, the issue is retried without
 *    an assignee and the result reports `assignedToMe: false`.
 */
export async function createIssue({
  projectKey,
  issueType = 'Task',
  summary,
  description,
  priority,
  assigneeAccountId,
} = {}) {
  const project = String(projectKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(project)) {
    throw new JiraApiError('Choose a valid Jira project for the new task.', 400);
  }
  const cleanSummary = truncateText(summary, 250);
  if (!cleanSummary) {
    throw new JiraApiError('Enter a short summary for the new task.', 400);
  }

  // Resolve the issue type against what this project actually allows.
  let availableTypes = [];
  try {
    const meta = await fetchIssueTypes(project);
    availableTypes = meta.issueTypes;
  } catch (error) {
    if (error instanceof JiraApiError && error.status === 403) {
      throw new JiraApiError(
        `You do not have permission to create issues in project ${project}, or that project does not exist.`,
        error.status,
        error.detail,
      );
    }
    console.warn(`[ContextPulse] Could not load issue types for ${project}; using standard types: ${error?.message || error}`);
  }
  const typeResolution = resolveIssueTypeForProject(issueType, availableTypes, project);

  const fields = {
    project: { key: project },
    issuetype: { name: typeResolution.name },
    summary: cleanSummary,
  };
  const adfDescription = buildAdfDescription(description);
  if (adfDescription) {
    fields.description = adfDescription;
  }
  let priorityName = normalizePriority(priority);
  let priorityApplied = Boolean(priorityName);
  if (priorityName) {
    fields.priority = { name: priorityName };
  }
  let assigned = Boolean(assigneeAccountId);
  if (assigneeAccountId) {
    fields.assignee = { accountId: assigneeAccountId };
  }

  const attempt = () => requestJiraJson(route`/rest/api/3/issue`, { method: 'POST', body: { fields } });
  let response = await attempt();
  let detail = response.ok ? '' : await readJiraErrorDetail(response);
  const notes = [];
  if (typeResolution.note) {
    notes.push(typeResolution.note);
  }

  // Fallback 1: drop a priority that this project's scheme does not accept.
  let priorityNote = '';
  if (!response.ok && response.status === 400 && priorityApplied && /priority/i.test(detail)) {
    delete fields.priority;
    priorityApplied = false;
    priorityNote = `Priority "${priorityName}" is not available in project ${project}, so the default priority was used.`;
    response = await attempt();
    detail = response.ok ? '' : await readJiraErrorDetail(response);
  }

  // Fallback 2: drop the assignee when the user cannot assign issues on create.
  let assigneeNote = '';
  if (!response.ok && response.status === 400 && assigned && /assignee/i.test(detail)) {
    delete fields.assignee;
    assigned = false;
    assigneeNote =
      'The task was created, but Jira did not allow assigning it to you automatically. Assign it in Jira to see it in your queue.';
    response = await attempt();
    detail = response.ok ? '' : await readJiraErrorDetail(response);
  }

  // Fallback 3: the issue type was rejected (e.g. type scheme changed between
  // calls) - refresh the project's types and retry once with the first one.
  if (!response.ok && response.status === 400 && /issuetype|issue type/i.test(detail)) {
    try {
      const meta = await fetchIssueTypes(project);
      const replacement = meta.issueTypes[0];
      if (replacement && replacement.name !== fields.issuetype.name) {
        fields.issuetype = { name: replacement.name };
        notes.push(`The task was created as "${replacement.name}" because "${typeResolution.name}" is not accepted by project ${project}.`);
        response = await attempt();
        detail = response.ok ? '' : await readJiraErrorDetail(response);
      }
    } catch (error) {
      /* keep the original failure below */
    }
  }

  if (notes.length === 0 && priorityNote) {
    notes.push(priorityNote);
  }
  if (assigneeNote) {
    notes.push(assigneeNote);
  }

  if (!response.ok) {
    if (response.status === 400) {
      throw new JiraApiError(
        `Jira could not create the task: ${truncateText(detail || 'some fields were rejected', 220)}`,
        400,
        detail,
      );
    }
    throw new JiraApiError(describeJiraFailure(response.status, detail), response.status, detail);
  }

  const data = await response.json();
  return {
    id: String(data.id || ''),
    key: data.key || '',
    summary: cleanSummary,
    projectKey: project,
    issueType: fields.issuetype.name,
    priority: priorityApplied ? priorityName : null,
    assignedToMe: assigned,
    note: notes.join(' '),
  };
}

/** Picks the highest-ranked unblocked task, or null when none exist. */
export function pickNextBestIssue(tasks) {
  const sorted = sortTasksForFocus(tasks || []);
  return sorted.find((task) => !task.isBlocked) || null;
}

export const __testing = {
  isBlockingLinkType,
  MAX_COMMENT_LENGTH,
  MAX_DRAFT_LENGTH,
  MIN_WORKLOG_SECONDS,
  MAX_WORKLOG_SECONDS,
};
