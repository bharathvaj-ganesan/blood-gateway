#!/bin/bash
# Rebuilds assets/audio from the CC0 recordings listed in README.md. Only needed to change the sound: the
# results are in git. Needs ffmpeg and the network. Usage: tools/make-audio.sh [folder with the recordings]
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-.build/audio}"; OUT=assets/audio; mkdir -p "$SRC" "$OUT"
FF="ffmpeg -v error -y"
while read -r id url; do
  [ -s "$SRC/$id.mp3" ] || curl -fsSL -o "$SRC/$id.mp3" "https://cdn.freesound.org/previews/$url-hq.mp3"
done < tools/sounds.txt

# The music: one loop of 16 bars at 100 bpm (38.4 s), played on into a second round. Until the door opens at
# 8.7 s it is heard through the door. It stops for a beat when the key is revoked, and once more at the end.
beat() { awk "BEGIN{print $1*0.6}"; }
$FF -stream_loop 1 -i "$SRC/575759.mp3" -filter_complex "
[0]atrim=0:45.6,asetpts=N/SR/TB,asplit=2[a][b];
[a]lowpass=f=300,lowpass=f=420,volume=1.6,afade=t=in:d=0.25,afade=t=out:st=8.6:d=0.7[far];
[b]afade=t=in:st=8.6:d=0.7:curve=qsin,volume=0:enable='between(t,$(beat 53),$(beat 53.96))'[near];
[far][near]amix=inputs=2:normalize=0,highpass=f=35,afade=t=out:st=$(beat 74.4):d=0.85" -t 45.6 -ar 48000 -b:a 192k "$OUT/bed.mp3"

# name, source, start, length, filters. Each starts where it is heard, 5 ms early.
cut() {
  $FF -ss "$3" -t "$4" -i "$SRC/$2.mp3" -af "${5:+$5,}aformat=channel_layouts=stereo,afade=t=in:d=0.004,afade=t=out:st=$(awk "BEGIN{print $4*0.7}"):d=$(awk "BEGIN{print $4*0.3}")" -ar 48000 "$SRC/$1.wav"
  local peak; peak=$(ffmpeg -hide_banner -i "$SRC/$1.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(.*\) dB/\1/p')
  $FF -i "$SRC/$1.wav" -af "volume=$(awk "BEGIN{print -2-($peak)}")dB" -b:a 160k "$OUT/$1.mp3"
}
cut coins 17502 0.255 1.6
cut stamp 470710 0.49 0.5
cut keys-pick 267711 1.10 0.9
cut keys-shake 390324 0.19 0.9
cut key-1 390324 1.06 0.26
cut key-2 390324 1.34 0.18
cut key-3 390324 1.62 0.24
cut slide 464302 0.75 0.6 "highpass=f=120"
cut thump 683031 0.165 0.5
cut lock 397314 0.225 0.45
cut latch 126041 0.595 0.7
cut door 400330 0.435 0.5
cut click 448086 0 0.048
cut type 378085 0.095 0.15
cut drawer 202531 1.89 0.4
cut knock 268500 0.745 0.22
