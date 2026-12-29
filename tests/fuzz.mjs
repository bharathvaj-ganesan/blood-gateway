// Sends damaged requests, with a provider that gives damaged answers, and checks that the gateway
// neither ends nor leaks what requests hold. A trap in Blood ends the whole process.
//   node tests/fuzz.mjs ./blood_gateway [seconds] [seed]
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const BIN = resolve(process.argv[2] ?? "./blood_gateway"), SECONDS = Number(process.argv[3] ?? 15);
let state = Number(process.argv[4] ?? Date.now() % 1e9);
console.log("seed", state);
const rnd = n => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) % n; };
const pick = list => list[rnd(list.length)];
const odd = () => pick([null, true, false, 0, -1, 1.5, 1e308, 1e19, 18446744073709551615, -9e18, "", "x", "é\u0000\ud800", "data:", "data:;base64,", "data:image/png;base64,QQ==", "auto", [], {}, [[]], [null], "a".repeat(300), { type: "text" }, { type: "tool_use" }, { type: "image_url", image_url: 3 }, { function: null }]);
function damage(v, depth = 0) {
  if (rnd(12) === 0) return odd();
  if (Array.isArray(v)) { const o = v.map(x => damage(x, depth + 1)); if (rnd(8) === 0) o.push(odd()); return o; }
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(() => rnd(15) !== 0).map(([k, x]) => [rnd(40) === 0 ? "zz" : k, damage(x, depth + 1)]));
  return v;
}
const text = v => { let s = JSON.stringify(v) ?? ""; if (rnd(25) === 0) s = s.slice(0, rnd(s.length + 1)); if (rnd(40) === 0) s = "[".repeat(5000) + s; return s; };

const tool = { type: "function", function: { name: "f", description: "d", parameters: { type: "object" } } };
const openai = model => ({ model, stream: rnd(2) === 0, stream_options: { include_usage: true }, max_tokens: 10, temperature: 1, n: 1, stop: ["a"], reasoning_effort: "low", response_format: { type: "json_schema", json_schema: { schema: {} } }, tool_choice: { type: "function", function: { name: "f" } }, tools: [tool], messages: [{ role: "system", content: "s" }, { role: "user", content: [{ type: "text", text: "t" }, { type: "image_url", image_url: { url: "data:image/png;base64,QQ==" } }] }, { role: "assistant", content: null, tool_calls: [{ id: "c", type: "function", function: { name: "f", arguments: "{}" } }] }, { role: "tool", tool_call_id: "c", content: "{}" }] });
const anthropic = model => ({ model, stream: rnd(2) === 0, max_tokens: 10, system: [{ type: "text", text: "s" }], stop_sequences: ["x"], tool_choice: { type: "tool", name: "f" }, tools: [{ name: "f", input_schema: {} }], messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "QQ==" } }, { type: "text", text: "t" }] }, { role: "assistant", content: [{ type: "tool_use", id: "t", name: "f", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "r" }] }] });

const usage = { prompt_tokens: 3, completion_tokens: 2, cost: 0.1, is_byok: true, cost_details: { upstream_inference_cost: 0.2 }, prompt_tokens_details: { cached_tokens: 1 } };
const events = {
  openai: () => [{ choices: [{ index: 0, delta: { content: "a", reasoning_content: "r", tool_calls: [{ index: 0, id: "i", function: { name: "f", arguments: "{" } }] }, finish_reason: null }] }, { choices: [{ delta: {}, finish_reason: "stop" }], usage }, { error: { message: "m", code: 429 } }],
  anthropic: () => [{ type: "message_start", message: { model: "m", usage: { input_tokens: 5, cache_read_input_tokens: 2 } } }, { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "i", name: "f" } }, { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: "{}" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "x" } }, { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 3 } }, { type: "message_stop" }],
  gemini: () => [{ candidates: [{ content: { parts: [{ text: "a", thought: true }, { functionCall: { name: "f", args: {} } }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2, thoughtsTokenCount: 1 } }],
};
const whole = {
  openai: () => ({ id: "x", model: "m", choices: [{ message: { content: "a", tool_calls: [{ id: "i", function: { name: "f", arguments: "{}" } }] }, finish_reason: "stop" }], usage }),
  anthropic: () => ({ content: [{ type: "text", text: "a" }, { type: "tool_use", id: "i", name: "f", input: {} }], stop_reason: "end_turn", usage: { input_tokens: 3, output_tokens: 1 } }),
  gemini: () => ({ ...events.gemini()[0], embeddings: [{ values: [1] }] }),
};
const mock = http.createServer((req, res) => {
  req.on("error", () => {}); res.on("error", () => {});
  req.resume(); req.on("end", () => {
    const kind = req.url.includes("v1beta") ? "gemini" : req.url.includes("messages") ? "anthropic" : "openai";
    if (rnd(30) === 0) return res.destroy();
    if (rnd(12) === 0) { res.writeHead(pick([400, 401, 403, 404, 429, 500, 529, 302, 204]), { "retry-after": pick(["1", "-1", "x", "99999999999999999999", "Tue, 29 Dec 2026 00:00:10 GMT"]) }); return res.end(rnd(2) ? text(damage({ error: { message: "m", code: "c", status: "RESOURCE_EXHAUSTED" } })) : ""); }
    if (rnd(2)) { res.writeHead(200, { "content-type": "application/json" }); return res.end(text(damage(whole[kind]()))); }
    res.writeHead(200, { "content-type": "text/event-stream" });
    let out = "";
    for (const e of events[kind]()) { const d = damage(e); out += `event: ${e.type ?? "message"}${pick(["\n", "\r\n", "\r"])}data: ${text(d)}\n\n`; }
    if (rnd(3)) out += "data: [DONE]\n\n";
    for (let at = 0; at < out.length;) { const n = 1 + rnd(200); res.write(out.slice(at, at + n)); at += n; }
    if (rnd(15) === 0) res.destroy(); else res.end();
  });
});
await new Promise(r => mock.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${mock.address().port}`, dir = mkdtempSync(join(tmpdir(), "blood-fuzz-"));
const PORT = await new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const env = { PATH: process.env.PATH, GATEWAY_ADDR: `127.0.0.1:${PORT}`, GATEWAY_DB: join(dir, "f.db"), GATEWAY_PRICES: "off", K: "k", GATEWAY_ADMIN_TOKEN: "t" };
// Many copies of each provider, so that pauses do not stop everything.
const providers = [], names = [];
for (let i = 0; i < 40; i++) for (const [n, kind, path] of [["oai", "openai_compatible", "/v1"], ["ant", "anthropic", ""], ["gem", "gemini", ""]]) { providers.push({ name: n + i, kind, base_url: base + path, keys: ["env:K"], allow_private: true }); names.push(n + i); }
writeFileSync(join(dir, "c.json"), JSON.stringify({ auto_providers: false, providers }));
execFileSync(BIN, ["config", "import", join(dir, "c.json")], { env, stdio: "ignore" });
const make = (...limits) => execFileSync(BIN, ["keys", "create", "f", ...limits], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const KEY = make(), LIMITED = make("--budget", "900000", "--tpm", "900000000", "--concurrency", "20", "--models", "oai1/*,ant1/*,gem1/*");
const server = spawn(BIN, ["serve"], { env, stdio: ["ignore", "ignore", "pipe"] });
let log = ""; server.stderr.on("data", d => { log = (log + d).slice(-4000); });
let made;
for (let i = 0; i < 40 && !made; i++) {
  await new Promise(r => setTimeout(r, 250));
  made = await fetch(`http://127.0.0.1:${PORT}/backstage/signup`, { method: "POST", redirect: "manual", headers: { "sec-fetch-site": "same-origin" }, body: "username=boss&password=boss+password" }).catch(() => undefined);
}
// Signed in, or every page would only lead to the login.
const cookie = made.headers.get("set-cookie").split(";")[0];

const agent = new http.Agent({ keepAlive: true, maxSockets: 32 });
const statuses = {}; let recent = [], settling = false;
const send = (method, path, body, headers = {}) => new Promise(done => {
  recent.push(`${method} ${path} ${String(body).slice(0, 300)}`); recent = recent.slice(-40);
  const r = http.request({ port: PORT, host: "127.0.0.1", method, path, agent, headers: { authorization: "Bearer " + (rnd(8) ? KEY : LIMITED), ...(path.startsWith("/backstage/") && !path.includes("logout") ? { cookie, ...(rnd(8) ? { authorization: "Bearer t" } : {}) } : {}), ...headers } }, res => {
    statuses[res.statusCode] = (statuses[res.statusCode] ?? 0) + 1;
    if (rnd(40) === 0 && !settling) { r.destroy(); return done(); }
    let got = ""; res.on("data", d => { got += d; }); res.on("end", () => done(got)); res.on("error", () => done()); res.on("close", () => done());
  });
  r.on("error", () => done()); r.setTimeout(15000, () => { r.destroy(); done(); }); r.end(body);
});
const raw = bytes => new Promise(done => { const s = net.connect(PORT, "127.0.0.1", () => s.end(bytes)); s.resume(); s.on("close", () => done()); s.on("error", () => done()); });
const noise = () => Buffer.from(Array.from({ length: rnd(200) }, () => rnd(256)));
const words = ["", "1", "-1", "0", "18446744073709551615", "99999999999999999999999", "1e308", "nan", "é", "\u0000", "\ud800", "a\r\nb: c", "a".repeat(300), "2030-01-01", "2030-13-41", "30d", "all", "cost", "key", "openai_compatible", "gemini", "http://127.0.0.1:1", "https://[::1", "p 3", "oai1/m 2\noai2/m", "{\"a\":1", "[]", "status:error", "status:4xx", "in>3", "cost<0.0000000001", "ms>=1e99", "-", "\"", "\"a b", "-model:\"x", "error:", "%_'", "/backstage/keys", "//x", "openai-sdk"];
const query = names => names.filter(() => rnd(3) === 0).map(n => n + "=" + encodeURIComponent(pick(words).toWellFormed())).join("&");
const one = () => {
  const model = pick(names) + "/m";
  switch (rnd(14)) {
    case 0: return raw(Buffer.concat([Buffer.from(pick(["", "GET / HTTP/1.1\r\n", "OPTIONS * HTTP/1.1\r\nHost: a\r\n\r\n", "CONNECT a:1 HTTP/1.1\r\nHost: a:1\r\n\r\n", "POST /v1/messages HTTP/1.1\r\nHost: a\r\nTransfer-Encoding: chunked\r\nAuthorization: Bearer " + KEY + "\r\n\r\nfffffffffffffffff\r\n", "POST /v1/messages HTTP/1.1\r\nHost: a\r\nContent-Length: 99999999999999999999\r\n\r\n", "GET // HTTP/1.1\r\nHost: a\r\n\r\n"])), noise()]));
    case 1: return send("POST", "/v1/embeddings", text(damage({ model, input: ["a", "b"] })));
    case 2: return send("POST", "/v1/messages/count_tokens", text(damage(anthropic(model))));
    case 3: return send("POST", `/${pick(names)}/${pick(["v1/chat/completions", "v1/messages", "v1beta/models/m:streamGenerateContent?key=1&alt=sse", "v1beta/models/%3A%ff:x", "..", "%", "?&=", "v1beta/models/"])}`, text(damage(openai("m"))));
    case 4: return send(pick(["GET", "POST", "PUT", "HEAD"]), "/backstage/" + pick(["", "metrics", "api/keys", "api/overview", "api/requests?limit=-1", "api/requests?limit=99999999999999999999999", "api/keys/x/revoke", "api/keys//revoke"]), pick(["", text(damage({ name: "n", models: ["a"], rpm: 5, budget_usd: 1.5, expires: "2030-01-01" }))]));
    case 5: return send(pick(["GET", "HEAD", "DELETE"]), pick(["/v1/models", "/", "/health", "/v1", "//", "/v1/", "/" + pick(names), "/" + pick(names) + "/", "/backstage"]), "");
    case 12: return send("GET", "/backstage/" + pick(["", "requests", "requests", "providers", "providers/edit", "models/edit", "routes/edit", "keys", "keys/edit", "connect", "status", "settings", "users", "users/edit", "account", "login", "é"]) + "?" + query(["q", "range", "show", "by", "page", "key", "id", "name", "app", "model", "done"]), "");
    case 13: return send("POST", "/backstage/" + pick(["providers/save", "providers/check", "providers/remove", "models/save", "models/remove", "routes/save", "routes/remove", "keys/save", "keys/revoke", "settings/limits", "settings/text", "login", "logout", "account", "signup", "users/remove"]),
      query(["name", "id", "fresh", "kind", "base_url", "keys", "models", "rpm", "tpm", "concurrency", "budget", "expires", "provider", "input", "max_tokens", "targets", "fallback", "attempts", "days", "revision", "config", "token", "next"]) + (rnd(3) ? "" : "%&=%zz&&\u0000"), { "sec-fetch-site": pick(["same-origin", "same-origin", "same-origin", "cross-site"]) });
    case 6: case 7: case 8: return send("POST", "/v1/messages", text(damage(anthropic(model))));
    default: return send("POST", "/v1/chat/completions", text(damage(openai(model))));
  }
};
const end = Date.now() + SECONDS * 1000; let count = 0;
await Promise.all(Array.from({ length: 32 }, async () => { while (Date.now() < end && server.exitCode === null && server.signalCode === null) { await one(); count++; } }));
let ok = server.exitCode === null && server.signalCode === null;
if (ok) {
  settling = true;
  // A new connection each time, and some patience: this much traffic can use up the local ports.
  let metrics, why;
  for (let i = 0; i < 20 && !metrics; i++) {
    await new Promise(r => setTimeout(r, 1500));
    metrics = await fetch(`http://127.0.0.1:${PORT}/backstage/metrics`, { headers: { authorization: "Bearer t", connection: "close" }, signal: AbortSignal.timeout(5000) }).then(r => r.text(), e => { why = e.cause ?? e; });
  }
  if (why) console.log("reading the metrics failed at first:", String(why));
  for (const line of ["gateway_requests_running 0", "gateway_body_bytes_held 0", "gateway_log_rows_queued 0"]) if (!metrics?.includes(line + "\n")) { ok = false; console.log("expected", line, "\n", metrics?.split("\n").filter(l => l.includes(line.split(" ")[0]))); }
} else console.log("the server ended:", server.exitCode, server.signalCode, "\n" + log, "\nlast requests:\n" + recent.join("\n"));
console.log(count, "requests, statuses", JSON.stringify(statuses));
agent.destroy(); server.kill("SIGTERM"); if (server.exitCode === null && server.signalCode === null) await new Promise(r => server.on("exit", r));
mock.closeAllConnections(); mock.close(); rmSync(dir, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
