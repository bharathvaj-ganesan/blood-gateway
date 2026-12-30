// Fills a new gateway database with a month of made-up use: an invented family, their keys and
// what they asked for. Nobody in here is real, no request was ever sent, and the prices of most
// models are invented too. The numbers come from a fixed seed, so they are the same each time;
// only the dates move, because the panel counts back from today.
import { DatabaseSync } from "node:sqlite";

export const CONFIG = {
  providers: [
    { name: "groq", kind: "openai_compatible", base_url: "https://api.groq.com/openai/v1", keys: ["env:GROQ_API_KEY"] },
    { name: "local", kind: "openai_compatible", base_url: "http://127.0.0.1:11434/v1", allow_private: true },
  ],
  models: [
    { name: "small", provider: "openai", upstream_model: "gpt-4o-mini", price: { input_per_mtok: 0.15, output_per_mtok: 0.6 } },
    { name: "writer", provider: "anthropic", upstream_model: "claude-haiku-4-5", price: { input_per_mtok: 1, output_per_mtok: 5 } },
    { name: "large", provider: "anthropic", upstream_model: "claude-sonnet-5-6", price: { input_per_mtok: 2, output_per_mtok: 10 } },
    { name: "home", provider: "local", upstream_model: "llama3.2", caps: { vision: false } },
  ],
  routes: {
    fast: { deployments: [{ model: "small", weight: 3 }, { model: "groq/llama-3.3-70b-versatile" }], fallback: ["writer", "home"] },
  },
  defaults: { key_limits: { rpm: 120, concurrency: 20 }, request_retention_days: 30 },
};

export const PEOPLE = [["karthik", "admin"], ["lakshmi", "member"], ["kavya", "member"], ["arjun", "member"], ["meenakshi", "member"]];
const JOINED = { karthik: 92, arjun: 91, kavya: 46, lakshmi: 38, meenakshi: 33 };

// name, owner, options for `keys create`, days since it was made, share of the requests, model shares, apps
export const KEYS = [
  { name: "my-claude-code", user: "karthik", args: ["--budget", "40", "--rpm", "120"], age: 74, share: 34, models: { large: 7, fast: 2 }, apps: ["claude-code"], tokens: [21000, 620] },
  { name: "son-laptop", user: "arjun", args: ["--budget", "15", "--rpm", "60"], age: 61, share: 25, models: { fast: 5, large: 2, writer: 2 }, apps: ["cline", "aider"], tokens: [11500, 540] },
  { name: "daughter-homework", user: "kavya", args: ["--budget", "3", "--rpm", "20", "--models", "fast,home"], age: 45, share: 17, models: { fast: 6, home: 2 }, apps: ["open-webui"], tokens: [1900, 420] },
  { name: "wife-tablet", user: "lakshmi", args: ["--budget", "2", "--rpm", "10", "--models", "fast,writer"], age: 38, share: 7, models: { writer: 3, fast: 1 }, apps: ["open-webui"], tokens: [900, 310] },
  { name: "mom-phone", user: "meenakshi", args: ["--budget", "2", "--rpm", "10", "--models", "fast"], age: 33, share: 3, models: { fast: 1 }, apps: ["open-webui"], tokens: [700, 260] },
  { name: "photo-tags", user: "karthik", args: ["--rpm", "30", "--models", "home"], age: 35, share: 17, models: { home: 1 }, apps: [""], tokens: [1300, 60] },
  { name: "old-laptop", user: "arjun", args: ["--budget", "5"], age: 90, share: 0, models: {}, apps: [], tokens: [0, 0], revoked: true },
];

const DAY = 86_400_000;
// provider, its model, dollars per million tokens in and out, source of the price, usual wait and tokens per second
const TARGETS = {
  small: ["openai", "gpt-4o-mini", 0.15, 0.6, "config", 420, 95],
  groq: ["groq", "llama-3.3-70b-versatile", 0, 0, "", 190, 260],
  writer: ["anthropic", "claude-haiku-4-5", 1, 5, "config", 510, 120],
  large: ["anthropic", "claude-sonnet-5-6", 2, 10, "config", 880, 68],
  home: ["local", "llama3.2", 0, 0, "", 310, 44],
};

const generator = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** `ids` holds the id of each key by its name. */
export function seed(file, ids, now = Date.now()) {
  const random = generator(8080);
  const pick = weights => { let at = random() * Object.values(weights).reduce((a, b) => a + b, 0); for (const [k, w] of Object.entries(weights)) if ((at -= w) < 0) return k; return Object.keys(weights)[0]; };
  // Around 1, often a little less, now and then a lot more.
  const spread = (wide = 0.6) => Math.exp((random() + random() + random() - 1.5) * wide * 1.6);
  const letters = n => Array.from({ length: n }, () => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(random() * 56)]).join("");

  const db = new DatabaseSync(file);
  // A column that a later version adds is filled with nothing, so the pictures can still be made.
  const insert = table => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    const add = db.prepare(`INSERT INTO ${table} (${columns.map(c => c.name)}) VALUES (${columns.map(() => "?")})`);
    return row => {
      for (const name of Object.keys(row)) if (!columns.some(c => c.name === name)) throw new Error(`${table} has no column ${name} any more: change tools/screenshots/seed.mjs`);
      add.run(...columns.map(c => row[c.name] ?? (c.notnull ? (/INT|REAL/.test(c.type) ? 0 : "") : null)));
    };
  };
  const addRequest = insert("requests"), addAttempt = insert("attempts"), addSpend = insert("spend");
  const spend = new Map();

  db.exec("BEGIN");
  for (const k of KEYS) db.prepare("UPDATE keys SET created = ? WHERE id = ?").run(new Date(now - k.age * DAY - 5 * 3_600_000).toISOString(), ids[k.name]);

  for (const [name, days] of Object.entries(JOINED)) db.prepare("UPDATE users SET created = ? WHERE name = ?").run(new Date(now - days * DAY).toISOString(), name);

  const today = now - (now % DAY);
  const write = (at, key, forced = {}) => {
    const route = forced.route ?? pick(key.models);
    let target = route === "fast" ? pick({ small: 3, groq: 1 }) : route;
    const failures = [];
    let status = 200, error = ["", ""], attempts = 1;
    const luck = forced.luck ?? random();
    if (luck < 0.022 && route === "fast") {
      failures.push([TARGETS[target], "rate_limited", 429, "Rate limit reached for requests", 140 + random() * 90]);
      target = target === "small" ? "groq" : "small";
      attempts = 2;
    } else if (luck < 0.034) {
      failures.push([TARGETS[target], "unavailable", 529, "Overloaded", 210 + random() * 200]);
      attempts = 2;
    } else if (luck < 0.045) {
      status = 429; attempts = 0; error = ["rate_limit_exceeded", "requests per minute limit reached"];
    } else if (luck < 0.052) { status = 499; error = ["client_canceled", "the client closed the request"]; }
    const [provider, upstream, dearIn, dearOut, source, wait, speed] = TARGETS[target];
    const served = status === 200;
    const input = served ? Math.round(key.tokens[0] * spread(1)) : 0, output = served ? Math.max(4, Math.round(key.tokens[1] * spread(1))) : 0;
    const cached = provider === "anthropic" && input > 4000 ? Math.round(input * (0.4 + random() * 0.45)) : 0;
    // Cached tokens cost a tenth, as with most providers.
    const nano = Math.round(((input - cached * 0.9) * dearIn + output * dearOut) * 1000);
    const first = attempts ? Math.round(wait * spread() + failures.reduce((a, f) => a + f[4], 0)) : 0;
    const id = letters(20), ts = new Date(at).toISOString();
    const app = key.apps[Math.floor(random() * key.apps.length)];
    addRequest({
      id, ts, key_id: ids[key.name], app, mode: "unified", path: app === "claude-code" ? "/v1/messages" : "/v1/chat/completions", route,
      provider: attempts ? provider : "", upstream: attempts ? upstream : "", status, stream: key.name === "photo-tags" ? 0 : 1,
      error_type: error[0], error_message: error[1], attempts, input_tokens: input, output_tokens: output, cached_tokens: cached,
      cost_nano: nano, price_source: served ? source : "", first_byte_ms: served ? first : 0,
      total_ms: attempts ? Math.round(first + (output / speed) * 1000) : 1,
    });
    failures.forEach(([t, kind, code, message, ms], i) => addAttempt({ request_id: id, ts, n: i + 1, provider: t[0], upstream: t[1], class: kind, status: code, message, ms: Math.round(ms) }));
    if (nano) { const at = `${ids[key.name]} ${ts.slice(0, 7)}`; spend.set(at, (spend.get(at) ?? 0) + nano); }
    return id;
  };

  const shares = Object.fromEntries(KEYS.filter(k => k.share).map((k, i) => [i, k.share]));
  for (let d = 29; d >= 0; d--) {
    const start = today - d * DAY, weekend = [0, 6].includes(new Date(start).getUTCDay());
    const count = Math.round((d === 0 ? 0.9 : 1) * (weekend ? 74 : 118) * (1 + (29 - d) / 70) * (0.86 + random() * 0.3));
    // Today's requests all lie before now, however early it is.
    const until = d === 0 ? now - today - 12 * 60_000 : DAY;
    for (let i = 0; i < count; i++) {
      const hour = d === 0 ? random() * until : (6.5 + (random() + random() + random()) / 3 * 17) * 3_600_000;
      if (hour > 0) write(start + Math.min(hour, DAY - 1), KEYS[Number(pick(shares))]);
    }
  }
  // The newest rows, chosen so that the first page of the log shows what it can show.
  const by = name => KEYS.find(k => k.name === name);
  const lately = [
    [11.2, "son-laptop", "writer", 1], [9.7, "my-claude-code", "large", 1], [8.9, "photo-tags", "home", 1], [7.6, "daughter-homework", "fast", 1],
    [6.1, "son-laptop", "large", 1], [4.8, "wife-tablet", "writer", 1], [3.9, "daughter-homework", "fast", 0.04], [2.7, "my-claude-code", "large", 1],
    [1.8, "son-laptop", "fast", 0.01], [0.6, "my-claude-code", "large", 1],
  ];
  let example = "";
  for (const [minutes, name, route, luck] of lately) { const id = write(now - minutes * 60_000, by(name), { route, luck }); if (luck === 0.01) example = id; }
  for (const [at, nano] of spend) { const [key_id, month] = at.split(" "); addSpend({ key_id, month, nano }); }
  db.exec("COMMIT");
  db.close();
  return { example };
}
