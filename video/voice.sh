#!/usr/bin/env bash
# Speak each narration paragraph with the workshop's own Pocket TTS server.
# Start it first with `bash scripts/audio.sh start`.
#
# Usage: video/voice.sh [AUDIO_DIR]   (default: video/audio)
#   VOICE    a Pocket TTS voice (default: charles, a British male voice)
#   TTS_URL  the server (default: http://127.0.0.1:18083/tts)
#
# Writes AUDIO_DIR/<scene>/01.wav, 02.wav, ..., one per paragraph. Each
# paragraph is kept with its text, so a second run only speaks paragraphs whose
# text or voice changed. The recorder reads these files to pace the clips.
set -euo pipefail
cd "$(dirname "$0")"

audio_dir=${1:-audio}
tts=${TTS_URL:-http://127.0.0.1:18083/tts}
voice=${VOICE:-charles}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

for script in narration/*.txt; do
  name=$(basename "$script" .txt)
  out="$audio_dir/$name"
  mkdir -p "$out"
  rm -f "$work"/p*.txt
  # Paragraphs are separated by blank lines. Write each to its own file.
  awk -v dir="$work" 'BEGIN { RS = "" } {
    gsub(/\n/, " "); file = sprintf("%s/p%02d.txt", dir, NR); print > file; close(file)
  }' "$script"
  count=0
  for paragraph in "$work"/p*.txt; do
    count=$((count + 1))
    target=$(printf '%s/%02d' "$out" "$count")
    printf 'voice: %s\n%s' "$voice" "$(cat "$paragraph")" >"$paragraph.key"
    if [ -f "$target.wav" ] && cmp -s "$paragraph.key" "$target.txt"; then continue; fi
    curl -fsS -o "$work/raw.wav" --form-string "text=$(cat "$paragraph")" --form-string "voice_url=$voice" "$tts"
    ffmpeg -nostdin -loglevel error -y -i "$work/raw.wav" -ar 24000 -ac 1 "$target.wav"
    cp "$paragraph.key" "$target.txt"
    echo "Spoke $target.wav"
  done
  # Drop paragraphs the script no longer has.
  for stale in "$out"/*.wav; do
    number=$(basename "$stale" .wav)
    [ "$((10#$number))" -le "$count" ] || rm -f "$stale" "$out/$number.txt"
  done
done
