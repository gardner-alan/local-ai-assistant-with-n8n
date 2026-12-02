#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

OLLAMA_MINIMUM=0.40.19

step() { printf '\n==> %s\n' "$1"; }
fail() { printf '\nCannot continue: %s\n' "$1" >&2; exit 1; }

step 'Checking Docker and Ollama'
command -v docker >/dev/null || fail 'Install Docker: https://docs.docker.com/get-docker/'
docker compose version >/dev/null 2>&1 || fail 'Install Docker Compose: https://docs.docker.com/compose/install/'
docker info >/dev/null 2>&1 || fail 'Start Docker and wait until it is ready. On Linux, check that your user may run docker.'
command -v ollama >/dev/null || fail 'Install Ollama: https://ollama.com/download'
installed=$(ollama list) || fail 'Start Ollama, then run this again.'
version=$(ollama --version 2>/dev/null | sed -n 's/.*version is \([0-9.]*\).*/\1/p')
oldest=$(printf '%s\n' "$OLLAMA_MINIMUM" "$version" | sort -t. -k1,1n -k2,2n -k3,3n | head -n 1)
[ "$oldest" = "$OLLAMA_MINIMUM" ] || fail "Update Ollama to $OLLAMA_MINIMUM or later (found ${version:-unknown})."

step 'Getting models (the first run downloads about 3.3 GB)'
for model in $(<scripts/models.txt); do
  if awk -v name="$model" '$1 == name { found = 1 } END { exit !found }' <<<"$installed"; then
    echo "Already downloaded: $model"
  else
    ollama pull "$model" || fail "Could not download $model. Check your connection and run this again."
  fi
done
ollama create workshop-kev -f scripts/Kev.Modelfile || fail 'Could not create the workshop-kev model.'

step 'Starting containers (the first run downloads their images)'
docker compose up -d --wait --remove-orphans ||
  fail 'The containers did not start. If a port is in use, free ports 18080 and 18081. For details run: docker compose logs'

step 'Checking that n8n can reach Ollama'
docker compose exec -T n8n node -e "fetch('http://host.docker.internal:11434/api/version').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" ||
  fail 'n8n cannot reach Ollama. On Linux, set OLLAMA_HOST=0.0.0.0 for the Ollama service and restart it.'

step 'Adding speech (optional, runs outside Docker)'
speech=''
if bash scripts/audio.sh start; then
  speech='yes'
else
  echo 'Skipping speech. The rest of the workshop still works.'
fi

cat <<'READY'

Ready.
  Workshop page   http://localhost:18081
  n8n             http://localhost:18080

Use these addresses inside n8n:
  Ollama          http://host.docker.internal:11434
  Todo API        http://todo:8000/tasks
READY

if [ -n "$speech" ]; then
  cat <<'SPEECH'
  Whisper         POST http://host.docker.internal:18084/transcribe  (form field: file)
  Pocket TTS      POST http://host.docker.internal:18083/tts         (form field: text)
SPEECH
fi

if [ "$(uname)" = Darwin ]; then opener=open; else opener=xdg-open; fi
"$opener" http://localhost:18081 >/dev/null 2>&1 || true
