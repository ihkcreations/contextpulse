import React from "react";
import { AbsoluteFill } from "remotion";
import { BrowserFrame, Keyword, LowerThird } from "../motion";

export type Cue = { text: string; at: number; until: number; x: number; y: number; icon?: string };

export const Feature: React.FC<{ src: string; clip: string | null; kicker: string; title: string; cues: Cue[]; tilt?: number }> = ({ src, clip, kicker, title, cues, tilt }) => (
  <AbsoluteFill>
    <BrowserFrame src={src} video={clip} tilt={tilt} />
    <LowerThird kicker={kicker} title={title} />
    {cues.map((c) => (
      <Keyword key={c.text} {...c} />
    ))}
  </AbsoluteFill>
);
