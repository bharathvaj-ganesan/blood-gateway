// The demonstrations, the tool picker, the film and the menu. The cards run one at a time, only
// while they are on screen, and stop as soon as someone clicks or types in one. The way they take
// turns comes from Bloodnote's site, by the same author.
(() => {
  "use strict";
  const { Gateway, search, usd, count, NANO } = window.BloodGateway ?? {};
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const say = $("#say");
  let sayTimer;
  const tell = text => { say.textContent = ""; clearTimeout(sayTimer); sayTimer = setTimeout(() => { say.textContent = text; }, 60); };

  /* Menu */
  const menu = $(".menu"), links = $(".links");
  const setMenu = open => { links.classList.toggle("open", open); menu.setAttribute("aria-expanded", open); };
  menu?.addEventListener("click", () => setMenu(!links.classList.contains("open")));
  links?.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
  addEventListener("keydown", e => { if (e.key === "Escape" && links?.classList.contains("open")) { setMenu(false); menu.focus(); } });

  /* Copy buttons, also of code that is drawn later */
  for (const b of $$(".copy")) b.hidden = false;
  document.addEventListener("click", async e => {
    const button = e.target.closest(".copy");
    if (!button) return;
    const code = $("code", button.closest(".line, .code"));
    let done = true;
    // Without the clipboard, select the text so that the keyboard can copy it.
    try { await navigator.clipboard.writeText(code.textContent); } catch { done = false; getSelection().selectAllChildren(code); }
    button.textContent = done ? "Copied" : "Selected";
    tell(done ? "Copied" : "The text is selected. Copy it with your keyboard.");
    clearTimeout(button.timer);
    button.timer = setTimeout(() => { button.textContent = "Copy"; }, 2200);
  });
  if (!Gateway || !$("#hero-demo")) return;

  /* ---------- the player ---------- */

  const STOP = Symbol("stop");
  class Run {
    constructor() { this.wakers = new Set(); }
    wait(ms) { return new Promise((ok, no) => { const w = { no }; w.t = setTimeout(() => { this.wakers.delete(w); ok(); }, ms); this.wakers.add(w); }); }
    stop() { for (const w of this.wakers) { clearTimeout(w.t); w.no(STOP); } this.wakers.clear(); }
    /** Shows a button being pressed, then does what it does. */
    async press(button, act) { button.classList.add("hit"); await this.wait(240); button.classList.remove("hit"); act(); }
  }
  const demos = [];
  let now = null, paused = false, queued = 0;
  const add = (id, play, rest) => {
    const el = document.getElementById(id), stage = $(".stage", el) || el;
    const d = { stage, play, rest, seen: false, taken: false, last: 0 };
    const take = () => { if (d.taken) return; d.taken = true; if (now?.d === d) halt(); };
    // Before the click itself, so that a click lands on a card at rest.
    stage.addEventListener("focusin", take);
    stage.addEventListener("pointerdown", take);
    rest();
    demos.push(d);
  };
  function halt() {
    if (!now) return;
    const { d, run } = now;
    now = null;
    run.stop();
    for (const b of $$(".hit", d.stage)) b.classList.remove("hit");
    d.rest();
    next();
  }
  function next(delay = 900) {
    clearTimeout(queued);
    if (paused || still.matches || document.hidden) return;
    queued = setTimeout(() => {
      if (now) return;
      const d = demos.filter(x => x.seen && !x.taken).sort((a, b) => a.last - b.last)[0];
      if (!d) return;
      const run = new Run(), mine = (now = { d, run });
      d.last = performance.now();
      d.play(run).then(() => run.wait(1600)).catch(e => { if (e !== STOP) throw e; }).finally(() => { if (now === mine) { now = null; next(600); } });
    }, delay);
  }
  const watch = new IntersectionObserver(list => {
    for (const e of list) {
      const d = demos.find(x => x.stage === e.target);
      d.seen = e.intersectionRatio >= 0.6;
      if (!d.seen && now?.d === d) halt();
      if (e.intersectionRatio === 0 && d.taken && !d.stage.contains(document.activeElement)) { d.taken = false; d.rest(); }
    }
    next();
  }, { threshold: [0, 0.6] });
  document.addEventListener("visibilitychange", () => (document.hidden ? halt() : next()));
  still.addEventListener("change", () => (still.matches ? halt() : next()));
  const pause = $(".pause");
  pause.addEventListener("click", () => { paused = !paused; pause.setAttribute("aria-pressed", paused); if (paused) halt(); else next(0); });

  /* ---------- what the cards share ---------- */

  const status = n => `<b class="${n < 400 ? "ok" : "no"}"><i aria-hidden="true">${n < 400 ? "✓" : "✕"}</i> ${n}</b>`;
  const left = k => Math.max(0, k.budget * NANO - k.spent);
  const showBar = (el, k) => {
    const used = Math.min(1, k.spent / (k.budget * NANO));
    $("i", el).style.transform = `scaleX(${used})`;
    el.classList.toggle("full", used >= 1);
  };
  const words = r => (r.status === 200 ? `200. ${r.provider} answered. ${count(r.input)} tokens in, ${count(r.output)} out, ${usd(r.cost)}.` : `${r.status}. ${r.message}`);
  const spent = k => `${usd(k.spent)} of ${usd(k.budget * NANO)}`;

  /* Hero: who asks, for which model */
  {
    const el = $("#hero-demo"), send = $(".send", el), out = $(".out", el), bar = $(".bar", el);
    const gw = new Gateway({
      "my-claude-code": { budget: 40, spent: 33.6 * NANO, tokens: [21400, 640] },
      "daughter-homework": { budget: 3, spent: 0.23 * NANO, tokens: [1900, 420], models: ["fast", "home"] },
      "wife-tablet": { budget: 2, spent: 0.83 * NANO, tokens: [900, 310], models: ["fast", "writer"] },
    });
    const who = $$("[name=who]", el), model = $$("[name=model]", el);
    const pick = (list, v) => { for (const x of list) x.checked = x.value === v; };
    const at = list => list.find(x => x.checked).value;
    const budget = () => { const k = gw.key(at(who)); $(".left", el).textContent = `${usd(left(k))} left of ${usd(k.budget * NANO)}`; showBar(bar, k); };
    const show = r => {
      out.innerHTML = r.status === 200
        ? `<div><dt>Status</dt><dd>${status(200)}</dd></div><div><dt>Key</dt><dd>${esc(r.key.name)}</dd></div><div><dt>Answered by</dt><dd>${esc(r.model)}</dd></div><div><dt>Tokens</dt><dd>${count(r.input)} in, ${count(r.output)} out</dd></div><div><dt>Cost</dt><dd>${usd(r.cost)}</dd></div>`
        : `<div><dt>Status</dt><dd>${status(r.status)}</dd></div><div><dt>Key</dt><dd>${esc(r.key.name)}</dd></div><div class="msg"><dt>Message</dt><dd>${esc(r.message)}</dd></div>`;
      budget();
    };
    const fire = () => { const r = gw.send(at(who), at(model)); show(r); return r; };
    const rest = () => { gw.reset(); pick(who, "my-claude-code"); pick(model, "large"); fire(); };
    send.addEventListener("click", () => { const r = fire(); tell(`${words(r)} ${usd(left(r.key))} left of the budget.`); });
    for (const x of who) x.addEventListener("change", budget);
    add("hero-demo", async r => {
      rest(); await r.wait(1200);
      for (const [w, m] of [["daughter-homework", "fast"], ["daughter-homework", "large"], ["wife-tablet", "fast"], ["my-claude-code", "large"]]) {
        pick(who, w); budget(); await r.wait(650);
        pick(model, m); await r.wait(650);
        await r.press(send, fire); await r.wait(2400);
      }
    }, rest);
  }

  /* A budget that runs out */
  {
    const el = $("#budget"), [send, again] = $$(".act button", el), log = $(".lines", el), bar = $(".bar", el);
    const gw = new Gateway({ "wife-tablet": { budget: 2, spent: 1.984 * NANO, tokens: [5200, 1100] } });
    const line = r => { log.insertAdjacentHTML("beforeend", `<li>${status(r.status)} <span>${r.status === 200 ? usd(r.cost) : esc(r.message)}</span></li>`); while (log.children.length > 4) log.firstElementChild.remove(); };
    const meter = () => { const k = gw.key("wife-tablet"); $(".left", el).textContent = spent(k); showBar(bar, k); };
    const fire = () => { const r = gw.send("wife-tablet", "writer"); line(r); meter(); return r; };
    const start = () => { gw.reset(); log.innerHTML = ""; meter(); };
    const rest = () => { start(); fire(); fire(); fire(); };
    send.addEventListener("click", () => { const r = fire(); tell(`${r.status === 200 ? `200. It cost ${usd(r.cost)}.` : words(r)} Spent ${spent(r.key)}.`); });
    again.addEventListener("click", () => { start(); tell(`Started again. Spent ${spent(gw.key("wife-tablet"))}.`); });
    add("budget", async r => { start(); await r.wait(900); for (let i = 0; i < 4; i++) { await r.press(send, fire); await r.wait(1500); } }, rest);
  }

  /* Revoke */
  {
    const el = $("#revoke"), [revoke, send] = $$("button", el), state = $(".state", el), log = $(".lines", el);
    const gw = new Gateway({ "old-laptop": { budget: 5 }, "my-claude-code": { budget: 40 } });
    const row = r => `<li>${status(r.status)} <span>${esc(r.key.name)}${r.status === 200 ? "" : `: ${esc(r.message)}`}</span></li>`;
    const mark = () => { const gone = !!gw.key("old-laptop").revoked; state.innerHTML = gone ? '<b class="no"><i aria-hidden="true">✕</i> revoked</b>' : '<b class="ok"><i aria-hidden="true">✓</i> active</b>'; revoke.textContent = gone ? "Start again" : "Revoke"; };
    const fire = () => { const list = [gw.send("old-laptop", "fast"), gw.send("my-claude-code", "fast")]; log.innerHTML = list.map(row).join(""); return list; };
    const cut = () => { if (gw.key("old-laptop").revoked) { gw.reset(); log.innerHTML = ""; } else gw.key("old-laptop").revoked = true; mark(); };
    const rest = () => { gw.reset(); cut(); fire(); };
    revoke.addEventListener("click", () => { cut(); tell(gw.key("old-laptop").revoked ? "old-laptop is revoked" : "old-laptop is active"); });
    send.addEventListener("click", () => tell(fire().map(r => `${r.key.name}: ${r.status === 200 ? "200" : words(r)}`).join(". ")));
    add("revoke", async r => { gw.reset(); mark(); log.innerHTML = ""; await r.wait(700); await r.press(send, fire); await r.wait(1500); await r.press(revoke, cut); await r.wait(1000); await r.press(send, fire); await r.wait(2200); }, rest);
  }

  /* Models per key */
  {
    const el = $("#models"), boxes = $$("input", el), buttons = $$(".act button", el), out = $(".lines", el);
    const gw = new Gateway({ "daughter-homework": { budget: 3, models: ["fast", "home"] } });
    const allow = () => { gw.key("daughter-homework").models = boxes.filter(b => b.checked).map(b => b.value); };
    const fire = name => {
      allow();
      const r = gw.send("daughter-homework", name);
      out.innerHTML = `<li>${status(r.status)} <span>${r.status === 200 ? `${name} answered, through ${esc(r.model)}` : esc(r.message)}</span></li>`;
      return r;
    };
    const set = list => { for (const b of boxes) b.checked = list.includes(b.value); };
    const rest = () => { gw.reset(); set(["fast", "home"]); fire("large"); };
    for (const b of buttons) b.addEventListener("click", () => tell(words(fire(b.value))));
    add("models", async r => {
      gw.reset(); set(["fast", "home"]); out.innerHTML = ""; await r.wait(700);
      await r.press(buttons[0], () => fire("fast")); await r.wait(1600);
      await r.press(buttons[1], () => fire("large")); await r.wait(2200);
      set(["fast", "large", "home"]); await r.wait(800);
      await r.press(buttons[1], () => fire("large")); await r.wait(1500);
      rest();
    }, rest);
  }

  /* Fallback */
  {
    const el = $("#fallback"), boxes = $$("input", el), send = $(".act button", el), rows = $$(".hops li", el), end = $(".end-line", el);
    const gw = new Gateway({ app: {} });
    const clear = () => { for (const r of rows) { r.className = ""; $("span", r).textContent = "waiting"; } end.textContent = "The app has received nothing yet."; };
    const draw = (r, n) => {
      const t = r.tries[n];
      rows[n].className = t.status === 200 ? "ok" : "no";
      $("span", rows[n]).textContent = t.status === 200 ? "200, answers" : "503 unavailable";
      if (t.status === 200) { end.textContent = n ? `The app sees one 200, from ${t.provider}. The log keeps ${n === 1 ? "the failed try" : "both failed tries"}.` : `The app sees one 200, from ${t.provider}.`; rows.slice(n + 1).forEach(x => { $("span", x).textContent = "not asked"; }); }
    };
    const ask = () => { gw.down.clear(); for (const b of boxes) if (b.checked) gw.down.add(b.value); return gw.send("app", "fast"); };
    const all = () => { clear(); const r = ask(); r.tries.forEach((_, i) => draw(r, i)); return r; };
    const set = list => { for (const b of boxes) b.checked = list.includes(b.value); };
    const rest = () => { set(["openai"]); all(); };
    send.addEventListener("click", () => { const r = all(); tell(`${r.tries.map(t => `${t.provider}: ${t.status === 200 ? "200, answers" : "503 unavailable"}`).join(". ")}. ${end.textContent}`); });
    for (const b of boxes) b.addEventListener("change", clear);
    add("fallback", async r => {
      for (const list of [["openai"], ["openai", "groq"], []]) {
        set(list); clear(); await r.wait(1000);
        let got; await r.press(send, () => { got = ask(); });
        for (let i = 0; i < got.tries.length; i++) { await r.wait(520); draw(got, i); }
        await r.wait(2300);
      }
      rest();
    }, rest);
  }

  /* Formats */
  {
    const el = $("#formats"), app = $$("[name=format]", el), to = $$("[name=to]", el), out = $(".flow", el);
    const FORMAT = { openai: ["OpenAI’s", "/v1/chat/completions", "choices[0].message.content"], anthropic: ["Anthropic’s", "/v1/messages", "content[0].text"] };
    const TO = { openai: "/v1/chat/completions", anthropic: "/v1/messages", gemini: "/v1beta/models/…:generateContent" };
    const show = () => {
      const a = FORMAT[app.find(x => x.checked).value], p = to.find(x => x.checked).value, name = { openai: "OpenAI", anthropic: "Anthropic", gemini: "Gemini" }[p];
      out.innerHTML = `<li><small>Your app sends</small><code>POST ${a[1]}</code></li><li><small>The gateway asks ${name}</small><code>POST ${TO[p]}</code></li><li><small>Your app reads, in ${a[0]} format</small><code>${a[2]}</code></li>`;
    };
    const set = (a, p) => { for (const x of app) x.checked = x.value === a; for (const x of to) x.checked = x.value === p; show(); };
    const rest = () => set("anthropic", "gemini");
    for (const x of [...app, ...to]) x.addEventListener("change", () => { show(); tell($$("li", out).map(li => li.innerText.replace("\n", ": ")).join(". ")); });
    add("formats", async r => { for (const [a, p] of [["openai", "openai"], ["openai", "anthropic"], ["anthropic", "openai"], ["anthropic", "gemini"]]) { set(a, p); await r.wait(2100); } }, rest);
  }

  /* The log, and its search */
  {
    const el = $("#log"), box = $("input", el), body = $("tbody", el), detail = $(".detail", el), sum = $(".sum", el);
    const ROWS = [
      { when: "37 s", status: 200, model: "large", provider: "anthropic", key: "my-claude-code", app: "claude-code", in: 27605, out: 230, cost: 0.02, ms: 4100 },
      { when: "1 min", status: 200, model: "fast", provider: "groq", key: "son-laptop", app: "aider", in: 7885, out: 1055, cost: 0, ms: 4400, tried: "openai: 429 rate_limited" },
      { when: "3 min", status: 429, model: "fast", provider: "", key: "daughter-homework", app: "open-webui", in: 0, out: 0, cost: 0, ms: 1, error: "requests per minute limit reached" },
      { when: "4 min", status: 200, model: "writer", provider: "anthropic", key: "wife-tablet", app: "open-webui", in: 578, out: 208, cost: 0.001618, ms: 1900 },
      { when: "7 min", status: 200, model: "fast", provider: "openai", key: "daughter-homework", app: "open-webui", in: 2961, out: 459, cost: 0.00071955, ms: 5400 },
      { when: "8 min", status: 200, model: "home", provider: "local", key: "photo-tags", app: "", in: 687, out: 17, cost: 0, ms: 563 },
    ];
    let open = 1;
    const time = ms => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
    const show = () => {
      const found = search(ROWS, box.value.trim());
      body.innerHTML = found.map(r => { const i = ROWS.indexOf(r); return `<tr${i === open ? ' class="on"' : ""}><td><button type="button" data-row="${i}" aria-pressed="${i === open}">${r.when} ago</button></td><td>${status(r.status)}</td><td>${r.model}</td><td>${r.key}</td><td>${usd(Math.round(r.cost * NANO))}</td></tr>`; }).join("") || '<tr><td colspan="5">No requests found</td></tr>';
      sum.textContent = `${found.length} of ${ROWS.length} requests`;
      const r = ROWS[open];
      detail.innerHTML = [["Model", r.model], ["App", r.app || "none given"], ["Provider", r.provider || "none asked"], ["Tokens", `${count(r.in)} in, ${count(r.out)} out`], ["Whole time", time(r.ms)], ...(r.tried ? [["Failed try", r.tried]] : []), ...(r.error ? [["Error", r.error]] : []), ["Prompt and answer", "never stored"]].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
      return found;
    };
    body.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; open = +b.dataset.row; show(); $(`[data-row="${open}"]`, body).focus(); tell($$("div", detail).map(d => `${$("dt", d).textContent}: ${$("dd", d).textContent}`).join(". ")); });
    let typing;
    box.addEventListener("input", () => { const n = show().length; clearTimeout(typing); typing = setTimeout(() => tell(`${n} ${n === 1 ? "request" : "requests"} found`), 700); });
    for (const b of $$(".try button", el)) b.addEventListener("click", () => { box.value = b.textContent; tell(`${show().length} found`); });
    const rest = () => { box.value = ""; open = 1; show(); };
    add("log", async r => {
      rest(); await r.wait(1100);
      for (const q of ["status:error", "provider:anthropic", "in>5000"]) {
        for (const c of q) { box.value += c; show(); await r.wait(75); }
        await r.wait(1700);
        while (box.value) { box.value = box.value.slice(0, -1); show(); await r.wait(28); }
        await r.wait(300);
      }
      open = 3; show(); await r.wait(1500); rest();
    }, rest);
  }

  for (const d of demos) watch.observe(d.stage);

  /* ---------- feature strip ---------- */
  const strip = $(".strip ul"), items = new Map($$("a", strip).map(a => [a.hash.slice(1), a]));
  const spy = () => {
    let cur = null, top = -Infinity;
    // Of two cards beside each other, the first counts.
    for (const f of $$(".f")) { const y = f.getBoundingClientRect().top; if (y < innerHeight * 0.45 && y > top + 2) { cur = f.id; top = y; } }
    for (const [id, a] of items) {
      if (id !== cur) { a.removeAttribute("aria-current"); continue; }
      if (a.hasAttribute("aria-current")) continue;
      a.setAttribute("aria-current", "true");
      strip.scrollLeft = a.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + a.offsetWidth / 2;
    }
  };
  let due = false;
  addEventListener("scroll", () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; spy(); }); } }, { passive: true });
  spy();

  /* ---------- tools ---------- */
  const shelf = $("#tool-list"), steps = $("#tool-steps");
  if (shelf && window.CONNECT) {
    const draw = id => {
      const app = window.CONNECT.find(a => a.id === id);
      steps.innerHTML = `<h3>${esc(app.name)}</h3><ol>${app.steps.map(s => `<li><h4>${esc(s.title)}</h4>${s.text ? `<p>${esc(s.text)}</p>` : ""}${s.paste ? `<div class="code"><div><span>${esc(s.label)}</span><button class="copy" type="button">Copy</button></div><pre tabindex="0" role="group" aria-label="${esc(s.label)}, for ${esc(app.name)}"><code>${esc(s.paste)}</code></pre></div>` : ""}${s.docs ? `<p><a href="${esc(s.docs)}">Its own guide</a></p>` : ""}</li>`).join("")}</ol>`;
    };
    shelf.innerHTML = window.CONNECT.map((a, i) => `<label><input type="radio" name="tool" value="${a.id}"${i ? "" : " checked"}><span>${esc(a.name)}<small>${esc(a.kind)}</small></span></label>`).join("");
    shelf.addEventListener("change", e => { draw(e.target.value); tell(`Steps for ${window.CONNECT.find(a => a.id === e.target.value).name}`); });
    draw(window.CONNECT[0].id);
  }

  /* ---------- film ---------- */
  const screen = $(".screen"), play = $(".play", screen);
  play.addEventListener("click", e => {
    e.preventDefault();
    const film = document.createElement("video");
    film.controls = film.playsInline = true;
    film.poster = $("img", screen).src;
    film.src = play.href;
    film.setAttribute("aria-label", "Film about blood-gateway");
    film.addEventListener("error", () => { film.remove(); play.hidden = false; });
    screen.append(film);
    play.hidden = true;
    film.focus();
    film.play().catch(() => {});
  });
})();
