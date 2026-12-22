import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  interpolate,
  interpolateColors,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BODY, DISPLAY, MONO } from "./fonts";

export const C = {
  ink: "#050b1a",
  navy: "#0a1530",
  blue: "#0052cc",
  electric: "#2f6bff",
  cyan: "#5ce1ff",
  alert: "#ff5c39",
  paper: "#f4f5f7",
  white: "#ffffff",
  dim: "rgba(255,255,255,0.66)",
  green: "#36d399",
};
export const ease = Easing.bezier(0.16, 1, 0.3, 1);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Spring 0..1 that starts at `delay` frames. */
export const useSp = (delay = 0, config: { damping?: number; stiffness?: number; mass?: number } = { damping: 14, stiffness: 120 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config });
};

/* ------------------------------ Backdrop ------------------------------ */

/** Whole-video mood: alert red-orange while the problem is described, cool blue for the product. */
const MOOD_FRAMES = [0, 1000, 1250, 1500, 7000];
const MOOD_A = ["#ff5c39", "#ff3d6e", "#2f6bff", "#2f6bff", "#2f6bff"];
const MOOD_B = ["#2f6bff", "#7a3cff", "#5ce1ff", "#5ce1ff", "#5ce1ff"];

export const Backdrop: React.FC = () => {
  const frame = useCurrentFrame();
  const a = interpolateColors(frame, MOOD_FRAMES, MOOD_A);
  const b = interpolateColors(frame, MOOD_FRAMES, MOOD_B);
  const t = frame / 30;
  const blob = (x: number, y: number, s: number, color: string, ph: number): React.CSSProperties => ({
    position: "absolute",
    left: `${x + Math.sin(t * 0.5 + ph) * 8}%`,
    top: `${y + Math.cos(t * 0.4 + ph) * 8}%`,
    width: s,
    height: s,
    marginLeft: -s / 2,
    marginTop: -s / 2,
    borderRadius: "50%",
    background: `radial-gradient(circle, ${color} 0%, transparent 65%)`,
    opacity: 0.42,
    filter: "blur(40px)",
  });
  const gridShift = (frame * 0.6) % 80;
  return (
    <AbsoluteFill style={{ background: C.ink, overflow: "hidden" }}>
      <div style={blob(18, 25, 1100, a, 0)} />
      <div style={blob(82, 78, 1000, b, 2)} />
      <div style={blob(60, 12, 700, a, 4)} />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          backgroundPosition: `${gridShift}px ${gridShift}px`,
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 78%)",
        }}
      />
      <Particles />
      <Grain />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.65) 100%)" }} />
    </AbsoluteFill>
  );
};

const Particles: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill>
      {Array.from({ length: 46 }).map((_, i) => {
        const x = random(`px${i}`) * width;
        const speed = 0.25 + random(`ps${i}`) * 0.9;
        const y = (random(`py${i}`) * height - frame * speed + height * 4) % height;
        const size = 2 + random(`pz${i}`) * 4;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x + Math.sin(frame / 40 + i) * 14,
              top: y,
              width: size,
              height: size,
              borderRadius: "50%",
              background: "#fff",
              opacity: 0.12 + random(`po${i}`) * 0.28,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  const seed = Math.floor(frame / 2);
  return (
    <AbsoluteFill style={{ mixBlendMode: "overlay", opacity: 0.16 }}>
      <svg width="100%" height="100%">
        <filter id="g">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#g)" />
      </svg>
    </AbsoluteFill>
  );
};

/* ------------------------------ Text ------------------------------ */

/** Kinetic text: each char or word springs up with blur, rotation and stagger. */
export const SplitText: React.FC<{
  text: string;
  start?: number;
  stagger?: number;
  by?: "char" | "word";
  style?: React.CSSProperties;
  exitAt?: number;
  color?: string;
}> = ({ text, start = 0, stagger = 1.6, by = "char", style, exitAt, color }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const units = by === "char" ? Array.from(text) : text.split(" ");
  return (
    <div style={{ display: "inline-block", whiteSpace: "pre-wrap", ...style }}>
      {units.map((u, i) => {
        const d = start + i * stagger;
        const p = spring({ frame: frame - d, fps, config: { damping: 13, stiffness: 140, mass: 0.8 } });
        const out = exitAt === undefined ? 0 : interpolate(frame, [exitAt + i * 0.8, exitAt + 12 + i * 0.8], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              whiteSpace: "pre",
              color,
              opacity: Math.min(1, p * 1.4) * (1 - out),
              translate: `0 ${(1 - p) * 70 - out * 40}px`,
              rotate: `${(1 - p) * (i % 2 ? 7 : -7)}deg`,
              scale: `${0.7 + 0.3 * p}`,
              filter: `blur(${Math.max(0, (1 - p) * 14) + out * 10}px)`,
            }}
          >
            {u}
            {by === "word" && i < units.length - 1 ? " " : ""}
          </span>
        );
      })}
    </div>
  );
};

/** Rolling counter. */
export const Counter: React.FC<{ from: number; to: number; start: number; dur: number; format: (v: number) => string; style?: React.CSSProperties }> = ({
  from,
  to,
  start,
  dur,
  format,
  style,
}) => {
  const frame = useCurrentFrame();
  const v = interpolate(frame, [start, start + dur], [from, to], { ...clamp, easing: Easing.bezier(0.7, 0, 0.2, 1) });
  return <span style={{ fontVariantNumeric: "tabular-nums", ...style }}>{format(v)}</span>;
};

/** RGB-split glitch around children between start and start+dur. */
export const Glitch: React.FC<{ start: number; dur: number; children: React.ReactNode }> = ({ start, dur, children }) => {
  const frame = useCurrentFrame();
  const on = frame >= start && frame < start + dur;
  const j = (k: string) => (random(`${k}${frame}`) - 0.5) * 36;
  const layer = (color: string, dx: number, k: string): React.CSSProperties => ({
    position: "absolute",
    inset: 0,
    color,
    mixBlendMode: "screen",
    translate: on ? `${dx + j(k)}px ${j(k + "y") / 3}px` : "0 0",
    clipPath: on ? `inset(${random(`c${k}${frame}`) * 60}% 0 ${random(`d${k}${frame}`) * 40}% 0)` : undefined,
    opacity: on ? 0.9 : 0,
  });
  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <div>{children}</div>
      <div style={layer("#ff2a55", -10, "r")}>{children}</div>
      <div style={layer("#25f4ee", 10, "c")}>{children}</div>
    </div>
  );
};

/** Echo trail: ghost copies that lag behind the main layer ("attention residue"). */
export const Echo: React.FC<{ children: React.ReactNode; offset: number }> = ({ children, offset }) => (
  <div style={{ position: "relative", display: "inline-block" }}>
    {[4, 3, 2, 1].map((n) => (
      <div key={n} style={{ position: "absolute", inset: 0, translate: `${-offset * n}px ${offset * n * 0.35}px`, opacity: 0.16 * (5 - n) * 0.5, filter: `blur(${n * 1.5}px)` }}>
        {children}
      </div>
    ))}
    <div style={{ position: "relative" }}>{children}</div>
  </div>
);

/* ------------------------------ Shapes ------------------------------ */

export const Logo: React.FC<{ size: number; draw?: number }> = ({ size, draw = 1 }) => {
  const r1 = 303.5;
  const c1 = 2 * Math.PI * r1;
  return (
    <svg width={size} height={size} viewBox="0 0 1046 1046" style={{ overflow: "visible" }}>
      <rect width="1046" height="1046" rx="160" fill={C.blue} opacity={Math.min(1, draw * 2)} />
      <circle cx="523" cy="523" r={r1} fill="none" stroke="#fff" strokeWidth="97" strokeDasharray={c1} strokeDashoffset={c1 * (1 - draw)} strokeLinecap="round" transform="rotate(-90 523 523)" />
      <circle cx="523" cy="523" r={131 * Math.max(0, (draw - 0.6) / 0.4)} fill="#fff" />
    </svg>
  );
};

export const Ripple: React.FC<{ start: number; size?: number; color?: string; count?: number }> = ({ start, size = 900, color = C.cyan, count = 3 }) => {
  const frame = useCurrentFrame();
  return (
    <>
      {Array.from({ length: count }).map((_, i) => {
        const p = interpolate(frame - start - i * 9, [0, 50], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              width: size,
              height: size,
              borderRadius: "50%",
              border: `3px solid ${color}`,
              opacity: (1 - p) * 0.7,
              scale: `${0.2 + p * 1.2}`,
            }}
          />
        );
      })}
    </>
  );
};

export const Tag: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color = C.cyan, style }) => (
  <span
    style={{
      display: "inline-block",
      fontFamily: MONO,
      fontSize: 26,
      fontWeight: 500,
      letterSpacing: 2,
      textTransform: "uppercase",
      color,
      padding: "8px 18px",
      border: `1.5px solid ${color}`,
      borderRadius: 999,
      background: "rgba(255,255,255,0.04)",
      ...style,
    }}
  >
    {children}
  </span>
);

/** Slides in from the left with a line wipe. */
export const LowerThird: React.FC<{ kicker: string; title: string; start?: number; hold?: number }> = ({ kicker, title, start = 6, hold = 80 }) => {
  const frame = useCurrentFrame();
  const pIn = useSp(start, { damping: 18, stiffness: 110 });
  const out = interpolate(frame, [start + hold, start + hold + 12], [1, 0], clamp);
  const p = pIn * out;
  if (out <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 90, bottom: 190, display: "flex", gap: 22, alignItems: "stretch", padding: "16px 28px 16px 20px", borderRadius: 18, background: "rgba(5,11,26,0.82)", backdropFilter: "blur(10px)", opacity: p, translate: `${(1 - p) * -120}px 0` }}>
      <div style={{ width: 6, borderRadius: 3, background: C.cyan, scale: `1 ${p}`, transformOrigin: "bottom" }} />
      <div>
        <div style={{ fontFamily: MONO, fontSize: 24, letterSpacing: 3, textTransform: "uppercase", color: C.cyan }}>{kicker}</div>
        <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 58, color: "#fff", letterSpacing: -1.5, marginTop: 6 }}>{title}</div>
      </div>
    </div>
  );
};

/** Floating keyword that pops in at `at` and leaves at `until` (frames). */
export const Keyword: React.FC<{ text: string; at: number; until: number; x: number; y: number; icon?: string }> = ({ text, at, until, x, y, icon = "✓" }) => {
  const frame = useCurrentFrame();
  const p = useSp(at, { damping: 12, stiffness: 150 });
  const out = interpolate(frame, [until - 8, until], [1, 0], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        opacity: p * out,
        scale: `${0.6 + 0.4 * p}`,
        translate: `0 ${(1 - p) * 30 + (1 - out) * -20}px`,
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "16px 26px",
        borderRadius: 18,
        background: "rgba(10,21,48,0.78)",
        border: "1px solid rgba(92,225,255,0.45)",
        boxShadow: "0 18px 50px rgba(0,0,0,0.45), 0 0 40px rgba(47,107,255,0.25)",
        backdropFilter: "blur(14px)",
        fontFamily: BODY,
        fontWeight: 600,
        fontSize: 34,
        color: "#fff",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ color: C.cyan, fontSize: 30 }}>{icon}</span>
      {text}
    </div>
  );
};

/** Browser window with a screenshot that slowly pushes in. Floats and tilts like an After Effects layer. */
export const BrowserFrame: React.FC<{ src: string; video?: string | null; start?: number; tilt?: number }> = ({ src, video, start = 0, tilt = 1 }) => {
  const frame = useCurrentFrame();
  const p = useSp(start, { damping: 17, stiffness: 90 });
  const { durationInFrames } = useVideoConfig();
  const push = interpolate(frame, [0, durationInFrames], [1, 1.09]);
  const float = Math.sin(frame / 38) * 7;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 36 }}>
      <div
        style={{
          width: 1400,
          height: 790,
          borderRadius: 26,
          overflow: "hidden",
          background: "#0b1220",
          border: "1px solid rgba(255,255,255,0.14)",
          boxShadow: "0 60px 140px rgba(0,0,0,0.65), 0 0 120px rgba(47,107,255,0.28)",
          opacity: p,
          scale: `${0.82 + 0.18 * p}`,
          translate: `0 ${(1 - p) * 120 + float}px`,
          rotate: `${(1 - p) * -4 * tilt}deg`,
          transform: `perspective(2400px) rotateX(${(1 - p) * 14 + 2}deg) rotateY(${-3 * tilt + Math.sin(frame / 90) * 1.2}deg)`,
        }}
      >
        <div style={{ height: 56, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", gap: 10, padding: "0 22px" }}>
          {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
            <span key={c} style={{ width: 14, height: 14, borderRadius: "50%", background: c }} />
          ))}
          <div style={{ marginLeft: 24, flex: 1, maxWidth: 620, height: 30, borderRadius: 15, background: "rgba(255,255,255,0.08)", fontFamily: MONO, fontSize: 17, color: C.dim, display: "flex", alignItems: "center", padding: "0 16px" }}>
            your-site.atlassian.net / jira / apps / focus-workspace
          </div>
        </div>
        <div style={{ height: 734, overflow: "hidden" }}>
          {video ? (
            <OffthreadVideo src={staticFile(video)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top left", scale: `${push}`, transformOrigin: "30% 30%" }} />
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};
