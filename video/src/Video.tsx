import React from "react";
import { AbsoluteFill, Sequence, Solid, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Html5Audio } from "remotion";
import { TransitionSeries } from "@remotion/transitions";
import { lightLeak } from "@remotion/effects/light-leak";
import data from "./scenes.json";
import { Backdrop } from "./motion";
import { Hook } from "./scenes/Hook";
import { Intro } from "./scenes/Intro";
import { Outro } from "./scenes/Outro";
import { BlockerScene, SwitchScene, LogScene, ProgressScene, CoachScene } from "./scenes/Demos";

export const TOTAL_FRAMES = data.total;
export const FPS = data.fps;

const DEMOS: Record<string, React.FC> = { blocker: BlockerScene, switch: SwitchScene, log: LogScene, progress: ProgressScene, coach: CoachScene };

const LEAK = 24;

const Leak: React.FC<{ seed: number }> = ({ seed }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const progress = interpolate(frame, [0, durationInFrames - 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <Solid width={width} height={height} effects={[lightLeak({ progress, seed, hueShift: 200 })]} />;
};

export const Video: React.FC = () => {
  let t = 0;
  const starts = data.scenes.map((s) => {
    const from = t;
    t += s.frames;
    return from;
  });
  return (
    <AbsoluteFill style={{ background: "#050b1a" }}>
      <Backdrop />
      <TransitionSeries>
        {data.scenes.flatMap((s, i) => {
          const Demo = DEMOS[s.id];
          const body = s.id === "hook" ? <Hook /> : s.id === "intro" ? <Intro /> : s.id === "outro" ? <Outro /> : <Demo />;
          const out = [
            <TransitionSeries.Sequence key={s.id} durationInFrames={s.frames}>
              {body}
            </TransitionSeries.Sequence>,
          ];
          if (i < data.scenes.length - 1) {
            out.push(
              <TransitionSeries.Overlay key={`l${i}`} durationInFrames={LEAK}>
                <Leak seed={i + 1} />
              </TransitionSeries.Overlay>,
            );
          }
          return out;
        })}
      </TransitionSeries>
      {data.scenes.map((s, i) => (
        <Sequence key={`a${s.id}`} from={starts[i]} durationInFrames={s.frames}>
          <Html5Audio src={staticFile(s.audio)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
