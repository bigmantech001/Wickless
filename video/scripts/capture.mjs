// Records the live site (https://getwickless.vercel.app) for the film: a CDP screencast at
// 1600x900 CSS px, device scale 2, encoded to public/footage/<clip>.mp4 at a constant 30 fps.
// Marks (frames from clip start) and clip sizes go to src/footage.json.
//   node scripts/capture.mjs            all clips
//   ONLY=hero,warn node scripts/capture.mjs
// Writes on devnet only: one quick trade, one trade from the app form, one replay. Both
// positions are closed again at the end.
// playwright-core is resolved from here, or from the folder named in PLAYWRIGHT_FROM.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const require = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url);
const { chromium } = require("playwright-core");

const ROOT = new URL("..", import.meta.url).pathname;
const BASE = process.env.BASE || "https://getwickless.vercel.app";
const VIEW = { width: 1600, height: 900 };
const ONLY = process.env.ONLY?.split(",");
const FRAMES = join(ROOT, ".cache/frames");
const OUT = join(ROOT, "public/footage");
mkdirSync(OUT, { recursive: true });
const lib = existsSync(join(ROOT, "src/footage.json")) ? JSON.parse(readFileSync(join(ROOT, "src/footage.json"), "utf8")) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CURSOR = `(() => { if (document.getElementById('__cur')) return;
  const s = document.createElement('style');
  s.textContent = 'html{scroll-behavior:auto!important}#__cur{position:fixed;left:-40px;top:-40px;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,255,255,.95);box-shadow:0 0 0 2px rgba(255,178,36,.9),0 4px 16px rgba(0,0,0,.6);z-index:2147483647;pointer-events:none;transition:transform .12s ease-out,left .8s cubic-bezier(.22,1,.36,1),top .8s cubic-bezier(.22,1,.36,1)}#__cur.down{transform:scale(.65)}nextjs-portal{display:none!important}';
  document.head.appendChild(s); const c = document.createElement('div'); c.id = '__cur'; document.body.appendChild(c); })()`;

const browser = await chromium.launch({ channel: "chrome" });

async function record(name, url, run) {
  if (ONLY && !ONLY.includes(name)) return;
  const dir = join(FRAMES, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  await page.evaluate(CURSOR);
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", (e) => {
    const file = join(dir, `${String(frames.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(e.data, "base64"));
    frames.push({ file, t: e.metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
  });
  const marks = {};
  const api = {
    page,
    mark: (k) => { marks[k] = Date.now() / 1000; },
    hold: sleep,
    /** Glide the pointer to a locator's centre, then (optionally) click it. */
    async point(locator, click = true) {
      await locator.scrollIntoViewIfNeeded();
      const b = await locator.boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.evaluate(([x, y]) => { const k = document.getElementById("__cur"); k.style.left = x + "px"; k.style.top = y + "px"; }, [x, y]);
      await sleep(900);
      await page.mouse.move(x, y);
      if (!click) return;
      await page.evaluate(() => document.getElementById("__cur").classList.add("down"));
      await sleep(120);
      await page.mouse.click(x, y);
      await page.evaluate(() => document.getElementById("__cur")?.classList.remove("down"));
    },
    async scrollTo(y, ms = 1600) {
      await page.evaluate(([y, ms]) => new Promise((done) => {
        const from = scrollY, start = performance.now(), e = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const step = (now) => { const p = Math.min(1, (now - start) / ms); scrollTo(0, from + (y - from) * e(p)); p < 1 ? requestAnimationFrame(step) : done(); };
        requestAnimationFrame(step);
      }), [y, ms]);
    },
  };
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: VIEW.width * 2, maxHeight: VIEW.height * 2, everyNthFrame: 1 });
  const wall0 = Date.now() / 1000;
  await sleep(300);
  try { await run(api); } finally {
    await sleep(400);
    await cdp.send("Page.stopScreencast").catch(() => {});
    const wallEnd = Date.now() / 1000;
    await ctx.close();
    if (frames.length < 2) { console.log(`${name}: no frames`); return; }
    // Screencast timestamps and wall clock share the epoch; frames only arrive on change, so each holds until the next.
    const t0 = frames[0].t;
    const list = frames.map((f, i) => `file '${f.file}'\nduration ${Math.max(0.001, (frames[i + 1]?.t ?? wallEnd) - f.t).toFixed(4)}`).join("\n") + `\nfile '${frames.at(-1).file}'\n`;
    writeFileSync(join(dir, "list.txt"), list);
    const file = `footage/${name}.mp4`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-movflags", "+faststart", join(ROOT, "public", file)]);
    const dur = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(ROOT, "public", file)]).toString());
    const m = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, Math.max(0, Math.round((v - t0) * 30))]));
    lib[name] = { file, width: VIEW.width * 2, height: VIEW.height * 2, durationFrames: Math.floor(dur * 30), marks: m };
    writeFileSync(join(ROOT, "src/footage.json"), JSON.stringify(lib, null, 1));
    console.log(`${name}: ${frames.length} frames, ${dur.toFixed(1)}s, wall ${(wallEnd - wall0).toFixed(1)}s, marks ${JSON.stringify(m)}`);
  }
}

await record("replay", "/app?tab=replay", async ({ page, mark, hold, point, scrollTo }) => {
  await hold(1500);
  await point(page.getByRole("button", { name: "Run replay" }));
  mark("run");
  await page.getByText("Steps", { exact: true }).waitFor({ timeout: 90000 });
  mark("done");
  await hold(3500);
  const y = await page.getByText("Steps", { exact: true }).evaluate((el) => el.getBoundingClientRect().top + scrollY - 140);
  mark("scroll");
  await scrollTo(y, 2200);
  await hold(3500);
});

await record("hero", "/", async ({ page, mark, hold, point }) => {
  await hold(2200);
  await point(page.locator("#try button:has-text('Open band position')"));
  mark("click");
  await page.waitForSelector("#try :text('Opened on chain')", { timeout: 60000 });
  mark("opened");
  await hold(4000);
});

await record("app", "/app", async ({ page, mark, hold, point, scrollTo }) => {
  await page.getByRole("button", { name: /^Open long/i }).waitFor({ timeout: 30000 });
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  if (await dismiss.count()) await dismiss.first().click();
  await hold(3000);
  await point(page.getByRole("button", { name: /^Open long/i }));
  mark("open");
  await page.locator('[aria-live="polite"]').getByText(/Opened/i).first().waitFor({ timeout: 60000 });
  mark("opened");
  await hold(3500);
  const close = page.locator("tbody button:has-text('Close')").first();
  await close.waitFor({ timeout: 30000 });
  mark("toTable");
  await point(close);
  mark("close");
  await page.waitForSelector("[role=dialog] img", { timeout: 60000 });
  await page.waitForFunction(() => { const i = document.querySelector("[role=dialog] img"); return i?.complete && i.naturalWidth > 0; }, null, { timeout: 30000 });
  mark("card");
  await hold(4500);
});

await record("atlas", "/atlas", async ({ mark, hold, scrollTo }) => {
  await hold(2500);
  mark("scroll");
  await scrollTo(1500, 7000);
  await hold(2500);
});

await record("blink", "/blink", async ({ hold }) => { await hold(5000); });

await record("warn", "/app", async ({ page, mark, hold, point }) => {
  await page.locator('[aria-label="Network"] >> visible=true').waitFor({ timeout: 30000 });
  await hold(2000);
  await point(page.locator('[aria-label="Network"] >> visible=true').getByText("Mainnet"));
  mark("warning");
  await page.waitForSelector('[role="alertdialog"]');
  await hold(4500);
  await point(page.getByRole("checkbox"));
  mark("tick");
  await hold(1500);
  await point(page.getByRole("button", { name: /Stay on devnet/i }));
  mark("stay");
  await hold(1500);
});

await browser.close();

// Leave the demo account flat.
const ov = await (await fetch(BASE + "/api/overview")).json();
for (const p of ov.positions.filter((x) => x.isOpen)) {
  const r = await fetch(BASE + "/api/close", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: p.symbol, positionId: p.positionId }) });
  console.log(`closed ${p.symbol} #${p.positionId}: ${r.status}`);
}
