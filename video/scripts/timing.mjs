// Turns Vibe/sona segment timestamps into frame-based sentence + per-word timing (words interpolated by letter count).
import fs from "node:fs";
const FPS = 30, out = {};
for (let n = 1; n <= 8; n++) {
  const d = JSON.parse(fs.readFileSync(`public/words/scene_${n}.json`, "utf8"));
  out[n] = d.segments.map((s) => {
    const words = s.text.trim().split(/\s+/);
    const total = words.reduce((t, w) => t + w.length + 1, 0);
    let c = 0;
    return {
      s: Math.round(s.start * FPS), e: Math.round(s.end * FPS), text: s.text.trim(),
      words: words.map((w) => {
        const a = s.start + ((s.end - s.start) * c) / total; c += w.length + 1;
        const b = s.start + ((s.end - s.start) * c) / total;
        return { w, s: Math.round(a * FPS), e: Math.round(b * FPS) };
      }),
    };
  });
}
fs.writeFileSync("src/timing.json", JSON.stringify(out));
console.log("ok", Object.values(out).map((v) => v.length));
