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
  startTimer,
} from './timerService.js';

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

export const __testing = { extractIssueKey, isPomodoroMode, normalizeMinutes };
