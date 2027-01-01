// Makes the pictures of the panel in docs/media/, docs/panel.png, the social card, and docs/connect.js for the site, in one go:
//
//   node tools/screenshots/make.mjs [--binary ./blood_gateway] [--only overview,keys] [--out docs/media]
//
// It builds the gateway from this copy of the source, starts it on a free port with a new database
// in a temporary folder, fills that with invented use (seed.mjs), and photographs the panel in a
// headless Chrome, light and dark. Then it stops both and deletes the folder. It reads none of your
// GATEWAY_ settings, keys or databases, and nothing in it calls a provider.
//
// Needs Node 22.13 or later, Blood 0.0.30 (unless --binary is given) and Chrome or Chromium
// (CHROME=/path/to/it if it is not found). No packages.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONFIG, KEYS, PEOPLE, seed } from "./seed.mjs";

const WIDTH = 1280, HEIGHT = 800, SCALE = 2;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const option = name => { const i = process.argv.indexOf("--" + name); return i < 0 ? "" : process.argv[i + 1] ?? ""; };
const out = resolve(option("out") || join(root, "docs/media"));
const only = option("only").split(",").filter(Boolean);
const dir = mkdtempSync(join(tmpdir(), "blood-gateway-pictures-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, check, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = await check(); if (v) return v; }
  throw new Error("timed out waiting for " + what);
};
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); }); });
const running = [];
const start = (command, args, options) => {
  const child = spawn(command, args, options);
  child.gone = new Promise(r => { child.on("exit", r); child.on("error", e => { console.error(`${command}: ${e.message}`); r(); }); });
  running.push(child);
  return child;
};

function build() {
  const blood = ["blood", join(homedir(), ".blood/bin/blood")].find(b => { try { execFileSync(b, ["--version"], { stdio: "ignore" }); return true; } catch { return false; } });
  if (!blood) throw new Error("Blood was not found. Install Blood 0.0.30, or name a gateway you have: --binary ./blood_gateway");
  // Built next to the database and not in the source folder, where a gateway may be running.
  const binary = join(dir, "blood_gateway");
  console.log("building the gateway");
  for (const args of [["pkg", "fetch"], ["build", "-o", binary]]) execFileSync(blood, args, { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
  return binary;
}

function findChrome() {
  const places = [
    process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium",
  ];
  return places.find(p => p && existsSync(p)) ?? (() => { throw new Error("Chrome was not found. Set CHROME to its path."); })();
}

// A page of a headless Chrome, driven over its DevTools socket.
async function openChrome() {
  const profile = join(dir, "chrome");
  start(findChrome(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--hide-scrollbars", "--force-color-profile=srgb", "about:blank"], { stdio: "ignore" });
  const file = join(profile, "DevToolsActivePort");
  const port = await until("Chrome", () => existsSync(file) && readFileSync(file, "utf8").split("\n")[0]);
  const target = await until("a tab", async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === "page"));
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
  let n = 0;
  const waiting = new Map();
  socket.onmessage = e => {
    const { id, result, error } = JSON.parse(e.data);
    if (!waiting.has(id)) return;
    const [ok, no] = waiting.get(id);
    waiting.delete(id);
    error ? no(new Error(error.message)) : ok(result);
  };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++n, [ok, no]); socket.send(JSON.stringify({ id: n, method, params })); });
  const run = async expression => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return { send, run };
}

async function main() {
  const binary = option("binary") ? resolve(option("binary")) : build();
  const port = await freePort();
  const site = `http://127.0.0.1:${port}`;
  const db = join(dir, "pictures.db");
  // Only what is named here reaches the gateway. The keys are words, not keys.
  const env = {
    PATH: process.env.PATH, GATEWAY_ADDR: `127.0.0.1:${port}`, GATEWAY_DB: db, GATEWAY_PRICES: "off", GATEWAY_WORKERS: "8",
    GATEWAY_SECRET_KEY: "only-for-pictures-of-the-panel-0123456789", GROQ_API_KEY: "not-a-real-key",
  };
  const cli = (...args) => execFileSync(binary, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

  writeFileSync(join(dir, "config.json"), JSON.stringify(CONFIG));
  cli("config", "import", join(dir, "config.json"));
  let password = "";
  for (const [name, role] of PEOPLE) { const said = cli("users", "create", name, "--role", role); if (role === "admin") password = said.split(/\s+/).at(-1); }
  const ids = {};
  // A gateway key reads bgw_<id>_<secret>.
  for (const k of KEYS) {
    ids[k.name] = cli("keys", "create", k.name, "--user", k.user, ...k.args).match(/bgw_([A-Za-z0-9]+)_/)[1];
    if (k.revoked) cli("keys", "revoke", ids[k.name]);
  }
  const { example } = seed(db, ids);

  const gateway = start(binary, ["serve"], { env, stdio: ["ignore", "ignore", "inherit"] });
  await until("the gateway", () => { if (gateway.exitCode !== null) throw new Error("the gateway stopped"); return fetch(site + "/health").then(r => r.ok, () => false); });
  const post = (path, form, cookie = "") => fetch(`${site}/backstage/${path}`, { method: "POST", redirect: "manual", headers: { "sec-fetch-site": "same-origin", cookie }, body: new URLSearchParams(form) });
  const login = await post("login", { username: PEOPLE[0][0], password });
  if (login.status !== 303) throw new Error(`signing in gave status ${login.status}`);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  // Two providers get a key the way an admin adds one.
  for (const [name, kind, base_url] of [["openai", "openai_compatible", "https://api.openai.com/v1"], ["anthropic", "anthropic", "https://api.anthropic.com"]]) {
    const r = await post("providers/save", { name, kind, base_url, api_key: `not-a-real-key-for-${name}-0000` }, cookie);
    if (r.status !== 303) throw new Error(`saving ${name} gave status ${r.status}`);
  }

  // What to photograph: a file name, the page, and a word that must be on it.
  const shots = [
    ["overview", "?range=30d", "By model"],
    ["requests", "requests?range=7d", "my-claude-code"],
    ["request", `requests?range=7d&id=${example}`, "Failed tries"],
    ["keys", "keys", "daughter-homework"],
    ["providers", "providers", "openrouter"],
    ["connect", "connect?app=claude-code&model=fast", "ANTHROPIC_BASE_URL"],
    ["users", "users", "meenakshi"],
  ].filter(s => !only.length || only.includes(s[0]));
  if (!shots.length) throw new Error("--only names no picture");

  const chrome = await openChrome();
  await chrome.send("Page.enable");
  await chrome.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });
  const [name, value] = [cookie.slice(0, cookie.indexOf("=")), cookie.slice(cookie.indexOf("=") + 1)];
  await chrome.send("Network.setCookie", { name, value, url: site, path: "/" });
  mkdirSync(out, { recursive: true });

  for (const look of ["light", "dark"]) {
    await chrome.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: look }, { name: "prefers-reduced-motion", value: "reduce" }] });
    for (const [file, page, word] of shots) {
      const url = `${site}/backstage/${page}`;
      await chrome.send("Page.navigate", { url });
      // The old page can still be there for a moment, so its address is asked for too.
      await until(`${file} to show "${word}"`, () => chrome.run(`location.href === ${JSON.stringify(url)} && document.readyState === "complete" && document.body.innerText.includes(${JSON.stringify(word)})`).catch(() => false));
      // The port is a random one. Show the one that people get.
      await chrome.run(`(() => {
        const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) texts.currentNode.data = texts.currentNode.data.replaceAll("127.0.0.1:${port}", "127.0.0.1:8080");
        return document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))).then(() => true);
      })()`);
      const shoot = async (path, format) => {
        const { data } = await chrome.send("Page.captureScreenshot", { format, ...(format === "webp" ? { quality: 92 } : {}) });
        writeFileSync(path, Buffer.from(data, "base64"));
        console.log(path);
      };
      await shoot(join(out, `panel-${file}-${look}.webp`), "webp");
      if (file === "overview" && look === "light" && !option("out")) await shoot(join(root, "docs/panel.png"), "png");
    }
  }

  // The site shows the steps of every app. They are read from the panel, so they are the real ones.
  if (!option("out") && !only.length) {
    const recipes = [];
    const read = path => chrome.send("Page.navigate", { url: `${site}/backstage/${path}` }).then(() => until(path, () => chrome.run(`location.href.endsWith(${JSON.stringify(path)}) && document.readyState === "complete" && !!document.querySelector(".steps")`).catch(() => false)));
    await read("connect?model=fast");
    const apps = await chrome.run(`[...document.querySelectorAll(".apps a")].map(a => ({ id: new URL(a.href).searchParams.get("app"), name: a.querySelector("span").firstChild.data, kind: a.querySelector("small").textContent }))`);
    for (const app of apps) {
      await read(`connect?app=${app.id}&model=fast`);
      const steps = await chrome.run(`[...document.querySelectorAll(".steps > li")].map(li => ({ title: li.querySelector("h2").textContent, text: li.querySelector("p:not(:has(a))")?.textContent ?? "", label: li.querySelector(".snippet span")?.textContent ?? "", paste: (li.querySelector("pre")?.textContent ?? "").replaceAll("127.0.0.1:${port}", "127.0.0.1:8080"), docs: li.querySelector("p a")?.href ?? "" }))`);
      if (!steps.some(s => s.paste)) throw new Error(`the Connect page has nothing to copy for ${app.name}: change tools/screenshots/make.mjs`);
      recipes.push({ ...app, steps });
    }
    const file = join(root, "docs/connect.js");
    writeFileSync(file, `// Written by tools/screenshots/make.mjs from the panel's Connect page. Do not edit.\nwindow.CONNECT = ${JSON.stringify(recipes, null, 1)};\n`);
    console.log(file);
  }

  // The social card shows the panel too, so it is made last.
  if (option("out") || only.length && !only.includes("overview")) return;
  for (const [page, file, width, height] of [["card.html", "card.png", 1200, 630], ["icon.html", "icon-180.png", 180, 180]]) {
    const url = pathToFileURL(join(root, "tools/screenshots", page)).href;
    await chrome.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await chrome.send("Page.navigate", { url });
    await until(page, () => chrome.run(`location.href === ${JSON.stringify(url)} && document.readyState === "complete" && document.fonts.ready.then(() => document.fonts.size === 0 || [...document.fonts].every(f => f.status === "loaded"))`).catch(() => false));
    const { data } = await chrome.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(out, file), Buffer.from(data, "base64"));
    console.log(join(out, file));
  }
}

let failed = false;
try { await main(); } catch (e) { failed = true; console.error("error: " + e.message); } finally {
  for (const child of running) child.kill("SIGTERM");
  await Promise.race([Promise.all(running.map(c => c.gone)), sleep(5000)]);
  for (const child of running) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
process.exit(failed ? 1 : 0);
