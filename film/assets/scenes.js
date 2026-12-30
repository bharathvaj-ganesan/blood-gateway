// The film, beat by beat. A beat is 0.6 s; the numbers are beats from the start (SPEC.md has the same list).
(function () {
  const tl = gsap.timeline({ paused: true });
  const { at, during, say, show, look, window: place, middle, press, drive, doorway, $, all, FACTS } = window.film(tl);
  const mix = (a, b, u) => a + (b - a) * u;
  const ends = "sk-…" + FACTS.ending;

  // 0-6  The bill.
  during("#ask", 0, 16);
  say("#bill-what", 0, 6); say("#bill", 0, 6);
  say("#who", 2, 6);

  // 6-12  The same key five times.
  say("#same", 5.93, 12);
  const tags = all(".tag"), tagX = (i) => 108 + i * 351;
  tags.forEach((t, i) => {
    t.querySelector("code").textContent = ends;
    const b = 6.5 + i * 0.5;
    tl.fromTo(t, { x: tagX(i), y: 1120, rotation: i % 2 ? 7 : -7 }, { y: 412, rotation: 0, duration: 0.5, ease: "back.out(1.3)" }, at(b));
    // The keys, all at once: they are one.
    tl.fromTo(t.querySelector("code"), { scale: 1 }, { scale: 1.22, duration: 0.12, yoyo: true, repeat: 1, ease: "power2.out" }, at(9.5));
  });

  // 12-16  They fall into one, and the gateway rises around it. Its doorway has the shape of the key.
  const GATE = 4.35, DOOR = [128, 206], stand = [1430, 1080 - (241.98 - 206) * GATE - 60];
  const tagScale = (64 * GATE) / 300, tagTop = stand[1] - (206 - 138) * GATE + 8;
  tags.forEach((t, i) => {
    gsap.set(t, { transformOrigin: "50% 0%" });
    tl.to(t, { x: stand[0] - 150, y: tagTop, scale: tagScale * 0.94, duration: 0.5, ease: "power3.inOut" }, at(12) + i * 0.02);
    if (i !== 2) tl.set(t, { opacity: 0 }, at(12) + 0.6);
  });
  tl.to(tags[2].querySelector("b"), { opacity: 0, duration: 0.15 }, at(12) + 0.3);
  tl.set(tags[2].querySelector("b"), { innerText: "" }, at(12) + 0.5);
  say("#behind-1", 12.4, 15); say("#behind-2", 12.8, 15);
  during("#gate", 12.7, 16);
  during("#inside", 14, 32);
  const gate = $("#gate .drop"), inside = $("#inside");
  const put = (el, cx, cy, s) => el.setAttribute("transform", `translate(${cx - DOOR[0] * s} ${cy - DOOR[1] * s}) scale(${s})`);
  drive(12.7, 16, (u) => {
    const b = 12.7 + u * 3.3;
    if (b < 14.2) {
      const v = Math.min(1, (b - 12.7) / 0.9), e = 1 - Math.pow(1 - v, 4);
      put(gate, stand[0], mix(stand[1] + 1100, stand[1], e), GATE);
      inside.style.clipPath = "inset(100%)";
      return;
    }
    // Through the door.
    const v = Math.min(1, (b - 14.2) / 1.7), e = v < 0.5 ? 8 * v ** 4 : 1 - Math.pow(-2 * v + 2, 4) / 2;
    const s = GATE * Math.pow(17, e), cx = mix(stand[0], 960, e), cy = mix(stand[1], 540, e);
    put(gate, cx, cy, s);
    const r = 32 * s, top = cy - (206 - 138) * s, foot = cy + (241.98 - 206) * s;
    // First the dark comes down over the key, so the door seems to open.
    const open = Math.min(1, (b - 14.2) / 0.55), low = mix(top, foot, 1 - Math.pow(1 - open, 3));
    inside.style.clipPath = u >= 1 ? "none" : low <= top + 1 ? "inset(100%)" : `path("M ${cx - r} ${low} V ${top + Math.min(r, low - top)} A ${r} ${Math.min(r, low - top)} 0 0 1 ${cx + r} ${top + Math.min(r, low - top)} V ${low} Z")`;
  });

  // 14-21  Provider keys, in the panel.
  const providers = [96, 400, 1728, 760];
  place("#providers-win", providers);
  show("#providers-cam", [[0, "providers"]]);
  say("#real-1", 14.9, 21); say("#real-2", 15.2, 21);
  const [bx, by, bw, bh] = FACTS.shots.providers.boxes.openaiKey;
  tl.set("#providers-cam", look(providers, "providers", [0, FACTS.shots.providers.boxes.openai[1], 1016, 60], 1.7, [0.5, 0.3]), 0);
  tl.to("#providers-cam", { ...look(providers, "providers", [bx, by, bw, bh * 2.1], 4.3, [0.2, 0.42]), duration: 0.9, ease: "power3.inOut" }, at(17.4));
  tl.fromTo("#providers-win", { y: 760 }, { y: 0, duration: 0.55, ease: "expo.out" }, at(15));
  tl.to("#providers-win", { y: 800, duration: 0.4, ease: "power3.in" }, at(21) - 0.25);

  // 21-32  A key for the daughter.
  const form = [840, 96, 1180, 984], made = [96, 400, 1728, 520];
  place("#key-win", form);
  tl.set("#key-win", { visibility: "inherit" }, at(20.8));
  tl.fromTo("#key-win", { x: 1150 }, { x: 0, duration: 0.55, ease: "expo.out" }, at(20.8));
  ["#own-1", "#own-2", "#own-3", "#own-4"].forEach((l, i) => say(l, 21.2 + i * 0.35, 29));
  const typed = Array.from({ length: 17 }, (_, i) => [22.5 + i / 18, `key-name-${i + 1}`]); // a letter every two frames
  show("#key-cam", [[0, "key-0"], ...typed, [24.5, "key-owner"], [26, "key-budget-1"], [26.25, "key-budget-2"], [27.8, "key-ready"], [29, "key-made"]]);
  const near = (box, to) => look(form, "key-0", [28, ...FACTS.shots["key-0"].boxes[box].slice(1, 2), 420, FACTS.shots["key-0"].boxes[box][3]], 2.55, [0.47, to]);
  tl.set("#key-cam", near("name", 0.36), 0);
  tl.to("#key-cam", { ...near("owner", 0.42), duration: 0.6, ease: "power3.inOut" }, at(23.5));
  tl.to("#key-cam", { ...near("budget", 0.42), duration: 0.6, ease: "power3.inOut" }, at(25));
  tl.to("#key-cam", { ...near("create", 0.62), duration: 0.6, ease: "power3.inOut" }, at(26.8));
  const [cx, cy] = middle("key-ready", "create");
  tl.fromTo("#key-cam .pointer", { x: cx + 260, y: cy - 90 }, { x: cx, y: cy, duration: 0.6, ease: "power3.inOut" }, at(27));
  tl.fromTo("#key-cam .pointer", { opacity: 0 }, { opacity: 1, duration: 0.1 }, at(27));
  press("#key-cam", cx, cy, 28.75);
  tl.set("#key-cam .pointer", { opacity: 0 }, at(29));
  // The new key: the window turns wide.
  tl.set("#key-cam", { ...look(made, "key-made", "text", 3.5, [0.5, 0.5]), x: -84 * 1 }, at(29));
  tl.set("#key-win", { left: made[0], top: made[1], width: made[2], height: made[3] }, at(29));
  tl.fromTo("#key-win", { scale: 0.94 }, { scale: 1, duration: 0.5, ease: "expo.out", immediateRender: false }, at(29));
  say("#once", 29.1);

  // 32-38  The tools.
  during("#tools", 31.3, 38.8);
  doorway("#tools", 31.3, 32.4);
  const tools = [96, 400, 1728, 760];
  place("#tools-win", tools);
  tl.fromTo("#tools-win", { y: 760 }, { y: 0, duration: 0.5, ease: "expo.out" }, at(32));
  say("#tools-1", 31.9); say("#tools-2", 32.2);
  show("#tools-cam", [[0, "connect-apps"], [34.75, "connect-claude"]]);
  tl.set("#tools-cam", look(tools, "connect-apps", "grid", 1.95, [0.5, 0.52]), 0);
  const [tx, ty] = middle("connect-apps", "claude");
  tl.fromTo("#tools-cam .pointer", { x: tx + 330, y: ty + 230 }, { x: tx + 30, y: ty + 6, duration: 0.7, ease: "power3.inOut" }, at(33.2));
  press("#tools-cam", tx + 30, ty + 6, 34.75);
  const snip = FACTS.shots["connect-claude"].boxes.snippet;
  tl.to("#tools-cam", { ...look(tools, "connect-claude", [snip[0], snip[1], 560, 190], 3, [0.49, 0.42]), duration: 0.9, ease: "power3.inOut" }, at(35.1));
  // The gate goes up.
  tl.to("#tools", { y: -1090, duration: 0.45, ease: "power3.in" }, at(38) - 0.35);

  // 38-50  A month later.
  during("#month", 37, 50);
  const month = [96, 330, 1728, 850];
  place("#month-win", month);
  say("#month-1", 38, 44);
  show("#month-cam", [[0, "overview"]]);
  const over = FACTS.shots.overview.boxes, tight = [96, 400, 1728, 760];
  tl.set("#month-cam", look(month, "overview", [0, over.tiles[1], 864, over.tiles[3]], 2, [0.5, 0.2]), 0);
  tl.to("#month-cam", { ...look(month, "overview", [0, over.table[1], 864, over.table[3]], 2, [0.5, 0.42]), duration: 1.1, ease: "power3.inOut" }, at(40.6));
  $("#script-cost > span").textContent = FACTS.biggest;
  const r = over["nightly-script"];
  Object.assign($("#shade-1").style, { top: 0, height: r[1] + "px" });
  Object.assign($("#shade-2").style, { top: r[1] + r[3] + "px", height: "1000px" });
  Object.assign($("#month-cam .mark").style, { left: r[0] - 4 + "px", top: r[1] + "px", width: r[2] + 8 + "px", height: r[3] + "px" });
  tl.to(["#shade-1", "#shade-2"], { opacity: 0.66, duration: 0.25 }, at(44));
  tl.fromTo("#month-cam .mark", { opacity: 0, scale: 1.06 }, { opacity: 1, scale: 1, duration: 0.3, ease: "expo.out" }, at(44));
  tl.to("#month-win", { y: tight[1] - month[1], duration: 0.4, ease: "power3.inOut" }, at(43.6));
  tl.to("#month-cam", { ...look(tight, "overview", [0, r[1], 864, r[3]], 2, [0.5, 0.42]), duration: 0.5, ease: "power3.inOut" }, at(43.6));
  say("#script-cost", 44.1); say("#script-1", 45.2); say("#script-2", 45.5);

  // 50-58  Revoke it.
  during("#revoke", 50, 58.6);
  const wide = [96, 400, 1728, 760];
  place("#revoke-win", wide);
  say("#revoke-1", 50); say("#revoke-2", 54.6);
  show("#revoke-cam", [[0, "keys"], [51.5, "keys-sure"], [53, "keys-done"]]);
  const act = (shot, box, x, y) => { const b = FACTS.shots[shot].boxes[box]; return look(wide, shot, b, 2.9, [x, y]); };
  tl.set("#revoke-cam", act("keys", "revoke", 0.86, 0.4), 0);
  tl.to("#revoke-cam", { ...act("keys-sure", "sure", 0.66, 0.6), duration: 0.35, ease: "power3.inOut" }, at(51.5));
  const [vx, vy] = middle("keys", "revoke"), [sx, sy] = middle("keys-sure", "sure");
  tl.fromTo("#revoke-cam .pointer", { x: vx - 220, y: vy + 60 }, { x: vx, y: vy, duration: 0.5, ease: "power3.inOut" }, at(50.4));
  press("#revoke-cam", vx, vy, 51.5);
  tl.to("#revoke-cam .pointer", { x: sx, y: sy, duration: 0.45, ease: "power3.inOut" }, at(51.75));
  press("#revoke-cam", sx, sy, 53);
  tl.set("#revoke-cam .pointer", { opacity: 0 }, at(53.1));
  // Its row again, from the other end: what it is called and how it stands now.
  const done = FACTS.shots["keys-done"].boxes, stateAt = (box) => [done.name[0], done.row[1] - (box ? 60 : 0), done.state[0] + done.state[2] - done.name[0], done.row[3]];
  tl.set("#revoke-cam", look(wide, "keys-done", stateAt(), 3.6, [0.44, 0.24]), at(53));
  tl.fromTo("#revoke-win", { scale: 1.03 }, { scale: 1, duration: 0.4, ease: "expo.out", immediateRender: false }, at(53));
  $("#answer-script em").textContent = `${FACTS.answers.script.status} ${FACTS.answers.script.message}`;
  $("#answer-claude em").textContent = `${FACTS.answers.claude.status} OK`;
  tl.fromTo("#answer-script", { y: 420 }, { y: 0, duration: 0.45, ease: "expo.out" }, at(54.5));
  tl.fromTo("#answer-claude", { y: 420 }, { y: 0, duration: 0.45, ease: "expo.out" }, at(55));

  // 58-64  A budget. The gate comes down.
  during("#budget", 57, 65);
  tl.fromTo("#budget", { y: -1090 }, { y: 0, duration: 0.4, ease: "power3.in" }, at(58) - 0.4);
  tl.to("#budget", { y: -26, duration: 0.09, ease: "power2.out", yoyo: true, repeat: 1 }, at(58));
  const hers = [96, 420, 1728, 470];
  place("#budget-win", hers);
  say("#budget-1", 58.2); say("#budget-2", 59.8);
  show("#budget-cam", [[0, "daughter"]]);
  const own = FACTS.shots.daughter.boxes;
  tl.set("#budget-cam", look(hers, "daughter", [0, own.title[1], FACTS.shots.daughter.size[0], own.row[1] + own.row[3] - own.title[1]], hers[2] / FACTS.shots.daughter.size[0], [0.5, 0.5]), 0);
  const both = [own.state[0], own.row[1], own.spent[0] + own.spent[2] - own.state[0], own.row[3]];
  tl.to("#budget-cam", { ...look(hers, "daughter", both, 3, [0.5, 0.56]), duration: 0.7, ease: "power3.inOut" }, at(59.5));
  $("#refused > span").textContent = `${FACTS.answers.daughter.status} ${FACTS.answers.daughter.message}`;
  say("#refused", 60.3);

  // 64-68  What it is, said inside the drop.
  during("#end", 63.6);
  doorway("#end", 63.6, 64.6);
  say("#end-1", 64.2, 68); say("#end-2", 65, 68); say("#end-3", 66, 68);

  // 68-76  Out through the drop: the logo, who comes in, and where it is.
  const drop = $("#end .drop"), LOGO = 2.2, home = [960, 60 + (206 - 8) * LOGO];
  drive(63.6, 70, (u) => {
    const b = 63.6 + u * 6.4, v = Math.min(1, Math.max(0, (b - 67.35) / 1.6)), e = v < 0.5 ? 8 * v ** 4 : 1 - Math.pow(-2 * v + 2, 4) / 2;
    // At first the frame is a spot of red above the doorway.
    const s = 60 * Math.pow(LOGO / 60, e), dx = 0, dy = mix((206 - 92) * 60, 0, Math.min(1, (60 - s) / (60 - LOGO)));
    put(drop, home[0] + dx, mix(540, home[1], e) + dy * (s / 60), s);
  });
  const guests = all(".guest"), from = [[-420, 380], [2000, 380], [-300, 380], [2000, 380]];
  guests.forEach((g, i) => {
    const w = g.offsetWidth, foot = 60 + (241.98 - 8) * LOGO - 92;
    const b = 69.4 + i * 0.5;
    gsap.set(g, { transformOrigin: "50% 100%" });
    tl.fromTo(g, { x: from[i][0], y: foot, scale: 1, opacity: 1 }, { x: 960 - w / 2, duration: 0.5, ease: "power2.inOut" }, at(b));
    tl.to(g, { scale: 0.2, duration: 0.24, ease: "power2.in" }, at(b) + 0.26);
    tl.set(g, { opacity: 0 }, at(b) + 0.52);
    tl.fromTo(drop, { opacity: 1 }, { opacity: 1, duration: 0.01 }, at(b));
  });
  say("#name", 69); say("#what", 71.5); say("#url", 72);

  window.__timelines = window.__timelines || {};
  window.__timelines["main"] = tl;
})();
