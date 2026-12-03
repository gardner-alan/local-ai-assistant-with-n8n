// Shared recording helpers: a CDP screencast recorder that can pause (to cut
// model waits), a visible cursor, and human-paced mouse and keyboard actions.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const playwright = require("playwright");
export const { chromium } = playwright;
playwright.selectors.setTestIdAttribute("data-test-id");

export const VIDEO_DIR = path.resolve(import.meta.dirname, "..");
export const CLIPS_DIR = path.join(VIDEO_DIR, "clips");
export const VIEWPORT = { width: 1440, height: 810 };
export const SCALE = 1920 / 1440;
export const FPS = 30;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Draws an arrow cursor that follows the mouse and pulses on click, because
// headless Chromium does not paint one.
const CURSOR_SCRIPT = `
(() => {
  const install = () => {
    if (document.getElementById("__cursor")) return;
    const cursor = document.createElement("div");
    cursor.id = "__cursor";
    cursor.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M4 2 L4 22 L9.5 17 L13 25.5 L16.5 24 L13 15.8 L20.5 15.8 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>';
    Object.assign(cursor.style, {
      position: "fixed", left: "0", top: "0", width: "28px", height: "28px",
      zIndex: "2147483647", pointerEvents: "none",
      transform: "translate(-200px,-200px)", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.35))",
    });
    const ring = cursor.querySelector("span");
    Object.assign(ring.style, {
      position: "absolute", left: "-14px", top: "-14px", width: "32px", height: "32px",
      borderRadius: "50%", background: "rgba(255,170,0,.45)", opacity: "0",
      transform: "scale(.3)", transition: "opacity .35s, transform .35s",
    });
    const style = document.createElement("style");
    style.textContent = "#__cursor svg{position:absolute;left:-4px;top:-2px}";
    document.documentElement.append(style, cursor);
    const at = window.__cursorAt || [-200, -200];
    cursor.style.transform = "translate(" + at[0] + "px," + at[1] + "px)";
    addEventListener("mousemove", (e) => {
      window.__cursorAt = [e.clientX, e.clientY];
      cursor.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)";
    }, true);
    addEventListener("mousedown", () => {
      ring.style.transition = "none"; ring.style.opacity = "1"; ring.style.transform = "scale(.3)";
      requestAnimationFrame(() => { ring.style.transition = "opacity .45s, transform .45s"; ring.style.opacity = "0"; ring.style.transform = "scale(1.4)"; });
    }, true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install);
  else install();
})();
`;

export async function launch({ cursor = true } = {}) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    acceptDownloads: true,
  });
  if (cursor) await context.addInitScript(CURSOR_SCRIPT);
  const page = await context.newPage();
  return { browser, context, page };
}

// Records a page with the Chrome DevTools screencast. Frames arrive only when
// the page changes, so each frame is held until the next one. pause() and
// resume() remove the time between them from the clip.
export class Recorder {
  constructor(page, name) {
    this.page = page;
    this.name = name;
    this.dir = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", `rec-${name}-`));
    this.frames = [];
    this.cut = 0;
    this.pausedAt = null;
    this.last = null;
  }

  now() {
    return Date.now() / 1000;
  }

  async start() {
    this.session = await this.page.context().newCDPSession(this.page);
    this.session.on("Page.screencastFrame", async ({ data, sessionId }) => {
      const t = this.now();
      this.last = data;
      if (this.pausedAt === null) this.push(t, data);
      try {
        await this.session.send("Page.screencastFrameAck", { sessionId });
      } catch {}
    });
    await this.session.send("Page.startScreencast", {
      format: "jpeg",
      quality: 95,
      maxWidth: 1920,
      maxHeight: 1080,
    });
    this.startedAt = this.now();
    // Force a first frame even if nothing moves.
    await this.page.evaluate(() => document.body && (document.body.style.outline = "0px solid transparent"));
  }

  push(t, data) {
    const file = path.join(this.dir, `${String(this.frames.length).padStart(6, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    this.frames.push({ t: t - this.cut, file });
  }

  pause() {
    if (this.pausedAt === null) this.pausedAt = this.now();
  }

  resume() {
    if (this.pausedAt === null) return;
    const t = this.now();
    this.cut += t - this.pausedAt;
    this.pausedAt = null;
    if (this.last) this.push(t, this.last);
  }

  // Waits for a promise without recording the wait, keeping `keep` seconds of it.
  async trim(promise, keep = 1.2) {
    await sleep(keep * 1000);
    this.pause();
    const value = await promise;
    await sleep(150);
    this.resume();
    return value;
  }

  async stop(tail = 0.5) {
    await sleep(tail * 1000);
    this.resume();
    const end = this.now() - this.cut;
    await this.session.send("Page.stopScreencast");
    await this.session.detach();
    fs.mkdirSync(CLIPS_DIR, { recursive: true });
    const out = path.join(CLIPS_DIR, `${this.name}.mp4`);
    encode(this.frames, end, out, this.dir);
    // Paragraph start times, in seconds from the first frame of the clip.
    const offset = this.frames[0].t - this.startedAt;
    const cues = (this.cues ?? [0]).map((c) => Math.max(c - offset, 0).toFixed(3));
    fs.writeFileSync(path.join(CLIPS_DIR, `${this.name}.cues`), cues.join("\n") + "\n");
    fs.rmSync(this.dir, { recursive: true, force: true });
    return out;
  }
}

// Encodes timed still frames to a constant frame rate H.264 clip at 1080p.
export function encode(frames, end, out, workDir) {
  if (!frames.length) throw new Error(`No frames recorded for ${out}`);
  const start = frames[0].t;
  const lines = ["ffconcat version 1.0"];
  frames.forEach((frame, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : end;
    lines.push(`file '${frame.file}'`, `duration ${Math.max(next - frame.t, 0.001).toFixed(4)}`);
  });
  // ffmpeg needs the last file twice; newer versions also give the repeat a
  // duration, so keep it to one frame and cut the output at the end.
  lines.push(`file '${frames.at(-1).file}'`, `duration ${(1 / FPS).toFixed(4)}`);
  const list = path.join(workDir, "frames.txt");
  fs.writeFileSync(list, lines.join("\n"));
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
    "-vf", `scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=white,fps=${FPS},format=yuv420p`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-tune", "stillimage",
    "-t", (end - start).toFixed(3), "-movflags", "+faststart", out,
  ]);
  console.log(`wrote ${path.relative(VIDEO_DIR, out)} (${(end - start).toFixed(1)}s)`);
}

// Moves the visible cursor to the centre of an element, then clicks it.
export async function click(page, locator, { pause = 350, steps = 22, position } = {}) {
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = box.x + (position ? position.x : box.width / 2);
  const y = box.y + (position ? position.y : box.height / 2);
  await page.mouse.move(x, y, { steps });
  await sleep(pause);
  await page.mouse.down();
  await sleep(60);
  await page.mouse.up();
  await sleep(pause);
}

export async function hover(page, locator, { pause = 500, steps = 22 } = {}) {
  await locator.waitFor({ state: "visible" });
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps });
  await sleep(pause);
}

export async function type(page, text, delay = 45) {
  await page.keyboard.type(text, { delay });
}

// Narration paragraphs (blank-line separated) pace each clip. Paragraph i is
// due once the spoken paragraphs before it have finished, measured from the
// files video/voice.sh writes. Without them, durations are estimated.
export const AUDIO_DIR = path.join(VIDEO_DIR, "audio");
export const WORDS_PER_SECOND = Number(process.env.WORDS_PER_SECOND || 2.7);
export const PARAGRAPH_GAP = Number(process.env.PARAGRAPH_GAP || 0.5);

export function narration(name) {
  const file = path.join(VIDEO_DIR, "narration", `${name}.txt`);
  return fs.readFileSync(file, "utf8").trim().split(/\n\s*\n/).map((p) => p.trim());
}

function paragraphDurations(name) {
  return narration(name).map((paragraph, i) => {
    const file = path.join(AUDIO_DIR, name, `${String(i + 1).padStart(2, "0")}.wav`);
    if (!fs.existsSync(file)) return paragraph.split(/\s+/).length / WORDS_PER_SECOND;
    const seconds = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    return Number(String(seconds).trim());
  });
}

Recorder.prototype.elapsed = function () {
  return (this.pausedAt ?? this.now()) - this.startedAt - this.cut;
};

// Waits until narration paragraph `index` can start: no earlier than its
// planned time, and never before the previous paragraph has been spoken. The
// moment it starts is kept as a cue, so combine.sh can lay each paragraph on
// the exact moment its action begins. Index past the end waits for the end of
// the narration.
Recorder.prototype.until = async function (index) {
  this.durations ??= paragraphDurations(this.name);
  this.cues ??= [0];
  const n = this.durations.length;
  const i = Math.min(index, n);
  const last = this.cues.length - 1;
  // Paragraphs skipped by the scene start right after the one before.
  for (let k = last + 1; k < i; k++) this.cues[k] = this.cues[k - 1] + this.durations[k - 1] + PARAGRAPH_GAP;
  const prev = i - 1;
  const due = prev < 0 ? 0 : this.cues[prev] + this.durations[prev] + PARAGRAPH_GAP;
  const wait = due - this.elapsed();
  if (wait > 0) await sleep(wait * 1000);
  if (i < n && this.cues[i] === undefined) this.cues[i] = this.elapsed();
};
