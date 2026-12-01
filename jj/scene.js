// Signature-moments scene. Scroll drives everything on desktop; phones get a stacked flow
// with a light quote animation. Measurements come from the jjettas.com study at 1440x900.
(() => {
  const scene = document.querySelector(".jj-scene");
  if (!scene) return;

  const q = selector => scene.querySelector(selector);
  const qa = selector => [...scene.querySelectorAll(selector)];
  const clamp01 = value => Math.min(1, Math.max(0, value));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const span = (value, start, end) => clamp01((value - start) / (end - start));
  const mix = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - (1 - t) ** 2;

  const pinned = matchMedia("(min-width: 768px) and (min-aspect-ratio: 1001/1000) and (prefers-reduced-motion: no-preference)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const pane = q(".jj-pane");
  const hero = q(".jj-hero");
  const field = q(".jj-field");
  const yards = q(".jj-yards");
  const rail = q(".jj-cards");
  const slots = qa(".jj-slot");
  const miniCard = q(".jj-mini-card");
  const flyer = q(".jj-flyer");
  const flyerInner = q(".jj-flyer-inner");
  const darkBar = document.querySelector(".jj-header-bar.is-dark");
  const quote = q(".jj-quote");
  const quoteWrap = q(".jj-quote-wrap");
  const quoteLines = q(".jj-quote-lines");
  const solidLines = qa(".jj-quote-text span");
  const ghost = q(".jj-quote-ghost");
  const ghostLines = qa(".jj-quote-ghost span");
  const pagerDots = qa(".jj-pager i");

  const PIN_LENGTH = 6.5;            // scroll length of the animation, in pane heights
  const WIPE_END = .35;              // the hero is fully cut away at this progress
  const FLIGHT_END = .245;           // the flyer lands on the first rail slot
  const QUOTE_IN = .9116;            // the solid quote takes over from the dot ghost
  const LINE_WIPES = [[.912, .932], [.932, .952], [.952, .973]];
  const RAIL_SPEED = 2.425;          // rail travel in viewport widths per unit of progress: all 3 cards share the screen around p .42, the last leaves at p .8
  const RY_MAX = [20, 26, 32];
  const RZ_ZERO = [.267, .646, .267];
  const INK = [12, 18, 34];
  const BLUE = [31, 63, 143];
  // Flyer path at 1440x900: [progress, centreX, centreY, scale, rotateY, rotateX, rotateZ, translateZ]
  const FLIGHT = [
    [.062, 137.2, 545.9, .609, 3.9, -.03, .04, 0],
    [.082, 189.2, 539.9, .619, 19.3, -.16, .18, 0],
    [.103, 295.2, 522.9, .651, 54.3, -.46, .49, .7],
    [.123, 463.2, 487.9, .716, 116.7, -.99, 1, 3],
    [.144, 686.2, 429.9, .82, 211.2, -1.8, 1.75, 8],
    [.164, 820.2, 378.9, .908, 288, -2.47, 2.28, 14.4],
    [.185, 847.2, 345.9, .962, 332.8, -2.87, 2.52, 20.7],
    [.205, 806.2, 328.9, .989, 354, -3.07, 2.56, 26.3],
    [.226, 728.2, 322.9, .999, 360, -3.14, 2.47, 31.4],
  ];

  function useFallbackImages() {
    for (const img of scene.querySelectorAll("img[data-fallback]")) {
      const swap = () => { img.src = img.dataset.fallback; img.removeAttribute("data-fallback"); };
      if (img.complete && img.naturalWidth === 0) swap();
      else img.addEventListener("error", swap, { once: true });
    }
  }

  function buildYards() {
    const make = (tag, className) => Object.assign(document.createElement(tag), className ? { className } : {});
    const hashes = count => Array.from({ length: count }, () => {
      const hash = make("span", "jj-hash");
      hash.append(make("i"), make("i"), make("i"));
      return hash;
    });
    const fragment = document.createDocumentFragment();
    for (const yard of [10, 20, 30, 40, 50, 40, 30, 20, 10]) {
      const number = make("span", "jj-num");
      number.append(Object.assign(make("b"), { textContent: yard }));
      fragment.append(...hashes(4), make("span", "jj-line"), ...hashes(4), number);
    }
    fragment.append(...hashes(4), make("span", "jj-line"), ...hashes(4));
    yards.append(fragment);
  }

  function typeCaption() {
    const caption = q(".jj-type");
    if (!caption || reduced.matches) return;
    const text = caption.textContent;
    caption.setAttribute("aria-label", text);
    caption.textContent = "";
    const letters = [...text].map(letter => {
      const node = document.createElement("span");
      node.textContent = letter;
      node.setAttribute("aria-hidden", "true");
      caption.append(node);
      return node;
    });
    letters.forEach((node, index) => setTimeout(() => node.classList.add("on"), 400 + index * 15));
  }

  function setTilt(W) {
    const paneLeft = pane.getBoundingClientRect().left;
    slots.forEach((slot, index) => {
      const box = slot.getBoundingClientRect();
      const centre = box.left + box.width / 2 - paneLeft;
      const t = clamp((centre - .4715 * W) / (.5 * W), -1, 1);
      const near = 1 - Math.abs(t);
      slot.style.setProperty("--ry", RY_MAX[index] * t + "deg");
      slot.style.setProperty("--rz", 3.5 * clamp((centre - RZ_ZERO[index] * W) / (.2917 * W), -1, 1) + "deg");
      slot.style.setProperty("--tz", 34 * near + "px");
      slot.style.setProperty("--sc", .94 + .1 * near);
    });
  }

  // Position the flyer so its centre and scale match a keyframe; first and last keyframes are live boxes.
  function flight(p, W, H) {
    const flying = p >= .041 && p < FLIGHT_END;
    flyer.style.visibility = flying ? "visible" : "hidden";
    miniCard.style.visibility = p >= .041 ? "hidden" : "";
    slots[0].querySelector(".jj-card").style.visibility = p < FLIGHT_END ? "hidden" : "";
    if (!flying) return;
    const paneBox = pane.getBoundingClientRect();
    const baseWidth = flyer.offsetWidth;
    const fromBox = (box, extra) => [box.left + box.width / 2 - paneBox.left, box.top + box.height / 2 - paneBox.top, box.width / baseWidth, ...extra];
    const slotBox = slots[0].getBoundingClientRect();
    const slotCard = slots[0].querySelector(".jj-card");
    const landing = [slotBox.left + slotBox.width / 2 - paneBox.left, slotBox.top + slotCard.offsetHeight / 2 - paneBox.top,
      parseFloat(slots[0].style.getPropertyValue("--sc")) || 1, 360, 0,
      parseFloat(slots[0].style.getPropertyValue("--rz")) || 0, parseFloat(slots[0].style.getPropertyValue("--tz")) || 0];
    const frames = [
      [.041, ...fromBox(miniCard.getBoundingClientRect(), [0, 0, 0, 0])],
      ...FLIGHT.map(([at, x, y, ...rest]) => [at, x * W / 1440, y * H / 900, ...rest]),
      [FLIGHT_END, ...landing],
    ];
    const next = frames.findIndex(frame => frame[0] >= p);
    const b = frames[Math.max(1, next)];
    const a = frames[Math.max(0, next - 1)];
    const t = span(p, a[0], b[0]);
    const [, x, y, scale, ry, rx, rz, tz] = a.map((value, i) => mix(value, b[i], t));
    flyer.style.transform = `translate(${x - baseWidth / 2}px, ${y - flyer.offsetHeight / 2}px)`;
    flyerInner.style.transform = `translateZ(${tz}px) scale3d(${scale}, ${scale}, 1) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;
  }

  function quoteFrame(p, W, H) {
    quote.style.visibility = p > .74 ? "visible" : "hidden";
    if (p <= .74) return;
    const rise = (1 - span(p, .66, 1)) ** 2;
    const settle = span(p, QUOTE_IN, 1);
    const scale = p < QUOTE_IN ? 1.878 : 1 + .878 * (1 - settle) ** 2;
    quoteWrap.style.setProperty("--dy", -.053 * H * (1 - rise) + "px");
    quoteWrap.style.setProperty("--gy", -2.727 * H * rise + "px");
    quoteWrap.style.setProperty("--sy", 2.727 * H * rise + "px");
    quoteWrap.style.setProperty("--qs", scale);
    quoteWrap.style.setProperty("--so", .85 * settle);
    quoteWrap.style.setProperty("--qv", p >= QUOTE_IN ? "inherit" : "hidden");
    LINE_WIPES.forEach(([start, end], i) => {
      const edge = 118 * span(p, start, end) + "%";
      solidLines[i].style.setProperty("--x", edge);
      ghostLines[i].style.setProperty("--x", edge);
    });
    // Dot-matrix ghost pans in from the right, shrinking onto the solid lines.
    const approach = span(p, .74, QUOTE_IN);
    ghost.style.setProperty("--gx", mix(2 * W, 0, 1 - (1 - span(p, .74, .88)) ** 3) + "px");
    ghost.style.setProperty("--gs", p < QUOTE_IN ? mix(6.5 / 1.878, 1, approach) : 1);
    ghost.style.setProperty("--go", p > .973 ? 0 : span(p, .74, .77) * mix(1, .45, span(p, .77, .97)));
  }

  // The dark header copy shows only over the cream hero; left/right are the clip edge in px from the top.
  function setDarkHeader(left, right) {
    darkBar.style.setProperty("--hl", Math.max(0, left) + "px");
    darkBar.style.setProperty("--hr", Math.max(0, right) + "px");
  }

  // The scene trails the scroll slightly (jjettas uses GSAP scrub .3): a ~0.1s time constant
  // settles in about 0.3s. Big jumps (menu links) snap instead of crawling across the scene.
  const SCRUB_MS = 100;
  let shownP = null, lastFrame = 0;
  function trailProgress(target) {
    const now = performance.now();
    const dt = Math.min(1000, now - (lastFrame || now));
    lastFrame = now;
    shownP = shownP === null || Math.abs(target - shownP) > .3 ? target : shownP + (target - shownP) * (1 - Math.exp(-dt / SCRUB_MS));
    if (Math.abs(target - shownP) > 1e-4) schedule();
    else shownP = target;
    return shownP;
  }

  function pinnedFrame() {
    const H = pane.clientHeight;
    const W = pane.clientWidth;
    const p = trailProgress(clamp01(-scene.getBoundingClientRect().top / (PIN_LENGTH * H)));
    const wipe = Math.min(1, p / WIPE_END);
    scene.style.setProperty("--w", wipe);
    hero.style.visibility = wipe >= .84 ? "hidden" : "";
    setDarkHeader(H - wipe * 1.2 * H, H - wipe * 1.8 * H);
    const blue = span(p, .802, 1);
    field.style.setProperty("--fade", 1 - span(p, .703, .802));
    field.style.setProperty("--light", wipe * .55 * (1 - span(p, .65, .8)));
    field.style.setProperty("--tone", .45 * blue);
    field.style.setProperty("--snake", .6 * blue);
    field.style.backgroundColor = `rgb(${INK.map((v, i) => Math.round(mix(v, BLUE[i], blue))).join(",")})`;
    yards.style.transform = `translate3d(${-1.4219 * W * p}px, 0, 0)`;
    rail.style.transform = `translate3d(${W * (1 - RAIL_SPEED * p)}px, 0, 0)`;
    setTilt(W);
    flight(p, W, H);
    quoteFrame(p, W, H);
  }

  // Phones: the quote section rises and scales into place, then each line wipes in.
  function stackedFrame() {
    const heroBottom = hero.getBoundingClientRect().bottom;
    setDarkHeader(heroBottom, heroBottom);
    if (reduced.matches) return;
    const H = innerHeight;
    // reach: 0 when the quote section enters at the bottom, 1 when it pins, up to 1.3 while pinned.
    const reach = Math.min(1.3, Math.max(0, 1 - quote.getBoundingClientRect().top / H));
    const eased = easeOut(Math.min(1, reach));
    quoteWrap.style.setProperty("--my", 55 * (1 - eased) + "%");
    quoteWrap.style.setProperty("--ms", 1.25 - .25 * eased);
    ghost.style.setProperty("--go", 1);
    [[.92, 1.02], [.96, 1.06], [1, 1.1]].forEach(([start, end], i) => {
      const wipe = span(reach, start, end);
      solidLines[i].style.setProperty("--x", 118 * wipe + "%");
      ghostLines[i].style.setProperty("--x", 118 * wipe + "%");
      ghostLines[i].style.opacity = wipe >= 1 ? 0 : .3 * span(reach, .62 + .07 * i, .8 + .07 * i);
    });
    quoteWrap.style.setProperty("--so", .85 * span(reach, 1, 1.2));
  }

  let scheduled = false;
  function frame() {
    scheduled = false;
    const box = scene.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) { setDarkHeader(0, 0); return; }
    if (pinned.matches) pinnedFrame();
    else stackedFrame();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(frame);
  }

  function resetForLayout() {
    for (const node of [hero, field, yards, rail, flyer, flyerInner, quote, quoteWrap, ghost, ...slots, ...solidLines, ...ghostLines]) node.removeAttribute("style");
    miniCard.style.visibility = "";
    schedule();
  }

  function watchPager() {
    const scroller = rail;
    scroller.addEventListener("scroll", () => {
      if (pinned.matches) return;
      const step = slots[1].offsetLeft - slots[0].offsetLeft;
      const active = clamp(Math.round(scroller.scrollLeft / step), 0, slots.length - 1);
      slots.forEach((slot, i) => slot.classList.toggle("is-active", i === active));
      pagerDots.forEach((dot, i) => dot.classList.toggle("on", i === active));
    }, { passive: true });
  }

  function watchMenu() {
    const button = document.querySelector(".jj-header-bar:not(.is-dark) .jj-burger");
    const nav = document.querySelector("#jj-menu");
    const setOpen = open => {
      nav.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
    };
    button.addEventListener("click", () => setOpen(nav.hidden));
    nav.addEventListener("click", event => { if (event.target.closest("a")) setOpen(false); });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !nav.hidden) { setOpen(false); button.focus(); }
    });
    document.addEventListener("click", event => {
      if (!nav.hidden && !event.target.closest(".jj-burger, #jj-menu")) setOpen(false);
    });
  }

  // Clicking a card opens a panel with that card's projects, cloned from the project boxes below.
  function watchPanel() {
    const panel = document.querySelector(".jj-panel");
    const grid = panel.querySelector(".jj-panel-grid");
    const title = panel.querySelector("#jj-panel-title");
    const boxes = [...document.querySelectorAll(".projects .case")];
    let opener = null;
    for (const button of qa("button.jj-card")) {
      button.addEventListener("click", () => {
        const names = button.dataset.projects.split("|");
        title.textContent = button.closest(".jj-slot").querySelector(".jj-label").textContent;
        grid.replaceChildren(...names
          .map(name => boxes.find(box => box.querySelector("h3").textContent === name))
          .filter(Boolean)
          .map(box => box.cloneNode(true)));
        opener = button;
        panel.showModal();
      });
    }
    // Close on a click outside the panel's box (the backdrop), not on its padding.
    panel.addEventListener("click", event => {
      if (event.target !== panel) return;
      const box = panel.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
      if (outside) panel.close();
    });
    panel.addEventListener("close", () => opener?.focus());
  }

  useFallbackImages();
  watchPanel();
  buildYards();
  typeCaption();
  watchPager();
  watchMenu();
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  pinned.addEventListener("change", resetForLayout);
  schedule();
})();
