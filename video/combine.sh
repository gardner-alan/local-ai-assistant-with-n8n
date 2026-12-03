#!/usr/bin/env bash
# Combine the silent scene clips with narration audio into one MP4.
#
# Usage: video/combine.sh [AUDIO_DIR] [OUTPUT]
#   AUDIO_DIR  narration audio (default: video/audio). For each scene, either a
#              folder of paragraph files, AUDIO_DIR/06-models/01.wav, 02.wav, ...
#              as video/voice.sh writes them, or one file, AUDIO_DIR/06-models.wav
#   OUTPUT     the finished video (default: video/workshop.mp4)
#
# Paragraph files start exactly where the clip's .cues file says that
# paragraph's slide card or action began, so speech stays in step with the
# picture. A single file starts at the beginning of its clip. When the
# narration runs past the clip, the clip holds its last frame. Scenes without
# audio stay silent.
set -euo pipefail
cd "$(dirname "$0")"

audio_dir=${1:-audio}
output=${2:-workshop.mp4}
lead=0.4  # seconds of picture before each paragraph starts
tail=0.8  # seconds of picture after the narration ends
gap=0.3   # least silence between paragraphs, if the audio outgrew its clip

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
  inputs=()
  starts=()
  if compgen -G "$audio_dir/$name/[0-9][0-9].*" >/dev/null; then
    # One input per paragraph, placed at its cue (or right after the one
    # before, if that has not finished yet).
    cues=()
    if [ -f "clips/$name.cues" ]; then
      while read -r cue; do cues+=("$cue"); done <"clips/$name.cues"
    fi
    end=0
    i=0
    for paragraph in "$audio_dir/$name"/[0-9][0-9].*; do
      case $paragraph in *.txt) continue ;; esac
      len=$(duration "$paragraph")
      start=$(awk -v c="${cues[$i]:-0}" -v l="$lead" -v e="$end" -v g="$gap" -v i="$i" \
        'BEGIN { s = c + l; if (i > 0 && s < e + g) s = e + g; printf "%.3f", s }')
      end=$(awk -v s="$start" -v n="$len" 'BEGIN { printf "%.3f", s + n }')
      inputs+=(-i "$paragraph")
      starts+=("$start")
      i=$((i + 1))
    done
  else
    audio=$(find_audio "$name")
    if [ -n "$audio" ]; then
      inputs=(-i "$audio")
      starts=("$lead")
      end=$(awk -v l="$lead" -v n="$(duration "$audio")" 'BEGIN { printf "%.3f", l + n }')
    fi
  fi

  if [ "${#inputs[@]}" -gt 0 ]; then
    total=$(awk -v v="$video_len" -v e="$end" -v t="$tail" 'BEGIN { n = e + t; printf "%.3f", (n > v ? n : v) }')
    filter="[0:v]tpad=stop_mode=clone:stop_duration=$total,setpts=PTS-STARTPTS[v]"
    mix=""
    for i in "${!starts[@]}"; do
      delay=$(awk -v s="${starts[$i]}" 'BEGIN { printf "%d", s * 1000 }')
      filter+=";[$((i + 1)):a]aresample=48000,aformat=channel_layouts=stereo,adelay=$delay:all=1[a$i]"
      mix+="[a$i]"
    done
    filter+=";${mix}amix=inputs=${#starts[@]}:normalize=0:duration=longest,apad[a]"
    printf '%-28s clip %6.1fs  narration ends %6.1fs  ->  %6.1fs\n' "$name" "$video_len" "$end" "$total"
    ffmpeg -nostdin -loglevel error -y -i "$clip" "${inputs[@]}" -filter_complex "$filter" \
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
