import React, { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import BackgroundCoordinator from './components/BackgroundCoordinator';
import FocusWorkspace from './components/FocusWorkspace';
import IssueContextPanel from './components/IssueContextPanel';
import { PulseLoader } from './components/ui';

const MODULE_KEYS = {
  workspace: 'focus-workspace-page',
  issueContext: 'issue-focus-context',
  background: 'contextpulse-global-background',
};

/**
 * Single React entry point for every ContextPulse UI module. Routes on the
 * Forge `view.getContext()` moduleKey:
 *  - focus-workspace-page          -> Focus Workspace (jira:globalPage)
 *  - issue-focus-context           -> Issue Context panel (jira:issueContext)
 *  - contextpulse-global-background -> invisible event coordinator
 */
export default function App() {
  const [context, setContext] = useState(null);
  const [fatal, setFatal] = useState(null);

  useEffect(() => {
    let cancelled = false;
    view
      .getContext()
      .then((ctx) => {
        if (!cancelled) setContext(ctx || {});
      })
      .catch((error) => {
        if (!cancelled) setFatal(error?.message || 'Could not load the app context from Jira.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (fatal) {
    return (
      <div className="cp-fatal" role="alert">
        <strong>ContextPulse could not start</strong>
        <span>{fatal}</span>
      </div>
    );
  }

  if (!context) {
    return <PulseLoader label="Connecting to ContextPulse…" />;
  }

  const moduleKey = context.moduleKey || '';
  const extensionType = context.extension?.type || '';

  if (
    moduleKey === MODULE_KEYS.background ||
    /background/i.test(moduleKey) ||
    /background/i.test(extensionType)
  ) {
    return <BackgroundCoordinator />;
  }

  const isIssueContext =
    moduleKey === MODULE_KEYS.issueContext ||
    extensionType === 'jira:issueContext' ||
    (Boolean(context.extension?.issue?.key) && moduleKey !== MODULE_KEYS.workspace);

  if (isIssueContext) {
    return <IssueContextPanel context={context} />;
  }

  return <FocusWorkspace context={context} />;
}
