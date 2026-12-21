# ContextPulse: product brief for a UI redesign

Purpose of this file: give a designer (or an AI design tool) everything needed to redesign the layout without reading code. It covers the idea, the user, every feature, every screen and state, the data each screen has, and the platform constraints. Facts here match the app as deployed (v2.4.0, development environment). Claims about impact are deliberately modest.

---

## 1. One-paragraph idea

ContextPulse is an app inside Jira Cloud that helps software engineers stay on one task at a time. It is a focus timer that knows Jira: it warns you before you start work on an issue that is blocked, it counts how often you switch between issues and asks why, it drafts the worklog from the issue itself, and it has an AI coach (a Rovo agent) you can ask "what should I do today?". Everything runs on Atlassian's Forge platform. There are no external servers, no paid AI and no API keys.

## 2. The problem

- Engineers lose focus by switching between tickets, and most time trackers only record time. They do not show the switching.
- People start work on tickets that are blocked by someone else, and only find out later.
- Logging time to Jira is tedious, so it gets skipped or written as "worked on it".
- Managers ask for focus data, but surveillance-style tracking destroys trust.

What the app does about it (and what it does not claim):

- Makes task switching visible and adds a moment of friction before switching.
- Surfaces blockers at the moment you press start.
- Turns a finished timer into a ready-to-review worklog draft. Nothing is ever logged without the user confirming.
- Gives a private weekly trend. Team sharing is opt-in and anonymous.
- It does not measure concentration, creativity or output quality. There is no evidence yet that it reduces switching. It only sees what happens through its own timer and Jira events. Slack, email, tabs and meetings are invisible, and the UI says so.

## 3. Who it is for

Primary user: an individual software engineer who works from Jira issues all day (developer, QA, designer on a software team). Secondary: a tech lead who wants an anonymous, aggregate view of team focus and what blocks people.

Tone the product should have: calm, exact, quiet. It is a work tool used for hours, so chrome stays neutral and the content carries the colour. The current direction is slate surfaces, one blue accent, and a status dot for live state. No gimmicks, no gamification, no hype copy.

## 4. Where the app appears in Jira (the surfaces)

| Surface | What it is | Size and context |
| --- | --- | --- |
| **Focus Workspace** | Full page under Jira's Apps menu. The main app. | Wide page, about 1400px max content width, inside Jira chrome. |
| **Issue panel** ("ContextPulse Focus") | Side panel on every Jira issue view. Timer, blockers and worklog draft for that issue. | Narrow column (roughly 300 to 400px). |
| **Floating timer** | Small draggable timer window pinned to the corner of the Focus Workspace. | About 260px wide, can be minimised to a pill. |
| **ContextPulse Coach** | A Rovo AI agent inside Atlassian's Rovo chat. Not our UI, we only control its prompts and actions. | Chat. |
| Background script | Invisible. Keeps the workspace, issue panel and floating timer in sync across tabs. | None. |

Planned but not built: a Jira dashboard gadget (team focus), an issue "start focus" action.

## 5. Features in plain language

### Timer and context
1. **Start / pause / resume / stop** a timer on any Jira issue. Modes: stopwatch, or Pomodoro (25 min focus, then it pauses itself and says take a break).
2. **Blocker radar.** If the issue is "blocked by" an unresolved issue, the user gets a confirm dialog before the timer starts: names the blockers and their status, and suggests the best unblocked issue instead. Starting anyway is allowed and is recorded as a "blocked-time alert".
3. **Context switches.** Starting a timer on a different issue while one is running counts as a switch. The previous timer is saved as a draft session. Focus Health is computed from switches in the last 60 minutes: 0 to 1 = Steady, 2 to 3 = Fragmented, 4 or more = Scattered. (Thresholds are arbitrary and unvalidated. Do not present them as science.)
4. **"Why did you switch?"** After a switch, a non-blocking prompt offers one tap: Interrupted, Blocked, Priority changed, Finished the task. Ignoring it is fine. It auto-dismisses after 15 seconds.
5. **"I was interrupted"** button (visible while a timer runs) logs an interruption without switching issues. The timer keeps running.
6. **Jira events (background).** When someone mentions you or assigns you an issue while your timer runs on a different issue, it is logged as a possible interruption and a toast appears (events can arrive up to about 3 minutes late). When the issue you are timing is moved to Done, the timer stops itself and keeps the time as a pending worklog draft ("Stopped: issue resolved").

### Worklogs
7. **Smart worklog draft.** When a timer stops, a draft comment is generated by rules (not AI) from the issue's status, summary, latest comment and blockers. The user reviews and edits, then chooses Log worklog (sent to Jira), Skip, or Dismiss. Nothing is logged automatically.
8. **Recent focus sessions** list with each session's worklog state: Pending, Logged (with duration), Not logged. Also shows an "Auto-stopped: issue resolved" chip and a per-session switches/hr chip when relevant.

### Insight
9. **Today's breakdown.** Bars of where today's time went, by issue, coloured by workflow status category.
10. **Weekly focus trend.** Focus time per day for the last 7 days, focus time this week, switches per focus hour, interruptions logged, a one-line comparison with last week ("1.9 fewer switches per focus hour than last week", only shown when both weeks have enough data), and a "Why you switched this week" breakdown. Always states that it only sees timers started in ContextPulse.
11. **Sample data.** When the trend is empty the user can preview with generated past days. It is labelled "Sample data", banner explains it, and one click removes it. Never mixed into real numbers once removed.

### Team (opt-in, aggregate only)
12. **Share anonymous totals** toggle. When on, the user's daily totals count toward a team view: total focus time, median switches per hour, daily bars, top switch reasons, and keys of issues that blocked people most. No names, no session details. A warning shows when fewer than 3 people share ("could be traced to one person"). You only see the team view if you share.

### Privacy and control
13. **Your data** card: states what is stored (in the app's Forge storage under your account, visible only to you, daily totals kept 35 days, nothing leaves Atlassian), the sharing toggle, and **Delete my data** with an inline two-step confirmation.

### First run
14. **Empty state.** If nothing is assigned to the user, the queue shows "Nothing is assigned to you" with a New task button, and below it recent open issues from their Jira projects, each with a Start focus button, so a timer can run within a minute.
15. **New task dialog.** Create a Jira issue (project, type, summary, description, priority, assign to me) and optionally start focus on it immediately.

### Issue context
16. In the issue panel: status, type, priority, assignee, blocker banner, latest comment, linked Confluence pages and other links (open in a new tab), the timer, and the worklog draft.

### AI coach (Rovo agent, ten actions)
Ask in plain language: today's summary, next best issue, start a timer, issue brief, create a task, plan my day (ordered focus blocks from assigned unblocked issues), unblock plan (who blocks me, drafted nudge), nudge blocker (posts a real @mention comment, only on explicit request), post handoff note (posts a real comment, only on explicit request), weekly focus trend. Needs Rovo enabled on the Jira site. The Workspace shows a note when it is not.

## 6. The Focus Workspace page today (inventory of blocks)

Top to bottom, left main column and right side column (two-column grid, main about 2/3 and side about 1/3):

1. **Header**: logo mark, title "Focus Workspace", one-line subtitle. Actions on the right: Focus Health pill, Refresh, "I was interrupted" (only when a timer runs), Ask ContextPulse Coach.
2. **Warnings strip** (conditional): messages from Jira such as limited permissions.
3. **KPI row, 4 cards**: Active Timer (issue key, elapsed, mode), Today's Focus (total, sessions, logged), Context Switches in 60 min (with health pill), Blocked-Time Alerts today.
4. **Main column**
   - Active Task Queue: table of assigned, not-Done issues. Columns: task (key, title, type, priority, status, blocked badge, age), assignee, start, complete, duration, status control (play/pause), actions (log worklog, edit). Filters: All assigned / Unblocked only. Buttons: New task, reload. Empty state with starter issues (see 14).
   - Today's Focus Breakdown (bars).
   - Weekly focus trend card.
   - Recent Focus Sessions (collapsed to 6, expandable).
5. **Side column**
   - Focus Health card (switch count, blocked alerts, sessions, recent switches).
   - Worklog Sync card (logged / pending / not logged split bar, note that drafts are rule-generated).
   - ContextPulse Coach card (launcher + 4 suggested prompts, availability note).
   - Team focus card (only if sharing is on).
   - Your data card (privacy, sharing toggle, delete).
6. **Floating timer** (draggable): idle state = pick issue + mode + Start; running = issue, big clock, Pause, Stop & Log; minimisable.
7. **Overlays**: worklog draft modal, blocker confirm dialog, new task modal, switch-reason prompt (bottom centre), toasts (bottom left).

Honest critique of the current layout, to help the redesign: the page is long and every card has equal visual weight; the side column holds five cards of mixed importance; the trend and breakdown are two separate charts of similar size; the privacy card sits at the bottom of the side column where it is easy to miss; the floating timer competes with the page content. Ideas worth exploring: one dominant "now" area (current timer plus next best issue), a clear secondary "this week" area, and a quiet settings/privacy area.

## 7. The issue panel today

Narrow column, top to bottom: title and Focus Health pill, issue key, summary, status, type/priority/assignee, blocker banner (or "No unresolved blockers"), latest comment, linked pages list, timer controls (Start with stopwatch or Pomodoro, then clock with Pause and Stop & Log), and the worklog draft form after stopping. It must stay usable at about 300px wide.

## 8. Data available to the UI (what a design can show)

- **Timer:** issue key, summary, status, mode, elapsed (live), target (Pomodoro), paused or running, blocked flag and blocker list.
- **Task:** key, summary, type, priority, status and category, assignee (name only, no avatar images), created date, due date, labels, blockers (key, status).
- **Session:** issue, start and end time, duration, mode, worklog status (pending/logged/skipped), logged seconds, auto-stopped flag, switches per hour at the time, draft comment text.
- **Day aggregates (35 days):** focus time, sessions, switches, interruptions, interruptions by source (manual, mention, assigned), switch reasons.
- **Trend:** 14 days of points, this week vs last week summaries, reason totals, count of switches with no reason, flags for sample data and real data.
- **Team summary:** member count, totals, median switches per hour, daily series, reason totals, top blocking issue keys.
- **Interruptions in the last hour** and the latest one.

Not available: avatars or photos (removed so the app qualifies for Atlassian's Runs on Atlassian programme; initials only), anything outside Jira, any LLM-generated text in the app UI.

## 9. States every screen needs

Loading (skeletons matching final layout), empty (first run, no history, nothing assigned, everything blocked), error (with retry and a specific message), success (toast), partial (Jira unreachable but stored data shows), Rovo not available, sample data on, team group too small, timer running / paused / Pomodoro complete / overtime. Destructive actions use inline confirmation, never browser dialogs.

## 10. Platform constraints for the redesign

- Runs as **Forge Custom UI**: a React 18 + Vite app inside an iframe on the Jira page. One bundle serves all surfaces and routes by module key. Plain CSS in one stylesheet with `--cp-*` design tokens in `:root`. No UI library needed; Atlassian's own design tokens are not injected automatically.
- The iframe cannot open links directly. Navigation uses Forge's router (open issue in a new tab, open Confluence pages).
- **No Picture-in-Picture** for the timer (the iframe does not allow it). The floating timer lives inside the page only.
- Fonts: Atlassian Sans and Atlassian Mono are bundled. Fixed viewport widths to design for: workspace 1024 to 1600, issue panel 300 to 400.
- No external network calls, images or fonts from other hosts. Everything is bundled.
- Polling every 8 seconds keeps tabs in sync, so layout should tolerate live-updating numbers without jumping (use tabular figures and reserved space).
- Motion: only live state animates (running dot, the clock). Other transitions are short colour or opacity changes. Respect `prefers-reduced-motion`. Press feedback is a small scale-down.
- Accessibility: keyboard focus rings, text contrast 4.5:1, status never conveyed by colour alone.

## 11. Design principles to keep

- One primary action per screen (usually Start focus). Everything else secondary.
- Chrome is neutral. Colour is reserved for state: blue = current focus, amber = needs attention, red = blocked, green = logged.
- Sentence case, short labels, no exclamation marks, no emoji, no uppercase tracked labels.
- Numbers are always honest about their basis ("vs last week", "since you started a timer").
- Never imply surveillance. Anything shared is opt-in, aggregate and says exactly what is shared.
- Never claim the app improves focus. It makes switching visible.

## 12. Signature and differentiator (for visual identity)

Compared with a plain time tracker, the things only this product does: the blocker warning at start, the switch counter with a one-tap reason, auto-stop when the Jira issue is resolved, rule-based worklog drafts, and an assistant that can plan the day and nudge a blocker. The visual identity should lean on the live "pulse" (status dot and clock) as its one recurring detail.

## 13. Demo and test data available

The demo site `nomandhoni.atlassian.net` has a project "Teamwork Collection how-to" with issues TC-1 to TC-6 and KAN-1. TC-5 is blocked by TC-4. "Preview with sample data" fills the trend for design review without needing real history.

## 14. Open questions for the redesign

1. Should the Focus Workspace lead with "now" (timer plus next issue) or with the task queue?
2. Should the weekly trend and today's breakdown merge into one chart with a day/week toggle?
3. Where should privacy and team sharing live: a settings drawer, or its own tab?
4. Should the floating timer stay floating, or dock into the header as a persistent bar?
5. Does the Coach deserve a card at all, or only a header button?
