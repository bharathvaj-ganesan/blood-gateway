// A headless Chrome of our own, driven over its DevTools protocol. No packages: Node 22.19+ has WebSocket.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The same Chrome that renders the film, so the panel is drawn by a known version.
function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_NO_UPDATE_CHECK: "1" };
  const run = (what) => execFileSync("npx", ["--yes", `hyperframes@${process.env.HYPERFRAMES ?? "0.10.81"}`, "browser", what], { encoding: "utf8", env, cwd: "/" });
  run("ensure");
  return run("path").trim().split("\n").at(-1);
}

export async function openChrome() {
  const profile = mkdtempSync(join(tmpdir(), "gateway-film-chrome-"));
  const args = ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--force-color-profile=srgb", "--lang=en-US", "--no-first-run", "about:blank"];
  const child = spawn(chromePath(), args, { stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((ok, no) => {
    let log = "";
    child.stderr.on("data", (d) => { const m = /ws:\/\/\S+/.exec((log += d)); if (m) ok(m[0]); });
    child.on("exit", () => no(new Error("Chrome did not start:\n" + log)));
  });
  const socket = new WebSocket(address);
  await new Promise((ok) => socket.addEventListener("open", ok));
  let id = 0;
  const waiting = new Map(), listeners = [];
  socket.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(w.method + ": " + m.error.message)) : w.ok(m.result); }
    else listeners.forEach((l) => l(m));
  });
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++id, { ok, no, method }); socket.send(JSON.stringify({ id, method, params, sessionId })); });

  // A window of its own, with its own cookies: one for each person.
  async function person({ dark = false } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    await cdp("Page.enable");
    await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
    const run = async (code) => {
      const r = await cdp("Runtime.evaluate", { expression: `(async () => { const $ = (css, text) => [...document.querySelectorAll(css)].find(e => !text || e.textContent.trim() === text || e.textContent.includes(text)); ${code} })()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description}\nin: ${code}`);
      return r.result.value;
    };
    const loaded = (go) => new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error("the page did not load")), 15000);
      const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { clearTimeout(late); listeners.splice(listeners.indexOf(l), 1); ok(); } };
      listeners.push(l);
      Promise.resolve(go()).catch(no);
    }).then(() => run("await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode().catch(() => {})));"));
    let size = { width: 1000, height: 800, scale: 3 };
    const p = {
      run, cdp,
      size: (width, height) => { size = { ...size, width, height }; return cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: size.scale, mobile: false }); },
      open: (url) => loaded(() => cdp("Page.navigate", { url })),
      // `find` is JavaScript that yields an element; $(css, text) finds one by what it says.
      box: (find) => run(`const e = ${find}; if (!e) throw new Error("not on the page: " + ${JSON.stringify(find)}); const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(n => Math.round(n * 10) / 10);`),
      hover: async (find) => { const [x, y, w, h] = await p.box(find); await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + w / 2, y: y + h / 2 }); await sleep(150); },
      away: async () => { await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 }); await sleep(50); },
      click: async (find, navigates = false) => {
        await run(`(${find}).scrollIntoView({ block: "nearest" });`);
        const [x, y, w, h] = await p.box(find);
        const press = async () => { for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: x + w / 2, y: y + h / 2, button: "left", clickCount: 1 }); };
        if (navigates) await loaded(press); else { await press(); await sleep(150); }
      },
      type: (text) => cdp("Input.insertText", { text }),
      png: async () => Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64"),
    };
    await p.size(size.width, size.height);
    return p;
  }
  return { person, close: async () => { const gone = new Promise((r) => child.on("exit", r)); child.kill(); await gone; await sleep(200); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } };
}
