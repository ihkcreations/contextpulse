/**
 * rovoActions.js
 * ---------------------------------------------------------------------------
 * Forge `action` module handlers invoked by the ContextPulse Coach Rovo agent
 * (see manifest.yml -> modules.action + modules.rovo:agent).
 *
 * Each handler:
 *  - receives (payload, context) from Forge (payload = action inputs + optional
 *    Jira context; context = principal/account/installation details)
 *  - identifies the user defensively (never from LLM-provided input)
 *  - reads/updates the user's KVS state and Jira REST API v3 as that user
 *  - returns a JSON object with `ok`, a human-readable `message`, and data
 *
 * The actions never log worklogs on their own: worklogs are only created when
 * the user reviews and confirms a draft in the ContextPulse UI.
 */

import {
  JiraApiError,
  addIssueComment,
  createIssue,
  fetchAssignedTasks,
  fetchCreatableProjects,
  fetchIssueDetail,
  normalizeIssueKey,
  pickNextBestIssue,
  truncateText,
} from './jiraService.js';
import {
  buildFocusSummary,
  formatDurationMs,
  getActiveSnapshot,
  getDayKey,
  getPrefs,
  listSessions,
  startTimer,
} from './timerService.js';
import { REASON_LABELS, getTrend } from './insightsService.js';

/** Resolves the interacting user's accountId from the Forge function context. */
export function resolveAccountId(context, payload) {
  const candidates = [
    context?.principal?.accountId,
    context?.accountId,
    payload?.context?.principal?.accountId,
    payload?.context?.accountId,
    payload?.accountId,
  ];
  return candidates.find((value) => typeof value === 'string' && value.length > 0) || null;
}

function failure(message) {
  return { ok: false, error: message };
}

function friendlyError(error) {
  if (error instanceof JiraApiError) {
    return error.message;
  }
  return error?.message ? String(error.message) : 'Something went wrong while running that action.';
}

function isPomodoroMode(value) {
  return typeof value === 'string' && /pomo/i.test(value);
}

function normalizeMinutes(value, fallback = 25) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(120, Math.max(5, Math.round(num)));
}

/** Extracts an issue key from action input, falling back to Jira context. */
function extractIssueKey(payload) {
  const raw =
    payload?.issueKey ??
    payload?.issue ??
    payload?.key ??
    payload?.context?.jira?.issueKey ??
    payload?.context?.issueKey ??
    '';
  return normalizeIssueKey(typeof raw === 'string' ? raw : String(raw || ''));
}

/* -------------------------------------------------------------------------- */
/* get-focus-summary  (actionVerb: GET)                                       */
/* -------------------------------------------------------------------------- */

export async function getFocusSummaryAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }
    const summary = await buildFocusSummary({ accountId, now: Date.now() });

    const today = summary.today;
    const plural = (count, singular) => `${count} ${count === 1 ? singular : `${singular}s`}`;
    const parts = [];
    parts.push(
      `Today (${today.date}, ${summary.timeZone}) you have focused ${today.totalFocusLabel} across ${plural(today.sessionsCount, 'session')}.`,
    );
    parts.push(
      `${plural(today.loggedSessionsCount, 'session')} logged to Jira worklogs (${today.loggedLabel}), ${plural(today.pendingSessionsCount, 'session')} waiting for worklog review (${today.pendingWorklogLabel}).`,
    );
    if (summary.activeTimer) {
      const timer = summary.activeTimer;
      parts.push(
        `Active timer: ${timer.issueKey} (${timer.status}, ${timer.mode}) at ${timer.elapsedLabel}${timer.isBlocked ? ` - blocked by ${timer.blockedBy.join(', ')}` : ''}.`,
      );
    } else {
      parts.push('No timer is currently active.');
    }
    parts.push(
      `Context switches in the last 60 minutes: ${summary.contextSwitchesLastHour} (Focus Health: ${summary.focusHealth.label}).`,
    );

    return {
      ...summary,
      message: parts.join(' '),
      guidance:
        'Summarise for the user: today\'s total focus time, what they worked on (by issue), worklog sync status (logged vs pending review), the active timer if any, context switches, and the 7-day rollup when they ask about the sprint.',
    };
  } catch (error) {
    console.error('[ContextPulse] get-focus-summary failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* get-next-best-issue  (actionVerb: GET)                                     */
/* -------------------------------------------------------------------------- */

export async function getNextBestIssueAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }

    const { tasks, jql } = await fetchAssignedTasks();
    if (tasks.length === 0) {
      return {
        ok: true,
        recommended: null,
        assignedCount: 0,
        unblockedCount: 0,
        blockedCount: 0,
        blockedIssues: [],
        alternatives: [],
        jql,
        message:
          'You have no assigned issues that are not Done. Nothing is waiting on you in Jira right now - a good moment to review the board or help a teammate.',
      };
    }

    const recommended = pickNextBestIssue(tasks);
    const unblocked = tasks.filter((task) => !task.isBlocked);
    const blocked = tasks.filter((task) => task.isBlocked);

    const slim = (task) => ({
      issueKey: task.key,
      summary: task.summary,
      issueType: task.issueType,
      status: task.status.name,
      priority: task.priority.name,
      dueDate: task.dueDate,
      isBlocked: task.isBlocked,
      blockedBy: (task.blockedBy || []).map((blocker) => ({
        issueKey: blocker.key,
        status: blocker.status?.name || 'Unresolved',
        summary: truncateText(blocker.summary || '', 100),
      })),
    });

    const activeSnapshot = await getActiveSnapshot({ accountId, now: Date.now() }).catch(() => null);

    let message;
    if (recommended) {
      const dueText = recommended.dueDate ? `, due ${recommended.dueDate}` : '';
      message =
        `Recommended next issue: ${recommended.key} - "${recommended.summary}" (${recommended.priority.name} priority, ${recommended.status.name}${dueText}). ` +
        `It is unblocked. You have ${unblocked.length} unblocked and ${blocked.length} blocked assigned issue(s).`;
      if (activeSnapshot?.activeTimer) {
        message += ` Your active timer is currently on ${activeSnapshot.activeTimer.issueKey}.`;
      }
    } else {
      const firstBlocked = blocked[0];
      message =
        `All ${tasks.length} of your assigned issues are currently blocked, so there is no unblocked issue to recommend. ` +
        `Top blocked issue: ${firstBlocked.key} - blocked by ${(firstBlocked.blockedBy || []).map((b) => `${b.key} (${b.status?.name || 'Unresolved'})`).join(', ')}.`;
    }

    return {
      ok: true,
      recommended: recommended ? slim(recommended) : null,
      alternatives: unblocked.filter((task) => task.key !== recommended?.key).slice(0, 4).map(slim),
      blockedIssues: blocked.slice(0, 10).map(slim),
      assignedCount: tasks.length,
      unblockedCount: unblocked.length,
      blockedCount: blocked.length,
      activeTimerIssueKey: activeSnapshot?.activeTimer?.issueKey || null,
      jql,
      message,
      guidance:
        'Recommend the top issue with one or two reasons (priority, due date, unblocked). List any blocked assigned issues with their blocker keys and statuses so the user knows to avoid or unblock them. If the user asks "am I working on any blocked issues", focus on blockedIssues and whether the active timer is on a blocked issue.',
    };
  } catch (error) {
    console.error('[ContextPulse] get-next-best-issue failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* start-issue-timer  (actionVerb: CREATE)                                    */
/* -------------------------------------------------------------------------- */

export async function startIssueTimerAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }

    const issueKey = extractIssueKey(payload);
    if (!issueKey) {
      const raw = payload?.issueKey ?? payload?.context?.jira?.issueKey;
      return failure(
        raw
          ? `"${truncateText(raw, 40)}" is not a valid Jira issue key. Ask the user for a key like PROJ-123.`
          : 'Which issue should I start the timer on? Provide an issue key such as PROJ-123.',
      );
    }

    const mode = isPomodoroMode(payload?.mode) ? 'pomodoro' : 'stopwatch';
    const focusMinutes = mode === 'pomodoro' ? normalizeMinutes(payload?.focusMinutes, 25) : null;

    const result = await startTimer({ accountId, issueKey, mode, focusMinutes, now: Date.now() });
    const timer = result.timer;

    const parts = [];
    let actionLabel = 'Started';
    if (result.unchanged) {
      actionLabel = 'Already focusing';
      parts.push(`${issueKey} is already your active focus (${timer.mode} timer at ${formatDurationMs(timer.elapsedMs)}).`);
    } else if (result.resumed) {
      actionLabel = 'Resumed';
      parts.push(`Resumed your ${timer.mode} timer on ${issueKey} ("${timer.issueSummary}").`);
    } else {
      parts.push(
        `Started a ${timer.mode === 'pomodoro' ? `${focusMinutes}-minute Pomodoro` : 'stopwatch'} focus timer on ${issueKey}: "${timer.issueSummary}" (${timer.issueStatus?.name || 'In Progress'}).`,
      );
    }

    if (result.savedSession) {
      const saved = result.savedSession;
      parts.push(
        `Your previous timer on ${saved.issueKey} (${formatDurationMs(saved.loggedSeconds * 1000)}, rounded to whole minutes) was saved as a draft worklog - it is waiting for review in the Focus Workspace (Recent Focus Sessions) and was not logged automatically.`,
      );
    }
    if (result.contextSwitch) {
      parts.push(
        `Context switch recorded (${result.contextSwitch.fromKey} -> ${result.contextSwitch.toKey}); that is ${result.switchesLastHour} switch(es) in the last hour - Focus Health: ${result.focusHealth.label}.`,
      );
    }
    if (result.isBlocked) {
      const blockers = result.blockedBy
        .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
        .join(', ');
      parts.push(`Warning: ${issueKey} is currently blocked by ${blockers}. Warn the user clearly.`);
    }

    return {
      ok: true,
      actionPerformed: actionLabel,
      message: parts.join(' '),
      issueKey,
      timer: {
        issueKey: timer.issueKey,
        summary: timer.issueSummary,
        mode: timer.mode,
        focusMinutes: timer.focusMinutes,
        status: timer.status,
        elapsedMs: timer.elapsedMs,
        targetMs: timer.targetMs,
        startedAt: new Date(timer.startedAt).toISOString(),
      },
      blockerWarning: result.isBlocked
        ? {
            isBlocked: true,
            blockedBy: result.blockedBy.map((blocker) => ({
              issueKey: blocker.key,
              status: blocker.status?.name || 'Unresolved',
              summary: truncateText(blocker.summary || '', 100),
            })),
          }
        : null,
      savedDraftSession: result.savedSession
        ? {
            issueKey: result.savedSession.issueKey,
            durationMs: result.savedSession.durationMs,
            durationLabel: formatDurationMs(result.savedSession.loggedSeconds * 1000),
            worklogSeconds: result.savedSession.loggedSeconds,
            worklogStatus: result.savedSession.worklog?.status || 'pending',
          }
        : null,
      contextSwitch: result.contextSwitch,
      switchesLastHour: result.switchesLastHour,
      focusHealth: result.focusHealth,
      guidance:
        'Relay the outcome clearly: which issue is now being timed, the mode, any blocker warning, any previous timer saved as a draft, and the Focus Health if a context switch was recorded. Do not claim a worklog was logged.',
    };
  } catch (error) {
    console.error('[ContextPulse] start-issue-timer failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* get-issue-context-brief  (actionVerb: GET)                                 */
/* -------------------------------------------------------------------------- */

export async function getIssueContextBriefAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }

    const issueKey = extractIssueKey(payload);
    if (!issueKey) {
      const raw = payload?.issueKey ?? payload?.context?.jira?.issueKey;
      return failure(
        raw
          ? `"${truncateText(raw, 40)}" is not a valid Jira issue key. Ask the user for a key like PROJ-123.`
          : 'Which issue would you like a context brief for? Provide an issue key such as PROJ-123.',
      );
    }

    const [issue, snapshot] = await Promise.all([
      fetchIssueDetail(issueKey),
      getActiveSnapshot({ accountId, now: Date.now() }).catch(() => null),
    ]);

    const activeTimer = snapshot?.activeTimer || null;
    const blockedBy = (issue.blockedBy || []).map((blocker) => ({
      issueKey: blocker.key,
      summary: truncateText(blocker.summary || '', 120),
      status: blocker.status?.name || 'Unresolved',
      statusCategory: blocker.status?.categoryKey || 'new',
    }));

    const parts = [];
    parts.push(
      `${issue.key} - "${issue.summary}" [${issue.issueType} | ${issue.status.name} | ${issue.priority.name} priority${issue.assignee ? ` | assigned to ${issue.assignee.displayName}` : ' | unassigned'}].`,
    );
    parts.push(
      issue.isBlocked
        ? `BLOCKED by ${blockedBy.map((blocker) => `${blocker.issueKey} (${blocker.status})`).join(', ')}.`
        : 'Not blocked - no unresolved "is blocked by" links.',
    );
    if (issue.latestComment) {
      parts.push(`Latest comment by ${issue.latestComment.author}: "${truncateText(issue.latestComment.body, 220)}".`);
    } else {
      parts.push('No comments on the issue yet.');
    }
    if ((issue.linkedPages || []).length > 0) {
      parts.push(`Linked Confluence pages: ${issue.linkedPages.map((page) => `"${page.title}"`).join(', ')}.`);
    }
    parts.push(`Suggested worklog draft: "${issue.worklogDraft}"`);
    if (activeTimer) {
      parts.push(
        activeTimer.issueKey === issue.key
          ? `The active focus timer is running on this issue (${activeTimer.status}, ${formatDurationMs(activeTimer.elapsedMs)}).`
          : `The active focus timer is currently on ${activeTimer.issueKey} (${activeTimer.status}, ${formatDurationMs(activeTimer.elapsedMs)}), not on ${issue.key}.`,
      );
    } else {
      parts.push('No focus timer is currently active.');
    }

    return {
      ok: true,
      issueKey: issue.key,
      summary: issue.summary,
      issueType: issue.issueType,
      status: issue.status.name,
      statusCategory: issue.status.categoryKey,
      priority: issue.priority.name,
      assignee: issue.assignee?.displayName || null,
      dueDate: issue.dueDate || null,
      isBlocked: issue.isBlocked,
      blockedBy,
      latestComment: issue.latestComment
        ? {
            author: issue.latestComment.author,
            created: issue.latestComment.created,
            body: truncateText(issue.latestComment.body, 400),
          }
        : null,
      recentComments: (issue.recentComments || []).slice(0, 3).map((comment) => ({
        author: comment.author,
        created: comment.created,
        body: truncateText(comment.body, 240),
      })),
      linkedPages: (issue.linkedPages || []).map((page) => ({ title: page.title, url: page.url })),
      otherLinks: (issue.externalLinks || []).map((link) => ({ title: link.title, url: link.url })),
      draftWorklogComment: issue.worklogDraft,
      activeTimer: activeTimer
        ? { issueKey: activeTimer.issueKey, status: activeTimer.status, elapsedMs: activeTimer.elapsedMs }
        : null,
      message: parts.join(' '),
      guidance:
        'Give a crisp brief: blocker status first, then the latest context, the suggested worklog draft, and any active timer. Explain that the user can start/stop the timer and review or log the worklog draft from the ContextPulse panel.',
    };
  } catch (error) {
    console.error('[ContextPulse] get-issue-context-brief failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* create-jira-task  (actionVerb: CREATE)                                     */
/* -------------------------------------------------------------------------- */

/** Picks a sensible default project: active timer -> first assigned task -> first project. */
async function resolveDefaultProjectKey(accountId) {
  try {
    const snapshot = await getActiveSnapshot({ accountId, now: Date.now() });
    const activeKey = snapshot?.activeTimer?.issueKey || '';
    const activeProject = activeKey.split('-')[0];
    if (/^[A-Z][A-Z0-9_]*$/.test(activeProject)) {
      return { key: activeProject, source: 'active timer' };
    }
  } catch (error) {
    /* fall through */
  }
  try {
    const { tasks } = await fetchAssignedTasks();
    const first = (tasks || []).find((task) => task.project?.key);
    if (first) {
      return { key: first.project.key, source: 'assigned queue' };
    }
  } catch (error) {
    /* fall through */
  }
  const projects = await fetchCreatableProjects();
  if (projects.length > 0) {
    return { key: projects[0].key, source: 'first available project' };
  }
  return null;
}

export async function createJiraTaskAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }

    const summary = truncateText(payload?.summary || payload?.title || payload?.name || '', 240);
    if (!summary) {
      return failure(
        'What should the new task be called? Provide a short summary, for example "Update onboarding docs".',
      );
    }

    // Resolve the project: explicit key/name -> matching project -> sensible default.
    let projectKey = null;
    let projectNote = '';
    const rawProject = String(payload?.projectKey || payload?.project || '').trim();
    if (rawProject) {
      if (/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(rawProject)) {
        projectKey = rawProject.toUpperCase();
      } else {
        try {
          const projects = await fetchCreatableProjects();
          const match = projects.find(
            (project) =>
              project.name.toLowerCase() === rawProject.toLowerCase() ||
              project.key.toLowerCase() === rawProject.toLowerCase(),
          );
          if (match) projectKey = match.key;
        } catch (error) {
          /* fall through to default project */
        }
      }
    }
    if (!projectKey) {
      const fallback = await resolveDefaultProjectKey(accountId);
      if (!fallback) {
        return failure(
          'I could not find a Jira project you can create issues in. Specify a project key such as PROJ.',
        );
      }
      projectKey = fallback.key;
      projectNote = `No project was specified, so I used ${projectKey} (from your ${fallback.source}).`;
    }

    const created = await createIssue({
      projectKey,
      issueType: payload?.issueType || payload?.type || 'Task',
      summary,
      description: payload?.description || payload?.details || '',
      priority: payload?.priority || '',
      assigneeAccountId: accountId,
    });

    const parts = [
      `Created ${created.key} in project ${created.projectKey}: "${created.summary}" (${created.issueType}${created.priority ? `, ${created.priority} priority` : ''}).`,
    ];
    if (created.assignedToMe) {
      parts.push('It is assigned to the user and will appear in their Active Task Queue in the Focus Workspace.');
    } else if (created.note) {
      parts.push(created.note);
    }
    if (projectNote) {
      parts.push(projectNote);
    }
    parts.push('Ask the user whether they want to start a focus timer on it.');

    return {
      ok: true,
      message: parts.join(' '),
      issueKey: created.key,
      summary: created.summary,
      projectKey: created.projectKey,
      issueType: created.issueType,
      priority: created.priority,
      assignedToMe: created.assignedToMe,
      note: [created.note, projectNote].filter(Boolean).join(' ') || null,
      guidance:
        'Confirm the new issue key, summary, issue type and project. Mention it is assigned to the user when assignedToMe is true. If (and only if) the user already asked to start focusing on the new task, call start-issue-timer with the new issueKey next; otherwise ask whether they want to start a timer.',
    };
  } catch (error) {
    console.error('[ContextPulse] create-jira-task failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* plan-my-day  (actionVerb: GET)                                             */
/* -------------------------------------------------------------------------- */

const DEFAULT_BLOCK_MINUTES = 50;

/** Planned focus minutes for a task: remaining estimate when known, else two Pomodoros. */
export function plannedMinutesFor(task) {
  const remaining = Number(task?.timeTracking?.remainingEstimateSeconds);
  if (Number.isFinite(remaining) && remaining > 0) {
    return Math.min(90, Math.max(25, Math.round(remaining / 60 / 5) * 5));
  }
  return DEFAULT_BLOCK_MINUTES;
}

/** Orders tasks for the day: overdue, due today, then priority/due/updated. */
export function orderForDay(tasks, today) {
  const urgency = (task) => {
    if (!task.dueDate) return 2;
    if (task.dueDate < today) return 0;
    if (task.dueDate === today) return 1;
    return 2;
  };
  return [...tasks].sort((a, b) => {
    const diff = urgency(a) - urgency(b);
    if (diff !== 0) return diff;
    const rank = (a.priority?.rank || 6) - (b.priority?.rank || 6);
    if (rank !== 0) return rank;
    const dueA = a.dueDate || '9999-12-31';
    const dueB = b.dueDate || '9999-12-31';
    return dueA < dueB ? -1 : dueA > dueB ? 1 : 0;
  });
}

export async function planMyDayAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }
    const rawHours = Number(payload?.hours);
    const hours = Number.isFinite(rawHours) ? Math.min(10, Math.max(1, rawHours)) : 6;
    const budget = Math.round(hours * 60);

    const prefs = await getPrefs(accountId).catch(() => ({ timeZone: 'UTC' }));
    const today = getDayKey(Date.now(), prefs.timeZone);
    const { tasks } = await fetchAssignedTasks();
    if (tasks.length === 0) {
      return {
        ok: true,
        plan: [],
        blockedFirst: [],
        message: 'You have no assigned issues that are not Done, so there is nothing to plan. Check the board or create a task.',
        guidance: 'Tell the user there is nothing assigned and suggest checking the board or creating a task.',
      };
    }

    const unblocked = orderForDay(
      tasks.filter((task) => !task.isBlocked),
      today,
    );
    const blocked = orderForDay(
      tasks.filter((task) => task.isBlocked),
      today,
    );

    const plan = [];
    let used = 0;
    for (const task of unblocked) {
      const minutes = plannedMinutesFor(task);
      if (used + minutes > budget && plan.length > 0) continue;
      used += minutes;
      let reason = `${task.priority.name} priority`;
      if (task.dueDate && task.dueDate < today) reason = `overdue since ${task.dueDate}`;
      else if (task.dueDate === today) reason = 'due today';
      plan.push({
        order: plan.length + 1,
        issueKey: task.key,
        summary: task.summary,
        priority: task.priority.name,
        dueDate: task.dueDate,
        minutes,
        reason,
      });
      if (used >= budget) break;
    }

    const blockedFirst = blocked.slice(0, 3).map((task) => ({
      issueKey: task.key,
      summary: task.summary,
      blockedBy: (task.blockedBy || []).map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`),
    }));

    const scheduledKeys = new Set(plan.map((item) => item.issueKey));
    const unscheduled = unblocked.filter((task) => !scheduledKeys.has(task.key)).length;
    const parts = [
      `Plan for ${hours}h: ${plan.length} focus block${plan.length === 1 ? '' : 's'}, ${used} minutes planned.`,
    ];
    if (plan[0]) {
      parts.push(`Start with ${plan[0].issueKey} (${plan[0].reason}) and protect that first block from switching.`);
    }
    if (blockedFirst.length > 0) {
      parts.push(`${blocked.length} assigned issue(s) are blocked - consider unblocking them early.`);
    }

    return {
      ok: true,
      hours,
      plannedMinutes: used,
      plan,
      blockedFirst,
      unscheduledCount: unscheduled,
      message: parts.join(' '),
      guidance:
        'Present the plan as a short ordered list: issue key, short summary, minutes, reason. Mention blocked issues that need unblocking and offer to start a timer on the first block or to build an unblock plan. Do not start a timer unless the user asks.',
    };
  } catch (error) {
    console.error('[ContextPulse] plan-my-day failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* get-unblock-plan  (actionVerb: GET)                                        */
/* -------------------------------------------------------------------------- */

async function describeBlockers(issue) {
  const blockers = [];
  for (const blocker of (issue.blockedBy || []).slice(0, 3)) {
    let owner = null;
    let updated = null;
    try {
      const detail = await fetchIssueDetail(blocker.key, { includeComments: false });
      owner = detail.assignee ? { displayName: detail.assignee.displayName, accountId: detail.assignee.accountId } : null;
      updated = detail.updated || null;
    } catch (error) {
      /* owner stays unknown; we can still describe the blocker */
    }
    blockers.push({
      issueKey: blocker.key,
      summary: truncateText(blocker.summary || '', 120),
      status: blocker.status?.name || 'Unresolved',
      owner,
      lastUpdated: updated,
    });
  }
  return blockers;
}

async function resolveBlockedIssueKey(accountId, payload) {
  const explicit = extractIssueKey(payload);
  if (explicit) return explicit;
  const snapshot = await getActiveSnapshot({ accountId, now: Date.now() }).catch(() => null);
  const activeKey = snapshot?.activeTimer?.issueKey;
  if (activeKey && (snapshot.activeTimer.blockedBy || []).length > 0) return activeKey;
  const { tasks } = await fetchAssignedTasks();
  const blocked = sortBlocked(tasks);
  return blocked[0]?.key || null;
}

function sortBlocked(tasks) {
  return tasks
    .filter((task) => task.isBlocked)
    .sort((a, b) => (a.priority?.rank || 6) - (b.priority?.rank || 6));
}

export async function getUnblockPlanAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }
    const issueKey = await resolveBlockedIssueKey(accountId, payload);
    if (!issueKey) {
      return {
        ok: true,
        blocked: false,
        message: 'None of your assigned issues are blocked, so there is nothing to unblock right now.',
        guidance: 'Tell the user nothing is blocked and suggest running plan-my-day.',
      };
    }
    const issue = await fetchIssueDetail(issueKey, { includeComments: false });
    if (!issue.isBlocked) {
      return {
        ok: true,
        blocked: false,
        issueKey,
        message: `${issueKey} is not blocked - it has no unresolved "is blocked by" links.`,
        guidance: 'Tell the user the issue is not blocked.',
      };
    }
    const blockers = await describeBlockers(issue);
    const first = blockers[0];
    const who = first?.owner?.displayName ? `${first.owner.displayName}` : 'the owner';
    const suggestedComment = first
      ? `${issueKey} is blocked by this issue (${first.status}). Could ${who} share an ETA or what is needed to unblock it?`
      : '';
    return {
      ok: true,
      blocked: true,
      issueKey,
      summary: issue.summary,
      blockers,
      suggestedComment,
      message:
        `${issueKey} is blocked by ${blockers.map((b) => `${b.issueKey} (${b.status}${b.owner ? `, owner ${b.owner.displayName}` : ', unassigned'})`).join(', ')}. ` +
        'You can nudge the blocker owner with a comment, or pick an unblocked issue meanwhile.',
      guidance:
        'List each blocker with status and owner, say how long since it was last updated when lastUpdated is present, and offer the suggested comment. Only call nudge-blocker if the user clearly asks you to post it.',
    };
  } catch (error) {
    console.error('[ContextPulse] get-unblock-plan failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* nudge-blocker  (actionVerb: CREATE)                                        */
/* -------------------------------------------------------------------------- */

export async function nudgeBlockerAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }
    const issueKey = await resolveBlockedIssueKey(accountId, payload);
    if (!issueKey) {
      return failure('Which blocked issue should I nudge the blocker for? Provide an issue key such as PROJ-123.');
    }
    const issue = await fetchIssueDetail(issueKey, { includeComments: false });
    if (!issue.isBlocked) {
      return failure(`${issueKey} is not blocked, so there is nobody to nudge.`);
    }
    const requested = normalizeIssueKey(String(payload?.blockerKey || ''));
    const blocker = (issue.blockedBy || []).find((item) => item.key === requested) || issue.blockedBy[0];
    const detail = await fetchIssueDetail(blocker.key, { includeComments: false });
    const message = truncateText(payload?.message || '', 400) || 'Could you share an ETA or what is needed to unblock it?';

    const parts = [];
    if (detail.assignee?.accountId) {
      parts.push({ mention: { accountId: detail.assignee.accountId, text: detail.assignee.displayName } }, ' ');
    }
    parts.push(`${issueKey} ("${truncateText(issue.summary, 80)}") is blocked by this issue. ${message}`);
    const comment = await addIssueComment(blocker.key, parts);

    return {
      ok: true,
      issueKey,
      blockerKey: blocker.key,
      commentId: comment.id,
      mentioned: detail.assignee?.displayName || null,
      message: `Posted a comment on ${blocker.key}${detail.assignee ? ` mentioning ${detail.assignee.displayName}` : ' (it has no assignee to mention)'} asking for an unblock update.`,
      guidance: 'Confirm what was posted and where. Do not post again unless the user asks.',
    };
  } catch (error) {
    console.error('[ContextPulse] nudge-blocker failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* post-handoff-note  (actionVerb: CREATE)                                    */
/* -------------------------------------------------------------------------- */

export async function postHandoffNoteAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }
    const prefs = await getPrefs(accountId).catch(() => ({ timeZone: 'UTC' }));
    const today = getDayKey(Date.now(), prefs.timeZone);
    const [snapshot, sessions] = await Promise.all([
      getActiveSnapshot({ accountId, now: Date.now() }).catch(() => null),
      listSessions(accountId, 60),
    ]);

    let issueKey = extractIssueKey(payload) || snapshot?.activeTimer?.issueKey || null;
    if (!issueKey) {
      issueKey = sessions.find((session) => getDayKey(Number(session.endedAt), prefs.timeZone) === today)?.issueKey || null;
    }
    if (!issueKey) {
      return failure('Which issue should the handoff note go on? Provide an issue key such as PROJ-123.');
    }

    const todays = sessions.filter(
      (session) => session.issueKey === issueKey && getDayKey(Number(session.endedAt), prefs.timeZone) === today,
    );
    const focusMs = todays.reduce((sum, session) => sum + (Number(session.durationMs) || 0), 0);
    const logged = todays.filter((session) => session.worklog?.status === 'logged').length;
    const pending = todays.filter((session) => (session.worklog?.status || 'pending') === 'pending').length;
    const issue = await fetchIssueDetail(issueKey, { includeComments: false });
    const note = truncateText(payload?.note || '', 500);

    const lines = [
      `Focus handoff (${today}) - ${issue.status.name}.`,
      todays.length > 0
        ? ` Focused ${formatDurationMs(focusMs)} across ${todays.length} session${todays.length === 1 ? '' : 's'} (${logged} logged, ${pending} pending worklog).`
        : ' No finished focus sessions recorded today.',
    ];
    if (issue.isBlocked) {
      lines.push(` Blocked by ${issue.blockedBy.map((b) => `${b.key} (${b.status?.name || 'Unresolved'})`).join(', ')}.`);
    }
    if (note) {
      lines.push(` Next: ${note}`);
    }
    const comment = await addIssueComment(issueKey, [lines.join('')]);

    return {
      ok: true,
      issueKey,
      commentId: comment.id,
      focusLabel: formatDurationMs(focusMs),
      sessionsToday: todays.length,
      message: `Posted a handoff note on ${issueKey}: ${formatDurationMs(focusMs)} focused today across ${todays.length} session(s)${note ? ', with your next-step note' : ''}.`,
      guidance: 'Confirm the issue key and what the note contained. Do not post it a second time unless asked.',
    };
  } catch (error) {
    console.error('[ContextPulse] post-handoff-note failed', error);
    return failure(friendlyError(error));
  }
}

/* -------------------------------------------------------------------------- */
/* get-focus-trend  (actionVerb: GET)                                         */
/* -------------------------------------------------------------------------- */

export async function getFocusTrendAction(payload, context) {
  try {
    const accountId = resolveAccountId(context, payload);
    if (!accountId) {
      return failure('I could not identify your Atlassian account for this action. Please try again from Jira.');
    }
    const prefs = await getPrefs(accountId).catch(() => ({ timeZone: 'UTC' }));
    const trend = await getTrend({ accountId, timeZone: prefs.timeZone, now: Date.now() });

    if (!trend.hasData) {
      return {
        ok: true,
        hasData: false,
        message:
          'There is no focus history yet. Finish a few timer sessions (or load sample data in the Focus Workspace) and ask again.',
        guidance: 'Tell the user there is no history yet and how to build it.',
      };
    }

    const { thisWeek, lastWeek, comparison } = trend;
    const parts = [
      `Last 7 days: ${formatDurationMs(thisWeek.focusMs)} of focus, ${thisWeek.switches} context switches${
        thisWeek.switchesPerFocusHour !== null ? ` (${thisWeek.switchesPerFocusHour} per focus hour)` : ''
      }, ${thisWeek.interruptions} interruptions logged.`,
    ];
    if (comparison) {
      const word = comparison.direction === 'better' ? 'fewer' : comparison.direction === 'worse' ? 'more' : 'about the same';
      parts.push(
        comparison.direction === 'flat'
          ? `Switching is about the same as the week before (${lastWeek.switchesPerFocusHour} per focus hour).`
          : `That is ${Math.abs(comparison.switchesPerFocusHourChange)} ${word} switches per focus hour than the week before (${lastWeek.switchesPerFocusHour}).`,
      );
    }
    const top = trend.reasons.find((item) => item.count > 0);
    if (top) {
      parts.push(`Most common tagged reason: ${REASON_LABELS[top.reason]} (${top.count}).`);
    }
    if (trend.hasDemo) {
      parts.push('Some of these days are sample data loaded by the user, not real activity.');
    }

    return {
      ok: true,
      hasData: true,
      thisWeek,
      lastWeek,
      comparison,
      reasons: trend.reasons,
      untaggedSwitches: trend.reasonsUnspecified,
      containsSampleData: trend.hasDemo,
      message: parts.join(' '),
      guidance:
        'Summarise the trend in two or three sentences. Be honest about limits: only context switches between issues made through the ContextPulse timer and interruptions logged by the user or detected from Jira mentions and assignments are counted. Do not claim this proves better concentration. If containsSampleData is true, say so.',
    };
  } catch (error) {
    console.error('[ContextPulse] get-focus-trend failed', error);
    return failure(friendlyError(error));
  }
}

export const __testing = { extractIssueKey, isPomodoroMode, normalizeMinutes, plannedMinutesFor, orderForDay };
