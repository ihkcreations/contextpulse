import React from "react";
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing, random } from "remotion";
import { Highlight, StrikeThrough } from "@remotion/rough-notation";
import { BODY, DISPLAY, MONO } from "../fonts";
import { Sfx, Sticker } from "../fx";
import { C, Counter, Echo, Glitch, Logo, Ripple, SplitText, Tag, clamp, useSp } from "../motion";

/* Segment starts (frames at 30 fps) estimated from the narration's word counts. Tweak after listening. */
const T = { brain: 0, mark: 236, resume: 539, studies: 678, leroy: 939, eng: 1037, brand: 1259 };

/** Fades/blurs the whole segment out over its last 10 frames. */
const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const out = interpolate(frame, [durationInFrames - 10, durationInFrames], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 16}px)`, scale: `${1 + out * 0.06}`, alignItems: "center", justifyContent: "center" }}>{children}</AbsoluteFill>
  );
};

/* ------------------------------ A. Brain rot ------------------------------ */
const PINGS = ["Slack · 12 unread", "Standup in 5 min", "PR review requested", "@you in #incident", "New email (3)", "Build failed", "Sprint sync", "Reminder: worklog", "Deploy window", "1:1 moved"];

const Ping: React.FC<{ i: number }> = ({ i }) => {
  const frame = useCurrentFrame();
  const start = 12 + i * 8;
  const dur = 60 + random(`d${i}`) * 25;
  const p = interpolate(frame, [start, start + dur], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.9, 0.6) });
  const dir = i % 2 ? 1 : -1;
  const y = 120 + random(`y${i}`) * 800;
  const x = dir > 0 ? -500 + p * 2900 : 2400 - p * 2900;
  const vis = frame >= start && frame <= start + dur;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        opacity: vis ? 0.85 : 0,
        rotate: `${dir * (4 + random(`r${i}`) * 8)}deg`,
        filter: `blur(${(1 - Math.abs(0.5 - p) * 2) * 4}px)`,
        padding: "18px 30px",
        borderRadius: 18,
        background: "rgba(255,255,255,0.1)",
        border: "1px solid rgba(255,255,255,0.22)",
        backdropFilter: "blur(10px)",
        fontFamily: BODY,
        fontWeight: 500,
        fontSize: 36,
        color: "#fff",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ color: C.alert, marginRight: 14 }}>●</span>
      {PINGS[i % PINGS.length]}
    </div>
  );
};

const Brain: React.FC = () => (
  <Stage>
    {PINGS.map((_, i) => (
      <Ping key={i} i={i} />
    ))}
    <div style={{ textAlign: "center" }}>
      <Glitch start={36} dur={9}>
        <SplitText text="Brain rot." start={4} stagger={2.2} style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 260, letterSpacing: -9, color: "#fff", lineHeight: 1 }} />
      </Glitch>
      <div style={{ marginTop: 30 }}>
        <SplitText text="Endless feeds. Constant pings. Switching all day." by="word" start={34} stagger={4} style={{ fontFamily: BODY, fontWeight: 500, fontSize: 62, color: C.dim }} />
      </div>
    </div>
  </Stage>
);

/* ------------------------------ B. Gloria Mark ------------------------------ */
const Mark: React.FC = () => {
  const frame = useCurrentFrame();
  const swap = interpolate(frame, [196, 216], [0, 1], clamp);
  const lt = useSp(8, { damping: 18, stiffness: 100 });
  const gauge = interpolate(frame, [222, 262], [1, 47 / 150], { ...clamp, easing: Easing.bezier(0.7, 0, 0.2, 1) });
  const R = 250;
  const circ = 2 * Math.PI * R;
  const hot = interpolate(frame, [222, 262], [0, 1], clamp);
  return (
    <Stage>
      <div style={{ position: "absolute", top: 110, left: 120 }}>
        <Tag>Time on one screen before switching</Tag>
      </div>
      <div style={{ position: "relative", width: 640, height: 640, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="640" height="640" style={{ position: "absolute", opacity: swap }}>
          <circle cx="320" cy="320" r={R} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="26" />
          <circle cx="320" cy="320" r={R} fill="none" stroke={hot > 0.5 ? C.alert : C.cyan} strokeWidth="26" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - gauge)} transform="rotate(-90 320 320)" />
        </svg>
        <div style={{ position: "absolute", textAlign: "center", opacity: 1 - swap, scale: `${1 - swap * 0.2}`, filter: `blur(${swap * 12}px)` }}>
          <SplitText text="2.5 min" start={6} stagger={3} style={{ whiteSpace: "nowrap", fontFamily: DISPLAY, fontWeight: 700, fontSize: 210, letterSpacing: -6, color: "#fff" }} />
          <div style={{ fontFamily: MONO, fontSize: 38, color: C.dim, letterSpacing: 4, marginTop: 6 }}>2004</div>
        </div>
        <div style={{ position: "absolute", textAlign: "center", opacity: swap, scale: `${0.8 + swap * 0.2}` }}>
          <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 240, letterSpacing: -8, color: hot > 0.5 ? C.alert : "#fff", lineHeight: 1 }}>
            <Counter from={150} to={47} start={222} dur={40} format={(v) => String(Math.round(v))} />
          </div>
          <div style={{ fontFamily: MONO, fontSize: 40, color: C.dim, letterSpacing: 4 }}>SECONDS · RECENT YEARS</div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 120, bottom: 100, opacity: lt, translate: `${(1 - lt) * -100}px 0`, display: "flex", gap: 22 }}>
        <div style={{ width: 6, background: C.cyan, borderRadius: 3 }} />
        <div>
          <div style={{ fontFamily: MONO, fontSize: 24, color: C.cyan, letterSpacing: 3 }}>UC IRVINE</div>
          <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 56, color: "#fff" }}>Gloria Mark</div>
          <div style={{ fontFamily: BODY, fontWeight: 500, fontSize: 38, color: C.dim }}>Attention Span, 2023</div>
        </div>
      </div>
    </Stage>
  );
};

/* ------------------------------ C. 23 minutes ------------------------------ */
const Resume: React.FC = () => {
  const frame = useCurrentFrame();
  const dial = useSp(0, { damping: 16, stiffness: 90 });
  const secs = interpolate(frame, [14, 120], [0, 1395], { ...clamp, easing: Easing.bezier(0.6, 0, 0.2, 1) });
  const mm = Math.floor(secs / 60);
  const ss = Math.floor(secs % 60);
  const R = 300;
  return (
    <Stage>
      <div style={{ position: "absolute", top: 110, left: 120 }}>
        <Tag color={C.alert}>To return to an interrupted task</Tag>
      </div>
      <div style={{ position: "absolute", left: 250, scale: `${0.7 + dial * 0.3}`, opacity: dial }}>
        <svg width="700" height="700">
          {Array.from({ length: 60 }).map((_, i) => (
            <line key={i} x1="350" y1="30" x2="350" y2={i % 5 === 0 ? 70 : 50} stroke={i % 5 === 0 ? "#fff" : "rgba(255,255,255,0.35)"} strokeWidth={i % 5 === 0 ? 5 : 3} transform={`rotate(${i * 6} 350 350)`} />
          ))}
          <circle cx="350" cy="350" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
          <g transform={`rotate(${secs * 6} 350 350)`}>
            <line x1="350" y1="350" x2="350" y2="85" stroke={C.alert} strokeWidth="8" strokeLinecap="round" />
          </g>
          <circle cx="350" cy="350" r="16" fill={C.alert} />
        </svg>
      </div>
      <div style={{ position: "absolute", left: 1010, textAlign: "left" }}>
        <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 260, letterSpacing: -8, color: "#fff", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
          {String(mm).padStart(2, "0")}
          <span style={{ color: C.alert }}>:</span>
          {String(ss).padStart(2, "0")}
        </div>
        <div style={{ fontFamily: BODY, fontWeight: 500, fontSize: 46, color: C.dim, marginTop: 14, whiteSpace: "nowrap" }}>on average, to get back on track</div>
        <div style={{ fontFamily: MONO, fontSize: 26, color: C.cyan, letterSpacing: 3, marginTop: 28 }}>GLORIA MARK · INTERRUPTION RESEARCH</div>
      </div>
    </Stage>
  );
};

/* ------------------------------ D. Stanford + Leroy ------------------------------ */
const Stanford: React.FC = () => {
  const frame = useCurrentFrame();
  const card = useSp(2, { damping: 16, stiffness: 80 });
  const hl1 = interpolate(frame, [58, 78], [0, 1], clamp);
  const hl2 = interpolate(frame, [82, 104], [0, 1], clamp);
  const note = useSp(160, { damping: 12, stiffness: 120 });
  return (
    <Stage>
      <div
        style={{
          position: "absolute",
          left: 100,
          width: 860,
          borderRadius: 22,
          overflow: "hidden",
          boxShadow: "0 50px 120px rgba(0,0,0,0.7)",
          opacity: card,
          transform: `perspective(2200px) rotateY(${14 - card * 9}deg) rotateX(3deg)`,
          translate: `${(1 - card) * -200}px 0`,
          border: "1px solid rgba(255,255,255,0.15)",
        }}
      >
        <Img src={staticFile("img/stanford.jpg")} style={{ width: "100%", display: "block", scale: `${1 + frame * 0.0004}` }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, transparent 60%, rgba(5,11,26,0.7))" }} />
      </div>
      <div style={{ position: "absolute", left: 1040, width: 780 }}>
        <Tag>Stanford · PNAS 2009</Tag>
        <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 76, lineHeight: 1.12, color: "#fff", marginTop: 30, letterSpacing: -2 }}>
          <SplitText text="Heavy media multitaskers " by="word" start={10} stagger={3} />
          <Highlight color="rgba(255,92,57,0.55)" progress={hl1}>
            filter distractions
          </Highlight>
          <SplitText text=" and " by="word" start={44} />
          <Highlight color="rgba(255,92,57,0.55)" progress={hl2}>
            switch tasks
          </Highlight>
          <SplitText text=" worse." by="word" start={70} />
        </div>
        <div style={{ marginTop: 34, opacity: note, translate: `0 ${(1 - note) * 20}px`, fontFamily: BODY, fontWeight: 500, fontSize: 46, color: C.alert }}>
          Correlational: it does not prove cause.
        </div>
      </div>
    </Stage>
  );
};

const Leroy: React.FC = () => {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [20, 70], [1, 0.3], clamp);
  const b = useSp(36, { damping: 15, stiffness: 100 });
  const title = useSp(0, { damping: 14, stiffness: 120 });
  return (
    <Stage>
      <div style={{ position: "absolute", top: 120, textAlign: "center", opacity: title, scale: `${0.9 + 0.1 * title}` }}>
        <Echo offset={14}>
          <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 190, color: "#fff", letterSpacing: -4, lineHeight: 1 }}>attention residue</div>
        </Echo>
      </div>
      <div style={{ position: "absolute", top: 520, display: "flex", gap: 0, alignItems: "center", justifyContent: "center", width: "100%" }}>
        <div style={{ position: "absolute", translate: `${interpolate(frame, [20, 70], [0, -250], { ...clamp, easing: Easing.out(Easing.cubic) })}px 0`, opacity: a }}>
          <TaskCard label="Task A" sub="unfinished" tone={C.alert} />
        </div>
        <div style={{ position: "absolute", translate: `${(1 - b) * 600 + 120}px 0`, opacity: b }}>
          <TaskCard label="Task B" sub="part of your mind is still on A" tone={C.cyan} />
        </div>
      </div>
      <div style={{ position: "absolute", bottom: 110, textAlign: "center", fontFamily: MONO, fontSize: 28, letterSpacing: 2, color: C.dim }}>
        SOPHIE LEROY · 2009 · ORGANIZATIONAL BEHAVIOR AND HUMAN DECISION PROCESSES
      </div>
    </Stage>
  );
};

const TaskCard: React.FC<{ label: string; sub: string; tone: string }> = ({ label, sub, tone }) => (
  <div style={{ width: 560, padding: "34px 40px", borderRadius: 24, background: "rgba(10,21,48,0.85)", border: `2px solid ${tone}`, boxShadow: `0 0 60px ${tone}44`, translate: "-50% 0" }}>
    <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 56, color: "#fff" }}>{label}</div>
    <div style={{ fontFamily: BODY, fontSize: 30, color: tone, marginTop: 6 }}>{sub}</div>
  </div>
);

/* ------------------------------ E. Problem ------------------------------ */
const Eng: React.FC = () => {
  const frame = useCurrentFrame();
  const items = ["Blocked work", "Ticket bouncing", "Vague worklogs"];
  return (
    <Stage>
      <div style={{ textAlign: "center", fontFamily: DISPLAY, fontWeight: 700, fontSize: 128, lineHeight: 1.04, letterSpacing: -4, color: "#fff" }}>
        <SplitText text="Software engineering" by="word" start={2} stagger={5} />
        <br />
        <SplitText text="is " by="word" start={16} stagger={5} />
        <SplitText text="problem solving." by="word" start={22} stagger={6} style={{ fontFamily: DISPLAY, fontWeight: 700, color: C.cyan, fontSize: 150 }} />
      </div>
      <div style={{ display: "flex", gap: 36, marginTop: 90 }}>
        {items.map((t, i) => {
          const p = useSp(70 + i * 22, { damping: 11, stiffness: 150 });
          const strike = interpolate(frame, [110 + i * 22, 126 + i * 22], [0, 1], clamp);
          return (
            <div key={t} style={{ opacity: p, translate: `0 ${(1 - p) * -120}px`, rotate: `${(1 - p) * (i - 1) * 12}deg` }}>
              <div style={{ padding: "22px 40px", borderRadius: 20, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", fontFamily: BODY, fontWeight: 600, fontSize: 48, color: "#fff" }}>
                <StrikeThrough color={C.alert} progress={strike} strokeWidth={6}>
                  {t}
                </StrikeThrough>
              </div>
            </div>
          );
        })}
      </div>
    </Stage>
  );
};

/* ------------------------------ F. Brand ------------------------------ */
const Brand: React.FC = () => {
  const draw = interpolate(useCurrentFrame(), [4, 40], [0, 1], { ...clamp, easing: Easing.bezier(0.7, 0, 0.2, 1) });
  const pop = useSp(30, { damping: 9, stiffness: 160 });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <Ripple start={34} size={760} />
      <div style={{ scale: `${0.85 + pop * 0.15}` }}>
        <Logo size={260} draw={draw} />
      </div>
      <div style={{ marginTop: 40 }}>
        <SplitText text="ContextPulse" start={30} stagger={2.4} style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 170, letterSpacing: -6, color: "#fff" }} />
      </div>
      <div style={{ marginTop: 6 }}>
        <SplitText text="Make task switching visible." by="word" start={64} stagger={5} style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 70, color: C.cyan }} />
      </div>
    </AbsoluteFill>
  );
};

export const Hook: React.FC = () => (
  <AbsoluteFill style={{ color: "#fff" }}>
    <Sticker at={20} until={110} x={1480} y={90} emoji="🧠" size={230} rot={10} />
    <Sticker at={52} until={96} x={250} y={620} emoji="💀" size={200} rot={-12} />
    <Sticker at={104} until={212} x={1330} y={30} gif="thisisfine.gif" size={150} rot={-5} />
    <Sfx at={4} name="boom" vol={0.55} />
    <Sfx at={T.mark + 214} name="bruh" vol={0.4} />
    <Sticker at={T.mark + 250} until={T.mark + 300} x={1390} y={600} gif="shocked.gif" size={130} rot={6} />
    <Sfx at={T.resume} name="whoosh" vol={0.35} />
    <Sticker at={T.resume + 40} until={T.resume + 135} x={1560} y={0} gif="skeleton.gif" size={100} rot={7} />
    <Sticker at={T.studies + 150} until={T.studies + 250} x={1500} y={760} emoji="🤓" size={170} rot={10} label="correlational" />
    <Sfx at={T.studies} name="page" vol={0.4} />
    <Sfx at={T.leroy} name="whoosh" vol={0.35} />
    <Sticker at={T.eng + 70} until={T.eng + 215} x={1600} y={10} gif="clown.gif" size={100} rot={-6} />
    <Sfx at={T.eng + 70} name="fail" vol={0.35} />
    <Sfx at={T.brand + 30} name="ding" vol={0.5} />
    <Sticker at={T.brand + 18} until={T.brand + 120} x={1354} y={100} gif="sunglasses.gif" size={140} rot={6} />
    <Sequence from={T.brain} durationInFrames={T.mark - T.brain} premountFor={15}><Brain /></Sequence>
    <Sequence from={T.mark} durationInFrames={T.resume - T.mark} premountFor={15}><Mark /></Sequence>
    <Sequence from={T.resume} durationInFrames={T.studies - T.resume} premountFor={15}><Resume /></Sequence>
    <Sequence from={T.studies} durationInFrames={T.leroy - T.studies} premountFor={15}><Stanford /></Sequence>
    <Sequence from={T.leroy} durationInFrames={T.eng - T.leroy} premountFor={15}><Leroy /></Sequence>
    <Sequence from={T.eng} durationInFrames={T.brand - T.eng} premountFor={15}><Eng /></Sequence>
    <Sequence from={T.brand} premountFor={15}><Brand /></Sequence>
  </AbsoluteFill>
);
