/**
 * ContextPulse - Forge backend entry point.
 *
 * Exports:
 *  - handler: the @forge/resolver handler used by the Custom UI modules
 *    (jira:globalPage "focus-workspace-page" and jira:issueContext
 *    "issue-focus-context").
 *  - getFocusSummaryAction / getNextBestIssueAction / startIssueTimerAction /
 *    getIssueContextBriefAction: Forge `action` handlers invoked by the
 *    ContextPulse Coach `rovo:agent`.
 */

export { handler } from './resolvers.js';
export {
  getFocusSummaryAction,
  getNextBestIssueAction,
  startIssueTimerAction,
  getIssueContextBriefAction,
  createJiraTaskAction,
} from './services/rovoActions.js';
