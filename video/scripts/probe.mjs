import { openBrowser } from "@remotion/renderer";
const b = await openBrowser("chrome", { chromeMode: "headless-shell" }).catch(async()=>openBrowser("chrome"));
const page = await b.newPage({ context: () => null, logLevel: "error", indent: false, pageIndex: 0, onBrowserLog: null, onLog: () => {} });
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
await page.goto({url:"http://127.0.0.1:4173/?module=workspace", timeout:30000});
await new Promise(r=>setTimeout(r,2500));
const out = await page.evaluate(() => [...document.querySelectorAll("button,[role=tab],a")].map(e=>({t:(e.innerText||e.getAttribute("aria-label")||"").trim().slice(0,40), c:e.className.toString().slice(0,50)})).filter(x=>x.t));
console.log(JSON.stringify(out));
await b.close(()=>{}, console);
