const $ = (id) => document.getElementById(id);

const app = document.querySelector(".app");
const toggle = $("sidebar-toggle");
const sidebarContent = $("task-content");
const indicator = $("task-indicator");
const debugControls = $("debug-controls");
const debugAddTask = $("debug-add-task");

if (new URLSearchParams(location.search).get("debug") === "1") {
    debugControls.hidden = false;
}

$("n8n").href = `${location.protocol}//${location.hostname}:18080`;

try {
    $("path").value = localStorage.getItem("path") || $("path").value;
} catch {}

$("path").addEventListener("change", () => {
    try {
        localStorage.setItem("path", $("path").value.trim());
    } catch {}
});

$("path").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        $("text").focus();
    }
});

for (const button of document.querySelectorAll("[data-example]")) {
    button.addEventListener("click", () => {
        $("text").value = button.dataset.example;
        $("text").focus();
    });
}

function setSidebarOpen(open, restoreFocus = false) {
    app.classList.toggle("sidebar-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute(
        "aria-label",
        open
            ? "Collapse tasks"
            : indicator.hidden
              ? "Open tasks"
              : "Open tasks, new tasks",
    );
    sidebarContent.setAttribute("aria-hidden", String(!open));
    sidebarContent.inert = !open;

    if (open) {
        indicator.hidden = true;
    } else if (restoreFocus) {
        toggle.focus({ preventScroll: true });
    }
}

toggle.addEventListener("click", () => {
    setSidebarOpen(toggle.getAttribute("aria-expanded") !== "true");
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && app.classList.contains("sidebar-open")) {
        setSidebarOpen(false, true);
    }
});

function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}

async function send(path, text) {
    if (!/^\/webhook(-test)?\/./.test(path)) {
        return {
            ok: false,
            message:
                "The webhook must start with /webhook/ or /webhook-test/.",
        };
    }
    const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
    });
    const raw = await response.text();
    let data = raw;
    try {
        data = JSON.parse(raw);
    } catch {}
    const first = Array.isArray(data) && data.length === 1 ? data[0] : data;
    const pretty =
        typeof data === "string" ? data : JSON.stringify(data, null, 2);
    if (!response.ok) {
        const hint =
            response.status === 404
                ? 'Check that the workflow is published and the webhook path matches. A test URL works only after you click "Execute workflow" in n8n.'
                : "Open the execution in n8n to see which step failed.";
        return {
            ok: false,
            message: `The request failed (${response.status}). ${hint}`,
            raw: pretty,
        };
    }
    if (typeof first?.reply === "string")
        return { ok: true, message: first.reply, raw: pretty };
    return {
        ok: true,
        message: pretty || "The workflow returned an empty response.",
    };
}

function waiting() {
    const reply = element("div", "", "reply waiting");
    const dots = element("span", "", "dots");
    dots.setAttribute("aria-hidden", "true");
    dots.append(element("i"), element("i"), element("i"));
    reply.append(
        dots,
        element("span", "Waiting for n8n. The first model reply can take a while."),
    );
    return reply;
}

function answer(result) {
    const reply = element("div", "", "reply");
    reply.append(element("p", result.message));
    if (result.raw) {
        const details = element("details");
        details.append(
            element("summary", "Raw response"),
            element("pre", result.raw),
        );
        reply.append(details);
    }
    return reply;
}

$("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = $("text").value.trim();
    if (!text || $("send").disabled) return;
    $("send").disabled = true;
    $("text").value = "";
    $("intro").hidden = true;
    const pending = waiting();
    const entry = element("article", "", "exchange");
    entry.append(element("p", text, "sent"), pending);
    $("log").append(entry);
    entry.scrollIntoView({ block: "nearest" });
    let result;
    try {
        result = await send($("path").value.trim(), text);
    } catch {
        result = {
            ok: false,
            message:
                "Could not reach the workshop page server. Run the startup script again.",
        };
    }
    if (!result.ok) {
        entry.classList.add("error");
        if (!$("text").value) $("text").value = text;
    }
    const reply = answer(result);
    pending.replaceWith(reply);
    reply.scrollIntoView({ block: "nearest" });
    $("send").disabled = false;
    refresh();
});

$("text").addEventListener("keydown", (event) => {
    if (
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.isComposing
    ) {
        event.preventDefault();
        $("form").requestSubmit();
    }
});

let shown = null;
let known = null;

async function refresh() {
    try {
        const response = await fetch("/tasks");
        if (!response.ok) throw new Error();
        const tasks = await response.json();
        const snapshot = JSON.stringify(tasks);
        if (snapshot === shown) return;

        const previous = known;
        const newTasks = previous
            ? tasks.filter((task) => !previous.has(task.id))
            : [];
        const focused = document.activeElement?.dataset.key;
        $("tasks").replaceChildren(...tasks.map((task) => row(task, previous)));
        if (focused) {
            document.querySelector(`[data-key="${focused}"]`)?.focus();
        }

        known = new Set(tasks.map((task) => task.id));
        if (newTasks.length && !app.classList.contains("sidebar-open")) {
            indicator.hidden = false;
            toggle.setAttribute("aria-label", "Open tasks, new tasks");
        }
        $("count").textContent = tasks.length
            ? `${tasks.filter((task) => task.completed).length} of ${tasks.length} done`
            : "";
        $("empty").textContent = "No tasks yet.";
        $("empty").hidden = tasks.length > 0;
        $("hint").hidden = tasks.length > 0;
        shown = snapshot;
    } catch {
        $("empty").textContent = "The todo API is not reachable.";
        $("empty").hidden = false;
        $("hint").hidden = true;
        shown = null;
    }
}

debugAddTask.addEventListener("click", async () => {
    debugAddTask.disabled = true;
    $("debug-status").textContent = "Adding task…";

    try {
        if (known === null) await refresh();
        const response = await fetch("/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                title: `Debug task ${new Date().toLocaleTimeString()}`,
            }),
        });
        if (!response.ok) throw new Error();
        $("debug-status").textContent = "Task added.";
        shown = null;
        await refresh();
    } catch {
        $("debug-status").textContent = "Could not add the debug task.";
    } finally {
        debugAddTask.disabled = false;
    }
});

async function change(id, method, body) {
    await fetch(`/tasks/${id}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
    }).catch(() => {});
    shown = null;
    refresh();
}

function cross() {
    const svg = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
    );
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", "M7 7l10 10M17 7 7 17");
    svg.append(path);
    return svg;
}

function row(task, previous) {
    const fresh = previous && !previous.has(task.id);
    const item = element(
        "li",
        "",
        [task.completed && "done", fresh && "fresh"]
            .filter(Boolean)
            .join(" "),
    );
    const tick = element("label", "", "tick");
    const box = element("input");
    box.type = "checkbox";
    box.checked = task.completed;
    box.dataset.key = `tick-${task.id}`;
    box.setAttribute("aria-label", `Completed: ${task.title}`);
    box.addEventListener("change", () =>
        change(task.id, "PATCH", { completed: box.checked }),
    );
    tick.append(box);
    const remove = element("button", "", "remove");
    remove.type = "button";
    remove.dataset.key = `remove-${task.id}`;
    remove.setAttribute("aria-label", `Delete: ${task.title}`);
    remove.append(cross());
    remove.addEventListener("click", () => change(task.id, "DELETE"));
    item.append(
        tick,
        element("span", task.title, "title"),
        element("span", `#${task.id}`, "id"),
        remove,
    );
    return item;
}

refresh();
setInterval(refresh, 3000);
