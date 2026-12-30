#!/bin/bash
# Renders the film: ./build.sh  ->  ../docs/media/film.mp4 and film.jpg
# Takes the pictures of the panel first when there are none; ./build.sh --capture takes them again.
# Needs a built ../blood_gateway (or GATEWAY=path), Node 22.19+, ffmpeg and the network.
set -euo pipefail
cd "$(dirname "$0")"
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HYPERFRAMES_NO_UPDATE_CHECK=1
export HYPERFRAMES=0.10.81
MEDIA=../docs/media OUT="$PWD/.build"; P="$OUT/project"
if [ "${1:-}" = --capture ] || [ ! -f shots/facts.js ]; then node tools/capture.mjs "${GATEWAY:-../blood_gateway}"; fi

rm -rf "$P"; mkdir -p "$P" "$MEDIA"
cp -R index.html hyperframes.json assets shots "$P/"
(cd / && npx --yes "hyperframes@$HYPERFRAMES" render "$P" --output "$OUT/raw.mp4" --fps 60 --crf "${CRF:-18}")

# One gain to -14 LUFS and a limiter at -2.9 dB, which leaves room for what AAC adds; the picture is copied unless it would pass 14 MB.
lufs() { ffmpeg -hide_banner -nostats -i "$1" -af ebur128=peak=true -f null - 2>&1 | awk '/^ +I:/{i=$2} /Peak:/{p=$2} END{print i, p}'; }
LIMIT="alimiter=limit=0.72:attack=2:release=60:level=false"
read -r I _ < <(lufs "$OUT/raw.mp4")
GAIN=$(awk "BEGIN{print -14-($I)}")
for _ in 1 2 3; do # the limiter takes a little back: correct for it
  ffmpeg -v error -y -i "$OUT/raw.mp4" -vn -af "volume=${GAIN}dB,$LIMIT" -ar 48000 "$OUT/mix.wav"
  read -r I _ < <(lufs "$OUT/mix.wav")
  GAIN=$(awk "BEGIN{print $GAIN-14-($I)}")
done
VIDEO=(-c:v copy)
if [ "$(wc -c < "$OUT/raw.mp4")" -gt 14000000 ]; then
  VIDEO=(-c:v libx264 -preset slow -crf 21 -maxrate 6M -bufsize 8M -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709)
fi
ffmpeg -v error -y -i "$OUT/raw.mp4" -i "$OUT/mix.wav" -map 0:v -map 1:a "${VIDEO[@]}" -c:a aac -b:a 192k -movflags +faststart "$MEDIA/film.mp4"
ffmpeg -v error -y -ss "${POSTER:-8.35}" -i "$MEDIA/film.mp4" -frames:v 1 -vf "scale=in_color_matrix=bt709:out_color_matrix=bt601:out_range=full,format=yuvj444p" -q:v 3 "$MEDIA/film.jpg"

# A frame every half second, for review.
ffmpeg -v error -y -i "$MEDIA/film.mp4" -vf "fps=2:start_time=0,scale=480:-1,tile=8x12" -frames:v 1 "$OUT/sheet.png"
echo "loudness and peak: $(lufs "$MEDIA/film.mp4")"
ls -l "$MEDIA/film.mp4" "$MEDIA/film.jpg" "$OUT/sheet.png"
