export default async ({ page, shot, click, buttons, sleep }) => {
  const dump = async (l) => console.log(l, JSON.stringify((await buttons()).slice(-16)));
  const T = (s, t) => [s, t];
  // Scene 3: blocker
  await shot("s3-0-idle", { start: T(".tq-statusbtn", "CP-102"), row: T(".tq-titlebtn", "Slack") });
  await click(".tq-statusbtn", "CP-102"); await sleep(800);
  await shot("s3-1-dialog", { anyway: T("button", "Start anyway"), instead: T("button", "instead") });
  await click("button", "Start anyway"); await sleep(1200);
  await shot("s3-2-running", { start101: T(".tq-statusbtn", "CP-101"), timer: ["[data-tour=now]", ""] });
  // Scene 4: switch
  await click(".tq-statusbtn", "CP-101"); await sleep(900);
  await shot("s4-0-switch", { blocked: T("button", "Blocked") });
  await click("button", "Blocked"); await sleep(900);
  await shot("s4-1-tagged", { stats: ["[data-tour=stats]", ""] });
  await click(".tq-statusbtn", "CP-104"); await sleep(900);
  await click("button", "Interrupted"); await sleep(900);
  await shot("s4-2-fragmented", { stats: ["[data-tour=stats]", ""], now: ["[data-tour=now]", ""] });
  // Scene 5: stop and log
  await shot("s5-0-before-stop", { stop: T("button", "Stop and log") });
  await click("button", "Stop and log"); await sleep(1200);
  await dump("stop");
  await shot("s5-1-draft", { m25: T("button", "25m"), logbtn: T("button", "Log Worklog"), textarea: T("textarea", "") });
  await click("button", "25m"); await sleep(500);
  await shot("s5-2-edited", { logbtn: T("button", "Log Worklog") });
  await click("button", "Log Worklog"); await sleep(1500);
  await shot("s5-3-logged", {});
  // Scene 6: tabs
  await click("button", "Review later"); await sleep(500);
  await click(".ws-tab", "Progress"); await sleep(1200);
  await shot("s6-0-progress", { tab: T(".ws-tab", "Progress"), streak: ["body", ""] });
  await click(".ws-tab", "Trends"); await sleep(1200);
  await shot("s6-1-trends", { tab: T(".ws-tab", "Trends") });
  // Scene 7: coach
  await click(".ws-tab", "Coach"); await sleep(1200);
  await dump("coach");
  await shot("s7-0-coach", { tab: T(".ws-tab", "Coach"), plan: T("button", "Plan my day"), hero: [".cp-card", "ContextPulse Coach"]});
  await click("button", "Which assigned issue should I focus"); await sleep(2500);
  await shot("s7-1-answer", {});
  await dump("after prompt");
};
