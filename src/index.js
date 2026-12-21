/**
 * ContextPulse - Forge backend entry point.
 *
 * Exports:
 *  - handler: the @forge/resolver handler used by the Custom UI modules
 *    (jira:globalPage "focus-workspace-page", jira:issueContext
 *    "issue-focus-context" and the dashboard gadget).
 *  - Rovo `action` handlers invoked by the ContextPulse Coach `rovo:agent`
 *    and exposed as MCP tools through `rovo:mcp`.
 *  - issueEventHandler: Forge `trigger` for Jira issue events (auto-stop when
 *    an issue is resolved, interruption detection).
 */

export { handler } from './resolvers.js';
export {
  getFocusSummaryAction,
  getNextBestIssueAction,
  startIssueTimerAction,
  getIssueContextBriefAction,
  createJiraTaskAction,
  planMyDayAction,
  getUnblockPlanAction,
  nudgeBlockerAction,
  postHandoffNoteAction,
  getFocusTrendAction,
} from './services/rovoActions.js';
export { issueEventHandler } from './services/eventHandlers.js';
