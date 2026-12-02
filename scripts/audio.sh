#!/usr/bin/env bash
# Optional speech services that run on the host, outside Docker:
#   Whisper (speech to text)    POST http://localhost:18084/transcribe  (form field "file")
#   Pocket TTS (text to speech) POST http://localhost:18083/tts         (form field "text")
# Usage: bash scripts/audio.sh start|stop|remove
set -uo pipefail
cd "$(dirname "$0")/.."

dir=audio
run=$dir/.run
venv=$dir/.venv
tts_port=18083
stt_port=18084
host=127.0.0.1
[ "$(uname)" = Linux ] && host=0.0.0.0

healthy() { curl -fs -m 2 "http://127.0.0.1:$1/health" >/dev/null 2>&1; }

launch() { # name port command...
  local name=$1 port=$2
  shift 2
  if healthy "$port"; then echo "Already running: $name"; return 0; fi
  nohup "$@" >"$run/$name.log" 2>&1 &
  echo $! >"$run/$name.pid"
}

wait_for() { # name port
  local i
  for i in $(seq 1 90); do
    healthy "$2" && { echo "Ready: $1"; return 0; }
    sleep 2
  done
  echo "$1 did not start. See $run/$1.log" >&2
  return 1
}

stop() {
  local pidfile pid
  for pidfile in "$run"/*.pid; do
    [ -e "$pidfile" ] || continue
    pid=$(<"$pidfile")
    kill "$pid" 2>/dev/null || true
    rm -f "$pidfile"
  done
}

case "${1:-}" in
  start)
    command -v uv >/dev/null || { echo 'Install uv to add speech: https://docs.astral.sh/uv/getting-started/installation/' >&2; exit 1; }
    mkdir -p "$run"
    [ -x "$venv/bin/python" ] || uv venv --python 3.12 "$venv" -q || exit 1
    uv pip install -q --python "$venv/bin/python" -r "$dir/requirements.txt" || exit 1
    launch pocket-tts "$tts_port" "$venv/bin/pocket-tts" serve --host "$host" --port "$tts_port"
    launch whisper "$stt_port" "$venv/bin/python" "$dir/whisper_server.py" --host "$host" --port "$stt_port"
    echo 'Loading speech models (the first run downloads them)'
    wait_for pocket-tts "$tts_port" && wait_for whisper "$stt_port"
    ;;
  stop) stop ;;
  remove) stop; rm -rf "$venv" "$run" ;;
  *) echo 'Usage: bash scripts/audio.sh start|stop|remove' >&2; exit 2 ;;
esac
