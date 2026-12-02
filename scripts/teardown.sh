#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { printf '\nCannot continue: %s\n' "$1" >&2; exit 1; }
usage() { echo 'Usage: bash scripts/teardown.sh [--reset|--all]' >&2; exit 2; }

[ "$#" -le 1 ] || usage
mode=${1:-}
case "$mode" in '' | --reset | --all) ;; *) usage ;; esac

docker info >/dev/null 2>&1 || fail 'Start Docker, then run this again.'
if [ "$mode" = --all ]; then
  installed=$(ollama list) || fail 'Start Ollama, then run this again. Nothing changed.'
fi

if [ -n "$mode" ]; then
  echo 'This permanently deletes your n8n account, workflows, credentials and tasks.'
  if [ "$mode" = --all ]; then
    echo 'It also deletes the workshop Docker images and these Ollama models, even if other projects use them:'
    echo '  workshop-kev'
    sed 's/^/  /' scripts/models.txt
  fi
  printf 'Type delete to continue: '
  read -r answer || answer=''
  [ "$answer" = delete ] || { echo 'Cancelled. Nothing changed.'; exit 0; }
fi

bash scripts/audio.sh stop

case "$mode" in
  '')
    docker compose down --remove-orphans
    echo 'Stopped. Your n8n data and tasks are kept. Run the startup script to continue.'
    ;;
  --reset)
    docker compose down --remove-orphans --volumes
    echo 'Reset. Models and images are kept, so the next startup is quick.'
    ;;
  --all)
    docker compose down --remove-orphans --volumes --rmi all
    for model in workshop-kev:latest $(cat scripts/models.txt); do
      if awk -v name="$model" '$1 == name { found = 1 } END { exit !found }' <<<"$installed"; then
        ollama rm "$model"
      fi
    done
    bash scripts/audio.sh remove
    echo 'Removed the workshop data, images and models. Docker and Ollama are still installed.'
    ;;
esac
