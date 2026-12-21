# ContextPulse — Build with context. Ship with confidence.

A hackathon-ready **Atlassian Forge** app for Jira Cloud (Codegeist 2026 · Apps for Software Teams · Bonus Track: Best Agents – Rovo):

> A context-aware focus timer, blocker detector and smart worklog companion for Jira Software teams.

Everything runs 100% serverless on Atlassian Forge — no external servers, no paid AI APIs, no API keys.

---

## What it does

| Surface | Module | What you get |
| --- | --- | --- |
| **Focus Workspace** (`Apps → ContextPulse Focus Workspace`) | `jira:globalPage` (`focus-workspace-page`) | **Normalized KPI row** (four uniform cards), **Active Task Queue table** (`TASK · ASSIGNED TO · START · COMPLETE · DURATION · STATUS · ACTIONS`): clickable issue keys/titles + pencil open the real Jira issue via `router.open('/browse/KEY')`, age pill (`Day N`), type/priority/status/blocker pills, single assignee avatar with timer-state ring (running blue pulse / paused grayscale + label / idle neutral) and initials fallback, start/complete times, live `HH:MM:SS` duration, compact start/pause/resume status button and worklog-draft clock button, **+ New task** dialog (project-specific issue types), **draggable floating timer HUD** (Stopwatch / Pomodoro 25-5; the collapsed pill has Pause/Resume + Stop & Log buttons plus drag handle and expand chevron), **Today's Focus Breakdown** chart (active bar ticks live, rows open the issue), **Recent Focus Sessions** with a live "In progress" row for the active timer and clickable keys, **Focus Insights** (Focus Health, Worklog Sync, Rovo Coach launcher). Typography uses **Atlassian Sans / Atlassian Mono**, self-hosted in the bundle. |
| **Issue Context panel** (every Jira issue view) | `jira:issueContext` (`issue-focus-context`) | Live timer synced with the same `@forge/kvs` state (clearly shows "this issue" vs "another issue in focus" with **Switch Timer Here**), **Blocker check** ("Clear to focus" vs "Blocked by KEY-123"), Start/Pause/Resume/Stop & Draft, inline worklog draft editor, **Ask ContextPulse Coach** |
| **ContextPulse Coach** (Rovo Chat) | `rovo:agent` (`contextpulse-coach`) + 5 `action` modules | Answers "What did I spend time on today / this sprint?", "Am I working on any blocked issues?", "Which assigned unblocked issue should I focus on next?", starts/switches timers ("Start a Pomodoro timer on PROJ-123" or "…on my next best issue"), gives issue context briefs, and **creates Jira tasks** ("Create a task to …", "Log a bug for …") — and can chain create → start timer when asked |
| **Global background coordinator** (Preview) | `jira:globalBackgroundScript` (`contextpulse-global-background`) | Invisible Custom UI module that relays `contextpulse:state-changed` → `contextpulse:sync` on the Forge events bus so ContextPulse modules on the same Jira page refresh instantly. Cross-page sync is handled by `@forge/kvs` polling (8s + on tab focus), so the app works identically without it. |

### Context-aware intelligence (deterministic, no external AI)

* **Smart worklog drafts** — on Stop (or when switching issues) the backend fetches the issue's live Jira context: summary, type, status, assignee, unresolved `is blocked by` links, and the newest comment (ADF flattened recursively). The draft is built deterministically, e.g.
  `Worked on PROJ-123 (In Progress): Fix session timeout on login. Recent context: "Reproduced on staging with expired refresh tokens." — Priya. Flagged blocker: PROJ-98 (In Progress).`
* **Blocker warnings** — `issuelinks` are scanned for unresolved inward "is blocked by" edges (Done blockers are ignored). Starting a blocked issue shows a confirmation dialog (with a "Focus X instead" suggestion for the best unblocked alternative), records a blocked-time alert, and keeps a red banner on the HUD while that issue is in focus.
* **Context-switch tracking** — starting a timer on a different issue than the last focused issue records a switch (24h window, 60s switch count in the last 60 minutes) and drives the **Focus Health** badge: Steady (0–1) · Fragmented (2–3) · Scattered (4+).
* **One-click real worklogs** — `POST /rest/api/3/issue/{key}/worklog` with `timeSpentSeconds` (whole minutes, rounded **up**, minimum 1 minute, max 24h) and a valid **ADF** comment. Nothing is logged without explicit review in the draft modal. A logged session is never logged twice (idempotent).
* **Task creation (UI + Rovo)** — the **+ New task** button opens a dialog that calls `POST /rest/api/3/issue` as the user via `createTask`. Projects load from `GET /rest/api/3/project/search`, and **issue types are loaded per project from `GET /rest/api/3/issue/createmeta/{projectKey}/issuetypes`** (subtasks filtered out), so projects with custom type schemes such as *Service Request* or *Incident* work correctly. **Create & start focus** creates the issue and immediately starts the timer on it. If a project's priority scheme rejects the chosen priority, the user may not assign issues on create, or the issue type is rejected, the backend transparently retries with a safe fallback and reports what happened. Rovo's `create-jira-task` action (`actionVerb: CREATE`) does the same conversationally: it maps wording like *feature → Story*, *defect → Bug* against the project's real issue types (falling back to a valid type with an explanation when the project has no equivalent), defaults to the user's current project, assigns the issue to them, and can be chained with `start-issue-timer`.
* **Dropdown-safe dialogs** — background polling is paused while any dialog is open, and the dialog + its native `<select>` controls are memoized (likewise the floating timer's issue picker), so an open dropdown is never closed by background refreshes or clock ticks.
* **Open in Jira from every task** — issue keys, titles, breakdown rows and the pencil action in the table call `openJiraIssue()` (`static/ui/src/utils/navigation.js`), which uses `router.open('/browse/' + key)` from `@forge/bridge` and falls back to `router.navigate` (never raw `<a href>` / `window.open`). Action buttons call `stopPropagation()` so clicking a timer control never triggers row navigation.
* **Consistent live numbers** — `stats.todayFinalizedFocusMs` + each issue's `finalizedMs` (completed sessions today) and `stats.todayActiveCount` are stored separately from the active timer. The UI adds the active timer's live portion (`liveActiveTodayMs`) on top, so the KPI, Breakdown chart, table DURATION and the live "In progress" row in Recent Focus Sessions all tick from the same base and never jump when polling re-syncs. Today's Focus reads e.g. `1 active · 0 sessions · 0m logged` while only a timer is running, matching the live row shown under Recent Focus Sessions.

---

## Architecture

```
manifest.yml                      Forge manifest (modules, 4 scopes, external.images for avatars, nodejs24.x / arm64 / 256 MB)
src/
  index.js                        Entry point: resolver handler + 5 Rovo action handlers
  resolvers.js                    @forge/resolver endpoints (reads return data / {__error}; writes return {ok,...})
  services/
    jiraService.js                Jira REST API v3 as the user (api.asUser().requestJira with `route` templates):
                                  POST /rest/api/3/search/jql, GET issue + comments, POST worklog (ADF),
                                  GET project/search, GET issue/createmeta/{project}/issuetypes, POST issue
                                  (task creation with issue-type, priority and assignee fallbacks),
                                  blocker extraction, ADF→text flattening, deterministic draft generator
    timerService.js               @forge/kvs timer engine: timestamp-based elapsed math (never drifts),
                                  pause/resume segments, Pomodoro completion clamp + overtime, switches,
                                  sessions (pending/logged/skipped), pruning (max 60 sessions), dashboard stats,
                                  Focus Health, time-zone aware "today" boundaries, per-issue today rollups
                                  (todayByIssue: finalizedMs, startedAt, completedAt, hasActive, pendingSessionId)
                                  and active-vs-finalized counters (todayActiveCount, todayCompletedSessions,
                                  todayFinalizedFocusMs) for consistent live KPIs, table and session list
    rovoActions.js                Forge action handlers for ContextPulse Coach (validated, user-scoped)
static/ui/                        Single React + Vite Custom UI app (base: './' → static/ui/dist)
  src/App.jsx                     Routes on view.getContext().moduleKey
  src/assets/fonts/               Self-hosted Atlassian Sans + Atlassian Mono woff2 (variable weights + italics)
  src/components/                 FocusWorkspace, FloatingTimer, TaskQueue, CreateTaskModal, WorklogDraftModal/Form,
                                  KpiBar (four normalized stat cards), FocusBreakdownChart, RecentSessions,
                                  FocusInsights, IssueContextPanel, …
  src/hooks/useFocusEngine.js     Live ticking, Pomodoro auto-complete, 8s KVS-only polling snapshot,
                                  mutations with race-safe sequencing, events-bus sync
  src/utils/navigation.js         router.open('/browse/KEY') with router.navigate fallback
  preview/                        LOCAL-ONLY mock @forge/bridge for design review (never deployed)
scripts/
  selftest.mjs                    Unit checks for pure logic (blockers, drafts, ADF, timers, stats, time zones)
  integration-test.mjs            Runs the REAL backend modules against in-memory @forge/kvs / Jira / resolver stubs
```

### Storage layout (`@forge/kvs`, `cp:v1:{accountId}:…`)

| Key | Value |
| --- | --- |
| `active-timer` | `{ id, issueKey, issueSummary, issueType, issueStatus, priority, mode, focusMinutes, status, startedAt, currentSegmentStart, accumulatedMs, overtime, blockedBy, … }` |
| `session:{endedAt}:{id}` + `session-ref:{id}` | finalized focus session + `worklog { status: pending\|logged\|skipped, worklogId, timeSpentSeconds, error }` + `draftComment` |
| `switches` | last 60 context switches (`{ at, fromKey, toKey }`) |
| `last-focus` | `{ issueKey, at }` — previous issue for switch detection |
| `blocked-alerts` | last 40 times a timer was started while the issue was blocked |
| `prefs` | `{ timeZone }` — so Rovo actions compute "today" in the user's time zone |

Elapsed time is **never** counted by a ticking client: the server stores `accumulatedMs` + `currentSegmentStart` timestamps and derives elapsed time on every read, so timers never drift and survive refreshes, closed tabs or switching between the Issue Context panel and the Focus Workspace.

### Manifest details

* Runtime: `nodejs24.x`, `architecture: arm64`, `memoryMB: 256`
* Scopes (minimal): `storage:app`, `read:jira-work`, `write:jira-work`, `read:jira-user`
* Search uses **`/rest/api/3/search/jql`** (never the deprecated `/rest/api/3/search`)
* Every Jira REST call uses `api.asUser().requestJira(route\`…\`)` with the `route` tagged template from `@forge/api` (required at runtime by `@forge/api` 8.x)
* KVS uses **`@forge/kvs`** with `WhereConditions.beginsWith` (never legacy `storage` / `startsWith`)
* Rovo actions: `get-focus-summary` (GET), `get-next-best-issue` (GET), `start-issue-timer` (CREATE), `get-issue-context-brief` (GET), `create-jira-task` (CREATE)
* `rovo:agent`: **ContextPulse Coach** (`contextpulse-coach`) with 5 actions; `jira:globalBackgroundScript`: `contextpulse-global-background` (Preview, optional event relay)
* Fonts: Atlassian Sans + Atlassian Mono are packaged as local UI assets (no external styles/fonts permissions, no font egress).
* Avatars: `permissions.external.images` allows `*.atl-paas.net`, `secure.gravatar.com` and `*.atlassian.net` so Jira profile pictures render through the Custom UI `img-src` CSP (only in the Active Task Queue table, with an initials `onError` fallback). This is the app's only external egress entry. Because it changes egress permissions, Forge requires a major-version approval on deploy (`forge deploy --non-interactive --approve MAJOR_VERSION_RULE`) and an install upgrade (`forge install --upgrade ...`) for the new CSP to take effect on the demo site — both were done for **v3.0.0**.
* Lint status: **0 errors**. `forge lint` reports 2 non-blocking warnings for that egress entry (one notes `*.atl-paas.net` may be unnecessary, one flags `images` as a deprecated egress entry) plus the `MAJOR_VERSION_RULE` approval, which is acknowledged at deploy time.
* Runs on Atlassian: the app was eligible through v2.x; adding external image egress in v3.0.0 removes that eligibility (the CLI reports the app is not eligible for the program). All functionality is unaffected.
* `app.rovo` metadata is not required (only `rovo:skill` / `rovo:mcp` require it).

### Sync model

1. **Same page** — the optional global background script relays `contextpulse:state-changed` → `contextpulse:sync` over the Forge events bus for immediate refresh.
2. **Across pages/tabs** — each UI polls `getActiveSnapshot` (KVS-only, no Jira calls) every 8 seconds, on tab visibility/focus/online, and refreshes the full dashboard whenever the active timer signature changes.
3. **Rovo actions** share the same `timerService` / `jiraService` code, so a timer started in chat appears in both UIs on the next poll.

---

## Commands

```bash
# Backend dependencies
npm install

# UI production build (required before lint/deploy; outputs static/ui/dist)
npm run build:ui

# Tests
npm run test:unit          # pure logic + UI helpers (23 checks)
npm run test:integration   # real backend modules vs in-memory Forge/Jira stubs (31 checks)

# Local design preview with mocked bridge (never deployed)
npm run preview:ui         # http://127.0.0.1:4173/?module=workspace
                           # http://127.0.0.1:4173/?module=issue&issueKey=CP-105

# Forge
forge lint
forge deploy --non-interactive
forge install --demo-site --environment development --product Jira --confirm-scopes --non-interactive

# Only when manifest permissions/egress changed (as in v3.0.0 for external.images):
forge deploy --non-interactive --approve MAJOR_VERSION_RULE
forge install --upgrade --demo-site --environment development --product Jira --confirm-scopes --non-interactive
```

### Registered app

* App ID: `ari:cloud:ecosystem::app/8239f1b7-3a8a-4e11-a05b-7e8750ec57b0`
* Developer Space: `contextpulse-dev`
* Demo site: `one-atlas-p3w6g.atlassian.net` (Jira, `development` environment)
* Focus Workspace: `https://one-atlas-p3w6g.atlassian.net/jira/apps/8239f1b7-3a8a-4e11-a05b-7e8750ec57b0/aa61dc4f-2e88-49d4-85d3-05cdfba4bc85`
* Latest deployment: **v3.0.0** (major version 3, `development`, Runs on Atlassian not eligible due to avatar image egress) — installation status **Up-to-date**, upgraded with `forge install --upgrade` on 2026-12-21.

---

## Verification steps on the demo site

> Hard-reload the page (**Ctrl+Shift+R**) after each deployment so the Custom UI iframe picks up the new bundle.

1. **Focus Workspace & floating timer**
   Open **Apps → ContextPulse Focus Workspace** (link above).
   - **Task table:** click any issue key (`MP-5`), its title, or the pencil icon under ACTIONS → the real Jira issue opens in a new tab through `router.open('/browse/MP-5')`. Click the status circle to start / pause / resume; the assignee avatar ring turns blue and pulses while that issue is running, turns amber with grayscale + a small "Paused" label when paused, and stays neutral otherwise (initials appear if the avatar image is blocked or unassigned).
   - **Live duration & session story:** start a timer on a row → DURATION ticks `00:00:0X`, the START column fills in (e.g. `12:40 AM`), the KPI reads `1 active · 0 sessions · 0m logged`, the Breakdown chart shows an `Active` bar ticking in sync, and Recent Focus Sessions shows a live **In progress** row with the same ticking clock and a Stop & Log button. Turning off network mid-run never makes the duration jump backwards.
   - **Floating HUD:** drag it by its header (grip dots) anywhere across the canvas (constrained to workspace bounds; position + minimized state persist in `localStorage`). Click **Minimize** (`—`) to turn it into a pill — the pill now contains **Pause/Resume**, **Stop & Log** and **Expand** buttons next to the drag area; clicking those buttons never drags the pill. Stop & Log from the pill (or the row clock button) opens the same smart worklog draft modal.
   - **New tasks:** **+ New task** creates real Jira issues (project-specific issue types loaded per project) with optional "Create & start focus".
2. **Issue Context ↔ Focus Workspace sync**
   Open any assigned issue → right-hand panel **ContextPulse Focus**. Start a timer there (e.g. Stopwatch) → within ~8 seconds (or immediately when you return to the tab) the Focus Workspace KPI bar, the task table (active row highlighted, status button showing Pause, avatar ring pulsing, live duration) and the floating HUD show the same running clock; pausing in one view is reflected in the other after the next poll. Switch to a different issue from the panel (**Switch Timer Here**) → the previous timer is saved as a pending draft session (never auto-logged) and a context switch is recorded.
3. **Create a task (UI and Rovo)**
   In the Focus Workspace click **+ New task** in the Active Task Queue header. Pick a project (loaded live from Jira) — the **Issue type** list reloads for that project from Jira's create metadata, so projects with custom schemes (e.g. *Service Request*, *Incident*) show their real types. Choose type/priority, enter a summary and optional description, keep **Assign to me** checked, then click **Create & start focus** (or **Create task**). The new issue appears in the queue within a couple of seconds, the toast shows its key (and any fallback note, e.g. if the project had no equivalent issue type or priority), and with *Create & start focus* the timer switches to it (any previous timer is saved as a pending draft). In Rovo Chat, ask ContextPulse Coach: *"Create a task to update the onboarding docs"*, *"Log a bug for the checkout button misalignment with high priority"*, or *"Create a task for the release checklist and start a Pomodoro on it"*.
4. **Blocker alert & smart worklog draft → real Jira worklog**
   On the demo site create two issues, e.g. `BLK-2` and `BLK-1`, and link `BLK-2` as **is blocked by** `BLK-1` (keep `BLK-1` unresolved). Add a comment to `BLK-2`. In the Active Task Queue table click the ▶ (**Start**) button in the STATUS column of `BLK-2` (or its clock icon under ACTIONS) → the **blocker confirmation dialog** appears listing `BLK-1` with its status (suggesting an unblocked alternative, or **Start anyway**). After starting, the HUD and Issue Context panel show a red **Blocked by BLK-1** banner. Let the timer run ≥ 1 minute, click **Stop & Log** → the **Review worklog draft** modal opens with the auto-generated comment (summary, newest comment, `Flagged blocker: BLK-1`) and whole-minute time. Edit if you like and click **Log Worklog to BLK-2** → a toast confirms the worklog id; open `BLK-2` → **Work log** tab shows the logged time and the draft comment as real ADF text. Sessions created by switching or by "Review later" stay under **Recent Focus Sessions** as *Pending worklog* with **Log worklog / Dismiss** buttons.
5. **ContextPulse Coach in Rovo Chat**
   Click **Ask ContextPulse Coach** (Focus Workspace header, Coach card chips, or the Issue Context panel) → the Rovo chat sidebar opens with the `ContextPulse Coach` agent and a pre-filled prompt. If Rovo is not enabled on the site, a friendly fallback toast/note is shown instead. Try: *"What did I spend time on today?"*, *"Am I working on any blocked issues?"*, *"Which assigned issue should I focus on next?"*, *"Start a Pomodoro timer on `<KEY>`"*, *"Give me a context brief on `<KEY>`"*, *"Create a task to …"*. The agent calls the five Forge actions and answers from real KVS + Jira data.
6. **Design details worth a look**
   * Typography uses **Atlassian Sans** (body/headings) and **Atlassian Mono** (timers, worklog ids) — self-hosted, so it renders identically inside the Forge iframe.
   * The **KPI row** is deliberately normalized: four identical white cards, each with a tinted icon tile, uppercase label, value and a single helper line. State is carried only by the icon tile colour (blue running / amber paused / green complete or focus / amber-red health / red blocked alert) and the blocked card's red helper text.

---

## Changelog

### v3.0.0 — UI & UX polish pass (current)
* **Open in Jira everywhere:** issue keys, titles, breakdown rows, session rows and the table's pencil action open the real Jira issue through `router.open('/browse/KEY')` (`utils/navigation.js`, with `router.navigate` fallback); action buttons call `stopPropagation()` so they never trigger navigation.
* **Minimized pill controls:** the collapsed floating timer pill now has accessible **Pause/Resume** and **Stop & Log** icon buttons (plus expand chevron and drag area); `pointerdown` on the buttons stops propagation, so clicking them never drags the pill and never moves its saved position. Stop & Log from the pill opens the existing worklog draft modal.
* **Active Task Queue → table:** exact columns `TASK · ASSIGNED TO · START · COMPLETE · DURATION · STATUS · ACTIONS`. Clickable key/title, `Day N` age pill from Jira `created`, type/priority/status/blocker pills; a single assignee avatar (`avatarUrls['48x48']`, `'24x24'` fallback) with timer-state ring (blue pulse running / amber + grayscale + "Paused" label / neutral idle) and initials fallback; formatted `12:40 AM` start time, Done-only complete time, live `HH:MM:SS` duration, one status button (start / pause / resume), and clock + pencil action buttons. No delete / multi-assignee / inline-edit scope added.
* **Consistent KPIs vs Recent Focus Sessions:** backend stats now expose `todayFinalizedFocusMs`, `todayActiveCount`, `todayCompletedSessions`, per-issue `todayByIssue` (`finalizedMs`, `startedAt`, `completedAt`, `hasActive`, `pendingSessionId`), and task fields `created` + `assignee.avatarUrls`. Today's Focus reads e.g. `1 active · 0 sessions · 0m logged`; Recent Focus Sessions shows a live **In progress** row (ticking `HH:MM:SS`, Stop & Log button, clickable key/title) above finalized sessions; the Breakdown chart's active bar ticks from the same math.
* **Live-duration baseline fix:** KPI, table DURATION and active chart bar now compute `finalized time + liveActiveTodayMs(active timer)` instead of mixing dashboard snapshots with poll snapshots, so the clock never steps backwards when the 8s poll re-syncs.
* **Manifest:** added `permissions.external.images` (`*.atl-paas.net`, `secure.gravatar.com`, `*.atlassian.net`) for Jira avatars; deployed v3.0.0 with `--approve MAJOR_VERSION_RULE` and ran `forge install --upgrade` on the demo site. Lint: 0 errors (2 non-blocking warnings for that egress entry). Not Runs on Atlassian eligible from this version on.
* **Tests:** 23 unit checks + 31 backend integration checks (new coverage for task table fields, today rollups, active vs finalized counts, Done completion, 12-hour time / `HH:MM:SS` / age / initials / live-active helpers).

### v2.5.0 — Task creation fixes, dropdown stability, calmer KPIs
* Issue types now load per project from `GET /rest/api/3/issue/createmeta/{projectKey}/issuetypes` (fixes `issuetype: Specify a valid issue type` on projects with custom type schemes); backend maps synonyms and falls back safely for issue type, priority and assignee.
* Background polling is paused while any dialog is open; `CreateTaskModal` and the floating timer's issue `<select>` are memoized so open dropdowns never close.
* KPI cards normalized to four identical white cards (tinted icon tile + label + value + one helper line).

### v2.4.0 — Jira REST fix, Atlassian fonts, task creation
* All `requestJira` calls now use the `route` tagged template from `@forge/api` (required at runtime; fixes "Could not reach Jira right now").
* Atlassian Sans + Atlassian Mono self-hosted in the UI bundle (no external font permissions).
* Added task creation from the UI (`getCreateTaskOptions`, `getProjectIssueTypes`, `createTask`) and the Rovo `create-jira-task` action (5th action, with "Creating tasks" prompt section and conversational create → start-timer chaining).

### v2.3.0 — Backend bundle fix
* Removed `"type": "module"` from the root `package.json`, which made Forge's webpack wrap `@forge/resolver` as a namespace object (`out_namespaceObject is not a constructor`).

### v2.0.0 — Initial release
* Focus Workspace global page, Issue Context panel, draggable floating timer, blocker detection, deterministic smart worklog drafts, real ADF worklogs, Rovo agent **ContextPulse Coach** with 4 actions (summary, next best issue, start timer, issue brief), and the optional Preview global background coordinator.
