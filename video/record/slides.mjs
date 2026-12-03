// Records one clip per slide. Fragments reveal as the matching narration
// paragraph starts. Usage: node slides.mjs [scene-name ...]
import { spawn } from "node:child_process";
import path from "node:path";
import { launch, Recorder, sleep, VIDEO_DIR, narration } from "./lib.mjs";

const SLIDES = [
  ["01-title", 0], ["02-building", 1], ["03-finished-experience", 2],
  ["04-participation", 3], ["05-setup", 4], ["06-models", 5],
  ["07-architecture", 6], ["08-n8n-setup", 7], ["09-webhook", 8],
  ["10-local-model", 9], ["11-action", 10], ["12-workflow", 11],
  ["13-troubleshooting", 12], ["14-next-steps", 13], ["99-closing", 0],
];

const only = process.argv.slice(2);
const server = spawn("python3", [path.join(VIDEO_DIR, "../presentation/serve.py"), "--port", "8765"], { stdio: "ignore" });
await sleep(800);
const { browser, page } = await launch({ cursor: false });
try {
  for (const [name, index] of SLIDES) {
    if (only.length && !only.includes(name)) continue;
    await page.goto(`http://127.0.0.1:8765/#/${index}`);
    await page.waitForFunction(() => window.Reveal?.isReady?.());
    await page.evaluate(() => Reveal.configure({ controls: false, progress: false }));
    await page.evaluate(() => document.fonts.ready);
    await sleep(1200);
    const recorder = new Recorder(page, name);
    await recorder.start();
    const paragraphs = narration(name).length;
    for (let i = 1; i < paragraphs; i++) {
      await recorder.until(i);
      if (!(await page.evaluate(() => Reveal.availableFragments().next))) break;
      await page.evaluate(() => Reveal.nextFragment());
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
