import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { BODY, DISPLAY, MONO } from "../fonts";
import { C, SplitText, Tag, clamp, useSp } from "../motion";

const PILLARS = [
  { t: "Focus timer", d: "Starts on the issue you're in", i: "◔", at: 70 },
  { t: "Blocker detector", d: "Reads Jira issue links", i: "⛔", at: 150 },
  { t: "Smart worklog", d: "A draft you can edit", i: "✎", at: 230 },
  { t: "Rovo Coach", d: "Ask about your own data", i: "✦", at: 310 },
];

const Card: React.FC<{ p: (typeof PILLARS)[number]; k: number }> = ({ p, k }) => {
  const frame = useCurrentFrame();
  const s = useSp(p.at, { damping: 13, stiffness: 120 });
  const glow = interpolate(frame, [p.at + 6, p.at + 30, p.at + 70], [0, 1, 0.25], clamp);
  return (
    <div
      style={{
        width: 400,
        height: 360,
        padding: 36,
        borderRadius: 32,
        background: "linear-gradient(160deg, rgba(20,36,76,0.9), rgba(8,16,38,0.9))",
        border: `1.5px solid rgba(92,225,255,${0.15 + glow * 0.6})`,
        boxShadow: `0 40px 90px rgba(0,0,0,0.55), 0 0 ${80 * glow}px rgba(47,107,255,${0.5 * glow})`,
        opacity: s,
        translate: `0 ${(1 - s) * 140}px`,
        rotate: `${(1 - s) * (k % 2 ? 8 : -8)}deg`,
        scale: `${0.8 + 0.2 * s + glow * 0.03}`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ fontFamily: MONO, fontSize: 26, color: C.dim }}>0{k + 1}</div>
      <div style={{ fontSize: 110, color: C.cyan, lineHeight: 1 }}>{p.i}</div>
      <div>
        <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 48, color: "#fff", letterSpacing: -1 }}>{p.t}</div>
        <div style={{ fontFamily: BODY, fontSize: 28, color: C.dim, marginTop: 8 }}>{p.d}</div>
      </div>
    </div>
  );
};

export const Intro: React.FC = () => {
  const foot = useSp(400, { damping: 16, stiffness: 100 });
  const notes = ["Runs entirely on Atlassian", "No external servers", "No paid AI service"];
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 90, textAlign: "center" }}>
        <Tag>A Forge app for Jira Cloud</Tag>
        <div style={{ marginTop: 26 }}>
          <SplitText text="A focus timer that knows your context" by="word" start={8} stagger={4} style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 84, letterSpacing: -3, color: "#fff" }} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 36, marginTop: 120 }}>
        {PILLARS.map((p, k) => (
          <Card key={p.t} p={p} k={k} />
        ))}
      </div>
      <div style={{ position: "absolute", bottom: 80, display: "flex", gap: 28, opacity: foot, translate: `0 ${(1 - foot) * 40}px` }}>
        {notes.map((t, i) => (
          <span key={t} style={{ fontFamily: BODY, fontWeight: 500, fontSize: 44, color: C.cyan }}>
            {t}
            {i < notes.length - 1 && <span style={{ color: C.dim, marginLeft: 28 }}>·</span>}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};
