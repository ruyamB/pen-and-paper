// node render.mjs scene.json out.mp4 [--frames a-b] [--stills t1,t2,... out_dir]
// Renders the film headlessly (Edge/Chrome via puppeteer-core) and pipes JPEG frames into ffmpeg.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const [scenePath, outPath, ...rest] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(scenePath, "utf8"));
const stillsArg = rest.indexOf("--stills");

const BROWSERS = [process.env.ITT_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean);
const exe = BROWSERS.find((p) => fs.existsSync(p));
if (!exe) { console.log("ERROR no Edge or Chrome found; set ITT_BROWSER to a Chromium browser path"); process.exit(1); }

const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res);
});
server.listen(0, "127.0.0.1"); await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/index.html`;

const t0 = Date.now();
const browser = await puppeteer.launch({ executablePath: exe, headless: true,
  args: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--hide-scrollbars", "--mute-audio"],
  defaultViewport: { width: data.width, height: data.height, deviceScaleFactor: 1 } });
let failed = null;
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => { failed = e.message; });
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) failed = failed || m.text(); });
  await page.goto(url);
  await page.waitForFunction("window.__ready === true", { timeout: 30000 });
  const gpu = await page.evaluate((d) => window.setupFilm(d), data);
  const fps = data.fps, total = Math.round(data.shots.at(-1).start * fps + data.shots.at(-1).dur * fps);

  if (stillsArg >= 0) {
    const times = rest[stillsArg + 1].split(",").map(Number), dir = rest[stillsArg + 2];
    fs.mkdirSync(dir, { recursive: true });
    for (const t of times) {
      const [u] = await page.evaluate((f) => window.renderFrames(f, 1), Math.round(t * fps));
      fs.writeFileSync(path.join(dir, `still_${t.toFixed(1)}.jpg`), Buffer.from(u.split(",")[1], "base64"));
    }
    console.log(`stills: ${times.length} in ${dir}`);
  } else {
    const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps), outPath], { stdio: ["pipe", "inherit", "inherit"] });
    const B = 6;
    for (let f = 0; f < total && !failed; f += B) {
      const frames = await page.evaluate((a, n) => window.renderFrames(a, n), f, Math.min(B, total - f));
      for (const u of frames) { if (!ff.stdin.write(Buffer.from(u.split(",")[1], "base64"))) await once(ff.stdin, "drain"); }
    }
    ff.stdin.end();
    const [code] = await once(ff, "exit");
    if (code !== 0) failed = failed || `ffmpeg exited ${code}`;
    console.log(`rendered ${total} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s (gpu: ${String(gpu).slice(0, 60)})`);
  }
} finally {
  await browser.close(); server.close();
}
if (failed) { console.log(`ERROR renderer: ${failed}`); process.exit(1); }
