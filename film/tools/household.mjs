// The invented household behind the film: a gateway of our own with a throwaway database, a mock provider on
// this machine, made-up people and a month of made-up requests. Nothing here talks to a real provider.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sleep } from "./chrome.mjs";

// Nobody's keys: they only have to look like keys, and end in something to recognise.
export const PROVIDER_KEYS = { openai: "sk-invented-for-the-film-not-a-key-7Q2f", anthropic: "sk-ant-invented-for-the-film-not-a-key-xK9d" };
export const PEOPLE = { karthik: "admin", lakshmi: "member", kavya: "member", arjun: "member" };
export const password = (name) => `${name} is invented`;

// What each key did in 30 days, and whose it is: Karthik is Dad, Kavya the daughter. `dice` picks the random
// numbers, so that a key can be renamed without changing what it spent. An uneven key has busy and quiet days. Prices are dollars for a million tokens; the cost is worked out from them.
const PRICE = { "anthropic/claude-sonnet-4-5": [3, 15], "anthropic/claude-haiku-4-5": [1, 5], "openai/gpt-5-mini": [0.25, 2] };
export const HABITS = {
  "claude-code": { person: "karthik", dice: 11, uneven: true, model: "anthropic/claude-sonnet-4-5", app: "claude-code", aDay: 13, hours: [8, 12], input: 5200, output: 480 },
  codex: { person: "karthik", dice: 5, uneven: true, model: "openai/gpt-5-mini", app: "codex", aDay: 7, hours: [7, 12], input: 14000, output: 1500 },
  "daughter-homework": { person: "kavya", dice: 3, model: "anthropic/claude-sonnet-4-5", app: "openai-node", aDay: 9, hours: [5, 11], input: 7600, output: 900, total: 10_000_000_000 },
  "dad-tablet": { person: "karthik", dice: 3, model: "anthropic/claude-haiku-4-5", app: "openai-python", aDay: 3, hours: [4, 10], input: 1800, output: 700 },
  "nightly-script": { person: "karthik", dice: 14, model: "anthropic/claude-sonnet-4-5", app: "python", aDay: 24, hours: [2, 3], input: 8200, output: 620 },
};
const DAY = 86_400_000;

// The same numbers every time.
function dice(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }

// The port asked for, or any free one when that is taken.
const portNear = (wanted) => new Promise((r) => {
  const s = net.createServer();
  s.once("error", () => portNear(0).then(r));
  s.listen(wanted, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); });
});

export async function openHousehold(binary) {
  if (!existsSync(binary)) throw new Error(`There is no gateway at ${binary}. Build one with: blood pkg fetch && blood build`);
  const dir = mkdtempSync(join(tmpdir(), "gateway-film-"));
  const mock = http.createServer((req, res) => {
    req.resume().on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "x", object: "chat.completion", model: "llama3.2", choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 4 } }));
    });
  });
  const mockPort = await portNear(8788);
  await new Promise((r) => mock.listen(mockPort, "127.0.0.1", r));
  // Never 8080: that may be somebody's real gateway.
  const port = await portNear(8787);
  const db = join(dir, "film.db"), base = `http://127.0.0.1:${port}`;
  // Only these variables: a provider key in the shell must not get in.
  const env = { PATH: process.env.PATH, GATEWAY_ADDR: `127.0.0.1:${port}`, GATEWAY_DB: db, GATEWAY_PRICES: "off", GATEWAY_WORKERS: "8", GATEWAY_SECRET_KEY: randomBytes(32).toString("base64") };
  let server, ended;
  const start = async () => {
    let log = "";
    server = spawn(resolve(binary), ["serve"], { env, cwd: dir, stdio: ["ignore", "ignore", "pipe"] });
    server.stderr.on("data", (d) => { log += d; });
    ended = new Promise((r) => server.on("exit", r));
    for (let i = 0; ; i++) {
      if (server.exitCode !== null || i > 200) throw new Error("the gateway did not start:\n" + log);
      if (await fetch(base + "/health").then((r) => r.ok, () => false)) return;
      await sleep(50);
    }
  };
  const stop = async () => { server.kill("SIGTERM"); await ended; };
  await start();

  return {
    base, panel: base + "/backstage", localModel: `http://127.0.0.1:${mock.address().port}/v1`,
    ask: async (key, model = "local/llama3.2") => {
      const r = await fetch(base + "/v1/chat/completions", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }] }) });
      const body = await r.json();
      return { status: r.status, message: body.error?.message ?? "", answer: body.choices?.[0]?.message?.content ?? "" };
    },
    // Lets 30 days pass: writes the log the gateway would have kept, while it is stopped.
    aMonthLater: async () => {
      await stop();
      const sql = new DatabaseSync(db), now = Date.now(), today = now - (now % DAY), month = new Date(now).toISOString().slice(0, 7);
      const ids = Object.fromEntries(sql.prepare("SELECT id, name FROM keys").all().map((k) => [k.name, k.id]));
      const columns = sql.prepare("SELECT name FROM pragma_table_info('requests')").all().map((c) => c.name);
      const put = sql.prepare(`INSERT INTO requests (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`);
      const spent = {};
      let n = 0;
      sql.exec("BEGIN");
      for (const [name, h] of Object.entries(HABITS)) {
        const roll = dice(h.dice * 7919 + h.input), [pin, pout] = PRICE[h.model], rows = [];
        for (let day = 29; day >= 0; day--) {
          const count = Math.round(h.aDay * (h.uneven ? 0.5 + roll() : 0.8 + 0.4 * roll()));
          for (let i = 0; i < count; i++) {
            const at = today - day * DAY + (h.hours[0] + roll() * (h.hours[1] - h.hours[0])) * 3_600_000;
            const input = Math.round(h.input * (0.5 + roll())), output = Math.round(h.output * (0.5 + roll()));
            rows.push({ at: Math.min(at, now - 60_000 - roll() * 600_000), input, output, failed: roll() < 0.012, wait: Math.round(500 + 900 * roll()), first: 0 });
          }
        }
        const nano = (r) => (r.failed ? 0 : (r.input * pin + r.output * pout) * 1000);
        if (h.total) {
          // Someone who used up exactly what they may: scale the month, and let the last answer make up the rest.
          const scale = h.total / rows.reduce((a, r) => a + nano(r), 0);
          for (const r of rows) { r.input = Math.round(r.input * scale); r.output = Math.round(r.output * scale); }
          const last = rows.findLast((r) => !r.failed);
          last.output = Math.max(1, last.output + Math.ceil((h.total - rows.reduce((a, r) => a + nano(r), 0)) / (pout * 1000)));
        }
        for (const r of rows) {
          const ts = new Date(r.at).toISOString(), cost = nano(r);
          spent[name] = (spent[name] ?? 0) + cost;
          const row = {
            id: `film${String(++n).padStart(8, "0")}`, ts, month: ts.slice(0, 7), key_id: ids[name], app: h.app, mode: "chat", path: "/v1/chat/completions", route: h.model,
            provider: h.model.split("/")[0], upstream: h.model.split("/")[1], status: r.failed ? 503 : 200, stream: 1, error_type: r.failed ? "unavailable" : "", error_message: r.failed ? "overloaded" : "",
            attempts: 1, input_tokens: r.failed ? 0 : r.input, output_tokens: r.failed ? 0 : r.output, cost_nano: cost, price_source: "config", first_byte_ms: r.failed ? 0 : r.wait, total_ms: r.wait + r.output * 9,
          };
          put.run(...columns.map((c) => row[c] ?? 0));
        }
        sql.prepare("INSERT OR REPLACE INTO spend (key_id, month, nano) VALUES (?, ?, ?)").run(ids[name], month, spent[name]);
      }
      Object.keys(HABITS).forEach((name, i) => sql.prepare("UPDATE keys SET created = ? WHERE name = ?").run(new Date(today - 30 * DAY + i * 60_000).toISOString().slice(0, 19) + "Z", name));
      sql.exec("COMMIT");
      sql.close();
      await start();
      return spent;
    },
    close: async () => { await stop(); mock.closeAllConnections(); await new Promise((r) => mock.close(r)); rmSync(dir, { recursive: true, force: true }); },
  };
}
