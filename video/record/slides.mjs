// Records one clip per slide. Fragments reveal as the matching narration
// paragraph starts. Usage: node slides.mjs [scene-name ...]
import { spawn } from "node:child_process";
import path from "node:path";
import { launch, Recorder, sleep, VIDEO_DIR, narration } from "./lib.mjs";

// Scene name and the id of its slide section.
const SLIDES = [
  ["01-title", "title"], ["02-building", "building"], ["03-finished-experience", "finished-experience"],
  ["04-participation", "participation"], ["05-setup", "setup"], ["06-models", "models"],
  ["07-architecture", "architecture"], ["08-n8n-setup", "n8n-setup"], ["09-webhook", "webhook"],
  ["10-local-model", "local-model"], ["10e-prompts", "prompts"], ["11-action", "action"],
  ["12-workflow", "workflow"], ["13-troubleshooting", "troubleshooting"],
  ["14-next-steps", "next-steps"], ["99-closing", "title"],
];

const only = process.argv.slice(2);
const server = spawn("python3", [path.join(VIDEO_DIR, "../presentation/serve.py"), "--port", "8765"], { stdio: "ignore" });
await sleep(800);
const { browser, page } = await launch({ cursor: false });
try {
  for (const [name, id] of SLIDES) {
    if (only.length && !only.includes(name)) continue;
    await page.goto(`http://127.0.0.1:8765/#/${id}`);
    await page.waitForFunction(() => window.Reveal?.isReady?.());
    await page.evaluate(() => Reveal.configure({ controls: false, progress: false }));
    await page.evaluate(() => document.fonts.ready);
    await sleep(1200);
    const recorder = new Recorder(page, name);
    await recorder.start();
    const paragraphs = narration(name).length;
    for (let i = 1; i < paragraphs; i++) {
      await recorder.until(i);
      if (await page.evaluate(() => Reveal.availableFragments().next)) await page.evaluate(() => Reveal.nextFragment());
    }
    // Reveal anything the narration did not reach.
    while (await page.evaluate(() => Reveal.availableFragments().next)) {
      await sleep(600);
      await page.evaluate(() => Reveal.nextFragment());
    }
    await recorder.until(Infinity);
    await recorder.stop(0.8);
  }
} finally {
  await browser.close();
  server.kill();
}
