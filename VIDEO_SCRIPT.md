# ContextPulse demo video: script and recording workflow

Target length: 4:30 (limit is 5:00). One continuous screen recording of real Jira, plus a voice-over. State the category up front: **Apps for Software Teams**, bonus **Best Agents (Rovo)**.

## 1. Before you record (10 minutes)

Record on `nomandhoni.atlassian.net`. It already has the issues the demo needs:
- **TC-5** "Fix session timeout on login", assigned to you, **blocked by TC-4**. This is the blocker moment.
- **TC-2 / TC-1 / TC-3** to switch to (any assigned, unblocked issue works).

Reset to a clean first-run state:
1. Open the Focus Workspace, go to **Settings > Your data > Delete my data > Delete everything**. This also clears the "tour seen" flag, so the welcome dialog and the guided tour appear again.
2. Make sure TC-5 is **not** Done, and TC-4 is **In Progress** (it must stay unresolved to block TC-5).
3. Optional for the Trends shot: after the reset, you will have no history. Either click **Preview with sample data** on Trends (it is labelled "Sample data" on screen, say so in the voice-over), or skip the Trends shot.
4. Coach shot: Rovo is not enabled on this site. Use `one-atlas-i2w0o.atlassian.net`, where "Ask Rovo" appears in the top bar, for the Coach scene only. The app is installed there.

Recording setup: Chrome, window about 1440x900, zoom 100%, close other tabs, turn on Do Not Disturb, hide bookmarks bar. QuickTime: Cmd+Shift+5, "Record selected portion". Record the voice-over separately or live; it is easier to talk over a finished recording.

## 2. The script

Claims below are limited to what the sources support (see the source check under the hook). Do not say "MIT research shows", and do not claim the app reduces switching. The honest claim is that it makes switching visible and adds friction before you switch.

### 0:00 to 0:40 Hook (calm title card, then on-screen captions for each number)

> "We live in the age of brain rot: endless feeds, pings, and constant switching. Gloria Mark at UC Irvine has tracked how long people stay on one screen before switching. It was about two and a half minutes in 2004, and about 47 seconds in recent years. In her interruption research, it took people on average over 23 minutes to get back to the task they were interrupted from. And a Stanford study found heavy media multitaskers were worse at filtering distractions and at switching tasks. That one is correlational, so it does not prove cause."
>
> "Sophie Leroy called the cost attention residue: part of your mind stays on the unfinished task. Software engineering is problem-solving, and inside Jira we still jump between tickets, start work that is blocked, and write vague worklogs. So I built **ContextPulse** to make that switching visible, where the work already lives."

Captions (one per line, 3 seconds each): "2.5 min (2004) to 47 s: Gloria Mark, UC Irvine", "23 min 15 s to return to an interrupted task: Gloria Mark", "Heavy multitaskers filter and switch worse: Stanford, PNAS 2009 (correlational)", "Attention residue: Sophie Leroy, 2009".

Use "brain rot" once, then switch to the professional terms.

**Source check (searched 2026-12-22):**
- 47 s and 2.5 min: Gloria Mark, from her 2023 book *Attention Span* and her [Steelcase interview](https://www.steelcase.com/research/articles/our-47-second-attention-span-with-gloria-mark-s5-ep3-transcript/). Say "about" and attribute it to her.
- 23 min 15 s: Mark, a 2006 Gallup Business Journal interview about a shadowing study of 36 workers. It is often wrongly credited to her 2008 CHI paper, so do not cite that paper for it. Say "on average, in her interruption research".
- Leroy 2009: "Why is it so hard to do my work?", *Organizational Behavior and Human Decision Processes* 109, 168-181, written at the University of Minnesota. Do not attach the 23-minute number to Leroy.
- Do **not** say that concentration improves creativity or problem-solving as a proven fact. The evidence is mixed. "Software engineering is problem-solving" is fine as an opinion.

### 0:40 to 1:05 What it is (open the Focus Workspace, welcome dialog shows)

> "ContextPulse is a Forge app. A focus timer, a blocker detector and a smart worklog, with a Rovo agent. It runs entirely on Atlassian: no external servers, no paid AI service."

Click through the 3 welcome steps quickly (Next, Next), then **Show me around**. Let the guided tour run for the first 3 stops (tabs, timer, daily goal), then press Esc.

### 1:05 to 1:50 Start work, and the blocker warning

> "Here are my assigned issues. Let me start TC-5."

Press play on **TC-5**. The blocker dialog appears.

> "Before the clock even starts, ContextPulse checks Jira's issue links. TC-5 is blocked by TC-4, which is still in progress. It suggests an issue that is ready instead. I can start anyway, but I make that choice knowingly."

Pick **Start anyway** once to show the banner ("Blocked by TC-4") on the Now card, then pause. (Blocked-starts counter goes up.)

### 1:50 to 2:35 Context switch and the reason

> "Now I get pulled onto another ticket."

Start **TC-2**. The one-tap reason prompt appears. Tap **Blocked**.

> "Switching is the thing nobody tracks. ContextPulse counts it, and asks why, in one tap. Focus Health reads Fragmented after two switches in an hour. To be honest about the limits: it only sees timers started here, not Slack or meetings."

Click **I was interrupted** on the Now card. Show the Switches card changing.

### 2:35 to 3:10 Stop and log

> "When I stop, ContextPulse drafts the worklog from the issue's status, summary and open blockers. No AI here, it is deterministic. I edit it and log it to Jira. Nothing is written until I confirm."

Click **Stop and log**, show the draft, press **Log to Jira**, then open **Sessions** briefly to show the logged state.

### 3:10 to 3:45 Progress and the habit loop

> "To make it a habit: a daily goal, a streak that skips weekends, points and levels from Spark to Focus Legend, and achievements like Deep Diver and Clean Slate. Points reward using the timer, not the quality of the work."

Show **Progress** (use sample data if needed), then **Trends** (weekly focus, why-you-switched breakdown).

### 3:45 to 4:15 The Rovo agent (switch to `one-atlas-i2w0o` for this scene)

> "The ContextPulse Coach is a Rovo agent with Forge actions. It can see my timer, blockers and issues, and it can act: plan my day, make an unblock plan, create a task, post a handoff note."

Open the **Coach** tab, click **"Plan my day around my assigned issues"**, show the Rovo panel answering. Then click **"Create a task to update the onboarding docs"** and show the confirmation.

### 4:15 to 4:30 Close

> "ContextPulse: make task switching visible, and add friction before you switch. Built on Forge for Apps for Software Teams, with a Rovo agent. Thanks for watching."

End on the logo.

## 3. Recording workflow

1. Do the prep in section 1 once, then do a **dry run** with the screen recorder off.
2. Record section 2 as 4 to 5 separate clips (hook/welcome, blocker, switch, log, Progress/Trends, Coach). Short clips are easier to redo than one long take.
3. Trim and join in QuickTime (Edit > Trim) or iMovie. Add the voice-over in iMovie.
4. Upload to YouTube as **Public**, title "ContextPulse: Jira focus timer, blocker radar and Rovo coach (Codegeist 2026)", and paste the link into the Devpost form.
5. Check the final length is under 5:00 and the audio is audible.

## 4. Things to double check before filming

- The Rovo Coach scene is untested by me. Run both prompts once on `one-atlas-i2w0o` before you record.
- Production deploy and the "Start sharing your app" install link are still open (see TODO.md K3, K4).
- Use only claims from the voice-over above. If you add research numbers, verify them first.
