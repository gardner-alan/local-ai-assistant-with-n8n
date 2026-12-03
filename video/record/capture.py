"""Run a command in a pseudo terminal and save its output with timings as JSON.

Usage: python3 capture.py OUT.json COLS ROWS -- command [args...]
"""
import fcntl, json, os, pty, select, struct, sys, termios, time

out, cols, rows = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
command = sys.argv[sys.argv.index("--") + 1:]
pid, fd = pty.fork()
if pid == 0:
    os.environ["TERM"] = "xterm-256color"
    os.execvp(command[0], command)
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
start, chunks = time.time(), []
while True:
    ready, _, _ = select.select([fd], [], [], 1)
    if not ready:
        continue
    try:
        data = os.read(fd, 65536)
    except OSError:
        break
    if not data:
        break
    chunks.append([round(time.time() - start, 3), data.decode("utf-8", "replace")])
    sys.stdout.write(data.decode("utf-8", "replace"))
    sys.stdout.flush()
_, status = os.waitpid(pid, 0)
json.dump({"cols": cols, "rows": rows, "chunks": chunks}, open(out, "w"))
sys.exit(os.waitstatus_to_exitcode(status))
