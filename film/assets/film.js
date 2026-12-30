// Shared by the scenes: the beat, lines that rise, the camera over the panel's pictures, the pointer, the doorway.
(function () {
  const BEAT = 0.6; // 100 bpm
  const at = (b) => Math.round(b * BEAT * 60) / 60; // on a whole frame
  const FACTS = window.FACTS;
  const $ = (s) => document.querySelector(s), all = (s) => Array.from(document.querySelectorAll(s));

  window.film = function (tl) {
    const during = (scene, from, to) => {
      tl.set(scene, { visibility: "hidden" }, 0);
      tl.set(scene, { visibility: "visible" }, at(from));
      if (to !== undefined) tl.set(scene, { visibility: "hidden" }, at(to));
    };
    // <div class="line"><span>words</span></div>: up from behind its edge, and later out at the top.
    const say = (line, from, to) => {
      const span = line + " > span";
      if (from > 0) tl.set(span, { opacity: 0 }, 0).set(span, { opacity: 1 }, at(from));
      if (to !== undefined) tl.set(span, { opacity: 0 }, at(to));
      if (from > 0) tl.fromTo(span, { yPercent: 118 }, { yPercent: 0, duration: 0.42, ease: "expo.out" }, at(from));
      if (to !== undefined) tl.to(span, { yPercent: -118, duration: 0.24, ease: "power3.in" }, at(to) - 0.24);
    };
    // Shows one picture after another in a window: [[beat, name], ...]
    const show = (cam, list) => {
      const names = list.map((l) => l[1]);
      all(cam + " img").forEach((img) => {
        const { size } = FACTS.shots[img.dataset.shot];
        img.style.width = size[0] + "px"; img.style.height = size[1] + "px";
        tl.set(img, { visibility: "hidden" }, 0);
      });
      list.forEach(([b, name], i) => {
        tl.set(`${cam} img[data-shot="${name}"]`, { visibility: "inherit" }, i ? at(b) : 0);
        // The one before stays below for a moment, so there is never a frame with nothing.
        if (list[i + 1]) tl.set(`${cam} img[data-shot="${name}"]`, { visibility: "hidden" }, at(list[i + 1][0]) + 2 / 60);
        $(`${cam} img[data-shot="${name}"]`).style.zIndex = names.indexOf(name) + 1;
      });
    };
    // Where the camera stands so that `box` (a name in FACTS, or [x, y, w, h]) is at `to` in the window, `zoom` times its size.
    const look = (win, shot, box, zoom, to = [0.5, 0.5]) => {
      const s = FACTS.shots[shot], b = typeof box === "string" ? s.boxes[box] : box;
      if (!b) throw new Error(`no ${box} on ${shot}`);
      const W = win[2], H = win[3];
      // Not past the picture's edge.
      const hold = (v, view, size) => Math.min(0, Math.max(v, view - size * zoom));
      return { x: hold(W * to[0] - (b[0] + b[2] / 2) * zoom, W, s.size[0]), y: hold(H * to[1] - (b[1] + b[3] / 2) * zoom, H, s.size[1]), scale: zoom };
    };
    const window_ = (el, [x, y, w, h]) => Object.assign($(el).style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
    // The pointer goes to a thing in the picture and presses it.
    const middle = (shot, box) => { const b = FACTS.shots[shot].boxes[box]; return [b[0] + b[2] / 2, b[1] + b[3] / 2]; };
    const press = (cam, x, y, b) => {
      tl.to(cam + " .pointer", { scale: 0.82, duration: 0.06, transformOrigin: "10% 5%" }, at(b) - 0.06);
      tl.to(cam + " .pointer", { scale: 1, duration: 0.18, ease: "back.out(3)" }, at(b));
      tl.fromTo(cam + " .ring", { x, y, scale: 0.2, opacity: 0.9 }, { scale: 1.1, opacity: 0, duration: 0.28, ease: "power2.out", immediateRender: false }, at(b));
    };
    // A shape that depends on nothing but the time.
    const drive = (from, to, draw) => {
      const clock = { u: 0 };
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: at(to) - at(from), ease: "none", onUpdate: () => draw(clock.u) }, at(from));
      draw(0);
    };
    // A scene that opens as a doorway: from the middle of the bottom edge until it is the whole frame.
    const doorway = (scene, from, to, cx = 960) => {
      const arch = (u) => {
        const e = u * u * (3 - 2 * u), r = 40 + 1500 * e * e, top = 1080 - 1700 * e - (e < 1 ? 0 : 900);
        $(scene).style.clipPath = u >= 1 ? "none" : `path("M ${cx - r} 1100 V ${top + r} A ${r} ${r} 0 0 1 ${cx + r} ${top + r} V 1100 Z")`;
      };
      drive(from, to, arch);
    };
    return { at, during, say, show, look, window: window_, middle, press, drive, doorway, $, all, FACTS };
  };
})();
