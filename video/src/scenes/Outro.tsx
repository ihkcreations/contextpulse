import React from "react";
import { AbsoluteFill } from "remotion";
import { BODY, DISPLAY } from "../fonts";
import { C, Logo, Ripple, SplitText, Tag, useSp } from "../motion";

export const Outro: React.FC = () => {
  const chip = (d: number) => useSp(d, { damping: 12, stiffness: 140 });
  const chips = ["Built on Forge", "Apps for Software Teams", "Rovo agent"];
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <Ripple start={4} size={900} />
      <Logo size={200} />
      <div style={{ marginTop: 30 }}>
        <SplitText text="ContextPulse" start={6} stagger={2.4} style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 150, letterSpacing: -5, color: "#fff" }} />
      </div>
      <div style={{ marginTop: 14, textAlign: "center", maxWidth: 1400 }}>
        <SplitText text="Make task switching visible, and add friction before you switch." by="word" start={40} stagger={4} style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 64, color: C.cyan }} />
      </div>
      <div style={{ display: "flex", gap: 22, marginTop: 70 }}>
        {chips.map((c, i) => {
          const p = chip(150 + i * 12);
          return (
            <div key={c} style={{ opacity: p, translate: `0 ${(1 - p) * 40}px`, scale: `${0.8 + 0.2 * p}` }}>
              <Tag>{c}</Tag>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", bottom: 60, fontFamily: BODY, fontSize: 26, color: C.dim }}>Codegeist 2026</div>
    </AbsoluteFill>
  );
};
