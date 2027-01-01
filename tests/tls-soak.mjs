// A soak test: 80,000 requests, each over a new TLS connection to a mock provider. It fails when the
// gateway loses memory, open files or TLS sessions on the way. Blood holds at most 65,536 TLS sessions
// at once, so a leak of those ends in failed requests before the run is over.
//
// Linux only, with openssl, as root, in a mount namespace of its own:
//   sudo unshare --mount node tests/tls-soak.mjs ./blood_gateway
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const ROUNDS = 40, PER_ROUND = 5000, LANES = 32;
// Of each round, this many refused certificates, and as many good answers in between.
const REFUSALS = 50;
// Blood's limit on TLS sessions at the same time.
const SESSIONS = 65_536;
const WARM_ROUNDS = 4;
const GROWTH_MB = 1000;
const SPARE_FILES = 5;

const BIN = resolve(process.argv[2] ?? "./blood_gateway");
const ROOTS = "/etc/ssl/certs/ca-certificates.crt";
// The gateway trusts what the machine trusts, and has no setting to change that. So this test lays a
// list with its own CA over the machine's, and only for itself: nobody outside the namespace sees it.
if (process.platform !== "linux" || process.getuid() !== 0 || readlinkSync("/proc/self/ns/mnt") === readlinkSync("/proc/1/ns/mnt")) {
  console.error("run this on Linux as: sudo unshare --mount node tests/tls-soak.mjs ./blood_gateway");
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), "blood-gateway-soak-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, check, ms = 20_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await check(); if (v) return v; await sleep(50); }
  throw new Error("timed out waiting for " + what);
};

// Certificates: a CA the gateway trusts, another it doesn't, and what they sign.
const openssl = (...args) => execFileSync("openssl", args, { cwd: dir, stdio: ["ignore", "ignore", "pipe"] });
const makeCa = name => {
  writeFileSync(join(dir, "ca.cnf"), `[req]\nprompt = no\ndistinguished_name = dn\nx509_extensions = ext\n[dn]\nCN = soak test ${name}\n[ext]\nbasicConstraints = critical, CA:TRUE\nkeyUsage = critical, keyCertSign\n`);
  openssl("req", "-x509", "-config", "ca.cnf", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-days", "2", "-keyout", name + ".key", "-out", name + ".crt");
};
const makeCert = (name, ca, san) => {
  writeFileSync(join(dir, "leaf.ext"), `subjectAltName = ${san}\nextendedKeyUsage = serverAuth\n`);
  openssl("req", "-new", "-subj", "/CN=" + name, "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", name + ".key", "-out", name + ".csr");
  openssl("x509", "-req", "-in", name + ".csr", "-CA", ca + ".crt", "-CAkey", ca + ".key", "-CAcreateserial", "-days", "2", "-extfile", "leaf.ext", "-out", name + ".crt");
  return { key: readFileSync(join(dir, name + ".key")), cert: readFileSync(join(dir, name + ".crt")), minVersion: "TLSv1.3" };
};
const HOSTS = ["127.0.0.1", "127.0.0.2", "127.0.0.3", "127.0.0.4"];
const here = HOSTS.map(h => "IP:" + h).join(", ");
makeCa("trusted");
makeCa("stranger");
const good = makeCert("good", "trusted", here);
const bad = [makeCert("unknown-ca", "stranger", here), makeCert("other-name", "trusted", "DNS:elsewhere.example")];
writeFileSync(join(dir, "roots.pem"), readFileSync(ROOTS, "utf8") + "\n" + readFileSync(join(dir, "trusted.crt"), "utf8"));
execFileSync("mount", ["--bind", join(dir, "roots.pem"), ROOTS]);

// The mock provider. The message says how it behaves, and who waits for the request to arrive.
let connected = 0, refused = 0, open = 0;
const arrived = new Map();
const chunk = (text, finish = null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "m", choices: [{ index: 0, delta: text ? { content: text } : {}, finish_reason: finish }] })}\n\n`;
const WHOLE = JSON.stringify({ id: "x", object: "chat.completion", model: "m", choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 4 } });
const answer = (req, res) => {
  let body = "";
  req.on("data", d => { body += d; });
  req.on("end", async () => {
    const [kind, id] = JSON.parse(body).messages[0].content.split(" ");
    if (kind === "give-up") return arrived.get(id)?.();
    if (kind === "plain" || kind === "cut-plain") {
      res.writeHead(200, { "content-type": "application/json", "content-length": WHOLE.length });
      if (kind === "plain") return res.end(WHOLE);
      res.write(WHOLE.slice(0, 40));
      await sleep(5);
      return res.destroy();
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(chunk("Hel"));
    if (kind === "leave") { const t = setInterval(() => res.write(chunk("more")), 100); res.on("close", () => clearInterval(t)); return; }
    await sleep(5);
    if (kind === "cut-stream") return res.destroy();
    res.end(chunk("lo") + chunk("", "stop") + "data: [DONE]\n\n");
  });
};
const provide = async host => {
  // It never closes an idle connection, so one that the gateway keeps would be seen.
  const s = https.createServer({ ...good, keepAliveTimeout: 0 }, answer);
  s.on("connection", c => { open++; c.on("close", () => open--); });
  s.on("secureConnection", c => { if (c.getProtocol() === "TLSv1.3" && !c.isSessionReused()) connected++; });
  s.on("tlsClientError", () => refused++);
  await new Promise(r => s.listen(0, host, r));
  return s;
};
const mocks = await Promise.all(HOSTS.map(provide));
// This one changes its certificate.
const moody = await provide(HOSTS[0]);

const PORT = await new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const env = { PATH: process.env.PATH, GATEWAY_ADDR: `127.0.0.1:${PORT}`, GATEWAY_DB: join(dir, "soak.db"), GATEWAY_PRICES: "off", GATEWAY_CONNECTIONS: "400", GATEWAY_ADMIN_TOKEN: "open sesame", MOCK_KEY: "sk-mock" };
const names = [...HOSTS.map((_, i) => "mock" + i), "moody"];
writeFileSync(join(dir, "config.json"), JSON.stringify({
  auto_providers: false,
  providers: [...mocks, moody].map((s, i) => ({ name: names[i], kind: "openai_compatible", base_url: `https://${s.address().address}:${s.address().port}/v1`, keys: ["env:MOCK_KEY"], allow_private: true })),
  // One attempt, so that no failure is hidden by a second try.
  routes: Object.fromEntries(names.map(n => [n, { deployments: [{ model: n + "/m" }], retry: { max_attempts: 1 } }])),
}));
const cli = (...args) => execFileSync(BIN, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
cli("config", "import", join(dir, "config.json"));
const KEY = cli("keys", "create", "soak");

let log = "";
const server = spawn(BIN, ["serve"], { env, stdio: ["ignore", "ignore", "pipe"] });
server.stderr.on("data", d => { log += d; });
const ended = new Promise(r => server.on("exit", (code, signal) => r({ code, signal })));

// What the gateway says of itself, over a connection that is closed again.
const metrics = () => new Promise((ok, no) => {
  http.get({ port: PORT, host: "127.0.0.1", path: "/backstage/metrics", agent: false, headers: { authorization: "Bearer open sesame" } }, res => {
    let text = "";
    res.on("data", d => { text += d; }).on("error", no).on("end", () => ok(name => Number(new RegExp(`^${name} (\\d+)$`, "m").exec(text)?.[1])));
  }).on("error", no);
});
const files = () => readdirSync(`/proc/${server.pid}/fd`).length;
const memory = () => Number(/^VmRSS:\s+(\d+) kB$/m.exec(readFileSync(`/proc/${server.pid}/status`, "utf8"))[1]) / 1024;

// Each kind of request, and the outcome it must have.
const KINDS = {
  plain: (status, text) => status === 200 && text.includes('"content":"Hello"'),
  stream: (status, text) => status === 200 && text.includes('"content":"lo"') && text.endsWith("data: [DONE]\n\n"),
  "cut-plain": status => status === 502,
  "cut-stream": (status, text) => status === 200 && text.includes('"error"') && !text.includes("[DONE]"),
  leave: (_, text) => text === "left",
  "give-up": (_, text) => text === "left",
};
// The provider's failures stay apart: five in a row would make the gateway pause it.
const MIX = ["plain", "stream", "plain", "cut-plain", "stream", "plain", "stream", "leave", "plain", "stream", "plain", "stream", "cut-stream", "plain", "stream", "plain", "give-up", "stream", "plain", "stream"];
const tally = {}, wrong = [];
let sent = 0, agent;
const ask = (kind, route, right = KINDS[kind], label = kind) => new Promise(done => {
  const id = String(sent++);
  const finish = (status, text) => {
    arrived.delete(id);
    tally[label] = (tally[label] ?? 0) + 1;
    if (!right(status, text)) wrong.push(`request ${id}, ${label}: ${status} ${text.slice(0, 300)}; reused ${req.reusedSocket}, before it ${was}`);
    done();
  };
  const body = JSON.stringify({ model: route, stream: ["stream", "cut-stream", "leave"].includes(kind), messages: [{ role: "user", content: `${kind} ${id}` }] });
  let over = false;
  const end = (status, text) => { if (!over) { over = true; finish(status, text); } };
  const req = http.request({ port: PORT, host: "127.0.0.1", path: "/v1/chat/completions", method: "POST", agent, headers: { authorization: "Bearer " + KEY, "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => {
    let text = "";
    res.setEncoding("utf8");
    res.on("data", d => { text += d; if (kind === "leave" && text.includes('"Hel"')) { end(0, "left"); req.destroy(); } });
    res.on("end", () => end(res.statusCode, text)).on("error", e => end(res.statusCode, text + e));
  });
  let was = "";
  req.on("socket", c => { was = `${c.lastKind} ${Date.now() - c.lastAt} ms`; c.lastKind = label; c.lastAt = Date.now(); });
  req.on("error", e => end(0, String(e)));
  req.setTimeout(30_000, () => req.destroy(new Error("no answer within 30 s")));
  if (kind === "give-up") arrived.set(id, () => { end(0, "left"); req.destroy(); });
  req.end(body);
});

// A round of requests. At its end everybody hangs up, and the gateway should hold nothing any more.
const round = async () => {
  agent = new http.Agent({ keepAlive: true });
  let next = 0, busiest = 0, mostFiles = 0, done = false;
  const lane = async () => {
    for (let i; (i = next++) < PER_ROUND - 2 * REFUSALS && wrong.length < 2000;) await ask(MIX[i % MIX.length], names[Math.floor(i / MIX.length) % HOSTS.length]);
  };
  const refusals = async () => {
    for (let i = 0; i < REFUSALS && wrong.length < 2000; i++) {
      moody.setSecureContext(bad[i % bad.length]);
      await ask("plain", "moody", (status, text) => status === 502 && text.includes("could not connect to the provider"), "refused certificate");
      moody.setSecureContext(good);
      await ask("plain", "moody");
    }
  };
  const watch = async () => {
    while (!done) {
      busiest = Math.max(busiest, (await metrics())("gateway_requests_running"));
      mostFiles = Math.max(mostFiles, files());
      await sleep(250);
    }
  };
  const watching = watch();
  try { await Promise.all([...Array.from({ length: LANES }, lane), refusals()]); } finally { done = true; await watching.catch(() => {}); agent.destroy(); }
  return { busiest, mostFiles };
};
const rest = () => until("the gateway to let go of everything", async () => {
  const m = await metrics();
  // The one connection is the question itself.
  return open === 0 && m("gateway_requests_running") === 0 && m("gateway_connections_open") === 1 && m("gateway_log_rows_queued") === 0;
}).then(() => sleep(500));

const row = (...cells) => console.log(cells.map((c, i) => String(c).padStart([8, 15, 9, 7, 11, 11, 11, 8][i])).join(""));
const began = Date.now();
let problem;
const samples = [];
try {
  await until("the server", () => metrics().catch(() => null));
  await sleep(500);
  const sample = (more = {}) => {
    const s = { memory: memory(), files: files(), ...more };
    samples.push(s);
    row(sent, connected, refused, s.files, s.memory.toFixed(1) + " MB", s.busiest ?? "", s.mostFiles ?? "", Math.round((Date.now() - began) / 1000) + " s");
  };
  row("requests", "TLS connections", "refused", "files", "memory", "most running", "most files", "time");
  sample();
  for (let i = 0; i < ROUNDS; i++) {
    const seen = await round();
    await rest();
    sample(seen);
    assert.ok(files() <= samples[0].files + SPARE_FILES, `${files()} files are open at rest, and ${samples[0].files} were at the start`);
  }
  assert.equal(wrong.length, 0, "requests ended in the wrong way");
  assert.equal(refused, ROUNDS * REFUSALS, "the gateway refused another number of certificates");
  assert.equal(connected, sent - refused, "not every request made a TLS connection of its own");
  assert.ok(connected > SESSIONS, "too few connections to fill Blood's table of TLS sessions");
  const warm = samples[WARM_ROUNDS].memory, last = samples.at(-1).memory;
  console.log(`memory: ${samples[0].memory.toFixed(1)} MB at the start, ${warm.toFixed(1)} MB after ${WARM_ROUNDS * PER_ROUND} requests, ${last.toFixed(1)} MB at the end`);
  assert.ok(last - warm <= GROWTH_MB, `memory grew by ${(last - warm).toFixed(1)} MB after the warm-up; at most ${GROWTH_MB} MB is fine`);
} catch (e) { problem = e; }
console.log(Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(", "));
server.kill("SIGTERM");
const end = await Promise.race([ended, sleep(40_000)]);
if (!problem && (end?.code !== 0 || end.signal)) problem = new Error("the gateway did not stop well: " + JSON.stringify(end));
server.kill("SIGKILL");
if (problem) console.log(`FAIL  ${problem.message}\n${wrong.slice(0, 100).join("\n")}\nserver log:\n${log}`);
else console.log("ok    nothing leaks");
execFileSync("umount", [ROOTS]);
rmSync(dir, { recursive: true, force: true });
process.exit(problem ? 1 : 0);
