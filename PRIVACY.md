# ContextPulse Privacy Policy

Last updated: 2026-12-22

ContextPulse is a Jira Cloud app built on Atlassian Forge. This policy describes what the app stores, who can see it, and how to remove it.

## What the app stores

- **Timer sessions and context switches.** When you start, pause, stop, or switch timers on Jira issues, the app stores the issue key, timestamps, durations, and whether a worklog was drafted or synced.
- **Daily totals.** Daily focus totals are kept for 35 days.
- **Worklog drafts.** Draft worklog text you create is stored until you sync or delete it.
- **Sharing choice.** Whether you have opted in to team sharing.

Data is stored in the app's Forge storage (`@forge/kvs`) under your Atlassian account ID. The storage key includes your account ID.

## What the app reads from Jira

With your permission, the app reads the issues you work on, their status, comments, and "is blocked by" links (`read:jira-work`). It reads basic user information to identify you (`read:jira-user`). It writes worklogs to Jira only when you choose to sync them (`write:jira-work`).

## Who can see your data

- Only you can see your sessions, switches, and totals.
- If you turn on **Share anonymous totals with my team**, your daily focus time, switch counts, the reasons you tag, and the keys of issues that blocked you are added to the team view. Your name and session details are not included. Turning sharing off removes you from the team view.

## Where data goes

ContextPulse runs entirely on Atlassian Forge. It does not send your data to external servers, does not use analytics or advertising trackers, and does not sell data. It does not call paid AI APIs or LLMs.

## Deleting your data

Use **Delete everything** in the app's "Your data" card to remove your timer, sessions, trend, and sharing choice. You can also uninstall the app from your Jira site, which removes the app's stored data for that site.

## Contact

Questions about this policy: open an issue at https://github.com/ihkcreations/contextpulse/issues
