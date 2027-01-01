// End-to-end tests: the real binary against a mock provider. Needs Node 20 or later, no packages.
//   node tests/e2e.mjs ./blood_gateway
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const BIN = resolve(process.argv[2] ?? "./blood_gateway");
const only = process.argv[3];
const dir = mkdtempSync(join(tmpdir(), "blood-gateway-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, check, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await check(); if (v) return v; await sleep(25); }
  throw new Error("timed out waiting for " + what);
};

// The mock provider. The model name says how it behaves.
const seen = [];
const hits = {};
let aborted = 0, flooded = 0;
const chunk = (text, finish = null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "real", choices: [{ index: 0, delta: text ? { content: text } : {}, finish_reason: finish }] })}\n\n`;
const usageChunk = `data: {"id":"x","model":"real","choices":[],"usage":{"prompt_tokens":10,"completion_tokens":4}}\n\n`;
const mock = http.createServer((req, res) => {
  const parts = [];
  req.on("data", d => parts.push(d));
  req.on("end", async () => {
    const body = Buffer.concat(parts).toString();
    let json = {};
    try { json = JSON.parse(body); } catch {}
    const model = json.model ?? "";
    seen.push({ url: req.url, method: req.method, headers: req.headers, body, json });
    hits[model] = (hits[model] ?? 0) + 1;
    const send = (status, value, headers = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(typeof value === "string" ? value : JSON.stringify(value)); };
    if (model === "bad-key") return send(401, { error: { message: "Incorrect API key provided: sk-proj-abc****wxyz" } });
    if (model === "org-limit") return send(429, { error: { message: "Rate limit reached in organization org-Secret123456" } }, { "openai-organization": "acme-secret" });
    if (model === "limited") return send(429, { error: { message: "slow down" } }, { "retry-after": "30" });
    if (model === "down") return send(500, { error: { message: "oops" } });
    if (model === "flaky" && hits[model] % 2 === 1) return send(503, { error: { message: "try later" } });
    if (model === "wrong") return send(400, { error: { message: "no such parameter: foo" } });
    if (model === "redirect") { res.writeHead(302, { location: "http://169.254.169.254/" }); return res.end(); }
    if (model === "slow-start") await sleep(2500);
    if (model === "stuck") { res.on("close", () => aborted++); return; }
    if (model === "flood") {
      // 40 MB, no faster than it is read.
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (let n = 0; n < 1280 && !res.destroyed; n++) { if (!res.write(chunk("x".repeat(32768)))) await new Promise(r => { const go = () => { res.off("drain", go); res.off("close", go); r(); }; res.on("drain", go); res.on("close", go); }); flooded++; }
      res.write(chunk("", "stop"));
      return res.end("data: [DONE]\n\n");
    }
    if (req.url.includes("count_tokens")) return send(200, { input_tokens: 77 });
    if (req.url.includes("/embeddings")) return send(200, { object: "list", model: "real", data: [{ embedding: [0.25] }], usage: { prompt_tokens: 3, total_tokens: 3 } });
    if (req.url.includes(":streamGenerateContent")) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: {"candidates":[{"content":{"parts":[{"text":"Hel"}]}}]}\r\n\r\n`);
      return res.end(`data: {"candidates":[{"content":{"parts":[{"text":"lo"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":2}}\r\n\r\n`);
    }
    if (req.url.includes(":generateContent")) return send(200, { candidates: [{ content: { parts: [{ text: "Hello" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } });
    if (req.url.endsWith("/v1/messages")) {
      if (!json.stream) return send(200, { id: "msg_1", type: "message", role: "assistant", model: "real", content: [{ type: "text", text: "Hello" }], stop_reason: "end_turn", usage: { input_tokens: 8, output_tokens: 2 } });
      res.writeHead(200, { "content-type": "text/event-stream" });
      const ev = (type, rest) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...rest })}\n\n`);
      ev("message_start", { message: { id: "msg_1", model: "real", role: "assistant", content: [], usage: { input_tokens: 8, output_tokens: 1 } } });
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Hello" } });
      ev("content_block_stop", { index: 0 });
      ev("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 2 } });
      ev("message_stop", {});
      return res.end();
    }
    if (!json.stream) return send(200, { id: "x", object: "chat.completion", model: "real", choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 4 } }, { "x-provider": "mock", "set-cookie": "a=b", "openai-organization": "acme-secret" });
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (model === "error-first" && hits[model] % 2 === 1) return res.end(`data: {"error":{"message":"overloaded"}}\n\n`);
    if (model === "endless" || model === "long") {
      let n = 0;
      const t = setInterval(() => { res.write(chunk("t" + n++)); if (model === "long" && n === 30) { clearInterval(t); res.write(chunk("", "stop")); res.end("data: [DONE]\n\n"); } }, 50);
      res.on("close", () => { clearInterval(t); if (!res.writableEnded) aborted++; });
      return;
    }
    if (model === "silent") { res.write(chunk("one")); res.on("close", () => { if (!res.writableEnded) aborted++; }); return; }
    res.write(chunk("Hel"));
    if (model === "cut") { await sleep(30); return res.destroy(); }
    await sleep(model === "paced" ? 400 : 5);
    res.write(chunk("lo"));
    if (json.stream_options?.include_usage) { res.write(chunk("", "stop")); res.write(usageChunk); } else res.write(chunk("", "stop"));
    res.end("data: [DONE]\n\n");
  });
});
await new Promise(r => mock.listen(0, "127.0.0.1", r));
const MOCK = `http://127.0.0.1:${mock.address().port}`;

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const PORT = await freePort();
const URL_ = `http://127.0.0.1:${PORT}`;
const env = { PATH: process.env.PATH, GATEWAY_ADDR: `127.0.0.1:${PORT}`, GATEWAY_DB: join(dir, "test.db"), GATEWAY_PRICES: "off", MOCK_KEY: "sk-mock", GATEWAY_WORKERS: "4", GATEWAY_ADMIN_TOKEN: "open sesame" };
const cli = (...args) => execFileSync(BIN, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const provider = (name, kind, base, more = {}) => ({ name, kind, base_url: MOCK + base, keys: ["env:MOCK_KEY"], allow_private: true, ...more });
const quick = { max_attempts: 3, backoff_base: "5ms", backoff_max: "20ms" };
const config = {
  auto_providers: false,
  providers: [
    provider("oai", "openai_compatible", "/v1"), provider("oai2", "openai_compatible", "/v1"), provider("oai3", "openai_compatible", "/v1"),
    provider("ant", "anthropic", ""), provider("gem", "gemini", ""),
    provider("brief", "openai_compatible", "/v1", { timeouts: { idle: "1500ms" } }),
    { name: "gone", kind: "openai_compatible", base_url: "http://127.0.0.1:1/v1", keys: ["env:MOCK_KEY"], allow_private: true },
    { name: "guarded", kind: "openai_compatible", base_url: "https://127.0.0.1:1/v1", keys: ["env:MOCK_KEY"] },
  ],
  models: [
    { name: "priced", provider: "oai", upstream_model: "ok", price: { input_per_mtok: 1000, output_per_mtok: 1000 } },
    { name: "texty", provider: "oai", upstream_model: "ok-text", caps: { vision: false } },
  ],
  routes: {
    flaky: { deployments: [{ model: "oai/flaky" }], retry: quick },
    "error-first": { deployments: [{ model: "oai/error-first" }], retry: quick },
    backup: { deployments: [{ model: "oai2/limited" }], fallback: ["ant/claude"], retry: quick },
    failing: { deployments: [{ model: "oai3/down" }], retry: quick },
    unplugged: { deployments: [{ model: "gone/x" }], fallback: ["oai/ok"], fallback_on: ["connect"], retry: { ...quick, max_attempts: 1 } },
  },
  passthrough: { openai: "oai" },
};
writeFileSync(join(dir, "config.json"), JSON.stringify(config));

let server, log = "";
const start = async () => {
  server = spawn(BIN, ["serve"], { env, stdio: ["ignore", "ignore", "pipe"] });
  server.stderr.on("data", d => { log += d; });
  server.ended = new Promise(r => server.on("exit", (code, signal) => r({ code, signal })));
  await until("the server", () => fetch(URL_ + "/health").then(r => r.ok, () => false));
};
const post = (path, body, key = KEY, headers = {}) => fetch(URL_ + path, { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const ask = (model, more = {}) => ({ model, messages: [{ role: "user", content: "hi" }], ...more });
const TOKEN = { authorization: "Bearer open sesame" };
let COOKIE = "";
const admin = (method, path, body, headers = {}) => fetch(URL_ + "/backstage/api/" + path, { method, headers: { ...TOKEN, ...headers }, body });
const panel = path => fetch(URL_ + "/backstage/" + path, { headers: { cookie: COOKIE } });
// Attributes stand in either kind of quotes.
const plain = async r => (await r.text()).replaceAll("'", '"');
const submit = (path, form, headers = { "sec-fetch-site": "same-origin" }) => fetch(URL_ + "/backstage/" + path, { method: "POST", redirect: "manual", headers: { cookie: COOKIE, ...headers }, body: new URLSearchParams(form) });
// A server of its own, where people have accounts. `signIn` knows that each password is "<name> password".
const withAccounts = async (db, more, run, first = true) => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/backstage/`;
  const own = { ...env, GATEWAY_ADDR: `127.0.0.1:${port}`, GATEWAY_DB: join(dir, db), GATEWAY_ADMIN_TOKEN: "open sesame", GATEWAY_WORKERS: "8", ...more };
  const other = spawn(BIN, ["serve"], { env: own, stdio: "ignore" });
  const ended = new Promise(r => other.on("exit", r));
  const send = (path, form, headers = {}) => fetch(base + path, { method: "POST", redirect: "manual", headers: { "sec-fetch-site": "same-origin", ...headers }, body: new URLSearchParams(form) });
  const get = (path, headers = {}) => fetch(base + path, { redirect: "manual", headers });
  const api = (method, path, body) => fetch(base + "api/" + path, { method, headers: { authorization: "Bearer open sesame" }, body });
  const signIn = async (username, password = username + " password") => {
    let r = await send("login", { username, password });
    if (r.status === 401 && first && username === "boss") r = await send("signup", { username, password });
    assert.equal(r.status, 303, username + " cannot sign in");
    return r.headers.get("set-cookie").split(";")[0];
  };
  try {
    await until("another server", () => fetch(base + "panel.css").then(r => r.ok, () => false));
    await run({ base, port, env: own, send, get, api, signIn });
  } finally { other.kill("SIGTERM"); await ended; }
};
const rowOf = async id => until("the log row", async () => (await (await admin("GET", "requests?limit=1000")).json()).find(r => r.id === id));

cli("config", "import", join(dir, "config.json"));
const KEY = cli("keys", "create", "main");
await start();
const firstLog = log;
COOKIE = (await submit("signup", { username: "boss", password: "boss password" })).headers.get("set-cookie").split(";")[0];

const tests = {
  "the commands it tells people to run have the name it was started with"() {
    assert.ok(firstLog.includes(`or run: ${BIN} users create NAME --role admin\n`), firstLog);
    // As in the image.
    const named = args => spawnSync(BIN, args, { argv0: "blood-gateway", encoding: "utf8", env });
    assert.match(named(["keys", "revoke", "nope"]).stderr, /see: blood-gateway keys list\n$/);
    assert.match(named(["nonsense"]).stderr, /see: blood-gateway help\n$/);
    assert.match(named(["help"]).stdout, /^usage: blood-gateway COMMAND$/m);
    assert.ok(cli("help").includes(`usage: ${BIN} COMMAND`));
  },
  async "keys are needed, and mistakes are explained"() {
    let r = await post("/v1/chat/completions", ask("oai/ok"), "bgw_nope");
    assert.equal(r.status, 401);
    assert.equal(r.headers.get("x-should-retry"), "false");
    assert.match((await r.json()).error.message, /cut short/);
    r = await post("/v1/chat/completions", ask("nothing"));
    assert.equal(r.status, 404);
    assert.match((await r.json()).error.message, /unknown model "nothing"/);
    assert.equal((await post("/v1/chat/completions", "{")).status, 400);
    assert.equal((await fetch(URL_ + "/v1/chat/completions")).status, 405);
    assert.match((await (await fetch(URL_ + "/chat/completions", { method: "POST" })).json()).error.message, /did you mean \/v1\/chat/);
    assert.match((await (await fetch(URL_ + "/v1/v1/messages", { method: "POST" })).json()).error.message, /\/v1 twice/);
  },
  async "a plain chat request"() {
    const r = await post("/v1/chat/completions", ask("oai/ok"));
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.model, "oai/ok");
    assert.equal(j.choices[0].message.content, "Hello");
    assert.equal(r.headers.get("x-gateway-provider"), "oai");
    const row = await rowOf(r.headers.get("x-gateway-request-id"));
    assert.deepEqual([row.status, row.input_tokens, row.output_tokens, row.attempts], [200, 10, 4, 1]);
    assert.equal(seen.at(-1).headers.authorization, "Bearer sk-mock");
  },
  async "a stream arrives as it is produced"() {
    const r = await post("/v1/chat/completions", ask("oai/paced", { stream: true }));
    const times = []; let text = "";
    for await (const part of r.body) { times.push(Date.now()); text += Buffer.from(part).toString(); }
    assert.ok(times.at(-1) - times[0] > 250, "chunks were held back");
    assert.match(text, /"content":"Hel"[\s\S]*"content":"lo"[\s\S]*\[DONE\]\n\n$/);
    assert.ok(!text.includes('"usage"'), "the client did not ask for usage");
    assert.equal((await rowOf(r.headers.get("x-gateway-request-id"))).output_tokens, 4);
  },
  async "any client format with any provider"() {
    for (const [path, model, want] of [
      ["/v1/chat/completions", "ant/claude", /"content":"Hello"/], ["/v1/chat/completions", "gem/flash", /"content":"Hel"[\s\S]*"content":"lo"/],
      ["/v1/messages", "oai/ok", /message_start[\s\S]*"text":"Hel"[\s\S]*"text":"lo"[\s\S]*message_stop/], ["/v1/messages", "ant/claude", /"model":"ant\/claude"[\s\S]*"text":"Hello"[\s\S]*message_stop/],
      ["/v1/messages", "gem/flash", /"text":"Hel"[\s\S]*end_turn/],
    ]) {
      const r = await post(path, ask(model, { stream: true, max_tokens: 50 }));
      assert.equal(r.status, 200);
      assert.match(await r.text(), want, path + " " + model);
      const whole = await (await post(path, ask(model, { max_tokens: 50 }))).json();
      assert.equal(path === "/v1/messages" ? whole.content[0].text : whole.choices[0].message.content, "Hello");
    }
  },
  async "failures are retried, also inside a stream that has not begun"() {
    let r = await post("/v1/chat/completions", ask("flaky"));
    assert.equal(r.status, 200);
    assert.equal((await rowOf(r.headers.get("x-gateway-request-id"))).attempts, 2);
    r = await post("/v1/chat/completions", ask("error-first", { stream: true }));
    assert.equal(r.status, 200);
    assert.match(await r.text(), /\[DONE\]/);
  },
  async "fallbacks take over, and a rate limit pauses the provider key"() {
    let r = await post("/v1/chat/completions", ask("backup"));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-gateway-provider"), "ant");
    const before = hits.limited;
    r = await post("/v1/chat/completions", ask("backup"));
    assert.equal(r.status, 200);
    assert.equal(hits.limited, before, "a paused key was asked again");
    r = await post("/v1/chat/completions", ask("oai2/ok"));
    assert.equal(r.status, 503);
    assert.ok(Number(r.headers.get("retry-after")) > 20);
    assert.match((await r.json()).error.message, /paused after recent failures.*slow down/);
    r = await post("/v1/chat/completions", ask("unplugged"));
    assert.equal(r.status, 200);
  },
  async "failures in a row pause a deployment"() {
    let r;
    for (let i = 0; i < 3; i++) r = await post("/v1/chat/completions", ask("failing"));
    assert.equal(r.status, 503);
    assert.equal(hits.down, 5);
    assert.match((await r.json()).error.message, /paused/);
  },
  async "errors keep their meaning"() {
    let r = await post("/v1/chat/completions", ask("oai/wrong"));
    assert.equal(r.status, 400);
    assert.equal(hits.wrong, 1);
    r = await post("/v1/chat/completions", ask("oai/redirect"));
    assert.equal(r.status, 502);
    r = await post("/v1/chat/completions", ask("guarded/x"));
    assert.equal(r.status, 502);
    assert.match((await r.json()).error.message, /^could not connect to the provider$/);
    // Why is for an admin, in the log.
    const guarded = r.headers.get("x-gateway-request-id");
    await rowOf(guarded);
    assert.match(await (await panel("requests?id=" + guarded)).text(), /private address/);
    r = await post("/v1/chat/completions", ask("texty", { messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AA" } }] }] }));
    assert.equal(r.status, 400);
  },
  async "a stream cut short ends with an error and is charged by estimate"() {
    const r = await post("/v1/chat/completions", ask("oai/cut", { stream: true }));
    const text = await r.text();
    assert.match(text, /"content":"Hel"[\s\S]*"error"/);
    assert.ok(!text.includes("[DONE]"));
    const row = await rowOf(r.headers.get("x-gateway-request-id"));
    assert.equal(row.error_type, "truncated");
    assert.equal(row.estimated, 1);
  },
  async "a provider that goes silent is given up on"() {
    const from = Date.now();
    const text = await (await post("/v1/chat/completions", ask("brief/silent", { stream: true }))).text();
    assert.match(text, /stopped sending/);
    assert.ok(Date.now() - from < 5000);
    assert.equal((await post("/v1/chat/completions", ask("oai/slow-start"))).status, 200);
  },
  async "a client that leaves stops the provider"() {
    for (const model of ["oai/endless", "oai/silent"]) {
      const before = aborted;
      const stop = new AbortController();
      const r = await fetch(URL_ + "/v1/chat/completions", { method: "POST", signal: stop.signal, headers: { authorization: "Bearer " + KEY }, body: JSON.stringify(ask(model, { stream: true })) });
      await r.body.getReader().read();
      stop.abort();
      await until("the provider to be let go", () => aborted > before, 4000);
      assert.equal((await rowOf(r.headers.get("x-gateway-request-id"))).status, 499);
    }
  },
  async "a client that leaves before the provider answers is noticed"() {
    for (const stream of [true, false]) {
      const before = aborted, asked = hits.stuck ?? 0;
      const stop = new AbortController();
      const gone = fetch(URL_ + "/v1/chat/completions", { method: "POST", signal: stop.signal, headers: { authorization: "Bearer " + KEY }, body: JSON.stringify(ask("oai/stuck", { stream })) })
        .then(async r => `${r.status} ${await r.text()}`, () => "left");
      await until("the provider to be asked", () => (hits.stuck ?? 0) > asked);
      stop.abort();
      assert.equal(await gone, "left");
      await until("the provider to be let go", () => aborted > before, 4000);
    }
  },
  async "waiting requests hold no threads"() {
    // Far more than the 4 workers and the 4 loops.
    const from = Date.now();
    const streams = Array.from({ length: 300 }, () => post("/v1/chat/completions", ask("oai/long", { stream: true })).then(r => r.text()));
    await sleep(700);
    const quick = Date.now();
    assert.equal((await post("/v1/chat/completions", ask("oai/ok"))).status, 200);
    assert.ok(Date.now() - quick < 500, `another request took ${Date.now() - quick} ms`);
    for (const text of await Promise.all(streams)) assert.match(text, /"t0"[\s\S]*"t29"[\s\S]*\[DONE\]/);
    assert.ok(Date.now() - from < 6000, `the streams took ${Date.now() - from} ms`);
  },
  async "a client that stops reading holds up only itself"() {
    const body = JSON.stringify(ask("oai/flood", { stream: true }));
    let got = 0, tail = "";
    const s = net.connect(PORT, "127.0.0.1", () => s.write(`POST /v1/chat/completions HTTP/1.1\r\nHost: x\r\nConnection: close\r\nAuthorization: Bearer ${KEY}\r\nContent-Length: ${body.length}\r\n\r\n${body}`));
    s.pause();
    const ended = new Promise((ok, no) => { s.on("end", ok); s.on("error", no); });
    await until("the provider to start", () => flooded > 0, 20_000);
    await sleep(1500);
    const stuck = flooded;
    assert.ok(stuck > 0 && stuck < 640, `${stuck} of 1280 pieces were read for a client that takes none`);
    for (let i = 0; i < 8; i++) assert.match(await (await post("/v1/chat/completions", ask("oai/ok", { stream: true }))).text(), /\[DONE\]/);
    assert.ok(flooded - stuck < 64, "the provider is still read");
    s.on("data", d => { got += d.length; tail = (tail + d.toString("latin1")).slice(-200); });
    s.resume();
    await ended;
    assert.ok(got > 1280 * 32768, `only ${got} bytes came`);
    assert.match(tail, /\[DONE\]\n\n\r\n0\r\n\r\n$/);
  },
  async "idle connections stay open, whatever else is going on"() {
    // Far more than the 4 workers. Closing one could lose the request a client is just sending.
    const clients = await Promise.all(Array.from({ length: 40 }, () => new Promise((ok, no) => {
      const c = { got: "", closed: false, s: net.connect(PORT, "127.0.0.1", () => ok(c)) };
      c.s.on("data", d => { c.got += d; }); c.s.on("close", () => { c.closed = true; }); c.s.on("error", no);
    })));
    const answers = c => c.got.split("HTTP/1.1 200 OK").length - 1;
    const body = JSON.stringify(ask("oai/ok", { stream: true }));
    const head = `Host: x\r\nAuthorization: Bearer ${KEY}\r\n`;
    try {
      for (let round = 1; round <= 4; round++) {
        // Streams end in a loop and other answers in a worker, and both leave the connection idle.
        for (const [i, c] of clients.entries()) c.s.write(i % 2 ? `GET /v1/models HTTP/1.1\r\n${head}\r\n` : `POST /v1/chat/completions HTTP/1.1\r\n${head}Content-Length: ${body.length}\r\n\r\n${body}`);
        await until(`the answers of round ${round}`, () => clients.every(c => c.closed || answers(c) === round));
        await sleep(250);
        assert.equal(clients.filter(c => c.closed).length, 0, `connections closed after round ${round}`);
      }
      assert.ok(!clients.some(c => /connection: close/i.test(c.got)));
      // Two requests at once are answered one after the other.
      clients[0].s.write(`GET /v1/models HTTP/1.1\r\n${head}\r\nGET /v1/models HTTP/1.1\r\n${head}\r\n`);
      await until("both answers", () => answers(clients[0]) === 6);
    } finally { for (const c of clients) c.s.destroy(); }
  },
  async "connections beyond the limit are told to come back"() {
    const port = await freePort();
    const small = spawn(BIN, ["serve"], { env: { ...env, GATEWAY_ADDR: `127.0.0.1:${port}`, GATEWAY_CONNECTIONS: "3" }, stdio: "ignore" });
    const over = new Promise(r => small.on("exit", r));
    try {
      const ping = () => new Promise(ok => { const s = net.connect(port, "127.0.0.1", () => s.write("GET /health HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")); let got = ""; s.on("data", d => got += d); s.on("close", () => ok(got)); s.on("error", () => ok(got)); });
      await until("the small server", async () => (await ping()).includes("200 OK"));
      const held = Array.from({ length: 3 }, () => net.connect(port, "127.0.0.1"));
      await until("a refusal", async () => (await ping()).includes("503 Service Unavailable"));
      for (const s of held) s.destroy();
      await until("room again", async () => (await ping()).includes("200 OK"));
    } finally { small.kill("SIGTERM"); assert.equal(await over, 0); }
  },
  async "limits, budgets and model lists"() {
    const slow = cli("keys", "create", "slow", "--rpm", "2");
    const poor = cli("keys", "create", "poor", "--budget", "0.02");
    const narrow = cli("keys", "create", "narrow", "--models", "ant/*");
    await until("the new keys", async () => (await post("/v1/chat/completions", ask("ant/claude"), narrow)).status === 200);
    assert.equal((await post("/v1/chat/completions", ask("oai/ok"), slow)).status, 200);
    assert.equal((await post("/v1/chat/completions", ask("oai/ok"), slow)).status, 200);
    let r = await post("/v1/chat/completions", ask("oai/ok"), slow);
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers.get("retry-after")) > 0);
    assert.equal((await post("/v1/chat/completions", ask("priced"), poor)).status, 200); // 14 tokens cost $0.014
    assert.equal((await post("/v1/chat/completions", ask("priced"), poor)).status, 200);
    r = await post("/v1/chat/completions", ask("priced"), poor);
    assert.equal(r.status, 429);
    assert.match((await r.json()).error.message, /monthly budget \$0.02 used up/);
    assert.equal((await post("/v1/chat/completions", ask("oai/ok"), narrow)).status, 403);
    assert.equal((await post("/oai/v1/chat/completions", ask("ok"), narrow)).status, 403);
    assert.equal((await fetch(URL_ + "/ant/v1/models", { headers: { "x-api-key": narrow } })).status, 403);
    assert.deepEqual((await (await fetch(URL_ + "/v1/models", { headers: { "x-api-key": KEY } })).json()).data.map(m => m.id).sort(), ["backup", "error-first", "failing", "flaky", "priced", "texty", "unplugged"]);
  },
  async "many requests at once cannot overspend a budget"() {
    const key = cli("keys", "create", "burst", "--budget", "0.05");
    await until("the new key", async () => (await post("/v1/chat/completions", ask("oai/ok"), key)).status === 200);
    const all = await Promise.all(Array.from({ length: 30 }, () => post("/v1/chat/completions", ask("priced", { max_tokens: 4, stream: true }), key).then(async r => { await r.text(); return r.status; })));
    const served = all.filter(s => s === 200).length;
    assert.ok(served >= 1 && served <= 6, `${served} requests were served from a budget for about 4`);
  },
  async "passthrough keeps the provider's own API"() {
    let r = await post("/openai/v1/chat/completions?x=1", ask("ok"), KEY, { "x-stainless-lang": "js", "x-secret": "no" });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).model, "real");
    assert.equal(r.headers.get("x-provider"), "mock");
    assert.equal(r.headers.get("set-cookie"), null);
    const got = seen.at(-1);
    assert.equal(got.url, "/v1/chat/completions?x=1");
    assert.equal(got.headers["x-stainless-lang"], "js");
    assert.equal(got.headers["x-secret"], undefined);
    assert.equal((await rowOf(r.headers.get("x-gateway-request-id"))).input_tokens, 10);
    r = await fetch(URL_ + "/gem/v1beta/models/flash:streamGenerateContent?alt=sse&key=" + KEY, { method: "POST", body: "{}" });
    assert.match(await r.text(), /"text":"lo"/);
    assert.equal(seen.at(-1).url, "/v1beta/models/flash:streamGenerateContent?alt=sse");
    assert.equal(seen.at(-1).headers["x-goog-api-key"], "sk-mock");
    const row = await rowOf(r.headers.get("x-gateway-request-id"));
    assert.deepEqual([row.model, row.output_tokens], ["flash", 2]);
    r = await post("/oai/v1/chat/completions", ask("wrong"));
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error.message, "no such parameter: foo");
    // A 401 would make the client doubt its own key.
    r = await post("/oai3/v1/chat/completions", ask("bad-key"));
    assert.equal(r.status, 502);
    assert.match((await r.json()).error.message, /refused the gateway's API key/);
  },
  async "embeddings and token counts"() {
    const e = await (await post("/v1/embeddings", { model: "ant/x", input: "hi" })).json();
    assert.match(e.error.message, /no embeddings/);
    assert.equal((await (await post("/v1/messages/count_tokens", ask("ant/claude"))).json()).input_tokens, 77);
    assert.ok((await (await post("/v1/messages/count_tokens", ask("gem/flash"))).json()).input_tokens > 5);
  },
  async "bodies: limits, chunks, and refusals that arrive"() {
    const big = "x".repeat(27 * 1024 * 1024);
    let r = await post("/v1/chat/completions", big);
    assert.equal(r.status, 413);
    r = await post("/v1/chat/completions", big.slice(0, 9e6), "wrong");
    assert.equal(r.status, 401);
    const raw = (text, stop = /\r\n0\r\n|\}\s*$/) => new Promise((ok, no) => { const s = net.connect(PORT, "127.0.0.1", () => s.write(text)); let got = ""; s.on("data", d => { got += d; if (stop.test(got)) s.end(), ok(got); }); s.on("error", no); s.on("close", () => ok(got)); });
    const body = JSON.stringify(ask("gem/flash"));
    const head = `POST /v1/chat/completions HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${KEY}\r\n`;
    assert.match(await raw(`${head}Transfer-Encoding: chunked\r\n\r\n${body.length.toString(16)}\r\n${body}\r\n0\r\n\r\n`), /200 OK[\s\S]*Hello/);
    assert.match(await raw(`${head}Expect: 100-continue\r\nContent-Length: ${body.length}\r\n\r\n`, /Continue\r\n\r\n/), /^HTTP\/1.1 100 Continue/);
    assert.match(await raw("GET / HTTP/1.1\r\nbad header\r\n\r\n"), /^HTTP\/1.1 400/);
  },
  async "a hundred streams at once"() {
    const all = await Promise.all(Array.from({ length: 100 }, () => post("/v1/chat/completions", ask("ant/claude", { stream: true })).then(r => r.text())));
    assert.ok(all.every(t => t.includes("[DONE]")));
  },
  async "the admin side"() {
    assert.equal((await fetch(URL_ + "/backstage/api/keys")).status, 401);
    const page = await panel("");
    assert.match(await page.text(), /<title>Overview · Blood gateway<\/title>/);
    const made = await (await admin("POST", "keys", JSON.stringify({ name: "web" }))).json();
    assert.equal((await post("/v1/chat/completions", ask("ant/claude"), made.key)).status, 200);
    assert.equal((await admin("POST", `keys/${made.id}/revoke`)).status, 200);
    assert.equal((await post("/v1/chat/completions", ask("ant/claude"), made.key)).status, 401);
    const c = await (await admin("GET", "config")).json();
    assert.equal((await admin("PUT", "config", "{\"nope\":1}", { "if-match": c.revision })).status, 400);
    config.routes.extra = { deployments: [{ model: "ant/claude" }] };
    assert.equal((await admin("PUT", "config", JSON.stringify(config), { "if-match": c.revision })).status, 200);
    assert.equal((await admin("PUT", "config", "{}", { "if-match": c.revision })).status, 409);
    assert.equal((await post("/v1/chat/completions", ask("extra"))).status, 200);
    const metrics = await (await fetch(URL_ + "/backstage/metrics", { headers: TOKEN })).text();
    assert.match(metrics, /gateway_requests_total\{mode="unified",route="extra",provider="ant",status="200"\} 1/);
    assert.match(metrics, /gateway_requests_running 0/);
    assert.match(metrics, /gateway_body_bytes_held 0/);
    const o = await (await admin("GET", "overview")).json();
    assert.ok(o.usage.length > 0 && o.providers.length === 8);
  },
  async "the panel shows its pages, and nothing in them becomes markup"() {
    await (await post("/v1/chat/completions", ask("oai/ok"), KEY, { "x-app-name": "<i>app</i>" })).text();
    await until("the log row", async () => (await (await panel("requests")).text()).includes("&lt;i&gt;app&lt;/i&gt;"));
    for (const path of ["", "?show=cost&by=key&range=7d", "requests", "requests?q=status%3Aerror", "providers", "providers/edit?name=oai", "models", "models/edit?name=priced", "routes", "routes/edit?name=backup", "keys", "keys/edit", "connect", "connect?app=opencode", "connect?app=codex", "connect?app=pi", "connect?app=oh-my-pi", "connect?app=t3-code", "connect?app=fx", "connect?app=ai-sdk", "status", "settings", "users", "users/edit"]) {
      const r = await panel(path);
      const text = await r.text();
      assert.equal(r.status, 200, path);
      assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
      assert.equal(r.headers.get("cache-control"), "no-store");
      assert.ok(!text.includes("<i>app") && !/ style=| onclick=/.test(text), path);
    }
    const apps = /class="apps">(.*?)<\/div>/s.exec(await plain(await panel("connect")))[1];
    assert.equal(apps.match(/<a /g).length, 15);
    assert.equal(new Set(apps.match(/<svg.*?<\/svg>/gs)).size, 15, "an app has no mark of its own");
    // What the recipes hold is what those apps read: valid JSON, with the model and address filled in.
    const pasted = async (app, model) => [...(await plain(await panel(`connect?app=${app}&model=${encodeURIComponent(model)}`))).matchAll(/<pre id="[^"]*">([^<]*)<\/pre>/g)].map(m => m[1].replaceAll("&quot;", '"').replaceAll("&#34;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
    for (const app of ["pi", "t3-code"]) {
      const p = JSON.parse((await pasted(app, "ant/claude"))[0]).providers["blood-gateway"];
      assert.deepEqual([p.baseUrl, p.api, p.models[0].id], [URL_ + "/v1", "openai-completions", "ant/claude"]);
    }
    const fx = JSON.parse((await pasted("fx", "ant/claude"))[1]);
    assert.equal(fx.providers[fx.provider].base_url, URL_ + "/v1");
    assert.ok(fx.providers[fx.provider].model_metadata[fx.models[fx.provider]].context_window > 0);
    // Codex goes to OpenAI itself, where models have no prefix.
    assert.match((await pasted("codex", "openai/gpt-x"))[1], /^model = "gpt-x"\n[\s\S]*\/openai\/v1"/);
    assert.ok(!(await pasted("codex", "ant/claude"))[1].includes("claude"));
    const odd = "\"><script>alert(1)</script>";
    for (const path of ["requests?q=", "requests?id=", "requests?key=", "connect?model=", "connect?app=", "?show=", "providers/edit?name=", "keys/edit?id="]) {
      assert.ok(!(await (await panel(path + encodeURIComponent(odd))).text()).includes("<script>alert"), path);
    }
    assert.equal((await panel("requests?q=in%3Ea")).status, 200);
    assert.match(await plain(await panel("requests?q=in%3Ea")), /class="notice bad"/);
    assert.equal((await panel("nothing-here")).status, 404);
    for (const page of ["99999999999999999999", "18446744073709551615", "-1"]) assert.equal((await panel("requests?page=" + page)).status, 200);
  },
  async "the panel changes keys"() {
    let r = await submit("keys/save", { name: "<b>panel</b>", models: "ant/claude, oai/*", rpm: "50", budget: "2.5", expires: "2099-01-31" });
    const text = await plain(r);
    assert.equal(r.status, 200);
    assert.ok(text.includes("&lt;b&gt;panel&lt;/b&gt;"));
    const full = /<pre id="new-key">(bgw_[^<]+)</.exec(text)[1];
    assert.equal((await post("/v1/chat/completions", ask("ant/claude"), full)).status, 200);
    assert.equal((await post("/v1/chat/completions", ask("oai2/ok"), full)).status, 403);
    const find = async () => (await (await admin("GET", "keys")).json()).find(k => k.name.includes("panel"));
    const made = await find();
    assert.ok(!(await (await panel("keys")).text()).includes(full), "the key is shown a second time");
    assert.match(await plain(await panel("keys/edit?id=" + made.id)), /value="2099-01-31"/);
    r = await submit("keys/save", { id: made.id, name: "panel two", models: "oai/ok", rpm: "", budget: "", expires: "2099-01-31" });
    assert.equal(r.status, 303);
    r = await post("/v1/chat/completions", ask("oai/ok"), full);
    assert.equal(r.status, 200, "the key stopped working after a change: " + await r.text());
    assert.equal((await post("/v1/chat/completions", ask("ant/claude"), full)).status, 403);
    for (const wrong of [{ name: "" }, { rpm: "-4" }, { rpm: "x" }, { rpm: "99999999999999999999999" }, { budget: "-1" }, { budget: "nan" }, { expires: "2001-01-01" }, { expires: "soon" }]) {
      r = await submit("keys/save", { name: "kept text", ...wrong });
      assert.equal(r.status, 400, JSON.stringify(wrong));
      assert.match(await plain(r), wrong.name === "" ? /role="alert"/ : /value="kept text"/);
    }
    // A key that may use nothing stays that way when another field changes.
    const none = await (await admin("POST", "keys", JSON.stringify({ name: "nothing", models: [] }))).json();
    assert.equal((await submit("keys/save", { id: none.id, name: "nothing", models: "" })).status, 303);
    assert.equal((await post("/v1/chat/completions", ask("ant/claude"), none.key)).status, 403);
    assert.equal((await submit("keys/revoke", { id: made.id })).status, 303);
    assert.equal((await post("/v1/chat/completions", ask("oai/ok"), full)).status, 401);
    assert.equal((await submit("keys/revoke", { id: "nope" })).status, 400);
  },
  async "the panel changes providers, models, routes and settings"() {
    const current = async () => JSON.parse((await (await admin("GET", "config")).json()).text);
    const before = await current();
    assert.equal((await submit("providers/save", { fresh: "1", name: "new", kind: "openai_compatible", base_url: MOCK + "/v1", keys: "MOCK_KEY 2", allow_private: "1" })).status, 303);
    assert.equal((await submit("models/save", { fresh: "1", name: "mine", provider: "new", upstream: "ok", input: "0.5", output: "2", tools: "1", reasoning: "1" })).status, 303);
    assert.equal((await submit("routes/save", { fresh: "1", name: "mix", targets: "mine 3\r\noai/ok", fallback: "ant/claude", on_timeout: "1", attempts: "2" })).status, 303);
    for (const model of ["new/ok", "mine", "mix"]) assert.equal((await post("/v1/chat/completions", ask(model))).status, 200, model);
    let c = await current();
    assert.deepEqual(c.providers.find(p => p.name === "new"), { name: "new", kind: "openai_compatible", base_url: MOCK + "/v1", keys: [{ ref: "env:MOCK_KEY", weight: 2 }], allow_private: true });
    assert.deepEqual(c.models.find(m => m.name === "mine"), { name: "mine", provider: "new", upstream_model: "ok", price: { input_per_mtok: 0.5, output_per_mtok: 2 }, caps: { vision: false } });
    assert.deepEqual(c.routes.mix, { deployments: [{ model: "mine", weight: 3 }, { model: "oai/ok" }], fallback: ["ant/claude"], fallback_on: ["timeout"], retry: { max_attempts: 2 } });
    // Fields without a place in the form survive it.
    assert.equal((await submit("providers/save", { name: "brief", kind: "openai_compatible", base_url: MOCK + "/v1", keys: "MOCK_KEY", allow_private: "1" })).status, 303);
    assert.deepEqual((await current()).providers.find(p => p.name === "brief").timeouts, { idle: "1500ms" });
    // The rarer settings have fields too, and leave the entry when they are emptied.
    const rare = { name: "new", kind: "openai_compatible", base_url: MOCK + "/v1", keys: "MOCK_KEY", allow_private: "1", more: "1" };
    assert.equal((await submit("providers/save", { ...rare, idle: "45s", total: "2m", no_stream_options: "1" })).status, 303);
    c = (await current()).providers.find(p => p.name === "new");
    assert.deepEqual([c.timeouts, c.quirks], [{ idle: "45s", total: "2m" }, { no_stream_options: true }]);
    assert.match(await plain(await panel("providers/edit?name=new")), /name="idle" value="45s"/);
    assert.equal((await submit("providers/save", { ...rare, idle: "soon" })).status, 400);
    assert.equal((await submit("providers/save", rare)).status, 303);
    c = (await current()).providers.find(p => p.name === "new");
    assert.deepEqual([c.timeouts, c.quirks], [undefined, undefined]);
    let r = await submit("providers/check", { name: "new" });
    assert.match(await plain(r), /class="notice good"/);
    r = await submit("providers/check", { name: "gone" });
    const text = await plain(r);
    assert.match(text, /class="notice bad"/);
    assert.ok(!text.includes("sk-mock"));
    const wrong = [["providers/save", { fresh: "1", name: "new", kind: "gemini", base_url: MOCK }], ["providers/save", { fresh: "1", name: "x", kind: "openai_compatible", base_url: "https://x.example/v1", keys: "sk-proj-abc123" }], ["providers/save", { fresh: "1", name: "x y", kind: "openai_compatible", base_url: "https://x.example/v1" }], ["models/save", { fresh: "1", name: "y", provider: "nobody" }], ["models/save", { fresh: "1", name: "y", provider: "new", input: "abc" }], ["routes/save", { fresh: "1", name: "z", targets: "" }], ["routes/save", { fresh: "1", name: "z", targets: "nobody/x" }], ["routes/save", { fresh: "1", name: "z", targets: "oai/ok 0" }], ["providers/remove", { name: "new" }]];
    const kept = JSON.stringify(await current());
    for (const [path, form] of wrong) assert.equal((await submit(path, form)).status, 400, path + JSON.stringify(form));
    assert.equal(JSON.stringify(await current()), kept, "a refused form changed the settings");
    assert.equal((await submit("routes/remove", { name: "mix" })).status, 303);
    assert.equal((await submit("models/remove", { name: "mine" })).status, 303);
    assert.equal((await submit("providers/remove", { name: "new" })).status, 303);
    assert.deepEqual(await current(), before);
    assert.equal((await submit("settings/limits", { rpm: "77", days: "9" })).status, 303);
    assert.match(await plain(await panel("keys/edit")), /name="rpm" value="77"/);
    c = await current();
    assert.deepEqual(c.defaults, { key_limits: { rpm: 77 }, request_retention_days: 9 });
    const revision = /name="revision" value="(\d+)"/.exec(await plain(await panel("settings")))[1];
    assert.equal((await submit("settings/text", { revision, config: JSON.stringify(before) })).status, 303);
    assert.equal((await submit("settings/text", { revision, config: "{}" })).status, 400, "an old page overwrote newer settings");
    assert.deepEqual(await current(), before);
  },
  async "another site cannot use the panel's forms"() {
    const form = { name: "evil" };
    for (const headers of [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { "sec-fetch-site": "none" }, { origin: "http://evil.example" }, { origin: "null" }, {}]) {
      assert.equal((await submit("keys/save", form, headers)).status, 403, JSON.stringify(headers));
    }
    assert.equal((await submit("keys/save", form, { origin: URL_ })).status, 200);
  },
  async "people sign in with a name and a password"() {
    await withAccounts("token.db", {}, async ({ base, port, send, get, first }) => {
      let r = await get("keys?done=saved");
      assert.equal(r.status, 303);
      r = await fetch(new URL(r.headers.get("location"), base));
      assert.equal(new URL(r.url).pathname, "/backstage/login");
      let text = await plain(r);
      assert.ok(text.includes('action="/backstage/signup"') && !/token/i.test(text), "a fresh gateway does not ask for the first account alone");
      // Whoever makes the first account is an admin, so it takes someone on this machine.
      for (const far of [{ "x-forwarded-for": "203.0.113.9" }, { forwarded: "for=203.0.113.9" }]) {
        assert.equal((await get("login", far)).status, 403);
        assert.equal((await send("signup", { username: "evil", password: "evil password" }, far)).status, 403);
      }
      const named = (method, path, body = "") => new Promise((ok, no) => { const s = net.connect(port, "127.0.0.1", () => s.write(`${method} /backstage/${path} HTTP/1.1\r\nHost: evil.example\r\nOrigin: http://evil.example\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`)); let t = ""; s.on("data", d => t += d); s.on("end", () => ok(t)); s.on("error", no); });
      assert.match(await named("GET", "login"), /^HTTP\/1\.1 403/);
      assert.match(await named("POST", "signup", "username=evil&password=evil+password"), /^HTTP\/1\.1 403/);
      assert.equal((await send("keys/save", { name: "x" })).status, 401);
      const boss = { username: "Boss", password: "boss password" };
      for (const [change, status] of [[{ password: "short" }, 400], [{ username: "a b" }, 400], [{ username: "" }, 400], [{ username: "bosspassword", password: "BossPassword" }, 400]]) {
        r = await send("signup", { ...boss, ...change });
        assert.equal(r.status, status, JSON.stringify(change));
        assert.equal(r.headers.get("set-cookie"), null);
      }
      for (const site of ["cross-site", "same-site", "none"]) assert.equal((await send("signup", boss, { "sec-fetch-site": site })).status, 403);
      const made = await Promise.all([1, 2, 3].map(n => send("signup", { ...boss, username: "boss" + n })));
      assert.equal(made.filter(x => x.headers.get("set-cookie")).length, 1, "several first accounts");
      const name = "boss" + (made.findIndex(x => x.headers.get("set-cookie")) + 1);
      assert.equal((await send("signup", { ...boss, username: "late" })).status, 403);
      assert.equal((await send("login", { token: "open sesame", username: name, password: "open sesame" })).status, 401);
      // With an account there, other machines may sign in.
      assert.equal((await get("login", { "x-forwarded-for": "203.0.113.9" })).status, 200);
      const login = { username: name, password: "boss password" };
      r = await get("login?next=/backstage/keys");
      assert.match(await plain(r), /name="next" value="\/backstage\/keys"/);
      assert.ok(!(await (await get("login?next=" + encodeURIComponent('"><script>alert(1)</script>'))).text()).includes("<script>alert"));
      assert.equal((await send("keys/save", { name: "x" })).status, 401);
      for (const wrong of [{ password: "wrong" }, { password: "" }, { username: "nobody" }, { username: "" }, { username: '"><script>alert(1)</script>' }]) {
        r = await send("login", { ...login, ...wrong });
        assert.equal(r.status, 401, JSON.stringify(wrong));
        assert.equal(r.headers.get("set-cookie"), null);
        const text = await r.text();
        assert.match(text, /That user name or password is not right/);
        assert.ok(!text.includes("<script>alert"));
      }
      assert.equal((await send("login", login, { "sec-fetch-site": "cross-site" })).status, 403);
      for (const next of ["https://evil.example/", "//evil.example", "/backstage/../v1", "/backstage/%2e%2e/v1", "/backstage/logout", "/v1/models", "javascript:alert(1)", "/backstage/\r\nX-Evil: 1"]) {
        r = await send("login", { ...login, next });
        assert.equal(r.status, 303);
        assert.equal(r.headers.get("location"), "/backstage/", next);
        assert.equal(r.headers.get("x-evil"), null);
      }
      r = await send("login", { ...login, username: " " + name.toUpperCase() + " ", next: "/backstage/keys" }, { "x-forwarded-proto": "https" });
      assert.match(r.headers.get("set-cookie"), /; Secure$/);
      r = await send("login", { ...login, next: "/backstage/keys" });
      assert.equal(r.headers.get("location"), "/backstage/keys");
      assert.match(r.headers.get("set-cookie"), /; HttpOnly; SameSite=Strict$/);
      const cookie = r.headers.get("set-cookie").split(";")[0];
      assert.equal((await get("keys", { cookie })).status, 200);
      assert.equal((await get("keys", { cookie: cookie + "x" })).status, 303);
      assert.equal((await get("login?next=/backstage/keys", { cookie })).headers.get("location"), "/backstage/keys");
      assert.equal((await fetch(base + "api/keys", { headers: { cookie } })).status, 401, "the cookie opens the JSON API");
      assert.equal((await fetch(base + "api/keys", { headers: { authorization: "Bearer open sesame" } })).status, 200);
      r = await send("logout", {}, { cookie });
      assert.equal(r.headers.get("location"), "/backstage/login?done=signed-out");
      assert.match(await (await get("login?done=signed-out")).text(), /You are signed out/);
      assert.equal((await get("keys", { cookie })).status, 303);
      // Guessing has to wait, also when many guesses come at once, and other people do not.
      const guesses = [];
      for (let i = 0; i < 6; i++) guesses.push(...await Promise.all([1, 2, 3, 4].map(() => send("login", { username: "victim", password: "guess" }).then(x => x.status))));
      assert.equal(guesses.filter(s => s === 401).length, 10, guesses.join(" "));
      assert.ok(guesses.slice(12).every(s => s === 429), guesses.join(" "));
      assert.equal((await send("login", login)).status, 303);
    });
  },
  async "a member sees only what is theirs"() {
    await withAccounts("roles.db", {}, async ({ base, port, env: own, send, get, signIn, api }) => {
      const boss = { cookie: await signIn("boss") };
      const page = async (path, who) => plain(await get(path, who));
      for (const [username, role] of [["anna", "member"], ["ben", "member"]]) assert.equal((await send("users/save", { username, role, password: username + " password" }, boss)).status, 303);
      assert.equal((await send("users/save", { username: "Anna", role: "admin", password: "another password" }, boss)).status, 400, "two people with one name");
      assert.equal((await send("users/save", { username: "cara", role: "owner", password: "cara password" }, boss)).status, 400);
      const id = {};
      for (const m of (await page("users", boss)).matchAll(/<td>(\w+)(?:<small>you<\/small>)?<\/td>.*?users\/edit\?id=(\w+)/g)) id[m[1]] = m[2];
      assert.deepEqual(Object.keys(id), ["anna", "ben", "boss"]);
      assert.ok(!(await page("users", boss)).includes("argon2id"));
      const provider = { fresh: "1", name: "oai", kind: "openai_compatible", base_url: MOCK + "/v1", keys: "MOCK_KEY", allow_private: "1" };
      assert.equal((await send("providers/save", provider, boss)).status, 303);
      const key = {};
      for (const who of ["anna", "ben", ""]) key[who] = /<pre id="new-key">(bgw_[^<]+)</.exec(await plain(await send("keys/save", { name: (who || "shared") + "-laptop", owner: id[who] ?? "" }, boss)))[1];
      assert.equal((await send("keys/save", { name: "x", owner: "nobody" }, boss)).status, 400);
      const chat = (who, app) => fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", headers: { authorization: "Bearer " + key[who], "x-app-name": app }, body: JSON.stringify(ask("oai/ok")) });
      const request = {};
      for (const who of ["anna", "ben", ""]) { const r = await chat(who, "app-of-" + (who || "all")); assert.equal(r.status, 200); request[who] = r.headers.get("x-gateway-request-id"); }
      await until("the log rows", async () => { const t = await page("requests", boss); return ["anna", "ben", "all"].every(w => t.includes("app-of-" + w)); });

      const anna = { cookie: await signIn("anna") };
      assert.equal((await get("", anna)).status, 200);
      let text = await page("keys", anna);
      assert.ok(text.includes("anna-laptop") && !text.includes("ben-laptop") && !text.includes("shared-laptop") && !text.includes("keys/edit") && !text.includes("keys/revoke"));
      const keyOf = who => key[who].split("_")[1];
      for (const path of ["requests", "requests?range=all", "requests?q=app-of", "requests?q=key%3Aben", "requests?q=-app%3Aanna", "requests?key=" + keyOf("ben"), "requests?id=" + request.ben, "requests?id=" + request[""], "?by=key", "?by=app", "?by=app&range=30d"]) {
        text = await page(path, anna);
        // What was typed into the search stands in its field again.
        text = text.replace(/<input type="search"[^>]*>/, "");
        assert.ok(!text.includes("app-of-ben") && !text.includes("app-of-all") && !text.includes("ben-laptop") && !text.includes("shared-laptop"), path);
        assert.ok(!text.includes(`<code>${request.ben}</code>`) && !text.includes(`<code>${request[""]}</code>`), path);
      }
      assert.match(await page("requests?id=" + request.anna, anna), new RegExp(`<code>${request.anna}</code>`));
      assert.match(await page("requests", anna), /<strong>1<\/strong><span>in this view/);
      assert.match(await page("requests?id=" + request.ben, boss), new RegExp(`<code>${request.ben}</code>`));
      // Every page and form that is not on a member's list is refused, and changes nothing.
      const before = await (await api("GET", "config")).text();
      for (const path of ["providers", "providers/edit?name=oai", "models", "models/edit", "routes", "routes/edit", "keys/edit", "keys/edit?id=" + keyOf("anna"), "users", "users/edit", "users/edit?id=" + id.anna, "status", "settings", "nothing-here", "account/", "Settings", "//settings"]) assert.equal((await get(path, anna)).status, 403, path);
      for (const [path, form] of [["providers/save", provider], ["providers/check", { name: "oai" }], ["providers/remove", { name: "oai" }], ["providers/keys/remove", { id: "x" }], ["models/save", { fresh: "1", name: "m", provider: "oai" }], ["routes/save", { fresh: "1", name: "r", targets: "oai/ok" }], ["keys/save", { name: "mine" }], ["keys/save", { id: keyOf("ben"), name: "taken", owner: id.anna }], ["keys/revoke", { id: keyOf("ben") }], ["users/save", { id: id.anna, role: "admin" }], ["users/save", { username: "evil", role: "admin", password: "evil password" }], ["users/remove", { id: id.ben }], ["settings/limits", { rpm: "1" }], ["settings/text", { config: "{}" }]]) assert.equal((await send(path, form, anna)).status, 403, path);
      assert.equal(await (await api("GET", "config")).text(), before);
      assert.equal((await chat("ben", "x")).status, 200);
      text = await page("", anna);
      assert.deepEqual([.../<nav.*?<\/nav>/s.exec(text)[0].matchAll(/>(\w+)<\/a>/g)].map(m => m[1]), ["Overview", "Requests", "Keys", "Connect"]);
      assert.ok(!(await page("connect", anna)).includes("keys/edit"));

      // A password change needs the old one, and signs out the other browsers.
      const other = { cookie: await signIn("anna") };
      assert.equal((await send("account", { current: "wrong", password: "new anna password" }, anna)).status, 400);
      assert.equal((await send("account", { current: "anna password", password: "short" }, anna)).status, 400);
      assert.equal((await send("account", { current: "anna password", password: " new anna password " }, anna)).status, 303);
      assert.equal((await get("keys", anna)).status, 200);
      assert.equal((await get("keys", other)).status, 303);
      assert.equal((await send("login", { username: "anna", password: "anna password" })).status, 401);
      assert.equal((await send("login", { username: "anna", password: " new anna password " })).status, 303);
      // A new role counts at once, for a browser that is signed in already.
      assert.equal((await send("users/save", { id: id.anna, role: "admin" }, boss)).status, 303);
      assert.equal((await get("settings", anna)).status, 200);
      assert.equal((await send("users/save", { id: id.anna, role: "member" }, boss)).status, 303);
      assert.equal((await get("settings", anna)).status, 403);
      // There is always an admin.
      assert.equal((await send("users/save", { id: id.boss, role: "member" }, boss)).status, 400);
      assert.equal((await send("users/remove", { id: id.boss }, boss)).status, 400);
      // Whoever is removed is out, and so are their keys. Nobody else's are.
      const ben = { cookie: await signIn("ben") };
      assert.equal((await send("users/remove", { id: id.ben }, boss)).status, 303);
      assert.equal((await get("keys", ben)).status, 303);
      assert.equal((await chat("ben", "x")).status, 401);
      assert.equal((await chat("anna", "x")).status, 200);
      assert.equal((await chat("", "x")).status, 200);
      assert.equal((await send("login", { username: "ben", password: "ben password" })).status, 401);
      // The command line does the same, and a running gateway notices.
      const run = (...args) => execFileSync(BIN, args, { env: own, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
      const plainText = run("users", "create", "dora");
      assert.equal(run("users", "list"), "member  anna\nadmin  boss\nmember  dora");
      run("keys", "create", "dora-phone", "--user", "dora");
      // Not by signing in again and again: that is what a guesser does.
      await until("the new account", async () => (await page("users", boss)).includes("<td>dora</td>") && (await page("keys", boss)).includes("dora-phone"));
      assert.match(await page("keys", { cookie: await signIn("dora", plainText) }), /dora-phone/);
      const again = run("users", "password", "boss");
      await until("the old session to end", async () => (await get("users", boss)).status === 303);
      assert.equal((await send("login", { username: "boss", password: again })).status, 303);
      assert.throws(() => run("users", "remove", "boss"), /only admin/);
      run("users", "remove", "dora");
      for (const f of readdirSync(dir).filter(f => f.startsWith("roles.db"))) for (const secret of ["new anna password", plainText, again]) assert.ok(!readFileSync(join(dir, f)).includes(secret), f + " holds a password");
    });
  },
  async "only the first person signs up, unless that is allowed"() {
    const form = (username, more = {}) => ({ username, password: username + " password", ...more });
    await withAccounts("closed.db", {}, async ({ base, send, get, signIn }) => {
      assert.match(await plain(await get("login")), /action="\/backstage\/signup"/);
      const boss = { cookie: await signIn("boss") };
      for (const path of ["signup", "login"]) { const text = await plain(await get(path)); assert.ok(!text.includes("backstage/signup"), path + " offers a closed sign-up"); }
      assert.equal((await get("signup")).status, 403);
      const r = await send("signup", form("eve"));
      assert.equal(r.status, 403);
      assert.equal(r.headers.get("set-cookie"), null);
      assert.match(await r.text(), /Sign-up is closed/);
      assert.ok(!(await plain(await get("users", boss))).includes("<td>eve"));
      // An admin still adds people.
      assert.equal((await send("users/save", form("anna", { role: "member" }), boss)).status, 303);
    });
    await withAccounts("welcome.db", { GATEWAY_SIGNUPS: "on" }, async ({ base, send, get, signIn }) => {
      const far = { "x-forwarded-for": "203.0.113.9" };
      assert.equal((await send("signup", form("eve"), far)).status, 403, "a stranger became the admin");
      const boss = { cookie: await signIn("boss") };
      assert.match(await plain(await get("login")), /href="\/backstage\/signup"/);
      assert.equal((await get("signup", far)).status, 200);
      // Whatever a form asks for, whoever signs up is a member.
      let r = await send("signup", form("Eve", { role: "admin", id: "x" }), far);
      assert.equal(r.status, 303);
      const eve = { cookie: r.headers.get("set-cookie").split(";")[0] };
      assert.match(await plain(await get("", eve)), /You have no key yet/);
      assert.equal((await get("users", eve)).status, 403);
      assert.equal((await send("signup", form("eve"))).status, 400, "a taken name");
      assert.equal((await send("signup", form("boss", { password: "taken over now" }))).status, 400);
      assert.equal((await get("users", boss)).status, 200);
      assert.equal((await send("signup", form("fay"), { "sec-fetch-site": "cross-site" })).status, 403);
      const many = [];
      for (let i = 0; i < 32; i++) many.push((await send("signup", form("guest" + i))).status);
      assert.ok(many.slice(0, 20).every(s => s === 303) && many.at(-1) === 429, many.join(" "));
      assert.equal((await send("login", form("eve", { password: "Eve password" }))).status, 303);
    });
    assert.throws(() => execFileSync(BIN, ["serve"], { env: { ...env, GATEWAY_SIGNUPS: "maybe" }, stdio: "pipe", timeout: 5000 }), e => /GATEWAY_SIGNUPS must be on or off/.test(e.stderr));
  },
  async "strangers, clients and members learn nothing about the setup"() {
    const secrets = /org-Secret|acme-secret|sk-proj|MOCK_KEY|UNSET_VAR|llm\.internal|127\.0\.0\.1:1\b|GATEWAY_|blood_gateway|Users page|argon2|\.db\b/;
    // A name of a provider and any other get the same answer, whoever's library asks.
    const shape = async (path, headers) => {
      const r = await fetch(URL_ + path, { method: "POST", headers, body: "{}" });
      const names = [...r.headers.keys()].filter(n => n !== "date").join();
      return `${r.status} ${names} ${(await r.text()).replace(/"request_id":"[^"]*"/, "")}`;
    };
    for (const headers of [{}, { authorization: "Bearer bgw_nope_x" }, { "x-api-key": "nope", "anthropic-version": "2023-06-01" }]) {
      const other = await shape("/no-such-provider/v1/x", headers);
      assert.match(other, /^401 /);
      for (const name of ["oai", "ant", "gem", "openai"]) for (const rest of ["v1/x", "v1/v1/x", "../x"]) assert.equal(await shape(`/${name}/${rest === "../x" ? "%2e%2e/x" : rest}`, headers), other, name);
    }
    for (const path of ["", "login", "signup", "status", "users", "api/keys", "metrics", "nothing"]) {
      const text = await (await fetch(URL_ + "/backstage/" + path)).text();
      assert.ok(!secrets.test(text), path + ": " + secrets.exec(text));
    }
    assert.equal(await (await fetch(URL_ + "/backstage/api/keys")).text(), await (await fetch(URL_ + "/backstage/metrics")).text());
    await withAccounts("leaks.db", {}, async ({ base, port, send, get, signIn }) => {
      const far = await (await get("login", { "x-forwarded-for": "203.0.113.9" })).text();
      assert.ok(!secrets.test(far) && !/account|sign/i.test(far.replace(/class="[^"]*"/g, "").replace(/<title>.*?<\/title>/, "")), far);
      const boss = { cookie: await signIn("boss") };
      assert.equal((await send("users/save", { username: "anna", role: "member", password: "anna password" }, boss)).status, 303);
      const id = /users\/edit\?id=(\w+)/.exec(await plain(await get("users", boss)))[1];
      const setup = { providers: [provider("oai", "openai_compatible", "/v1"), ...["refused", "limited", "refused2", "limited2", "hidden"].map(n => provider(n, "openai_compatible", "/v1")), { name: "unset", kind: "openai_compatible", base_url: "https://x.example/v1", keys: ["env:UNSET_VAR"] }, { name: "far", kind: "openai_compatible", base_url: "https://llm.internal/v1", keys: ["env:MOCK_KEY"] }, { name: "shut", kind: "openai_compatible", base_url: "http://127.0.0.1:1/v1", keys: ["env:MOCK_KEY"], allow_private: true }], models: [{ name: "hers", provider: "oai", upstream_model: "ok" }, { name: "not-hers", provider: "hidden", upstream_model: "ok" }], auto_providers: false };
      const revision = /name="revision" value="(\d+)"/.exec(await plain(await get("settings", boss)))[1];
      assert.equal((await send("settings/text", { revision, config: JSON.stringify(setup) }, boss)).status, 303);
      const make = async models => /<pre id="new-key">(bgw_[^<]+)</.exec(await plain(await send("keys/save", { name: "annas", owner: id, models }, boss)))[1];
      const key = await make("hers, refused/*, limited/*, refused2/*, limited2/*, oai/*, unset/*, far/*, shut/*");
      const call = (path, model, more = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { authorization: "Bearer " + key }, body: JSON.stringify(ask(model, more)) });
      for (const [path, model, status] of [["/v1/chat/completions", "refused/bad-key", 502], ["/v1/chat/completions", "refused/x", 503], ["/v1/chat/completions", "limited/org-limit", 429], ["/v1/chat/completions", "unset/x", 503], ["/v1/chat/completions", "far/x", 502], ["/v1/chat/completions", "shut/x", 502], ["/v1/chat/completions", "nothing", 404], ["/refused2/v1/chat/completions", "bad-key", 502], ["/limited2/v1/chat/completions", "org-limit", 429], ["/oai/v1/chat/completions", "ok", 200], ["/v1/chat/completions", "hers", 200]]) {
        const r = await call(path, model);
        const all = JSON.stringify([...r.headers]) + await r.text();
        assert.equal(r.status, status, path + " " + model + all);
        assert.ok(!secrets.test(all) && !all.includes("hidden") && !all.includes("not-hers"), path + " " + model + ": " + all);
      }
      const anna = { cookie: await signIn("anna") };
      const log = await until("the log rows", async () => { const t = await plain(await get("requests", anna)); return t.includes("shut/x") && t.includes("far/x") && t.includes(">hers<") && t; });
      const ids = [...new Set([...log.matchAll(/id=(\w{20})/g)].map(m => m[1]))];
      assert.ok(ids.length >= 8);
      for (const path of ["", "requests?q=UNSET_VAR", "requests?q=internal", "keys", "connect", ...ids.map(i => "requests?id=" + i)]) {
        // What was typed into the search stands in its field again.
        const text = (await plain(await get(path, anna))).replace(/<input type="search"[^>]*>/, "").replace(/(name="q"|q=)[^&"]*"?/g, "");
        assert.ok(!secrets.test(text) && !text.includes("not-hers") && !text.includes("hidden/"), path + ": " + secrets.exec(text));
      }
      assert.match(await plain(await get("connect", anna)), /value="hers"/);
      // An admin still finds out what went wrong.
      const told = (await Promise.all(ids.map(async i => plain(await get("requests?id=" + i, boss))))).join("");
      assert.match(told, /Incorrect API key provided/);
      assert.match(told, /llm\.internal/);
      assert.match(await plain(await get("providers", boss)), /UNSET_VAR/);
    });
  },
  async "accounts close a gateway that has no token"() {
    await withAccounts("open.db", { GATEWAY_ADMIN_TOKEN: "" }, async ({ base, send, get, signIn }) => {
      const api = () => fetch(base + "api/keys", { headers: { "x-requested-with": "blood-gateway" } });
      assert.equal((await api()).status, 200);
      assert.equal((await fetch(base + "api/keys")).status, 403);
      assert.equal((await get("users")).status, 303, "the panel is open without an account");
      assert.equal((await send("users/save", { username: "boss", role: "admin", password: "boss password" })).status, 401);
      assert.equal((await send("signup", { username: "boss", password: "boss password" })).status, 303);
      assert.equal((await get("users")).status, 303);
      assert.equal((await send("keys/save", { name: "x" })).status, 401);
      assert.equal((await api()).status, 401, "the JSON API is a way around the login");
      assert.equal((await fetch(base + "metrics", { headers: { "x-requested-with": "blood-gateway" } })).status, 401);
      assert.equal((await send("signup", { username: "evil", password: "evil password" })).status, 403);
      assert.equal((await get("users", { cookie: await signIn("boss") })).status, 200);
    }, false);
  },
  async "only a signed-in admin adds provider keys, and they stay secret"() {
    const port = await freePort();
    const base = `http://127.0.0.1:${port}/backstage/`;
    const pasted = "sk-pasted-in-the-panel-9876";
    const own = { PATH: process.env.PATH, GATEWAY_ADDR: `127.0.0.1:${port}`, GATEWAY_DB: join(dir, "vault.db"), GATEWAY_PRICES: "off", GATEWAY_ADMIN_TOKEN: "open sesame", GATEWAY_SECRET_KEY: "0123456789abcdef0123456789abcdef", GATEWAY_WORKERS: "8" };
    let other, cookie = "";
    const boot = async more => {
      if (other) { const gone = new Promise(r => other.on("exit", r)); other.kill("SIGTERM"); await gone; }
      other = spawn(BIN, ["serve"], { env: { ...own, ...more, first: "" }, stdio: "ignore" });
      await until("the server", () => fetch(base + "panel.css").then(r => r.ok, () => false));
      const boss = { username: "boss", password: "boss password" };
      const r = await send(more.first ? "signup" : "login", boss, {});
      cookie = r.headers.get("set-cookie").split(";")[0];
    };
    const send = (path, form, headers = { cookie }) => fetch(base + path, { method: "POST", redirect: "manual", headers: { "sec-fetch-site": "same-origin", ...headers }, body: new URLSearchParams(form) });
    const page = async path => plain(await fetch(base + path, { headers: { cookie } }));
    const api = (method, path, body) => fetch(base + "api/" + path, { method, headers: { authorization: "Bearer open sesame" }, body });
    const openai = { name: "openai", kind: "openai_compatible", base_url: MOCK + "/v1", keys: "OPENAI_API_KEY", allow_private: "1" };
    try {
      await boot({ first: true });
      const client = (await (await api("POST", "keys", JSON.stringify({ name: "app" }))).json()).key;
      const chat = () => fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", headers: { authorization: "Bearer " + client }, body: JSON.stringify(ask("openai/ok")) });
      // Neither a stranger nor someone with a gateway key gets to add one.
      for (const headers of [{}, { cookie: "bgw_session=guess" }, { authorization: "Bearer " + client }]) assert.equal((await send("providers/save", { ...openai, api_key: pasted }, headers)).status, 401);
      assert.equal((await chat()).status, 503);
      for (const wrong of ["two words here", "short", "x".repeat(1001)]) {
        const r = await send("providers/save", { ...openai, api_key: wrong });
        assert.equal(r.status, 400, wrong);
        assert.ok(!(await r.text()).includes(`value="${wrong}"`));
      }
      assert.equal((await send("providers/save", { ...openai, api_key: pasted })).status, 303);
      assert.equal((await chat()).status, 200);
      assert.equal(seen.at(-1).headers.authorization, "Bearer " + pasted);
      assert.equal((await send("providers/save", { ...openai, api_key: pasted })).status, 400, "the same key twice");
      // Saving without a key keeps the one that is there.
      assert.equal((await send("providers/save", openai)).status, 303);
      assert.equal((await chat()).status, 200);
      assert.match(await page("providers"), /ends in 9876/);
      for (const text of [await page("providers"), await page("providers/edit?name=openai"), await page("settings"), await (await api("GET", "config")).text(), execFileSync(BIN, ["config", "export"], { env: own, encoding: "utf8" })]) assert.ok(!text.includes(pasted));
      for (const f of readdirSync(dir).filter(f => f.startsWith("vault.db"))) assert.ok(!readFileSync(join(dir, f)).includes(pasted), f + " holds the key as it is");
      await boot({});
      assert.equal((await chat()).status, 200, "the key is lost after a restart");
      await boot({ GATEWAY_SECRET_KEY: "another-secret-another-secret-12" });
      assert.equal((await chat()).status, 503);
      assert.match(await page("providers"), /no key/);
      await boot({ GATEWAY_SECRET_KEY: "" });
      assert.equal((await send("providers/save", { ...openai, api_key: "sk-another-key" })).status, 400);
      await boot({});
      const id = /name="id" value="([^"]+)"/.exec(await page("providers/edit?name=openai"))[1];
      assert.equal((await send("providers/keys/remove", { id }, {})).status, 401);
      assert.equal((await send("providers/keys/remove", { id })).status, 303);
      assert.equal((await chat()).status, 503);
      // The keys of a provider go with it.
      assert.equal((await send("providers/save", { ...openai, api_key: pasted })).status, 303);
      assert.equal((await send("providers/remove", { name: "openai" })).status, 303);
      assert.equal((await send("providers/save", openai)).status, 303);
      assert.equal((await chat()).status, 503);
    } finally { other?.kill("SIGTERM"); }
    assert.throws(() => execFileSync(BIN, ["serve"], { env: { ...own, GATEWAY_SECRET_KEY: "short" }, stdio: "pipe", timeout: 5000 }), e => /at least 32/.test(e.stderr));
  },
  async "stopping lets a stream finish, and spend survives a restart"() {
    const poor = (await (await admin("GET", "keys")).json()).find(k => k.name === "poor");
    const r = await post("/v1/chat/completions", ask("oai/long", { stream: true }));
    const text = r.text();
    const held = await (await fetch(URL_ + "/backstage/metrics", { headers: TOKEN })).text();
    assert.match(held, /gateway_requests_running 1\n/);
    assert.match(held, /gateway_body_bytes_held 0\n/, "a body is kept although its answer has begun");
    server.kill("SIGTERM");
    await sleep(400);
    // A new connection: a kept one may still be served.
    await assert.rejects(new Promise((ok, no) => { const s = net.connect(PORT, "127.0.0.1", () => { s.destroy(); ok(); }); s.on("error", no); }));
    assert.match(await text, /"t29"[\s\S]*\[DONE\]/);
    assert.deepEqual(await server.ended, { code: 0, signal: null });
    await start();
    const again = (await (await admin("GET", "keys")).json()).find(k => k.name === "poor");
    assert.equal(again?.spent_nano, poor?.spent_nano);
    if (poor) assert.ok(poor.spent_nano > 0);
    assert.equal((await rowOf(r.headers.get("x-gateway-request-id"))).status, 200);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (only && !name.includes(only)) continue;
  const from = Date.now();
  try { await run(); console.log(`ok    ${name} (${Date.now() - from} ms)`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.stack ?? e).split("\n").slice(0, 12).join("\n      ")}`); }
  if (server.exitCode !== null) { console.log("the server ended early\n" + log); failed++; break; }
}
server.kill("SIGTERM");
await server.ended;
mock.closeAllConnections();
mock.close();
if (failed) console.log("server log:\n" + log);
rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
