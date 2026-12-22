# TODO — ContextPulse build log

Single source of truth for progress. Update after every finished item. If work stops mid-way, the first unchecked item under "Now" is where to resume. See `AGENTS.md` for project context, environment gotchas (Node 26 for the Forge CLI) and constraints.

Constraints: **Forge only** (no external hosting, no egress, no paid AI). Keep the existing structure (`src/`, `static/ui/`, `manifest.yml`). Test every feature end to end in the browser on `nomandhoni.atlassian.net` after `forge deploy` + `forge install --upgrade`.

Legend: `[ ]` todo · `[~]` in progress · `[x]` done and browser-verified · `[c]` coded, not yet browser-verified · `[-]` skipped (reason noted)

## Now (resume here)
- [x] Backend tests extended: `npm test` = 42 checks pass (insights, reasons, interruptions, auto-stop, sample data, team, 5 Rovo actions, delete)
- [x] Phase 2 UI coded (starter issues, reason prompt, interrupted button, trend card, sample data, privacy + team opt-in, linked pages, auto-stopped chip)
- [x] J1 deployed dev v2.4.0 (eligible for Runs on Atlassian), install already current
- [~] J2 (2nd pass 2026-12-22, demo issues TC-5/TC-6 created, TC-5 blocked by TC-4): also verified live: Focus Health Fragmented, blocked badge on TC-5, auto-stop when TC-6 set to Done ("Stopped: issue resolved", draft kept), Delete my data, sample data load. Rovo is NOT enabled on nomandhoni.atlassian.net so Coach actions cannot be tested there. Earlier: first-run starter issues, start/switch, reason prompt, interrupted button, weekly trend, team opt-in view. NOT yet verified live: sample data load/clear, delete my data, auto-stop on resolve (needs a Jira transition + ~3 min event delay), linked Confluence pages, Rovo Coach new actions (plan day, unblock, nudge, handoff, trend), rovo:mcp
- [x] I2 floating HUD overlap fixed with page bottom padding. Still to do: F2 dashboard gadget, G1 issueAction, D4 automation action, E2 stretch, I1/I2 polish, K1/K2 docs

## A. Foundations
- [x] A1. Read backend + UI code, note extension points
- [ ] A2. Unit/integration tests still pass after each backend change (`npm test`)

## B. Core focus features (checklist items 3, 4, 7)
- [x] B1. First-run empty state: fallback list of recent project issues + "Create a sample task"
- [x] B2. "I was interrupted" button + switch reason prompt (interruption / blocked / priority / finished)
- [c] B3. Daily aggregates in storage (focus time, switches, sessions, reasons) — 28 days
- [x] B4. Weekly trend view (switches/hour, focus time/day) in Focus Workspace
- [x] B5. Switch-reason summary
- [c] B6. Demo data loader/clearer (clearly labelled) for the video

## C. Event-driven automation (items 3, 7)
- [c] C1. Auto-stop timer when issue resolved (`avi:jira:updated:issue`) -> pending worklog draft
- [c] C2. Log mention/assignment events while a timer runs as possible interruptions
- [c] C3. Trigger module + scopes in manifest

## D. Rovo / MCP / Automation (item 6)
- [c] D1. New Rovo actions: plan-my-day, end-of-day handoff note (comment), unblock-me
- [c] D2. Update `contextpulse-coach` agent prompt + conversation starters
- [c] D3. Expose actions via `rovo:mcp` (Preview) — verify docs/manifest keys
- [ ] D4. Expose "Start focus" via `automation:actionProvider`

## E. Context (item 5)
- [c] E1. Linked Confluence pages / remote links in issue context brief (Jira remote links API)
- [ ] E2. Teamwork Graph (`requestTeamworkGraph`) — stretch, only if feasible; otherwise roadmap

## F. Team (item 2)
- [x] F1. Opt-in sharing of aggregate focus stats (privacy preference)
- [ ] F2. `jira:dashboardGadget` team focus view (aggregate only, no issue-level data)

## G. Entry points (item 7)
- [ ] G1. `jira:issueAction` / command palette start-focus entry (if feasible)

## H. Trust and platform (item 9)
- [c] H1. Data-retention + "only you see your sessions" copy
- [x] H2. Clear "Runs on Atlassian" ineligibility (external `images` egress)

## I. UI polish (skills: unslop, app-polish-checklist, emil-design-eng, modern-web-guidance)
- [ ] I1. Breakdown chart bars (thinner, neutral track)
- [ ] I2. Floating HUD overlap with Coach card
- [ ] I3. Polish new views (trend, reasons, team gadget) to the same system
- [ ] I4. Run app-polish-checklist over new flows (empty, loading, success, errors)

## J. Verification (browser, `nomandhoni.atlassian.net`)
- [ ] J1. Deploy dev build + `forge install --upgrade`
- [ ] J2. End-to-end run of every item above, with screenshots noted here
- [ ] J3. Fix defects found; re-run `npm test` and `forge lint`

## K. Submission
- [ ] K1. `VIDEO_SCRIPT.md` (under 5 min, claims limited to AGENTS.md section 7 sources)
- [ ] K2. `SUBMISSION.md` (Devpost text: category, bonuses, how it meets the Forge requirement)
- [ ] K3. Production deploy + install link via "Start sharing your app" (**needs user approval**)
- [ ] K4. Resolve which app ID is submitted (**needs user + teammate decision**)

## Log
- 2026-12-22: Deployed 2.4.0 to development, class-name collision `ft-*` (floating timer) fixed by renaming new trend styles to `wt-*`. Live checks listed under J2.
- Backend coded (insightsService, eventHandlers, jiraService links/comments, timerService interruptions/auto-stop, 5 new Rovo actions, resolvers). `[c]` = coded, not yet tested/deployed. Manifest: trigger, 5 actions, rovo:mcp, app.rovo added; external images removed. `forge lint`: no issues; `npm test`: 31 pass.
- Started build session. Nothing implemented yet.

## L. UX pass (2026-12-22, later)
- [x] KPI cards redesigned (dominant "Now" card + three quiet cards), verified live
- [x] One-sided accent borders removed from cards/rows/toasts
- [x] Floating timer no longer covers the page bottom (`.ws-page` padding)
- [x] Empty states use unDraw illustrations (blank canvas, no data, time management, timeline) recoloured to #0052cc, bundled locally; credits in `docs/CREDITS.md`. Deployed as v2.9.0. Colours verified in a local gallery; in-app empty states not yet seen live because the demo site still has data (the Delete my data click did not register in my last attempt).

## M. Tabbed shell + onboarding (2026-12-22)
- [x] Top bar + horizontal tabs: Today, Sessions (pending badge), Trends, Team, Settings
- [x] Today: Now card + Daily goal ring (equal height), three equal stat cards; no dead space
- [x] Daily goal (30m to 3h) and onboarding-seen flag stored per user in Forge KVS (`getUiState`/`setUiState`, key `cp:v1:{account}:ui`, removed by Delete my data)
- [x] 4-step onboarding tour (first run, replay from "How it works" and Settings); deployed as v2.10.0 and verified live (shows once, not again after reload)
- [ ] Not built: Progress tab (streak, points, achievements). Needs a stored streak model; see PRODUCT_BRIEF.md

## N. Tour, illustrations, Progress (2026-12-22)
- [x] driver.js (bundled, `static/ui/src/utils/tour.js`) guided tour over the real UI, started from the welcome dialog ("Show me around")
- [x] Welcome dialog now 3 steps with unDraw illustrations (time management, timeline, goals)
- [x] Empty states with illustration + action: task queue, breakdown, trend, sessions, team (team-spirit art), progress (goals art)
- [x] Intuitive icons: shuffle, shield-ban, log-check, timer, trophy, calendar, eye, dive, lock, compass (KPI cards, progress, achievements)
- [x] Progress tab: 14-day consistency, streak (skips weekend rest days), points, levels (Spark to Focus Legend), 6 achievements. Backend `progressService.js` + `getProgress` resolver; lifetime ledger/unlocks in `cp:v1:{account}:progress`. Sample data counts for display only. Deployed v2.12.0, verified live.
- [ ] Not verified live: driver.js tour on the Jira site (verified in local preview), no unit test for `computeProgress` beyond an ad-hoc run
- [x] Coach tab (AI badge) with 9 ready prompts in 3 groups + Coach strip at the bottom of Today; kept the card in Trends. Deployed v2.14.0
- [x] Trends Coach chips (4 trend questions). Deployed v2.15.0. App installed on the provisioned demo site one-atlas-i2w0o.atlassian.net (expires 2027-03-20); first-run tour and empty states verified there. The top bar shows Ask Rovo, so Rovo is likely enabled: test the Coach there.
