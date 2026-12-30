// A small web version of the gateway: keys, limits, budgets, routes and a log, all invented and
// all in this page. It sends nothing anywhere. Status codes and messages are those of the real one
// (src/keys.blood, src/live.blood); a change there has to be repeated here.
(() => {
  "use strict";
  const NANO = 1e9;
  // provider, its model, example prices in dollars per million tokens in and out, milliseconds to answer
  const MODELS = {
    "openai/gpt-4o-mini": [0.15, 0.6, 640], "groq/llama-3.3-70b-versatile": [0, 0, 310],
    "anthropic/claude-haiku-4-5": [1, 5, 820], "anthropic/claude-sonnet-5-6": [2, 10, 1900], "local/llama3.2": [0, 0, 950],
  };
  const ROUTES = {
    fast: ["openai/gpt-4o-mini", "groq/llama-3.3-70b-versatile", "anthropic/claude-haiku-4-5"],
    large: ["anthropic/claude-sonnet-5-6"], writer: ["anthropic/claude-haiku-4-5"], home: ["local/llama3.2"],
  };
  const count = n => n.toLocaleString("en-US");
  /** Two digits, or every digit below a cent, as in the panel. */
  const usd = nano => {
    const part = String(nano % NANO).padStart(9, "0");
    return `$${Math.floor(nano / NANO)}.${nano < 1e7 ? part.replace(/0+$/, "").padEnd(2, "0") : part.slice(0, 2)}`;
  };
  const nextMonth = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10); };

  class Gateway {
    constructor(keys) {
      this.first = keys;
      this.down = new Set();
      this.reset();
    }
    reset() { this.keys = Object.fromEntries(Object.entries(this.first).map(([name, k]) => [name, { spent: 0, budget: 0, tokens: [1200, 300], ...k, name }])); this.n = 0; this.down.clear(); }
    key(name) { return this.keys[name]; }
    send(name, route) {
      const k = this.keys[name], refuse = (status, type, message) => ({ status, type, message, tries: [], key: k, route });
      if (k.revoked) return refuse(401, "authentication_error", "API key revoked");
      if (k.models && !k.models.includes(route)) return refuse(403, "permission_error", `this key may not use ${route}; ${k.models.length ? `it may use: ${k.models.join(", ")}` : "its model list is empty"}`);
      if (k.budget && k.spent >= k.budget * NANO) return refuse(429, "insufficient_quota", `monthly budget ${usd(k.budget * NANO)} used up; resets ${nextMonth()}`);
      const tries = [];
      for (const model of ROUTES[route]) {
        const provider = model.split("/")[0];
        if (this.down.has(provider)) { tries.push({ model, provider, status: 503, class: "unavailable" }); continue; }
        // A little different each time, but the same for everybody.
        const sway = [1, 1.3, 0.8, 1.15, 0.9][this.n++ % 5], [dearIn, dearOut, ms] = MODELS[model];
        const input = Math.round(k.tokens[0] * sway), output = Math.round(k.tokens[1] * sway);
        const cost = Math.round((input * dearIn + output * dearOut) * 1000);
        k.spent += cost;
        tries.push({ model, provider, status: 200 });
        return { status: 200, tries, key: k, route, model, provider, input, output, cost, ms: Math.round(ms * sway) };
      }
      return { ...refuse(503, "unavailable", ""), tries };
    }
  }

  /** The log's search, or a part of it: words, `field:text`, `status:error`, `in>500`, and `-` to leave out. */
  const search = (rows, q) => {
    const tests = (q.match(/(?:[^\s"]|"[^"]*")+/g) ?? []).map(word => {
      const out = word.startsWith("-") && word.length > 1, w = (out ? word.slice(1) : word).replaceAll('"', "").toLowerCase();
      const sum = /^(in|out|ms|status)(>=|<=|>|<)(\d+)$/.exec(w), field = /^(model|provider|key|app|error|status):(.+)$/.exec(w);
      let test;
      if (sum) { const n = +sum[3]; test = r => ({ ">": r[sum[1]] > n, "<": r[sum[1]] < n, ">=": r[sum[1]] >= n, "<=": r[sum[1]] <= n })[sum[2]]; }
      else if (field?.[1] === "status") test = r => (field[2] === "error" ? r.status >= 400 : field[2] === "ok" ? r.status < 400 : /^\dxx$/.test(field[2]) ? String(r.status)[0] === field[2][0] : String(r.status) === field[2]);
      else if (field) test = r => String(r[field[1]] ?? "").toLowerCase().includes(field[2]);
      else test = r => [r.model, r.provider, r.key, r.app, r.error].join(" ").toLowerCase().includes(w);
      return r => test(r) !== out;
    });
    return rows.filter(r => tests.every(t => t(r)));
  };

  window.BloodGateway = { Gateway, search, usd, count, NANO };
})();
