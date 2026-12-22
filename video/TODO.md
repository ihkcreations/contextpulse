# Video build: progress (update as you go)

Project: Remotion, 1920x1080, 30 fps. Total length follows the audio (about 3:10, limit 5:00).
Commands (from `video/`): `bun run dev` (studio), `bun run sync` (reads audio + clips, writes `src/scenes.json`), `bun run still -- --frame=N`, `bun run render` (writes `out/contextpulse-demo.mp4`).

## Done
- [x] Remotion project scaffolded (CLI), audio copied to `public/audio`, `scripts/sync.mjs` builds the scene list
- [x] Scene 1 Hook: brain rot, 2.5 min to 47 s, 23 min 15 s, Stanford + Leroy cards, problem chips, brand reveal
- [x] Scene 2 What it is: four pillars + "runs entirely on Atlassian"
- [x] Scene 8 Close: logo, tagline, Forge / Apps for Software Teams / Rovo agent
- [x] Scenes 3 to 7: placeholder slots that switch to the real clip automatically when it exists

## Left
- [ ] Record screen clips (5): scene_3 blocker, scene_4 switch, scene_5 log, scene_6 progress+trends, scene_7 coach. Save as `public/clips/scene_N.mp4`, then `bun run sync`. Script: `../VIDEO_SCRIPT.md`
- [ ] Trim each clip to about its scene length (see `src/scenes.json` seconds). Clips shorter than the audio freeze on the last frame; longer ones get cut
- [ ] Check Scene 1 caption timing against the real voice (estimated from word counts: edit `T` in `src/scenes/Hook.tsx`)
- [ ] Optional: zoom/highlight callouts on the clips (click rings, "Blocked by TC-4" label)
- [ ] Optional: soft background music at low volume (not added)
- [ ] Final render, check length < 5:00, upload to YouTube (Public), add link to Devpost

## Motion-graphics rebuild (2026-12-22)
- [x] Backdrop (animated blobs, grid, particles, grain), kinetic text, glitch/echo, counters, ripple, logo draw-on
- [x] Scene 1 Hook: 7 beats (brain rot, Gloria Mark gauge, 23:15 clock, Stanford screenshot, attention residue, problem, brand)
- [x] Scene 2 pillars, Scene 8 outro, light-leak transitions, per-scene audio
- [x] Scenes 3-7 use screenshots as placeholders (auto-switch to clip when public/clips/scene_N.mp4 exists)
- [ ] Record 5 clips, drop in public/clips, `bun run render`
- [ ] Listen to the render and nudge `T` in scenes/Hook.tsx and cue frames in Video.tsx
- [ ] Upload to YouTube (Public, under 5:00)

## v3: demo scenes driven by real states (2026-12-22)
- Timestamps: `scripts/timing.mjs` reads `public/words/*.json` (made with Vibe's `sona serve`, OpenAI-style API) -> `src/timing.json`
- UI states + element positions: `node scripts/capture.mjs` (needs preview at 127.0.0.1:4173; flow in `scripts/flow.mjs`) -> `shots/`, copy to `public/shots/`
- Cursor, camera, rings: `src/demo.tsx`; scene cues in `src/scenes/Demos.tsx`
- Memes: stickers in `src/fx.tsx`; drop GIFs in `public/memes/` and pass `gif="name.gif"` to `<Sticker>`
- [ ] Coach chat in scene 7 is a designed mock: replace with a real Rovo recording once verified
