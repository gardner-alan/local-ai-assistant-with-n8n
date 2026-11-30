import json
import re
import sqlite3
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

DATABASE = "/data/tasks.db"
MAX_BODY = 16_384


def query(sql, args=()):
    with closing(sqlite3.connect(DATABASE)) as db, db:
        db.row_factory = sqlite3.Row
        rows = db.execute(sql, args).fetchall()
    return [{**row, "completed": bool(row["completed"])} for row in rows]


def parse_fields(body):
    if not isinstance(body, dict):
        raise ValueError("Send a JSON object.")
    fields = {}
    if "title" in body:
        title = body["title"]
        if not isinstance(title, str) or not 0 < len(title.strip()) <= 200:
            raise ValueError("title must be text of 1 to 200 characters.")
        fields["title"] = title.strip()
    if "completed" in body:
        if not isinstance(body["completed"], bool):
            raise ValueError("completed must be true or false.")
        fields["completed"] = body["completed"]
    return fields


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, value):
        raw = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def read_fields(self):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= MAX_BODY:
            raise ValueError("Send a JSON body smaller than 16 KB.")
        try:
            body = json.loads(self.rfile.read(size))
        except ValueError:
            raise ValueError("The body is not valid JSON.") from None
        return parse_fields(body)

    def route(self):
        path = urlsplit(self.path).path.rstrip("/")
        if path == "/health" and self.command == "GET":
            return 200, {"ok": True}
        match = re.fullmatch(r"/tasks(?:/([0-9]{1,15}))?", path)
        if not match:
            return 404, {"error": "Not found."}
        task_id = match.group(1)

        if task_id is None:
            if self.command == "GET":
                return 200, query("SELECT * FROM tasks ORDER BY id")
            if self.command == "POST":
                fields = self.read_fields()
                if "title" not in fields:
                    raise ValueError("A new task needs a title.")
                [task] = query(
                    "INSERT INTO tasks (title, completed) VALUES (?, ?) RETURNING *",
                    (fields["title"], fields.get("completed", False)),
                )
                return 201, task
            return 405, {"error": "Use GET or POST on /tasks."}

        if self.command == "GET":
            rows = query("SELECT * FROM tasks WHERE id = ?", (task_id,))
        elif self.command == "PATCH":
            fields = self.read_fields()
            if not fields:
                raise ValueError("Send title, completed, or both.")
            rows = query(
                "UPDATE tasks SET title = COALESCE(?, title), "
                "completed = COALESCE(?, completed) WHERE id = ? RETURNING *",
                (fields.get("title"), fields.get("completed"), task_id),
            )
        elif self.command == "DELETE":
            rows = query("DELETE FROM tasks WHERE id = ? RETURNING *", (task_id,))
        else:
            return 405, {"error": "Use GET, PATCH or DELETE on a task."}
        if not rows:
            return 404, {"error": f"No task has id {task_id}."}
        return 200, rows[0]

    def handle_api(self):
        try:
            status, value = self.route()
        except ValueError as error:
            status, value = 400, {"error": str(error)}
        self.reply(status, value)

    do_GET = do_POST = do_PATCH = do_DELETE = handle_api


if __name__ == "__main__":
    query(
        "CREATE TABLE IF NOT EXISTS tasks ("
        "id INTEGER PRIMARY KEY AUTOINCREMENT, "
        "title TEXT NOT NULL, "
        "completed INTEGER NOT NULL DEFAULT 0)"
    )
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
