// Records the live demo clips against a fresh stack (n8n with no owner yet).
// The scenes depend on each other, so they always run in order. Pass scene
// names to record only those; the others still run, unrecorded and unpaced.
// Usage: node demos.mjs [scene-name ...]
import path from "node:path";
import { launch, Recorder, sleep, click, hover, type, VIDEO_DIR } from "./lib.mjs";

const N8N = "http://localhost:18080";
const PAGE = "http://localhost:18081";
const WORKFLOWS = path.join(VIDEO_DIR, "../n8n-workflows");
// --from=NAME skips the scenes before NAME, for a stack they already ran on.
const from = process.argv.find((a) => a.startsWith("--from="))?.slice(7);
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));

const { browser, page } = await launch();

// Stand-in recorder for scenes that run only to build state.
const quiet = { until: async () => {}, trim: (p) => p, start: async () => {}, stop: async () => {} };

// --- n8n helpers -----------------------------------------------------------

const testId = (id) => page.getByTestId(id);

async function dblclick(locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 22 });
  await sleep(300);
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(900);
}

async function chooseOption(field, option) {
  await click(page, testId(field));
  await sleep(400);
  await click(page, page.locator(".el-select-dropdown__item:visible", { hasText: option }).first());
}

async function closePanel() {
  await click(page, testId("ndv-close-button"));
  await sleep(500);
}

async function openNode(name, linger = 0) {
  await dblclick(testId("canvas-node").filter({ hasText: name }).first());
  if (linger) await sleep(linger);
}

async function openWorkflow(name) {
  await page.goto(`${N8N}/home/workflows`);
  await click(page, testId("workflow-card-name").filter({ hasText: name }).first());
  await testId("canvas").waitFor();
  await sleep(1000);
}

async function publish() {
  await click(page, testId("workflow-open-publish-modal-button"));
  await sleep(600);
  await click(page, testId("workflow-publish-button"));
  await sleep(1200);
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await click(page, gotIt);
  await sleep(600);
  // n8n offers a production checklist after a few publishes.
  const ignore = page.getByText("Ignore for all workflows");
  if (await ignore.isVisible().catch(() => false)) {
    await click(page, ignore);
    await sleep(500);
    await click(page, page.locator("[role=dialog]:visible").getByRole("button", { name: "Ignore for all workflows" }));
    await sleep(500);
  }
}

async function unpublish() {
  await click(page, testId("version-menu-button"));
  await sleep(500);
  await click(page, page.getByRole("menuitem", { name: /Unpublish/ }));
  await sleep(700);
  const confirm = page.locator("[role=dialog]:visible button", { hasText: /^Unpublish$/ });
  if (await confirm.isVisible().catch(() => false)) await click(page, confirm);
  await sleep(800);
}

async function newWorkflow() {
  await page.goto(`${N8N}/home/workflows`);
  await sleep(800);
  await click(page, page.getByRole("button", { name: "Create workflow" }).first());
  await testId("canvas").waitFor();
  await sleep(900);
}

async function importFile(file) {
  await click(page, testId("workflow-menu"));
  await sleep(300);
  await hover(page, page.getByRole("menuitem", { name: "Import" }));
  const chooser = page.waitForEvent("filechooser");
  await click(page, page.getByRole("menuitem", { name: "From file" }));
  await (await chooser).setFiles(path.join(WORKFLOWS, file));
  await sleep(2000);
}

// --- workshop page helpers -------------------------------------------------

async function send(rec, { example, text }) {
  const replies = page.locator("#log .reply:not(.waiting)");
  const before = await replies.count();
  if (example) await click(page, page.locator(`[data-example="${example}"]`));
  if (text) {
    await click(page, page.locator("#text"));
    await type(page, text, 55);
  }
  await sleep(500);
  await click(page, page.locator("#send"));
  await rec.trim(replies.nth(before).waitFor({ timeout: 600_000 }), 2);
  // A failed request would put an error on screen; that take is unusable.
  if (await page.locator("#log .error").count()) throw new Error("The workshop page showed a failed request.");
  await sleep(600);
}

// --- scenes ------------------------------------------------------------------

const SCENES = [
  {
    name: "08b-demo-n8n-account",
    before: () => page.goto(`${N8N}/setup`),
    async run(rec) {
      await click(page, page.locator("input[name=email]"));
      await type(page, "you@example.com");
      await click(page, page.locator("input[name=firstName]"));
      await type(page, "Workshop");
      await click(page, page.locator("input[name=lastName]"));
      await type(page, "Host");
      await click(page, page.locator("input[name=password]"));
      await type(page, "Workshop1234");
      await rec.until(1);
      await click(page, page.getByRole("button", { name: "Next" }));
      await sleep(2500);
      await click(page, testId("project-home-menu-item"));
      await sleep(1200);
      await click(page, testId("new-workflow-card"));
      await testId("canvas").waitFor();
      await rec.until(2);
      await page.mouse.move(700, 300, { steps: 25 });
    },
  },
  {
    name: "09b-demo-webhook-node",
    async run(rec) {
      await click(page, testId("inline-edit-preview").first());
      await page.keyboard.press("Control+a");
      await type(page, "Step 1 - Make the webhook reply");
      await page.keyboard.press("Enter");
      await rec.until(1);
      await click(page, testId("canvas-plus-button"));
      await sleep(500);
      await type(page, "Webhook", 80);
      await sleep(700);
      await click(page, testId("node-creator-node-item").filter({ hasText: /^Webhook/ }).first());
      await testId("parameter-input-httpMethod").waitFor();
      await rec.until(2);
      await chooseOption("parameter-input-httpMethod", /^POST$/);
      await click(page, testId("parameter-input-path").locator("input"));
      await page.keyboard.press("Control+a");
      await type(page, "workshop", 80);
      await rec.until(3);
      await chooseOption("parameter-input-responseMode", "Respond to Webhook");
    },
  },
  {
    name: "09c-demo-respond-node",
    async run(rec) {
      await closePanel();
      await click(page, testId("canvas-handle-plus").first());
      await sleep(500);
      await type(page, "Respond to Webhook", 60);
      await sleep(700);
      await click(page, testId("node-creator-node-item").filter({ hasText: "Respond to Webhook" }).first());
      await testId("parameter-input-respondWith").waitFor();
      await rec.until(1);
      await chooseOption("parameter-input-respondWith", /^JSON/);
      await hover(page, testId("parameter-input-responseBody"));
      await click(page, testId("responseBody-parameter-input-options-container").getByTestId("radio-button-expression"));
      const editor = testId("parameter-input-responseBody").locator(".cm-content");
      await click(page, editor);
      await page.keyboard.press("Control+a");
      await page.keyboard.press("Backspace");
      await type(page, '{ "reply": "You said: {{ $json.body.text }}" }', 70);
      await page.keyboard.press("Escape").catch(() => {});
      const expected = '{ "reply": "You said: {{ $json.body.text }}" }';
      if ((await editor.innerText()).trim() !== expected) {
        await page.keyboard.press("Control+a");
        await page.keyboard.insertText(expected);
      }
      await hover(page, page.getByText("Result").first(), { pause: 400 });
      await rec.until(Infinity);
      await closePanel();
    },
  },
  {
    name: "09d-demo-publish-test",
    async run(rec) {
      await publish();
      await rec.until(1);
      await page.goto(PAGE);
      await sleep(1000);
      await click(page, page.locator("#path"));
      await page.keyboard.press("Control+a");
      await type(page, "/webhook/workshop", 70);
      await page.keyboard.press("Tab");
      await rec.until(2);
      await send(rec, { example: "Hello, n8n" });
    },
  },
  {
    name: "10b-demo-import-step2",
    before: () => openWorkflow("Step 1"),
    async run(rec) {
      await unpublish();
      await rec.until(1);
      await newWorkflow();
      await importFile("step-2-local-model.json");
      await rec.until(2);
      await openNode("Webhook");
      await rec.until(3);
      await closePanel();
      await openNode("Ask Qwen");
      await rec.until(4);
      await closePanel();
      await openNode("Reply");
      await rec.until(Infinity);
      await closePanel();
    },
  },
  {
    name: "10c-demo-test-step2",
    async run(rec) {
      await publish();
      await page.goto(PAGE);
      await sleep(800);
      await rec.until(1);
      await send(rec, { example: "Why is the sky blue?" });
    },
  },
  {
    name: "11b-demo-import-step3",
    async run(rec) {
      await newWorkflow();
      await importFile("step-3-action.json");
      await rec.until(1);
      await openNode("Ask Kev");
      await rec.until(2);
      await closePanel();
      await openNode("Is it create_todo?");
      await rec.until(3);
      await closePanel();
      for (const name of ["Qwen extracts the task", "Create the task", "Reply: task created"]) {
        await hover(page, testId("canvas-node").filter({ hasText: name }).first(), { pause: 1500 });
      }
      await rec.until(4);
      for (const name of ["Ask Qwen", "Reply: answer"]) {
        await hover(page, testId("canvas-node").filter({ hasText: name }).first(), { pause: 1500 });
      }
    },
  },
  {
    name: "11c-demo-test-step3",
    before: () => openWorkflow("Step 2"),
    async run(rec) {
      await unpublish();
      await openWorkflow("Step 3");
      await publish();
      await page.goto(PAGE);
      await sleep(800);
      await rec.until(1);
      await send(rec, { example: "Add a task to water the plants" });
      await rec.until(2);
      await click(page, page.locator("#sidebar-toggle"));
      await rec.until(3);
      await send(rec, { text: "What is the tallest mountain in the world?" });
    },
  },
  {
    name: "13b-demo-executions",
    before: () => openWorkflow("Step 3"),
    async run(rec) {
      await click(page, testId("radio-button-executions"));
      await sleep(1500);
      await rec.until(1);
      // The newest run is the plain question; the one before it created the task.
      await click(page, page.locator('[data-test-id^="execution-details-"]').nth(1));
      await sleep(2000);
      await rec.until(2);
      await openNode("Ask Kev");
      const choice = testId("output-panel").getByText("create_todo").first();
      if (await choice.isVisible().catch(() => false)) await choice.hover();
    },
  },
  {
    name: "14b-demo-audio",
    async run(rec) {
      await newWorkflow();
      await importFile("step-4-audio.json");
      await publish();
      await rec.until(1);
      for (const name of ["Transcribe", "Ask Kev", "Reply text", "Speak"]) {
        await hover(page, testId("canvas-node").filter({ hasText: name }).first(), { pause: 1600 });
      }
    },
  },
  {
    name: "03b-demo-finished",
    async before() {
      for (const task of await (await fetch(`${PAGE}/tasks`)).json()) {
        await fetch(`${PAGE}/tasks/${task.id}`, { method: "DELETE" });
      }
      await page.goto(PAGE);
      await page.evaluate(() => localStorage.setItem("path", "/webhook/workshop"));
      await page.reload();
      await sleep(1500);
    },
    async run(rec) {
      await hover(page, page.locator(".intro"), { pause: 600 });
      await hover(page, page.locator("#sidebar-toggle"), { pause: 600 });
      await rec.until(1);
      await send(rec, { example: "Hello, n8n" });
      await rec.until(2);
      await send(rec, { text: "Why is the sky blue?" });
      await rec.until(3);
      await send(rec, { text: "Add a task to water the plants" });
      await hover(page, page.locator("#sidebar-toggle"), { pause: 800 });
      await rec.until(4);
      await click(page, page.locator("#sidebar-toggle"));
      await sleep(1500);
      await click(page, page.locator("#tasks .tick").first());
      await sleep(1500);
    },
  },
];

if (from) {
  await page.goto(`${N8N}/signin`);
  await page.locator("input[type=email]").fill("you@example.com");
  await page.locator("input[type=password]").fill("Workshop1234");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"));
}
const start = from ? SCENES.findIndex((s) => s.name === from) : 0;

try {
  for (const scene of SCENES.slice(start)) {
    const record = !only.length || only.includes(scene.name);
    console.log(`${record ? "recording" : "running"} ${scene.name}`);
    if (scene.before) await scene.before();
    await sleep(400);
    const rec = record ? new Recorder(page, scene.name) : quiet;
    await rec.start();
    await scene.run(rec);
    await rec.until(Infinity);
    await rec.stop(1);
  }
} catch (error) {
  await page.screenshot({ path: path.join(VIDEO_DIR, "record", "failure.png") });
  throw error;
} finally {
  await browser.close();
}
