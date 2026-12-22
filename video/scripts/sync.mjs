// Reads audio durations (ffprobe) and which screen-recording clips exist, writes src/scenes.json.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const FPS = 30;
const meta = [
  ['hook', 'Hook'],
  ['intro', 'What it is'],
  ['blocker', 'Blocker warning'],
  ['switch', 'Context switch'],
  ['log', 'Stop and log'],
  ['progress', 'Progress and Trends'],
  ['coach', 'Rovo Coach'],
  ['outro', 'Close'],
];
const scenes = meta.map(([id, title], i) => {
  const n = i + 1;
  const audio = `public/audio/scene_${n}.wav`;
  const seconds = Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audio]).toString(),
  );
  const clipPath = `public/clips/scene_${n}.mp4`;
  return {
    id,
    title,
    n,
    seconds: Math.round(seconds * 100) / 100,
    frames: Math.ceil(seconds * FPS) + 6, // small tail so audio never gets cut
    audio: `audio/scene_${n}.wav`,
    clip: existsSync(clipPath) ? `clips/scene_${n}.mp4` : null,
  };
});
const total = scenes.reduce((s, x) => s + x.frames, 0);
writeFileSync('src/scenes.json', JSON.stringify({ fps: FPS, total, scenes }, null, 2) + '\n');
console.log(`scenes: ${scenes.length}, total ${(total / FPS).toFixed(1)}s, clips: ${scenes.filter((s) => s.clip).length}/5`);
