// Records the live demo clips against a fresh stack (n8n with no owner yet):
// by default the throwaway recording stack in compose.yaml, so your own n8n
// is never touched.
// The scenes depend on each other, so they always run in order. Pass scene
// names to record only those; the others still run, unrecorded and unpaced.
// Usage: node demos.mjs [scene-name ...]
import path from "node:path";
import { launch, Recorder, sleep, click, hover, type, VIDEO_DIR } from "./lib.mjs";

const N8N = process.env.N8N_URL || "http://localhost:28080";
const PAGE = process.env.PAGE_URL || "http://localhost:28081";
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

// Switches the node panel's input or output to the JSON view.
async function showJson(panel = "output") {
  const pane = testId(panel === "input" ? "ndv-input-panel" : "output-panel");
  await click(page, pane.getByTestId("radio-button-json"));
  await sleep(700);
}

// Opens the request body of the open node in the full expression editor.
async function openBody() {
  const body = testId("parameter-input-jsonBody");
  await body.scrollIntoViewIfNeeded();
  await hover(page, body, { pause: 300 });
  await click(page, body.getByTestId("expander"));
  await sleep(900);
}

async function closeBody() {
  await click(page, page.locator('.el-dialog:visible [class*="_close_"]').first());
  await sleep(500);
}

// Scrolls a JSON pane slowly, so a long output can be read.
async function scrollPane(panel, distance = 400) {
  const box = await testId(panel).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 15 });
  for (let moved = 0; moved < distance; moved += 40) {
    await page.mouse.wheel(0, 40);
    await sleep(60);
  }
}

async function openExecutions(nth) {
  await click(page, testId("radio-button-executions"));
  await sleep(1500);
  await click(page, page.locator('[data-test-id^="execution-details-"]').nth(nth));
  await sleep(2000);
}

// Selects `text` in a CodeMirror editor by dragging across it, as a person would.
async function selectText(editor, text) {
  const r = await editor.evaluate((root, text) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let full = "";
    while (walker.nextNode()) {
      nodes.push([walker.currentNode, full.length]);
      full += walker.currentNode.data;
    }
    const at = full.indexOf(text);
    if (at < 0) return null;
    const find = (pos) => {
      for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i][1] <= pos) return [nodes[i][0], pos - nodes[i][1]];
    };
    const range = document.createRange();
    range.setStart(...find(at));
    range.setEnd(...find(at + text.length));
    const rects = [...range.getClientRects()];
    const [a, b] = [rects[0], rects.at(-1)];
    return { x1: a.left + 1, y1: a.top + a.height / 2, x2: b.right - 1, y2: b.top + b.height / 2 };
  }, text);
  if (!r) throw new Error(`"${text}" is not in the editor.`);
  await page.mouse.move(r.x1, r.y1, { steps: 22 });
  await sleep(300);
  await page.mouse.down();
  await page.mouse.move(r.x2, r.y2, { steps: 30 });
  await page.mouse.up();
  await sleep(500);
}

async function setPath(path) {
  await click(page, page.locator("#path"));
  await page.keyboard.press("ControlOrMeta+a");
  await type(page, path, 70);
  await page.keyboard.press("Tab");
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

async function send(rec, { example, text, check }) {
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
  if (check) check(await replies.nth(before).innerText());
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
      await page.keyboard.press("ControlOrMeta+a");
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
      await page.keyboard.press("ControlOrMeta+a");
      await type(page, "workshop-1", 80);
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
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("Backspace");
      await type(page, '{ "reply": "You said: {{ $json.body.text }}" }', 70);
      await page.keyboard.press("Escape").catch(() => {});
      const expected = '{ "reply": "You said: {{ $json.body.text }}" }';
      if ((await editor.innerText()).trim() !== expected) {
        await page.keyboard.press("ControlOrMeta+a");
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
      await setPath("/webhook/workshop-1");
      await rec.until(2);
      await send(rec, { example: "Hello, n8n" });
    },
  },
  {
    name: "10b-demo-import-step2",
    async run(rec) {
      await newWorkflow();
      await importFile("step-2-local-model.json");
      await rec.until(1);
      await openNode("Webhook");
      await rec.until(2);
      await closePanel();
      await openNode("Ask Qwen");
      await rec.until(3);
      await openBody();
      await rec.until(4);
      await closeBody();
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
      await setPath("/webhook/workshop-2");
      await rec.until(1);
      await send(rec, { example: "Why is the sky blue?" });
    },
  },
  {
    name: "10d-demo-inspect-step2",
    before: () => openWorkflow("Step 2"),
    async run(rec) {
      await openExecutions(0);
      await rec.until(1);
      await openNode("Webhook");
      await showJson("output");
      await rec.until(2);
      await closePanel();
      await openNode("Ask Qwen");
      await showJson("input");
      await openBody();
      await rec.until(3);
      await closeBody();
      await showJson("output");
      await scrollPane("output-panel", 240);
      await rec.until(4);
      await closePanel();
      await openNode("Reply");
      await showJson("input");
      await rec.until(Infinity);
      await closePanel();
    },
  },
  {
    name: "10f-demo-hallucination",
    before: () => page.goto(PAGE),
    async run(rec) {
      await send(rec, {
        text: "Who won the 2024 Champions League final, and where was it played?",
        // The narration says the answer is wrong. Retake if Qwen got it right.
        check: (reply) => {
          if (/wembley/i.test(reply)) throw new Error(`Qwen answered correctly this time: ${reply}`);
        },
      });
      await rec.until(1);
      await hover(page, page.locator("#log .reply").last(), { pause: 600 });
      await rec.until(2);
    },
  },
  {
    name: "10g-demo-system-prompt",
    before: () => openWorkflow("Step 2"),
    async run(rec) {
      await openNode("Ask Qwen");
      await openBody();
      await rec.until(1);
      await selectText(testId("expression-modal-input").locator(".cm-content"),
        "You are a helpful, concise assistant. Answer in plain text.");
      await type(page, "You are a grumpy pirate. Answer in one short sentence.", 45);
      await sleep(800);
      await rec.until(2);
      await closeBody();
      await closePanel();
      await publish();
      await page.goto(PAGE);
      await sleep(800);
      await send(rec, { example: "Why is the sky blue?" });
      await rec.until(3);
    },
  },
  {
    name: "11b-demo-import-step3",
    async run(rec) {
      await newWorkflow();
      await importFile("step-3-action.json");
      await rec.until(1);
      await openNode("Ask Kev");
      await openBody();
      await rec.until(2);
      await closeBody();
      await closePanel();
      await openNode("Is it create_todo?");
      await rec.until(3);
      await closePanel();
      await openNode("Qwen extracts the task");
      await openBody();
      await rec.until(4);
      await closeBody();
      await closePanel();
      await openNode("Create the task");
      await sleep(1500);
      await closePanel();
      await hover(page, testId("canvas-node").filter({ hasText: "Reply: task created" }).first(), { pause: 1200 });
      await rec.until(5);
      for (const name of ["Ask Qwen", "Reply: answer"]) {
        await hover(page, testId("canvas-node").filter({ hasText: name }).first(), { pause: 1500 });
      }
    },
  },
  {
    name: "11c-demo-test-step3",
    async run(rec) {
      await publish();
      await page.goto(PAGE);
      await sleep(800);
      await setPath("/webhook/workshop-3");
      await rec.until(1);
      await send(rec, { example: "Add a task to water the plants" });
      await rec.until(2);
      await click(page, page.locator("#sidebar-toggle"));
      await rec.until(3);
      await send(rec, { text: "What is the tallest mountain in the world?" });
    },
  },
  {
    name: "11d-demo-inspect-step3",
    before: () => openWorkflow("Step 3"),
    async run(rec) {
      // The newest run is the plain question; the one before it created the task.
      await openExecutions(1);
      await rec.until(1);
      await openNode("Ask Kev");
      await showJson("output");
      await rec.until(2);
      await closePanel();
      await openNode("Is it create_todo?");
      await showJson("output");
      await rec.until(3);
      await closePanel();
      await openNode("Qwen extracts the task");
      await showJson("output");
      await rec.until(4);
      await closePanel();
      await openNode("Create the task");
      await showJson("output");
      await rec.until(5);
      await closePanel();
      await openNode("Reply: task created");
      await showJson("input");
      await rec.until(Infinity);
      await closePanel();
    },
  },
  {
    name: "13b-demo-executions",
    before: () => openWorkflow("Step 3"),
    async run(rec) {
      await openExecutions(0);
      await rec.until(1);
      for (const name of ["Ask Kev", "Ask Qwen", "Reply: answer"]) {
        await hover(page, testId("canvas-node").filter({ hasText: name }).first(), { pause: 900 });
      }
      await rec.until(2);
      await openNode("Ask Kev");
      await showJson("output");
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
      await page.evaluate(() => localStorage.setItem("path", "/webhook/workshop-3"));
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
