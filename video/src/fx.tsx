import React from "react";
import { AbsoluteFill, AnimatedImage, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import timing from "./timing.json";
import memes from "./memes.json";
import { BODY, DISPLAY, MONO } from "./fonts";
import { C, clamp, useSp } from "./motion";

export const sec = (s: number) => Math.round(s * 30);

/* ------------------------------ SFX ------------------------------ */
const SFX = {
  whoosh: "whoosh",
  whip: "whip",
  click: "mouse-click",
  ding: "ding",
  boom: "vine-boom",
  bruh: "bruh",
  error: "windows-xp-error",
  fail: "spongebob-fail",
  wow: "anime-wow",
  switch: "switch",
  shutter: "shutter-modern",
  lag: "loading-lag",
  page: "page-turn",
} as const;

export const Sfx: React.FC<{ at: number; name: keyof typeof SFX; vol?: number }> = ({ at, name, vol = 0.5 }) => (
  <Sequence from={Math.max(0, at)} durationInFrames={60} layout="none">
    <Audio src={`https://remotion.media/${SFX[name]}.wav`} volume={vol} />
  </Sequence>
);

/* ------------------------------ Captions ------------------------------ */
type W = { w: string; s: number; e: number };
const KEY = /^(blocked|blocker|switch|switching|focus|deterministic|AI|rovo|forge|JIRA|47|23|brain|rot|streak|goal|coach|TC\d?|attention|residue|log|worklog|visible|friction)/i;

/** Fireship-style caption: one short phrase at a time, the spoken word pops and gets the accent colour. */
export const Caption: React.FC<{ scene: number; bottom?: number }> = ({ scene, bottom = 54 }) => {
  const frame = useCurrentFrame();
  const segs = (timing as any)[scene] as { s: number; e: number; words: W[] }[];
  const seg = segs.find((s) => frame >= s.s - 3 && frame <= s.e + 10);
  if (!seg) return null;
  const found = seg.words.findIndex((w) => frame < w.e);
  const cur = found === -1 ? seg.words.length - 1 : found;
  const CH = 6;
  const start = Math.floor(cur / CH) * CH;
  const chunk = seg.words.slice(start, start + CH);
  const inP = interpolate(frame, [seg.s - 3, seg.s + 3], [0, 1], clamp);
  const outP = interpolate(frame, [seg.e + 2, seg.e + 10], [1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom, display: "flex", justifyContent: "center", opacity: inP * outP, translate: `0 ${(1 - inP) * 16}px` }}>
      <div style={{ display: "flex", gap: 14, padding: "14px 30px", borderRadius: 22, background: "rgba(5,11,26,0.76)", backdropFilter: "blur(12px)", border: "1px solid rgba(255,255,255,0.12)", maxWidth: 1500, flexWrap: "wrap", justifyContent: "center" }}>
        {chunk.map((w, i) => {
          const gi = start + i;
          const spoken = frame >= w.s;
          const isCur = gi === cur && frame >= w.s;
          const pop = isCur ? 1 + 0.12 * Math.max(0, 1 - (frame - w.s) / 6) : 1;
          const clean = w.w.replace(/[^\w-]/g, "");
          const hot = KEY.test(clean);
          return (
            <span
              key={gi}
              style={{
                fontFamily: DISPLAY,
                fontWeight: 700,
                fontSize: 52,
                letterSpacing: -1,
                color: isCur ? "#fff" : spoken ? (hot ? C.cyan : "#fff") : "rgba(255,255,255,0.32)",
                background: isCur ? C.blue : "transparent",
                borderRadius: 10,
                padding: "0 8px",
                scale: `${pop}`,
                display: "inline-block",
              }}
            >
              {w.w}
            </span>
          );
        })}
      </div>
    </div>
  );
};

/* ------------------------------ Stickers (meme layer) ------------------------------ */
const outline =
  "drop-shadow(3px 0 0 #fff) drop-shadow(-3px 0 0 #fff) drop-shadow(0 3px 0 #fff) drop-shadow(0 -3px 0 #fff) drop-shadow(0 14px 22px rgba(0,0,0,.45))";


/** A real GIF as a framed meme card: aspect-correct, white border, hard shadow, slight film tint. */
const MemeCard: React.FC<{ gif: string; size: number }> = ({ gif, size }) => {
  const [gw, gh] = ((memes as any)[gif] as number[]) ?? [4, 3];
  const ar = gw / gh;
  const W = Math.round(size * (ar >= 1.3 ? 3.5 : 2.8));
  const H = Math.round(W / ar);
  return (
    <div style={{ padding: 8, background: "#fff", borderRadius: 20, boxShadow: "0 18px 0 rgba(0,0,0,0.28), 0 30px 70px rgba(0,0,0,0.5)" }}>
      <div style={{ width: W, height: H, borderRadius: 12, overflow: "hidden", background: "#000" }}>
        <AnimatedImage src={staticFile(`memes/${gif}`)} width={W} height={H} fit="cover" />
      </div>
    </div>
  );
};

/** Die-cut sticker that slaps on with overshoot and wobbles. Pass `gif` (a file in public/memes) to use a real GIF instead of the emoji. */
export const Sticker: React.FC<{ at: number; until: number; x: number; y: number; emoji?: string; gif?: string; size?: number; rot?: number; label?: string }> = ({
  at,
  until,
  x,
  y,
  emoji,
  gif,
  size = 190,
  rot = -8,
  label,
}) => {
  const frame = useCurrentFrame();
  const p = useSp(at, { damping: 7, stiffness: 190, mass: 0.7 });
  const out = interpolate(frame, [until - 6, until], [1, 0], clamp);
  if (frame < at - 1 || frame > until) return null;
  const wob = Math.sin((frame - at) / 5) * 3;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: out, scale: `${p * out}`, rotate: `${rot + (1 - p) * 40 + wob}deg`, filter: gif ? "none" : outline, display: "flex", flexDirection: "column", alignItems: "center" }}>
      {gif ? <MemeCard gif={gif} size={size} /> : <div style={{ fontSize: size, lineHeight: 1 }}>{emoji}</div>}
      {label && <div style={{ marginTop: 8, padding: "6px 18px", background: "#fff", color: "#050b1a", fontFamily: DISPLAY, fontWeight: 700, fontSize: 40, borderRadius: 10, rotate: "2deg" }}>{label}</div>}
    </div>
  );
};

/** Meme-style impact caption (white fill, black stroke). */
export const Impact: React.FC<{ text: string; at: number; until: number; y?: number }> = ({ text, at, until, y = 120 }) => {
  const frame = useCurrentFrame();
  const p = useSp(at, { damping: 9, stiffness: 200 });
  const out = interpolate(frame, [until - 6, until], [1, 0], clamp);
  if (frame < at - 1 || frame > until) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, textAlign: "center", opacity: out, scale: `${0.6 + 0.4 * p}`, fontFamily: DISPLAY, fontWeight: 700, fontSize: 112, letterSpacing: -2, color: "#fff", WebkitTextStroke: "10px #000", paintOrder: "stroke fill", textTransform: "uppercase" }}>
      {text}
    </div>
  );
};

/** Camera shake for a few frames (screen punch on emphasis). */
export const Shake: React.FC<{ at: number; dur?: number; amp?: number; children: React.ReactNode }> = ({ at, dur = 10, amp = 14, children }) => {
  const frame = useCurrentFrame();
  const t = frame - at;
  const k = t >= 0 && t < dur ? (1 - t / dur) * amp : 0;
  return <AbsoluteFill style={{ translate: `${Math.sin(t * 5.3) * k}px ${Math.cos(t * 6.7) * k}px`, scale: `${1 + 0.012 * (k / amp)}` }}>{children}</AbsoluteFill>;
};

/** Label chip that springs in. */
export const Callout: React.FC<{ at: number; until: number; x: number; y: number; text: string; tone?: "info" | "bad" | "good"; sub?: string }> = ({ at, until, x, y, text, tone = "info", sub }) => {
  const frame = useCurrentFrame();
  const p = useSp(at, { damping: 13, stiffness: 150 });
  const out = interpolate(frame, [until - 8, until], [1, 0], clamp);
  if (frame < at - 1 || frame > until) return null;
  const col = tone === "bad" ? C.alert : tone === "good" ? C.green : C.cyan;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: p * out, scale: `${0.7 + 0.3 * p}`, translate: `${(1 - p) * 40}px 0`, padding: "16px 26px", borderRadius: 18, background: "rgba(5,11,26,0.92)", border: `2px solid ${col}`, boxShadow: `0 20px 60px rgba(0,0,0,.5), 0 0 36px ${col}55`, fontFamily: BODY, fontWeight: 600, fontSize: 36, color: "#fff", whiteSpace: "nowrap" }}>
      <span style={{ color: col, marginRight: 12 }}>{tone === "bad" ? "⛔" : tone === "good" ? "✔" : "◆"}</span>
      {text}
      {sub && <div style={{ fontFamily: MONO, fontSize: 22, color: col, marginTop: 4, letterSpacing: 1 }}>{sub}</div>}
    </div>
  );
};
