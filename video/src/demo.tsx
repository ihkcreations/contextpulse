import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { C, clamp } from "./motion";
import { Sfx } from "./fx";

/**
 * "Fake screen recording": real high-res screenshots of each UI state, a virtual camera that pans/zooms
 * between keyframes, a cursor that travels onto exact element positions and clicks, and state cuts on the click frame.
 * Everything is page coordinates (1440 x 1300 CSS px) so the camera, cursor and highlight rings stay locked together.
 */
export const PAGE_W = 1440;
export const PAGE_H = 1300;
const WIN_W = 1720;
const WIN_H = 967;
const K = WIN_W / PAGE_W;

export type Cam = { f: number; cx: number; cy: number; z: number; d?: number };
export type Cur = { f: number; x: number; y: number; click?: boolean; d?: number };
export type ShotKey = { f: number; name: string };
export type Ring = { f: number; until: number; x: number; y: number; w: number; h: number; tone?: string };

const mv = Easing.bezier(0.62, 0, 0.18, 1);

function camAt(frame: number, keys: Cam[]) {
  let i = 0;
  for (let k = 0; k < keys.length; k++) if (keys[k].f <= frame) i = k;
  const cur = keys[i];
  const next = keys[i + 1];
  if (next) {
    const d = next.d ?? 26;
    const start = next.f - d;
    if (frame > start) {
      const p = mv(interpolate(frame, [start, next.f], [0, 1], clamp));
      return {
        cx: cur.cx + (next.cx - cur.cx) * p,
        cy: cur.cy + (next.cy - cur.cy) * p,
        z: cur.z * Math.pow(next.z / cur.z, p),
      };
    }
  }
  return { cx: cur.cx, cy: cur.cy, z: cur.z };
}

function curAt(frame: number, keys: Cur[]) {
  if (frame < keys[0].f - 12) return null;
  if (frame <= keys[0].f) return { x: keys[0].x, y: keys[0].y, vis: interpolate(frame, [keys[0].f - 12, keys[0].f], [0, 1], clamp) };
  let i = 0;
  for (let k = 0; k < keys.length; k++) if (keys[k].f <= frame) i = k;
  const cur = keys[i];
  const next = keys[i + 1];
  if (next) {
    const d = next.d ?? 26;
    const start = next.f - d;
    if (frame > start) {
      const t = interpolate(frame, [start, next.f], [0, 1], clamp);
      const p = Easing.bezier(0.35, 0, 0.15, 1)(t);
      const arc = Math.sin(Math.PI * t) * Math.min(90, Math.hypot(next.x - cur.x, next.y - cur.y) * 0.18);
      return { x: cur.x + (next.x - cur.x) * p, y: cur.y + (next.y - cur.y) * p - arc, vis: 1 };
    }
  }
  return { x: cur.x, y: cur.y, vis: 1 };
}

const Arrow: React.FC<{ press: number }> = ({ press }) => (
  <svg width="40" height="48" viewBox="0 0 40 48" style={{ scale: `${1 - press * 0.14}`, transformOrigin: "6px 4px", filter: "drop-shadow(0 6px 10px rgba(0,0,0,.45))" }}>
    <path d="M4 3 L4 36 L12 29 L18 43 L25 40 L19 27 L30 27 Z" fill="#fff" stroke="#0a1530" strokeWidth="3" strokeLinejoin="round" />
  </svg>
);

export const Demo: React.FC<{ shots: ShotKey[]; cam: Cam[]; cursor: Cur[]; rings?: Ring[]; dim?: { f: number; until: number; a: number }[]; sfx?: boolean }> = ({ shots, cam, cursor, rings = [], dim = [], sfx = true }) => {
  const frame = useCurrentFrame();
  const c = camAt(frame, cam);
  const s = K * c.z;
  const hw = WIN_W / s / 2;
  const hh = WIN_H / s / 2;
  const cx = Math.min(PAGE_W - hw, Math.max(hw, c.cx));
  const cy = Math.min(PAGE_H - hh, Math.max(hh, c.cy));
  const drift = 1 + Math.min(frame, 900) * 0.00006;
  const cp = curAt(frame, cursor);

  // click punch
  let press = 0;
  for (const k of cursor) if (k.click && frame >= k.f && frame < k.f + 10) { press = 1 - (frame - k.f) / 10; }
  const lastCut = shots.filter((x) => x.f <= frame).pop();
  const cutAge = lastCut && lastCut.f > 0 ? frame - lastCut.f : 99;
  const punch = cutAge < 9 ? 1 + 0.018 * (1 - cutAge / 9) : 1;

  const dimA = dim.reduce((a, d) => a + interpolate(frame, [d.f, d.f + 12, d.until - 10, d.until], [0, d.a, d.a, 0], clamp), 0);

  return (
    <AbsoluteFill>
      {sfx && cursor.filter((k) => k.click).map((k) => <Sfx key={k.f} at={k.f} name="click" vol={0.55} />)}
      {sfx && shots.slice(1).map((k) => <Sfx key={`s${k.f}`} at={k.f} name="switch" vol={0.25} />)}
      <div
        style={{
          position: "absolute",
          left: (1920 - WIN_W) / 2,
          top: 34,
          width: WIN_W,
          height: WIN_H,
          borderRadius: 26,
          overflow: "hidden",
          background: "#fff",
          boxShadow: "0 50px 140px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.16), 0 0 140px rgba(47,107,255,.22)",
          scale: `${punch}`,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: PAGE_W,
            height: PAGE_H,
            transformOrigin: "0 0",
            translate: `${WIN_W / 2 - cx * s * drift}px ${WIN_H / 2 - cy * s * drift}px`,
            scale: `${s * drift}`,
          }}
        >
          {shots.map((sh, i) => {
            const o = i === 0 ? 1 : interpolate(frame, [sh.f, sh.f + 4], [0, 1], clamp);
            return <Img key={sh.f} src={staticFile(`shots/${sh.name}.png`)} style={{ position: "absolute", inset: 0, width: PAGE_W, height: PAGE_H, opacity: o }} />;
          })}
          {rings.map((r, i) => {
            if (frame < r.f || frame > r.until) return null;
            const a = interpolate(frame, [r.f, r.f + 8, r.until - 6, r.until], [0, 1, 1, 0], clamp);
            const pulse = 1 + Math.sin((frame - r.f) / 4) * 0.012;
            const col = r.tone || C.electric;
            return (
              <div key={i} style={{ position: "absolute", left: r.x - 8, top: r.y - 8, width: r.w + 16, height: r.h + 16, borderRadius: 14, border: `${3 / s}px solid ${col}`, boxShadow: `0 0 ${30 / s}px ${col}`, opacity: a, scale: `${pulse}`, background: `${col}18` }} />
            );
          })}
          {cp && (
            <div style={{ position: "absolute", left: cp.x - 6 / s, top: cp.y - 4 / s, opacity: cp.vis, scale: `${1.1 / s}`, transformOrigin: "6px 4px", pointerEvents: "none" }}>
              <Arrow press={press} />
              {cursor.filter((k) => k.click && frame >= k.f && frame < k.f + 22).map((k) => {
                const t = (frame - k.f) / 22;
                return (
                  <div key={k.f} style={{ position: "absolute", left: 6 - 40 * t * 2, top: 4 - 40 * t * 2, width: 80 * t * 2, height: 80 * t * 2, borderRadius: "50%", border: `5px solid ${C.cyan}`, opacity: 1 - t }} />
                );
              })}
            </div>
          )}
        </div>
        {dimA > 0 && <div style={{ position: "absolute", inset: 0, background: `rgba(5,11,26,${dimA})` }} />}
      </div>
    </AbsoluteFill>
  );
};
