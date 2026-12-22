# ContextPulse UI screenshots

Captured 2026-12-22 from the live development install (v2.4.0) on a demo Jira site, in a Chrome window about 1422 x 840. Read `PRODUCT_BRIEF.md` first for what each block does. Data is demo data: issues TC-5 (blocked by TC-4), and the weekly trend shows labelled sample data.

| File | What it shows |
| --- | --- |
| 01-workspace-top-idle.jpg | Focus Workspace, top of page, no timer. Header, 4 KPI cards, task queue (one blocked issue), today's breakdown (empty), start of weekly trend, side column (Focus Health, Worklog Sync, Coach). Floating timer is the collapsed pill. |
| 02, 03 (lowres) | Half-scale captures of the lower page. Prefer 09. |
| 04-blocker-confirm-dialog.jpg | Dialog when starting a blocked issue. |
| 05-workspace-timer-running-blocked.jpg | Timer running on a blocked issue: active KPI, red blocked-alert KPI, highlighted queue row, live breakdown bar, toast bottom-left, collapsed timer pill with controls. |
| 06-floating-timer-expanded.jpg | Floating timer expanded and focusing, overlapping the right column. |
| 07-new-task-dialog.jpg | Create a Jira task modal. |
| 08-worklog-draft-modal.jpg | Review worklog draft modal after stopping (time chips, editable auto-drafted comment, Log / Review later / Don't log). |
| 09-workspace-lower-trend-sessions-privacy.jpg | Lower page: why-you-switched bars, sample-data banner, recent sessions with a pending worklog, Coach card, Your data card with sharing toggle and delete. Idle floating timer expanded bottom right. |
| 10-jira-issue-with-contextpulse-panel.jpg | A Jira issue page with the ContextPulse Focus panel in the Apps section (blocker banner, start timer, worklog draft preview, Coach button). |

Not captured: switch-reason prompt, team focus card, first-run empty state with starter issues, auto-stopped session chip, Rovo chat (Rovo is not enabled on the demo site). Reproduce them by following `TODO.md` section J.
