import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icons';
import { ErrorBanner, Spinner } from './ui';

const FALLBACK_PRIORITIES = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

/**
 * Create-a-task dialog for the Focus Workspace.
 *
 * - Projects come from GET /rest/api/3/project/search.
 * - Issue types come from the selected project's real create metadata
 *   (GET /rest/api/3/issue/createmeta/{projectKey}/issuetypes), so projects
 *   with custom type schemes (e.g. "Service Request", "Incident") work.
 * - The component is memoized and its parent pauses background polling while
 *   it is open, so native <select> dropdowns are never closed by re-renders.
 */
function CreateTaskModal({
  options,
  optionsLoading = false,
  optionsError = null,
  defaultProjectKey = '',
  onRetryOptions,
  loadIssueTypes,
  onCancel,
  onCreate,
}) {
  const projects = options?.projects || [];
  const priorities = options?.priorities?.length ? options.priorities : FALLBACK_PRIORITIES;

  const [projectKey, setProjectKey] = useState('');
  const [issueTypes, setIssueTypes] = useState([]);
  const [issueType, setIssueType] = useState('');
  const [typesLoading, setTypesLoading] = useState(false);
  const [typesError, setTypesError] = useState('');
  const [typesNonce, setTypesNonce] = useState(0);
  const [priority, setPriority] = useState('Medium');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [assignToMe, setAssignToMe] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(null); // 'create' | 'focus'

  const summaryRef = useRef(null);
  const typesRequestRef = useRef(0);
  const workingRef = useRef(false);
  const working = Boolean(submitting);
  workingRef.current = working;

  /* ------------------------- Preselect the default project ------------------------ */
  useEffect(() => {
    if (projects.length === 0) return;
    if (projectKey && projects.some((project) => project.key === projectKey)) return;
    const preferred = projects.find((project) => project.key === defaultProjectKey) || projects[0];
    setProjectKey(preferred.key);
  }, [projects, projectKey, defaultProjectKey]);

  /* -------------------- Load issue types whenever project changes ------------------ */
  useEffect(() => {
    if (!projectKey) return undefined;
    let cancelled = false;
    const requestId = typesRequestRef.current + 1;
    typesRequestRef.current = requestId;
    setTypesLoading(true);
    setTypesError('');
    (async () => {
      try {
        const res = await loadIssueTypes(projectKey);
        if (cancelled || typesRequestRef.current !== requestId) return;
        if (!res || res.ok === false) {
          setIssueTypes([]);
          setIssueType('');
          setTypesError(res?.error || 'Could not load issue types for this project.');
          return;
        }
        const list = Array.isArray(res.issueTypes) ? res.issueTypes : [];
        setIssueTypes(list);
        setIssueType((prev) => {
          if (prev && list.some((type) => type.name === prev)) return prev;
          const preferred = list.find((type) => /^task$/i.test(type.name)) || list[0];
          return preferred ? preferred.name : '';
        });
        if (list.length === 0) {
          setTypesError('This project has no issue types you can create.');
        }
      } catch (err) {
        if (!cancelled && typesRequestRef.current === requestId) {
          setIssueTypes([]);
          setIssueType('');
          setTypesError(err?.message || 'Could not load issue types for this project.');
        }
      } finally {
        if (!cancelled && typesRequestRef.current === requestId) {
          setTypesLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectKey, loadIssueTypes, typesNonce]);

  /* ------------------------------ Focus + Escape key ----------------------------- */
  useEffect(() => {
    if (summaryRef.current) summaryRef.current.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !workingRef.current) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  /* --------------------------------- Validation ---------------------------------- */
  const trimmedSummary = summary.trim();
  let validation = '';
  if (!projectKey && projects.length > 0) validation = 'Choose a project.';
  else if (typesError) validation = 'Issue types could not be loaded for this project.';
  else if (!typesLoading && !issueType) validation = 'Choose an issue type.';
  else if (!trimmedSummary) validation = 'Enter a short summary for the task.';
  else if (trimmedSummary.length > 255) validation = 'Keep the summary under 255 characters.';

  const submit = async (startFocus) => {
    if (workingRef.current) return;
    if (validation || typesLoading) {
      setError(validation || 'Loading issue types — one moment.');
      if (summaryRef.current && !trimmedSummary) summaryRef.current.focus();
      return;
    }
    setSubmitting(startFocus ? 'focus' : 'create');
    setError('');
    try {
      const res = await onCreate({
        projectKey,
        issueType,
        summary: trimmedSummary,
        description: description.trim(),
        priority: priority || undefined,
        assignToMe,
        startFocus,
      });
      if (res && res.ok === false) {
        setError(res.error || 'Could not create the task.');
      }
    } catch (err) {
      setError(err?.message || 'Could not create the task.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleProjectChange = (value) => {
    setProjectKey(value);
    setIssueTypes([]);
    setIssueType('');
    setTypesError('');
    setError('');
  };

  const typesUnavailable = Boolean(typesError) || (!typesLoading && issueTypes.length === 0);

  return (
    <div
      className="cp-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !working) onCancel();
      }}
    >
      <div className="cp-dialog cp-dialog--create" role="dialog" aria-modal="true" aria-labelledby="cp-create-title">
        <div className="cp-dialog__head">
          <span className="cp-dialog__icon cp-dialog__icon--brand">
            <Icon name="plus" size={18} strokeWidth={2.2} />
          </span>
          <div className="cp-dialog__headtext">
            <h2 id="cp-create-title" className="cp-dialog__title">
              Create a Jira task
            </h2>
            <p className="cp-dialog__subtitle">
              Created in Jira as you — start focusing on it right away or add it to your queue.
            </p>
          </div>
          <button type="button" className="cp-iconbtn" onClick={onCancel} aria-label="Close new task dialog" disabled={working}>
            <Icon name="close" size={14} />
          </button>
        </div>

        {optionsLoading && projects.length === 0 ? (
          <div className="ct-loading">
            <Spinner size={16} /> Loading Jira projects…
          </div>
        ) : optionsError && projects.length === 0 ? (
          <div className="ct-error-wrap">
            <ErrorBanner title="Could not load projects" message={optionsError} onRetry={onRetryOptions} retryLabel="Retry" />
          </div>
        ) : (
          <form
            className="ct-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit(false);
            }}
            noValidate
          >
            <div className="ct-grid">
              <div className="ct-field">
                <label className="wl-label" htmlFor="ct-project">
                  Project
                </label>
                <select
                  id="ct-project"
                  className="ft-select ct-select"
                  value={projectKey}
                  onChange={(event) => handleProjectChange(event.target.value)}
                  disabled={working}
                >
                  {projects.length === 0 ? <option value="">No projects available</option> : null}
                  {projects.map((project) => (
                    <option key={project.key} value={project.key}>
                      {project.name} ({project.key})
                    </option>
                  ))}
                </select>
              </div>
              <div className="ct-field">
                <label className="wl-label" htmlFor="ct-type">
                  Issue type
                </label>
                <select
                  id="ct-type"
                  className="ft-select ct-select"
                  value={issueType}
                  onChange={(event) => {
                    setIssueType(event.target.value);
                    setError('');
                  }}
                  disabled={working || typesLoading || typesUnavailable}
                >
                  {typesLoading ? <option value="">Loading issue types…</option> : null}
                  {!typesLoading && typesUnavailable ? <option value="">Unavailable</option> : null}
                  {!typesLoading && !typesUnavailable
                    ? issueTypes.map((type) => (
                        <option key={type.id || type.name} value={type.name}>
                          {type.name}
                        </option>
                      ))
                    : null}
                </select>
              </div>
            </div>

            {typesError ? (
              <div className="ct-types-error" role="alert">
                <Icon name="alert" size={14} />
                <span>{typesError}</span>
                <button
                  type="button"
                  className="cp-btn cp-btn--subtle cp-btn--sm"
                  onClick={() => setTypesNonce((nonce) => nonce + 1)}
                  disabled={working}
                >
                  <Icon name="refresh" size={12} />
                  Retry
                </button>
              </div>
            ) : null}

            <div className="ct-field">
              <div className="wl-label-row">
                <label className="wl-label" htmlFor="ct-summary">
                  Summary
                </label>
                <span className="wl-label-note">{summary.length}/255</span>
              </div>
              <input
                ref={summaryRef}
                id="ct-summary"
                className="ct-input"
                type="text"
                maxLength={255}
                placeholder="e.g. Fix session timeout on login"
                value={summary}
                onChange={(event) => {
                  setSummary(event.target.value);
                  setError('');
                }}
                disabled={working}
                aria-invalid={error && !trimmedSummary ? 'true' : undefined}
                autoComplete="off"
              />
            </div>

            <div className="ct-field">
              <label className="wl-label" htmlFor="ct-desc">
                Description <span className="ct-optional">(optional)</span>
              </label>
              <textarea
                id="ct-desc"
                className="wl-textarea ct-textarea"
                rows={3}
                maxLength={3000}
                placeholder="Add context, acceptance criteria or links for whoever picks this up…"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                disabled={working}
              />
            </div>

            <div className="ct-grid">
              <div className="ct-field">
                <label className="wl-label" htmlFor="ct-priority">
                  Priority
                </label>
                <select
                  id="ct-priority"
                  className="ft-select ct-select"
                  value={priority}
                  onChange={(event) => setPriority(event.target.value)}
                  disabled={working}
                >
                  <option value="">Project default</option>
                  {priorities.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ct-field ct-field--check">
                <label className="ct-check" htmlFor="ct-assign">
                  <input
                    id="ct-assign"
                    type="checkbox"
                    checked={assignToMe}
                    onChange={(event) => setAssignToMe(event.target.checked)}
                    disabled={working}
                  />
                  <span>
                    <strong>Assign to me</strong>
                    <small>Shows up in your Active Task Queue</small>
                  </span>
                </label>
              </div>
            </div>

            {error ? (
              <div className="wl-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="cp-dialog__actions">
              <button type="button" className="cp-btn cp-btn--subtle" onClick={onCancel} disabled={working}>
                Cancel
              </button>
              <div className="cp-dialog__actions-right">
                <button type="submit" className="cp-btn cp-btn--secondary" disabled={working || Boolean(validation)}>
                  {submitting === 'create' ? (
                    <Spinner size={13} />
                  ) : (
                    <Icon name="check" size={14} strokeWidth={2} />
                  )}
                  Create task
                </button>
                <button
                  type="button"
                  className="cp-btn cp-btn--primary"
                  onClick={() => submit(true)}
                  disabled={working || Boolean(validation)}
                >
                  {submitting === 'focus' ? <Spinner size={13} /> : <Icon name="bolt" size={14} />}
                  Create &amp; start focus
                </button>
              </div>
            </div>
            <p className="wl-footnote">
              This creates a real issue in Jira as you{assignToMe ? ', assigned to you' : ''}. You can also ask ContextPulse
              Coach in Rovo Chat to create tasks for you.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

export default React.memo(CreateTaskModal);
