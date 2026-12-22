// Captures high-res UI states of the local preview (mock data) plus the on-screen bounding boxes of
// every element the narration "clicks", so Remotion can animate a cursor onto the exact pixel.
import { openBrowser } from "@remotion/renderer";
import fs from "node:fs";
const W = 1440, H = 1300, DSF = 2.5;
const URL = "http://127.0.0.1:4173/?module=workspace";
const MAP = { "CP-102": "TC-5", "CP-110": "TC-4", "CP-101": "TC-2", "CP-103": "TC-1", "CP-104": "TC-3", "CP-105": "TC-6", "CP-111": "TC-7" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await openBrowser("chrome", { chromeMode: "headless-shell" });
const page = await b.newPage({ context: () => null, logLevel: "error", indent: false, pageIndex: 0, onBrowserLog: null, onLog: () => {} });
await page.setViewport({ width: W, height: H, deviceScaleFactor: DSF });
await page.goto({ url: URL, timeout: 30000 });
await sleep(2500);

const client = page._client();
fs.mkdirSync("shots", { recursive: true });
const manifest = [];

const retitle = () => page.evaluate((MAP) => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())) n.nodeValue = n.nodeValue.replace(/CP-\d+/g, (m) => MAP[m] || m);
}, MAP);

/** find element by css + optional text, return its rect (viewport px) */
const rectOf = (sel, text) => page.evaluate((sel, text) => {
  const els = [...document.querySelectorAll(sel)].filter((e) => !text || (e.innerText || e.getAttribute("aria-label") || "").includes(text));
  const e = els[0]; if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}, sel, text);

const click = (sel, text) => page.evaluate((sel, text) => {
  const els = [...document.querySelectorAll(sel)].filter((e) => !text || (e.innerText || e.getAttribute("aria-label") || "").includes(text));
  if (!els[0]) return false; els[0].click(); return true;
}, sel, text);

const shot = async (name, targets = {}) => {
  await retitle(); await sleep(250); await retitle();
  const res = await client.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(`shots/${name}.png`, Buffer.from(res.value.data, "base64"));
  const t = {};
  for (const [k, [sel, text]] of Object.entries(targets)) t[k] = await rectOf(sel, text);
  manifest.push({ name, file: `shots/${name}.png`, w: W, h: H, targets: t });
  console.log("shot", name, JSON.stringify(t));
};
const buttons = () => page.evaluate(() => [...document.querySelectorAll("button")].map((e) => (e.innerText || e.getAttribute("aria-label") || "").trim().replace(/\n/g, " ")).filter(Boolean).slice(0, 60));

globalThis.__ctx = { page, shot, click, rectOf, buttons, sleep, manifest };
const script = (await import("./flow.mjs")).default;
await script(globalThis.__ctx);
fs.writeFileSync("shots/manifest.json", JSON.stringify(manifest, null, 2));
await b.close(() => {}, console);
