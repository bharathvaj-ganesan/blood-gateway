// Takes every picture of the panel that the film shows: node tools/capture.mjs <blood_gateway>
//
// It runs that gateway with an invented household (household.mjs), uses its panel in a browser like a person
// would, and keeps a picture of each step in shots/, with shots/facts.js: where things are on each picture, and
// what the gateway answered. The film finds places by name in there, so it follows a panel that changed.
// Things are found by what they say. When a label changes, the script stops and names it.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openChrome } from "./chrome.mjs";
import { HABITS, PEOPLE, PROVIDER_KEYS, openHousehold, password } from "./household.mjs";

const film = join(dirname(fileURLToPath(import.meta.url)), ".."), shots = join(film, "shots");
const binary = resolve(process.argv[2] ?? join(film, "../blood_gateway"));
const facts = { shots: {}, answers: {} };

mkdirSync(shots, { recursive: true });
for (const f of readdirSync(shots)) if (f !== "README.md") rmSync(join(shots, f), { recursive: true });

const chrome = await openChrome();
let home;
try {
  home = await openHousehold(binary);
  const { panel } = home;
  const need = (ok, what) => { if (!ok) throw new Error(what); };
  const row = (text) => `$("tbody tr", ${JSON.stringify(text)})`;
  const field = (name) => `$('[name="${name}"]')`;

  // Keeps the page as it is now, and where the named things on it are.
  const keep = async (who, name, boxes = {}) => {
    await who.run("await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));");
    const [w, h] = await who.run("return [innerWidth, innerHeight];");
    const shot = { size: [w, h], boxes: {} };
    for (const [label, find] of Object.entries(boxes)) shot.boxes[label] = await who.box(find);
    writeFileSync(join(shots, name + ".png"), await who.png());
    facts.shots[name] = shot;
    console.log("shot", name, `${w}x${h}`);
  };
  const fill = async (who, name, text) => { await who.run(`${field(name)}.focus(); ${field(name)}.select?.();`); await who.type(text); };
  const choose = (who, name, label) => who.run(`const s = ${field(name)}; s.value = [...s.options].find(o => o.text === ${JSON.stringify(label)}).value; s.dispatchEvent(new Event("change", { bubbles: true }));`);

  const signIn = async (who, name) => {
    await who.open(panel + "/");
    await fill(who, "username", name);
    await fill(who, "password", password(name));
    await who.click('$("button", "Sign in")', true);
  };

  // Before the film: Sam sets the gateway up, in the panel.
  const sam = await chrome.person();
  await sam.open(panel + "/");
  await fill(sam, "username", "sam");
  await fill(sam, "password", password("sam"));
  await sam.click('$("button", "Create account")', true);
  for (const [name, key] of Object.entries(PROVIDER_KEYS)) {
    await sam.open(`${panel}/providers/edit?name=${name}`);
    await fill(sam, "api_key", key);
    await sam.click('$("form.card button", "Save")', true);
  }
  // The local model is the mock.
  await sam.open(panel + "/providers/edit");
  await fill(sam, "name", "local");
  await fill(sam, "base_url", home.localModel);
  await sam.run(`${field("allow_private")}.click();`);
  await sam.run('for (const d of document.querySelectorAll("form.card details")) d.open = true;');
  await sam.click('$("form.card button", "Save")', true);
  for (const [name, role] of Object.entries(PEOPLE)) {
    if (name === "sam") continue;
    await sam.open(panel + "/users/edit");
    await fill(sam, "username", name);
    await fill(sam, "password", password(name));
    await sam.run(`${field("role")}.value = ${JSON.stringify(role)};`);
    await sam.click('$("form.card button", "Add user")', true);
  }

  await sam.size(1200, 760);
  await sam.open(panel + "/providers");
  await sam.away();
  await keep(sam, "providers", { title: '$("h1")', table: '$("main table")', openai: row("openai"), anthropic: row("anthropic"), openaiKey: `[...${row("openai")}.cells].find(c => c.textContent.includes("7Q2f"))`, anthropicKey: `[...${row("anthropic")}.cells].find(c => c.textContent.includes("xK9d"))` });

  // A key for each tool and person. Mia's is the one the film watches.
  const keys = {};
  const madeKey = () => sam.run("return /bgw_\\w+/.exec(document.querySelector('main').textContent)[0];");
  for (const name of Object.keys(HABITS)) {
    if (name === "mia") continue;
    await sam.open(panel + "/keys/edit");
    await fill(sam, "name", name);
    await choose(sam, "owner", HABITS[name].person);
    await sam.click('$("form.card button", "Create key")', true);
    keys[name] = await madeKey();
  }
  await sam.size(800, 1000);
  await sam.open(panel + "/keys/edit");
  await sam.away();
  const form = { title: '$("h1")', card: '$("form.card")', name: field("name"), owner: field("owner"), budget: field("budget"), create: '$("form.card button", "Create key")' };
  await sam.run(`${field("name")}.focus();`);
  await keep(sam, "key-0", form);
  for (const [i, letter] of [..."mia"].entries()) { await sam.type(letter); await keep(sam, `key-name-${i + 1}`, form); }
  await choose(sam, "owner", "mia");
  await sam.run(`${field("owner")}.focus();`);
  await keep(sam, "key-owner", form);
  await sam.run(`${field("budget")}.focus();`);
  for (const [i, digit] of [..."10"].entries()) { await sam.type(digit); await keep(sam, `key-budget-${i + 1}`, form); }
  await sam.hover(form.create);
  await keep(sam, "key-ready", form);
  await sam.click(form.create, true);
  await sam.away();
  keys.mia = await madeKey();
  await keep(sam, "key-made", { title: '$("h1")', about: '$(".heading p")', key: '$(".snippet")', text: '$(".snippet pre")' });

  await sam.size(900, 1060);
  const apps = { title: '$("h1")', grid: '$(".apps")', claude: '$(".apps a", "Claude Code")', codex: '$(".apps a", "Codex")' };
  await sam.open(panel + "/connect?app=codex&model=anthropic/claude-sonnet-4-5");
  await sam.hover(apps.claude);
  await keep(sam, "connect-apps", apps);
  await sam.click(apps.claude, true);
  await keep(sam, "connect-claude", { ...apps, snippet: '$(".snippet", "ANTHROPIC_BASE_URL")' });

  // A month goes by. The gateway was restarted for that, which signs everybody out.
  const spent = await home.aMonthLater();
  await signIn(sam, "sam");
  await sam.size(864, 1000);
  await sam.open(panel + "/?range=30d&show=cost&by=key");
  await sam.away();
  await keep(sam, "overview", { title: '$("h1")', tiles: '$(".tiles")', cost: '$(".tile", "Cost")', chart: '$(".chart")', by: '$(".block")', table: '$(".block table")', ...Object.fromEntries(Object.keys(HABITS).map((k) => [k, row(k)])), costs: '$(".block thead th", "Cost")' });
  facts.total = await sam.run('return $(".tile", "Cost").querySelector("strong").textContent;');
  facts.table = await sam.run('return [...document.querySelectorAll(".block tbody tr")].map(r => [...r.cells].map(c => c.textContent.trim()));');
  const biggest = facts.table.toSorted((a, b) => Number(b[5].slice(1)) - Number(a[5].slice(1)))[0];
  need(biggest[0] === "nightly-script", "the film says the script spent the most, but it was " + biggest[0]);
  facts.biggest = biggest[5];
  const sum = Object.values(spent).reduce((a, b) => a + b, 0);
  need(Math.abs(Number(facts.total.slice(1)) - sum / 1e9) < 0.011, `the panel says ${facts.total}, the log says ${sum / 1e9}`);

  // Mia signs in on her own computer, which is set to dark.
  facts.answers.mia = await home.ask(keys.mia);
  need(facts.answers.mia.status === 429 && /budget/.test(facts.answers.mia.message), "Mia's budget should be used up");
  const mia = await chrome.person({ dark: true });
  await mia.size(860, 420);
  await signIn(mia, "mia");
  await mia.open(panel + "/keys");
  await mia.away();
  await keep(mia, "mia", { title: '$("h1")', me: '$(".me a")', row: row("mia"), state: `$(".pill", "budget")`, spent: `[...${row("mia")}.cells].find(c => c.querySelector(".bar"))` });

  // The script is found and stopped, and the others go on.
  need((await home.ask(keys["nightly-script"])).status === 200, "the script's key should work before it is revoked");
  await sam.size(1240, 760);
  await sam.open(panel + "/keys");
  // Its row, wherever it is in the table, with room below it for the question.
  const script = { title: '$("h1")', table: '$("main table")', row: row("nightly-script"), name: `${row("nightly-script")}.cells[0]`, revoke: `${row("nightly-script")}.querySelector("summary")`, claude: row("claude-code") };
  await sam.hover(script.revoke);
  await keep(sam, "keys", script);
  await sam.click(script.revoke);
  const sure = `${row("nightly-script")}.querySelector("details form button")`;
  await sam.hover(sure);
  await keep(sam, "keys-sure", { ...script, sure });
  await sam.click(sure, true);
  await sam.away();
  await keep(sam, "keys-done", { title: script.title, table: script.table, notice: '$(".notice")', row: script.row, name: script.name, claude: script.claude, state: `${row("nightly-script")}.querySelector(".pill")` });
  facts.answers.script = await home.ask(keys["nightly-script"]);
  facts.answers.claude = await home.ask(keys["claude-code"]);
  need(facts.answers.script.status === 401 && /revoked/.test(facts.answers.script.message), "the script should be refused");
  need(facts.answers.claude.status === 200, "Claude Code's key should go on working");

  facts.ending = PROVIDER_KEYS.openai.slice(-4);
  writeFileSync(join(shots, "facts.js"), `window.FACTS = ${JSON.stringify(facts, null, 1)};\n`);
  console.log(facts.table.map((r) => r.join("  ")).join("\n"), "\n", facts.total, facts.answers);
} finally {
  if (home) await home.close();
  await chrome.close();
}
