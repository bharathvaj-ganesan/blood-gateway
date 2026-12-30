// Writes the sound of the film into index.html, from the list below: node tools/sound-track.mjs
// Times are beats (0.6 s), as in assets/scenes.js. Each effect sits on the frame that causes it.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const film = join(dirname(fileURLToPath(import.meta.url)), "..");
const cues = [
  ["coins", 0.05, 0.6], ["stamp", 2.1, 0.9],
  ["key-1", 6.7, 0.5], ["key-2", 7.2, 0.5], ["key-3", 7.7, 0.5], ["key-1", 8.2, 0.55], ["key-2", 8.7, 0.6], ["keys-shake", 9.5, 0.75],
  ["slide", 12, 0.5], ["thump", 13.1, 0.9], ["lock", 14.2, 0.9], ["latch", 14.75, 0.7], ["slide", 15, 0.35],
  ["slide", 17.6, 0.25], ["slide", 21, 0.45],
  ["type", 22.5, 0.6], ["type", 22.75, 0.5], ["type", 23, 0.6], ["click", 24.5, 0.6], ["type", 26, 0.6], ["type", 26.25, 0.5], ["click", 28.75, 0.9], ["keys-pick", 29, 0.9],
  ["slide", 31.4, 0.5], ["click", 34.75, 0.9], ["slide", 35.4, 0.25], ["latch", 37.4, 0.6],
  ["slide", 41, 0.3], ["drawer", 44, 0.9], ["stamp", 45.2, 0.7],
  ["thump", 50, 0.7], ["click", 51.5, 0.9], ["click", 53, 0.9], ["stamp", 53.05, 1], ["knock", 54.55, 0.8], ["key-3", 55.05, 0.7],
  ["door", 58, 1], ["thump", 58, 0.9], ["lock", 59.9, 0.7], ["knock", 60.4, 0.6],
  ["slide", 63.6, 0.5], ["thump", 64.25, 0.7], ["thump", 65.05, 0.75], ["thump", 66.05, 0.8],
  ["slide", 67.7, 0.5], ["stamp", 69.05, 0.8], ["key-1", 69.95, 0.5], ["key-2", 70.45, 0.5], ["key-3", 70.95, 0.5], ["key-1", 71.45, 0.5],
  ["lock", 72.05, 0.6], ["door", 75, 0.8],
];
const length = {}, lanes = [];
let html = `      <audio id="bed" src="assets/audio/bed.mp3" data-start="0" data-duration="45.6" data-track-index="20" data-volume="0.55"></audio>\n`;
for (const [i, [name, beat, volume]] of cues.entries()) {
  length[name] ??= Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(film, "assets/audio", name + ".mp3")], { encoding: "utf8" }));
  const start = Math.round(beat * 36) / 60, last = Math.min(length[name], 45.6 - start);
  let lane = lanes.findIndex((end) => end <= start);
  if (lane < 0) lane = lanes.length;
  lanes[lane] = start + last;
  html += `      <audio id="fx-${i + 1}-${name}" src="assets/audio/${name}.mp3" data-start="${start.toFixed(3)}" data-duration="${last.toFixed(3)}" data-track-index="${21 + lane}" data-volume="${volume}"></audio>\n`;
}
const page = join(film, "index.html"), text = readFileSync(page, "utf8");
const next = text.replace(/ *<!-- SOUND[^]*?(?=    <\/div>\n    <script src="assets\/scenes)/, `      <!-- SOUND: written by tools/sound-track.mjs -->\n${html}`);
if (!next.includes("fx-1-")) throw new Error("no place for the sound in index.html");
writeFileSync(page, next);
console.log(cues.length, "effects in", lanes.length, "lanes");
