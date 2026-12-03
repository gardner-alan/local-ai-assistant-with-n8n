#!/usr/bin/env bash
# Make draft narration with the workshop's own Pocket TTS server, so you can
# check timing before recording a real voice. Start it first with
# `bash scripts/audio.sh start`.
#
# Usage: video/draft-voice.sh [AUDIO_DIR]   (default: video/audio)
# Each paragraph is spoken separately and joined with a short pause.
set -euo pipefail
cd "$(dirname "$0")"

audio_dir=${1:-audio}
tts=${TTS_URL:-http://127.0.0.1:18083/tts}
pause=0.6
mkdir -p "$audio_dir"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

ffmpeg -nostdin -loglevel error -y -f lavfi -i anullsrc=r=24000:cl=mono -t "$pause" "$work/pause.wav"
for script in narration/*.txt; do
  name=$(basename "$script" .txt)
  : >"$work/list.txt"
  i=0
  # Paragraphs are separated by blank lines.
  while IFS= read -r -d $'\0' paragraph; do
    [ -n "$paragraph" ] || continue
    i=$((i + 1))
    curl -fsS -o "$work/raw.wav" -F "text=$paragraph" "$tts"
    ffmpeg -nostdin -loglevel error -y -i "$work/raw.wav" -ar 24000 -ac 1 "$work/$i.wav"
    printf "file '%s'\nfile '%s'\n" "$work/$i.wav" "$work/pause.wav" >>"$work/list.txt"
  done < <(awk 'BEGIN { RS = ""; ORS = "\0" } { gsub(/\n/, " "); print }' "$script")
  ffmpeg -nostdin -loglevel error -y -f concat -safe 0 -i "$work/list.txt" "$audio_dir/$name.wav"
  echo "Wrote $audio_dir/$name.wav"
done
