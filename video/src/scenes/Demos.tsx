import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Demo } from "../demo";
import { BODY, DISPLAY, MONO } from "../fonts";
import { Callout, Caption, Shake, Sfx, Sticker, sec } from "../fx";
import { C, LowerThird, clamp, useSp } from "../motion";

const ctr = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/* Element positions in page px, read from the real DOM when the screenshots were captured (scripts/capture.mjs). */
const P = {
  start5: { x: 1166, y: 881, w: 32, h: 32 },
  start2: { x: 1166, y: 787, w: 32, h: 32 },
  anyway: { x: 824, y: 740, w: 134, h: 34 },
  instead: { x: 642, y: 740, w: 175, h: 34 },
  blocked: { x: 773, y: 1194, w: 73, h: 31 },
  stop: { x: 710, y: 310, w: 173, h: 40 },
  m25: { x: 608, y: 596, w: 46, h: 28 },
  log: { x: 813, y: 854, w: 185, h: 34 },
  stats: { x: 124, y: 387, w: 1192, h: 140 },
  tabProgress: { x: 394, y: 61, w: 88, h: 44 },
  tabTrends: { x: 315, y: 61, w: 74, h: 44 },
  tabCoach: { x: 554, y: 61, w: 102, h: 44 },
  plan: { x: 929, y: 464, w: 387, h: 72 },
};

const Shell: React.FC<{ n: number; kicker: string; title: string; children: React.ReactNode }> = ({ n, kicker, title, children }) => (
  <AbsoluteFill>
    {children}
    <LowerThird kicker={kicker} title={title} />
    <Caption scene={n} />
  </AbsoluteFill>
);

/* ------------------------------ Scene 3: blocker ------------------------------ */
export const BlockerScene: React.FC = () => {
  const a = ctr(P.start5), b = ctr(P.anyway), i = ctr(P.instead);
  return (
    <Shake at={sec(5.1)} amp={10}>
      <Shell n={3} kicker="Blocker detector" title="Warns before you start blocked work">
        <Demo
          shots={[{ f: 0, name: "s3-0-idle" }, { f: sec(5.1), name: "s3-1-dialog" }, { f: sec(22.3), name: "s3-2-running" }]}
          cam={[
            { f: 0, cx: 720, cy: 405, z: 1.0 },
            { f: sec(2.0), cx: 720, cy: 900, z: 1.25, d: 34 },
            { f: sec(5.5), cx: 720, cy: 665, z: 1.9, d: 18 },
            { f: sec(11.5), cx: 720, cy: 665, z: 2.1, d: 40 },
            { f: sec(23.4), cx: 720, cy: 420, z: 1.1, d: 22 },
          ]}
          cursor={[
            { f: sec(2.4), x: 700, y: 700 },
            { f: sec(4.7), x: a.x, y: a.y, d: 40 },
            { f: sec(5.0), x: a.x, y: a.y, click: true, d: 4 },
            { f: sec(18.2), x: i.x, y: i.y, d: 40 },
            { f: sec(21.4), x: b.x, y: b.y, d: 40 },
            { f: sec(22.0), x: b.x, y: b.y, click: true, d: 4 },
          ]}
          rings={[
            { f: sec(3.9), until: sec(5.2), ...P.start5 },
            { f: sec(18.0), until: sec(19.6), ...P.instead, tone: C.green },
            { f: sec(21.2), until: sec(22.3), ...P.anyway, tone: C.alert },
          ]}
        />
        <Callout at={sec(7.0)} until={sec(11.6)} x={150} y={110} text="Reading Jira issue links" sub="before the clock starts" />
        <Callout at={sec(12.0)} until={sec(17.0)} x={150} y={110} tone="bad" text="TC-5 is blocked by TC-4" sub="TC-4 · still In Progress" />
        <Callout at={sec(17.4)} until={sec(19.8)} x={150} y={110} tone="good" text="Suggests a ready issue instead" />
        <Callout at={sec(20.0)} until={sec(23.0)} x={150} y={110} text="Start anyway: your call, on purpose" />
        <Sticker at={sec(12.3)} until={sec(15.5)} x={1450} y={130} emoji="🚧" size={170} rot={10} />
        <Sticker at={sec(20.4)} until={sec(23.4)} x={1399} y={130} gif="sunglasses.gif" size={130} rot={7} label="my call" />
        <Sfx at={sec(12.0)} name="error" vol={0.4} />
        <Sfx at={sec(5.1)} name="whoosh" vol={0.35} />
      </Shell>
    </Shake>
  );
};

/* ------------------------------ Scene 4: switching ------------------------------ */
export const SwitchScene: React.FC = () => {
  const s2 = ctr(P.start2), bl = ctr(P.blocked);
  return (
    <Shake at={sec(15.4)} amp={12}>
      <Shell n={4} kicker="Switch tracking" title="Switching becomes visible">
        <Demo
          shots={[{ f: 0, name: "s3-2-running" }, { f: sec(2.7), name: "s4-0-switch" }, { f: sec(9.5), name: "s4-1-tagged" }, { f: sec(15.4), name: "s4-2-fragmented" }]}
          cam={[
            { f: 0, cx: 720, cy: 500, z: 1.15 },
            { f: sec(1.6), cx: 800, cy: 760, z: 1.45, d: 30 },
            { f: sec(3.6), cx: 720, cy: 1040, z: 1.55, d: 24 },
            { f: sec(11.3), cx: 720, cy: 456, z: 1.55, d: 28 },
            { f: sec(19.0), cx: 720, cy: 420, z: 1.05, d: 30 },
          ]}
          cursor={[
            { f: sec(0.8), x: 900, y: 500 },
            { f: sec(2.3), x: s2.x, y: s2.y, d: 34 },
            { f: sec(2.6), x: s2.x, y: s2.y, click: true, d: 4 },
            { f: sec(8.9), x: bl.x, y: bl.y, d: 44 },
            { f: sec(9.3), x: bl.x, y: bl.y, click: true, d: 4 },
          ]}
          rings={[
            { f: sec(1.8), until: sec(2.8), ...P.start2 },
            { f: sec(8.6), until: sec(9.6), ...P.blocked, tone: C.alert },
            { f: sec(11.6), until: sec(14.0), ...P.stats },
            { f: sec(16.0), until: sec(19.0), ...P.stats, tone: C.alert },
          ]}
        />
        <Callout at={sec(7.5)} until={sec(10.0)} x={190} y={110} text="Why did you switch?" sub="optional · one tap" />
        <Callout at={sec(13.9)} until={sec(19.0)} x={190} y={110} tone="bad" text="2 switches in an hour = Fragmented" />
        <Callout at={sec(19.3)} until={sec(25.0)} x={190} y={110} text="Only sees timers started here" sub="not Slack · not meetings" />
        <Sticker at={sec(11.1)} until={sec(13.6)} x={1470} y={120} emoji="👀" size={170} rot={8} />
        <Sticker at={sec(23.6)} until={sec(25.0)} x={1500} y={120} gif="bruh.gif" size={130} rot={6} label="not Slack" />
        <Sticker at={sec(15.6)} until={sec(18.4)} x={1450} y={120} gif="facepalm.gif" size={120} rot={-8} />
        <Sfx at={sec(15.4)} name="boom" vol={0.45} />
      </Shell>
    </Shake>
  );
};

/* ------------------------------ Scene 5: worklog ------------------------------ */
export const LogScene: React.FC = () => {
  const st = ctr(P.stop), m = ctr(P.m25), lg = ctr(P.log);
  const frame = useCurrentFrame();
  const stamp = useSp(sec(7.1), { damping: 8, stiffness: 180 });
  const so = interpolate(frame, [sec(10.2), sec(10.6)], [1, 0], clamp);
  return (
    <Shell n={5} kicker="Smart worklog" title="A draft you can edit, then log">
      <Demo
        shots={[{ f: 0, name: "s5-0-before-stop" }, { f: sec(2.0), name: "s5-1-draft" }, { f: sec(11.6), name: "s5-2-edited" }, { f: sec(16.3), name: "s5-3-logged" }]}
        cam={[
          { f: 0, cx: 720, cy: 330, z: 1.5 },
          { f: sec(2.4), cx: 720, cy: 690, z: 1.8, d: 22 },
          { f: sec(15.0), cx: 720, cy: 760, z: 2.0, d: 30 },
          { f: sec(16.6), cx: 500, cy: 1100, z: 1.3, d: 22 },
        ]}
        cursor={[
          { f: sec(0.5), x: 1000, y: 460 },
          { f: sec(1.5), x: st.x, y: st.y, d: 28 },
          { f: sec(1.8), x: st.x, y: st.y, click: true, d: 4 },
          { f: sec(11.3), x: m.x, y: m.y, d: 40 },
          { f: sec(11.6), x: m.x, y: m.y, click: true, d: 4 },
          { f: sec(15.9), x: lg.x, y: lg.y, d: 40 },
          { f: sec(16.2), x: lg.x, y: lg.y, click: true, d: 4 },
        ]}
        rings={[{ f: sec(0.9), until: sec(2.0), ...P.stop }, { f: sec(11.0), until: sec(11.9), ...P.m25 }, { f: sec(15.5), until: sec(16.4), ...P.log, tone: C.green }]}
      />
      <Callout at={sec(3.2)} until={sec(7.0)} x={170} y={110} text="Issue status" />
      <Callout at={sec(4.1)} until={sec(7.0)} x={170} y={210} text="Summary + newest comment" />
      <Callout at={sec(5.0)} until={sec(7.0)} x={170} y={310} text="Open blockers" />
      {frame >= sec(7.0) && frame <= sec(10.7) && (
        <div style={{ position: "absolute", right: 140, top: 150, opacity: so, scale: `${stamp}`, rotate: "-6deg", padding: "16px 34px", border: `6px solid ${C.green}`, borderRadius: 18, color: C.green, fontFamily: MONO, fontWeight: 700, fontSize: 64, letterSpacing: 2, background: "rgba(5,11,26,.82)" }}>
          NO AI · DETERMINISTIC
        </div>
      )}
      <Callout at={sec(14.9)} until={sec(17.0)} x={170} y={110} tone="good" text="Nothing is written until you confirm" />
      <Sticker at={sec(7.2)} until={sec(10.4)} x={1500} y={640} emoji="🤖" size={150} rot={12} label="not here" />
      <Sfx at={sec(7.1)} name="boom" vol={0.4} />
      <Sfx at={sec(16.3)} name="ding" vol={0.5} />
    </Shell>
  );
};

/* ------------------------------ Scene 6: progress ------------------------------ */
export const ProgressScene: React.FC = () => {
  const tp = ctr(P.tabProgress), tt = ctr(P.tabTrends);
  return (
    <Shell n={6} kicker="Progress and trends" title="A habit loop that stays honest">
      <Demo
        shots={[{ f: 0, name: "s5-3-logged" }, { f: sec(1.2), name: "s6-0-progress" }, { f: sec(17.6), name: "s6-1-trends" }]}
        cam={[
          { f: 0, cx: 720, cy: 405, z: 1.0 },
          { f: sec(2.0), cx: 720, cy: 230, z: 1.6, d: 30 },
          { f: sec(5.2), cx: 720, cy: 470, z: 1.6, d: 30 },
          { f: sec(9.4), cx: 720, cy: 640, z: 1.7, d: 30 },
          { f: sec(13.0), cx: 720, cy: 560, z: 1.2, d: 30 },
          { f: sec(18.2), cx: 560, cy: 520, z: 1.45, d: 28 },
        ]}
        cursor={[
          { f: sec(0.2), x: 1100, y: 420 },
          { f: sec(0.9), x: tp.x, y: tp.y, d: 20 },
          { f: sec(1.1), x: tp.x, y: tp.y, click: true, d: 4 },
          { f: sec(17.0), x: tt.x, y: tt.y, d: 50 },
          { f: sec(17.4), x: tt.x, y: tt.y, click: true, d: 4 },
        ]}
        rings={[{ f: sec(0.5), until: sec(1.3), ...P.tabProgress }, { f: sec(16.8), until: sec(17.6), ...P.tabTrends }]}
      />
      <Callout at={sec(2.4)} until={sec(5.0)} x={190} y={110} text="Daily goal" sub="weekends do not break the streak" />
      <Callout at={sec(5.4)} until={sec(9.3)} x={190} y={110} text="Points and levels" sub="Spark → Focus Legend" />
      <Callout at={sec(9.7)} until={sec(12.9)} x={190} y={110} text="Achievements" sub="Deep Diver · Clean Slate" />
      <Callout at={sec(13.2)} until={sec(17.2)} x={190} y={110} tone="good" text="Rewards using the timer and keeping your goal" sub="not the quality of your work" />
      <Callout at={sec(18.4)} until={sec(21.6)} x={190} y={110} text="Your week, and why you switched" />
      <Sticker at={sec(6.2)} until={sec(8.6)} x={1500} y={130} emoji="🔥" size={170} rot={8} />
      <Sticker at={sec(1.9)} until={sec(5.4)} x={1550} y={130} gif="stonks.gif" size={110} rot={-7} label="points" />
      <Sticker at={sec(10.2)} until={sec(12.6)} x={1500} y={130} emoji="🏆" size={170} rot={-8} />
      <Sfx at={sec(10.0)} name="wow" vol={0.35} />
    </Shell>
  );
};

/* ------------------------------ Scene 7: coach ------------------------------ */
const Bubble: React.FC<{ at: number; user?: boolean; children: React.ReactNode; tools?: string[] }> = ({ at, user, children, tools }) => {
  const p = useSp(at, { damping: 14, stiffness: 140 });
  if (p < 0.01) return null;
  return (
    <div style={{ alignSelf: user ? "flex-end" : "flex-start", maxWidth: user ? 560 : 640, opacity: p, translate: `0 ${(1 - p) * 30}px`, scale: `${0.94 + 0.06 * p}` }}>
      {tools && (
        <div style={{ display: "flex", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
          {tools.map((t) => (
            <span key={t} style={{ fontFamily: MONO, fontSize: 19, color: "#0052cc", background: "#e9f2ff", padding: "4px 12px", borderRadius: 999 }}>
              ✓ {t}
            </span>
          ))}
        </div>
      )}
      <div style={{ padding: "18px 24px", borderRadius: 22, background: user ? C.blue : "#f1f4f9", color: user ? "#fff" : "#0b1630", fontFamily: BODY, fontSize: 30, lineHeight: 1.35, fontWeight: 500 }}>{children}</div>
    </div>
  );
};

const Typing: React.FC<{ at: number; until: number }> = ({ at, until }) => {
  const frame = useCurrentFrame();
  if (frame < at || frame > until) return null;
  return (
    <div style={{ alignSelf: "flex-start", padding: "16px 22px", borderRadius: 22, background: "#f1f4f9", display: "flex", gap: 8 }}>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{ width: 12, height: 12, borderRadius: "50%", background: "#8590a5", translate: `0 ${Math.sin((frame - at) / 4 + i) * 5}px` }} />
      ))}
    </div>
  );
};

export const CoachScene: React.FC = () => {
  const frame = useCurrentFrame();
  const tc = ctr(P.tabCoach), pl = ctr(P.plan);
  const panel = useSp(sec(8.4), { damping: 17, stiffness: 100 });
  const done = useSp(sec(21.4), { damping: 9, stiffness: 160 });
  return (
    <Shell n={7} kicker="ContextPulse Coach" title="A Rovo agent with Forge actions">
      <Demo
        shots={[{ f: 0, name: "s6-1-trends" }, { f: sec(0.9), name: "s7-0-coach" }]}
        cam={[
          { f: 0, cx: 720, cy: 405, z: 1.0 },
          { f: sec(1.8), cx: 720, cy: 290, z: 1.45, d: 30 },
          { f: sec(8.4), cx: 900, cy: 470, z: 1.3, d: 30 },
        ]}
        cursor={[
          { f: sec(0.2), x: 900, y: 420 },
          { f: sec(0.7), x: tc.x, y: tc.y, d: 16 },
          { f: sec(0.9), x: tc.x, y: tc.y, click: true, d: 3 },
          { f: sec(7.9), x: pl.x, y: pl.y, d: 60 },
          { f: sec(8.3), x: pl.x, y: pl.y, click: true, d: 4 },
        ]}
        rings={[{ f: sec(0.4), until: sec(1.1), ...P.tabCoach }, { f: sec(7.6), until: sec(8.5), ...P.plan }]}
        dim={[{ f: sec(8.4), until: sec(24), a: 0.55 }]}
      />
      {frame >= sec(8.3) && (
        <div style={{ position: "absolute", right: 130, top: 80, width: 760, height: 880, borderRadius: 30, background: "#fff", boxShadow: "0 60px 160px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.2)", opacity: panel, translate: `${(1 - panel) * 220}px 0`, scale: `${0.94 + 0.06 * panel}`, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ padding: "22px 28px", borderBottom: "1px solid #e5eaf3", display: "flex", alignItems: "center", gap: 14, fontFamily: DISPLAY, fontWeight: 700, fontSize: 32, color: "#0b1630" }}>
            <span style={{ width: 40, height: 40, borderRadius: 12, background: C.blue, color: "#fff", display: "grid", placeItems: "center", fontSize: 24 }}>✦</span>
            ContextPulse Coach
            <span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 18, color: "#5b6b8c", fontWeight: 500 }}>Rovo agent</span>
          </div>
          <div style={{ flex: 1, padding: 28, display: "flex", flexDirection: "column", gap: 18, justifyContent: "flex-end" }}>
            <Bubble at={sec(8.6)} user>Plan my day around my assigned issues</Bubble>
            <Typing at={sec(9.0)} until={sec(9.9)} />
            <Bubble at={sec(9.9)} tools={["focus snapshot", "assigned issues", "blockers"]}>
              Start with TC-1: it is the highest priority and unblocked. Skip TC-5 until TC-4 is done.
            </Bubble>
            <Bubble at={sec(14.6)}>I can also create a task, make an unblock plan, or post a handoff note.</Bubble>
            <Bubble at={sec(18.4)} user>Create a task to update the onboarding docs</Bubble>
            <Typing at={sec(19.0)} until={sec(21.3)} />
            <div style={{ alignSelf: "flex-start", opacity: done, scale: `${0.8 + 0.2 * done}`, padding: "18px 24px", borderRadius: 22, background: "#e8f7ee", border: `2px solid ${C.green}`, fontFamily: BODY, fontSize: 30, fontWeight: 600, color: "#0b3d22", display: frame >= sec(21.4) ? "block" : "none" }}>
              ✔ Done · “Update onboarding docs” is in Jira
            </div>
          </div>
        </div>
      )}
      <Callout at={sec(1.6)} until={sec(7.0)} x={190} y={110} text="Rovo agent · 10 Forge actions" />
      <Callout at={sec(10.0)} until={sec(14.2)} x={190} y={110} text="Sees timer, blockers, assigned issues" />
      <Callout at={sec(14.6)} until={sec(18.0)} x={190} y={110} text="Create task · Unblock plan · Handoff note" />
      <Sticker at={sec(21.5)} until={sec(23.6)} x={170} y={260} gif="nailedit.gif" size={120} rot={-8} label="it's in Jira" />
      <Sfx at={sec(21.4)} name="ding" vol={0.5} />
      <Sfx at={sec(8.4)} name="whoosh" vol={0.35} />
    </Shell>
  );
};
