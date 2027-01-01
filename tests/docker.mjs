// Tests a container image with compose.yaml and a mock provider, as docs/docker.md describes it.
//   node tests/docker.mjs IMAGE
// Needs Docker with Compose, and Node 20 or later. It has containers, volumes and a secret of its own,
// and removes them afterwards. The mock runs on this machine, which is also how a container reaches Ollama.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import assert from "node:assert/strict";

const image = process.argv[2];
if (!image) { console.error("usage: node tests/docker.mjs IMAGE"); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), "blood-gateway-docker-"));
const project = "bgw-test-" + randomBytes(4).toString("hex");
const sleep = ms => new Promise(r => setTimeout(r, ms));

const args = ["compose", "-p", project, "--project-directory", dir, "-f", join(dir, "compose.yaml"), "-f", join(dir, "image.json")];
const run = (words, input) => execFileSync("docker", [...args, ...words], { encoding: "buffer", input, stdio: ["pipe", "pipe", "pipe"], timeout: 120_000, env });
const compose = (...words) => run(words).toString().trim();
const program = (...words) => compose("exec", "-T", "gateway", ...words);
const inspect = () => JSON.parse(execFileSync("docker", ["inspect", compose("ps", "-aq", "gateway")], { encoding: "utf8" }))[0];
const { GATEWAY_SECRET_KEY: _, ...env } = process.env;

const up = async () => {
  compose("up", "-d", "--wait", "--wait-timeout", "60");
  // The port may need a moment longer, and connections kept from an earlier container are gone.
  for (let n = 0; !(await fetch(base + "/health").then(r => r.ok, () => false)); n++) { assert.ok(n < 50, "the port doesn't answer"); await sleep(100); }
};

const chunk = (text, finish = null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "real", choices: [{ index: 0, delta: text ? { content: text } : {}, finish_reason: finish }] })}\n\n`;
const keys = [];
const mock = http.createServer((req, res) => {
  const parts = [];
  req.on("data", d => parts.push(d));
  req.on("end", async () => {
    keys.push(req.headers.authorization);
    if (!JSON.parse(Buffer.concat(parts).toString()).stream) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: "x", object: "chat.completion", model: "real", choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 4 } }));
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (let n = 0; n < 20; n++) { res.write(chunk(`t${n} `)); await sleep(100); }
    res.write(chunk("", "stop"));
    res.end("data: [DONE]\n\n");
  });
});
// Docker for the Mac forwards to 127.0.0.1. On Linux, containers come in through Docker's bridge.
await new Promise(r => mock.listen(0, process.platform === "linux" ? "0.0.0.0" : "127.0.0.1", r));

const port = await new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const base = `http://127.0.0.1:${port}`;
let cookie = "", client = "", password = "";
const get = (path, headers = {}) => fetch(base + path, { redirect: "manual", headers: { cookie, ...headers } });
const submit = (path, form, headers = {}) => fetch(base + "/backstage/" + path, { method: "POST", redirect: "manual", headers: { cookie, "sec-fetch-site": "same-origin", ...headers }, body: new URLSearchParams(form) });
const ask = stream => fetch(base + "/v1/chat/completions", { method: "POST", headers: { authorization: "Bearer " + client }, body: JSON.stringify({ model: "host/real", stream, messages: [{ role: "user", content: "hi" }] }) });
const signIn = async () => {
  const r = await submit("login", { username: "boss", password });
  assert.equal(r.status, 303, "the admin cannot sign in");
  cookie = r.headers.get("set-cookie").split(";")[0];
};
const answers = async () => {
  const r = await ask(false);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await r.json()).choices[0].message.content, "Hello");
  assert.equal(keys.at(-1), "Bearer sk-from-the-panel", "the stored provider key was not used");
};

const steps = {
  "without a secret, Compose stops and says why"() {
    writeFileSync(join(dir, ".env"), readFileSync(".env.example"));
    const r = spawnSync("docker", [...args, "up", "-d"], { encoding: "utf8", env });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /GATEWAY_SECRET_KEY is missing/);
  },
  async "it becomes healthy, as a user without rights, on this machine only"() {
    const secret = randomBytes(32).toString("base64");
    writeFileSync(join(dir, ".env"), readFileSync(".env.example", "utf8").replace(/^GATEWAY_SECRET_KEY=$/m, "GATEWAY_SECRET_KEY=" + secret).replace(/^#BLOOD_GATEWAY_PORT=.*$/m, "BLOOD_GATEWAY_PORT=" + port), { mode: 0o600 });
    await up();
    const c = inspect();
    assert.equal(c.State.Health.Status, "healthy");
    assert.deepEqual(c.NetworkSettings.Ports, { "8080/tcp": [{ HostIp: "127.0.0.1", HostPort: String(port) }] });
    assert.equal(program("id", "-u"), "65532");
    assert.match(program("cat", "/proc/1/status"), /^Uid:\t65532\t65532[\s\S]*^CapEff:\t0+$/m);
    assert.deepEqual(program("ls", "/data").split("\n").sort(), ["blood-gateway.db", "blood-gateway.db-shm", "blood-gateway.db-wal"]);
  },
  "it carries the licenses of everything in the program"() {
    const at = "/usr/share/doc/blood-gateway/", files = ["LICENSE", ...readdirSync("tools/licenses").map(f => "tools/licenses/" + f)];
    assert.ok(files.length > 5, "tools/licenses is nearly empty");
    for (const f of files) assert.ok(run(["exec", "-T", "gateway", "cat", at + f.split("/").at(-1)]).equals(readFileSync(f)), f + " is not in the image as it is here");
  },
  async "nobody becomes the first admin through the port"() {
    assert.deepEqual(await (await get("/health")).json(), { status: "ok" });
    for (const more of [{}, { "x-forwarded-for": "127.0.0.1" }, { "x-forwarded-host": "localhost" }]) {
      assert.equal((await get("/backstage/", more)).status, 403);
      assert.equal((await submit("signup", { username: "thief", password: "a long password" }, more)).status, 403);
    }
    assert.equal((await get("/backstage/api/keys", { "x-requested-with": "blood-gateway" })).status, 401);
    assert.equal(program("blood-gateway", "users", "list"), "");
  },
  async "a command in the container makes the first admin, and prints the password only there"() {
    assert.match(compose("logs", "gateway"), /or run: blood-gateway users create NAME --role admin$/m);
    password = program("blood-gateway", "users", "create", "boss", "--role", "admin");
    assert.match(password, /^\w{20}$/);
    await sleep(1500);
    await signIn();
    assert.match(await (await get("/backstage/")).text(), /Overview/);
    assert.ok(!compose("logs", "gateway").includes(password), "the password is in the log");
    const secure = async headers => (await submit("login", { username: "boss", password }, headers)).headers.get("set-cookie").includes("; Secure");
    assert.equal(await secure({ "x-forwarded-proto": "https", "x-forwarded-for": "192.0.2.1" }), true);
    assert.equal(await secure({}), false);
    assert.equal((await submit("signup", { username: "late", password: "a long password" })).status, 403);
  },
  async "a provider on the host answers, and a stream is not held back"() {
    const provider = { fresh: "1", name: "host", kind: "openai_compatible", base_url: `http://host.docker.internal:${mock.address().port}/v1`, api_key: "sk-from-the-panel", allow_private: "1" };
    assert.equal((await submit("providers/save", provider)).status, 303);
    client = program("blood-gateway", "keys", "create", "test");
    await sleep(1500);
    await answers();
    const times = []; let text = "";
    for await (const part of (await ask(true)).body) { times.push(Date.now()); text += Buffer.from(part).toString(); }
    assert.match(text, /t0 [\s\S]*t19 [\s\S]*\[DONE\]/);
    assert.ok(times.at(-1) - times[0] > 1500, "the stream came all at once");
  },
  async "a stop lets a running stream finish"() {
    const r = await ask(true);
    const stop = promisify(execFile)("docker", [...args, "stop"], { env });
    assert.match(await r.text(), /t19 [\s\S]*\[DONE\]/);
    await stop;
    const { State } = inspect();
    assert.deepEqual([State.ExitCode, State.OOMKilled], [0, false]);
    assert.match(compose("logs", "gateway"), /stopping; running requests may finish/);
  },
  async "accounts, keys and the log outlive the container"() {
    const before = inspect().Id;
    compose("down");
    await up();
    assert.notEqual(inspect().Id, before);
    await signIn();
    await answers();
    assert.match(await (await get("/backstage/requests")).text(), /host\/real/);
  },
  async "a backup restores into an empty volume"() {
    compose("stop");
    const backup = run(["run", "--rm", "-T", "--no-deps", "--entrypoint", "tar", "gateway", "-czf", "-", "-C", "/data", "."]);
    compose("down", "--volumes");
    run(["run", "--rm", "-T", "--no-deps", "--entrypoint", "sh", "gateway", "-c", "rm -f /data/* && tar -xzf - -C /data"], backup);
    await up();
    await signIn();
    await answers();
  },
};

copyFileSync("compose.yaml", join(dir, "compose.yaml"));
writeFileSync(join(dir, "image.json"), JSON.stringify({ services: { gateway: { image, pull_policy: "never" } } }));
let failed = false;
try {
  for (const [name, step] of Object.entries(steps)) {
    const began = Date.now();
    try { await step(); } catch (e) { console.log("not ok: " + name); throw e; }
    console.log(`ok: ${name} (${((Date.now() - began) / 1000).toFixed(1)} s)`);
  }
} catch (e) {
  failed = true;
  console.error(e.stderr?.toString() || e);
  try { console.error(compose("logs", "gateway")); } catch {}
} finally {
  try { compose("down", "--volumes", "--timeout", "5"); } catch (e) { failed = true; console.error(String(e.stderr)); }
  mock.closeAllConnections(); mock.close();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
