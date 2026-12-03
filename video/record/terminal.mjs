// Replays captured terminal sessions (see capture.py) in xterm.js and records
// them. Output that contains a scene's marker waits for its narration
// paragraph. Usage: node terminal.mjs [scene-name ...]
import fs from "node:fs";
import path from "node:path";
import { launch, Recorder, sleep } from "./lib.mjs";

const HERE = import.meta.dirname;
const SCENES = [
  {
    name: "05b-demo-startup",
    cast: "startup.json",
    title: "local-ai-assistant-with-n8n",
    command: "./scripts/startup.sh",
    // Paragraph i starts when output containing markers[i - 1] arrives.
    markers: ["==> Getting models", "==> Starting containers", "==> Adding speech", "Ready."],
  },
  {
    name: "14c-demo-audio-curl",
    cast: "audio.json",
    title: "local-ai-assistant-with-n8n",
    command: "curl -s http://localhost:18080/webhook/workshop-audio -F file=@question.wav | jq '.audio |= .[:40] + \"...\"'",
    markers: [],
  },
];

const only = process.argv.slice(2);
const { browser, page } = await launch({ cursor: false });
try {
  for (const scene of SCENES) {
    if (only.length && !only.includes(scene.name)) continue;
    const cast = JSON.parse(fs.readFileSync(path.join(HERE, "casts", scene.cast), "utf8"));
    const query = new URLSearchParams({ cols: cast.cols, rows: cast.rows, title: scene.title });
    await page.goto(`file://${HERE}/terminal.html?${query}`);
    await page.evaluate(() => document.fonts.ready);
    await sleep(500);
    const recorder = new Recorder(page, scene.name);
    await recorder.start();
    const write = (data) => page.evaluate((d) => window.write(d), data);
    await write("\x1b[1;32m$\x1b[0m ");
    await sleep(800);
    await page.evaluate(() => term.focus());
    for (const ch of scene.command) {
      await write(ch);
      await sleep(30 + Math.random() * 40);
    }
    await sleep(500);
    await write("\r\n");
    let previous = 0;
    let marker = 0;
    for (const [t, data] of cast.chunks) {
      // Keep short gaps, shorten long waits (downloads, model loading).
      const gap = t - previous;
      previous = t;
      await sleep(Math.min(gap, gap > 2 ? 1.2 : gap) * 1000);
      while (marker < scene.markers.length && data.includes(scene.markers[marker])) {
        marker++;
        await recorder.until(marker);
      }
      await write(data);
    }
    await write("\x1b[1;32m$\x1b[0m ");
    await recorder.until(Infinity);
    await recorder.stop(1.5);
  }
} finally {
  await browser.close();
}
