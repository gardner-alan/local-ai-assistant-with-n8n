#!/usr/bin/env bash
# Combine the silent scene clips with narration audio into one MP4.
#
# Usage: video/combine.sh [AUDIO_DIR] [OUTPUT]
#   AUDIO_DIR  folder with one audio file per scene, named after the narration
#              file: 01-title.wav, 02-building.mp3, ... (default: video/audio)
#   OUTPUT     the finished video (default: video/workshop.mp4)
#
# Each scene lasts as long as the longer of its clip and its narration. When
# the narration is longer, the clip holds its last frame. When the clip is
# longer, silence fills the gap. Scenes without audio stay silent.
set -euo pipefail
cd "$(dirname "$0")"

audio_dir=${1:-audio}
output=${2:-workshop.mp4}
lead=0.4  # seconds of picture before the narration starts
tail=0.8  # seconds of picture after the narration ends

command -v ffmpeg >/dev/null || { echo 'Install ffmpeg first.' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

duration() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"; }
find_audio() {
  local ext
  for ext in wav mp3 m4a flac ogg opus aac; do
    [ -f "$audio_dir/$1.$ext" ] && { echo "$audio_dir/$1.$ext"; return; }
  done
  return 0 # no audio for this scene is fine
}

: >"$work/list.txt"
missing=0
for clip in clips/*.mp4; do
  name=$(basename "$clip" .mp4)
  segment="$work/$name.mp4"
  video_len=$(duration "$clip")
  audio=$(find_audio "$name")
  if [ -n "$audio" ]; then
    audio_len=$(duration "$audio")
    total=$(awk -v v="$video_len" -v a="$audio_len" -v l="$lead" -v t="$tail" \
      'BEGIN { n = a + l + t; printf "%.3f", (n > v ? n : v) }')
    delay=$(awk -v l="$lead" 'BEGIN { printf "%d", l * 1000 }')
    printf '%-28s clip %6.1fs  audio %6.1fs  ->  %6.1fs\n' "$name" "$video_len" "$audio_len" "$total"
    ffmpeg -nostdin -loglevel error -y -i "$clip" -i "$audio" -filter_complex \
      "[0:v]tpad=stop_mode=clone:stop_duration=$total,setpts=PTS-STARTPTS[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,adelay=$delay:all=1,apad[a]" \
      -map '[v]' -map '[a]' -t "$total" \
      -c:v libx264 -preset medium -crf 18 -tune stillimage -pix_fmt yuv420p -r 30 \
      -c:a aac -b:a 192k "$segment"
  else
    missing=$((missing + 1))
    printf '%-28s clip %6.1fs  no audio, kept silent\n' "$name" "$video_len"
    ffmpeg -nostdin -loglevel error -y -i "$clip" -f lavfi -i anullsrc=r=48000:cl=stereo \
      -map 0:v -map 1:a -t "$video_len" \
      -c:v libx264 -preset medium -crf 18 -tune stillimage -pix_fmt yuv420p -r 30 \
      -c:a aac -b:a 192k "$segment"
  fi
  echo "file '$segment'" >>"$work/list.txt"
done

ffmpeg -nostdin -loglevel error -y -f concat -safe 0 -i "$work/list.txt" -c copy -movflags +faststart "$output"
echo "Wrote $output ($(awk -v d="$(duration "$output")" 'BEGIN { printf "%d:%02d", d / 60, d % 60 }'))."
[ "$missing" -eq 0 ] || echo "$missing scene(s) had no audio in $audio_dir and are silent."
