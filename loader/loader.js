// Opening loader: count up while the hero's images and the display font load (never less than the
// letter reveal, never more than MAX_WAIT), then fly the name into the hero wordmark's place while
// the black wipes up off the hero.
(() => {
  const root = document.documentElement;
  const loader = document.querySelector(".loader");
  if (!loader || !root.classList.contains("has-loader")) return;
  const name = loader.querySelector(".loader-name");
  const panel = loader.querySelector(".loader-panel");
  const meter = loader.querySelector(".loader-meter");
  const count = loader.querySelector(".loader-count");
  const wordmark = document.querySelector(".jj-wordmark");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MIN_WAIT = reduced ? 300 : 2700;   // the letter reveal takes about 1.8s, then a light passes through the name
  const MAX_WAIT = 6000;                   // slow network: show the site anyway
  const start = performance.now();

  const images = [...document.querySelectorAll(".jj-hero img")];
  const tasks = [document.fonts ? document.fonts.ready : Promise.resolve(), ...images.map(img =>
    img.complete ? Promise.resolve() : new Promise(done => { img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true }); }))];
  let finished = 0;
  tasks.forEach(task => task.then(() => { finished++; }));

  // The shown number eases toward the real share loaded, and toward 100 once everything is in.
  let shown = 0;
  function tick(now) {
    const elapsed = now - start;
    const loaded = finished / tasks.length;
    const ready = (loaded === 1 && elapsed >= MIN_WAIT) || elapsed >= MAX_WAIT;
    const goal = ready ? 1 : Math.min(loaded, elapsed / MIN_WAIT) * .97;
    shown += (goal - shown) * (ready ? .25 : .08);
    if (ready && 1 - shown < .004) shown = 1;
    count.textContent = String(Math.round(shown * 100)).padStart(3, "0");
    loader.style.setProperty("--progress", shown.toFixed(3));
    if (shown === 1) leave();
    else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // Bounds of the text itself (the wordmark box spans the full width).
  function textBox(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  }

  function finish() {
    root.classList.remove("is-loading", "has-loader");
    loader.remove();
  }

  function leave() {
    loader.classList.add("is-leaving");    // the light stops pulsing through the name
    root.classList.remove("is-loading");   // hero reveals start under the wipe
    wordmark.style.animation = "none";     // the flying name stands in for its fade-in
    const to = textBox(wordmark);
    const onScreen = to.width > 0 && to.bottom > 0 && to.top < innerHeight;
    if (reduced || !onScreen) {
      loader.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 250 : 600, easing: "ease-out" }).finished.then(finish);
      return;
    }
    const from = textBox(name);
    const box = name.getBoundingClientRect();   // the scale pivots on this box's top-left corner
    const scale = to.width / from.width;
    const dx = to.left - (box.left + (from.left - box.left) * scale);
    const dy = to.top + to.height / 2 - (box.top + (from.top + from.height / 2 - box.top) * scale);
    const ease = "cubic-bezier(.77, 0, .18, 1)";
    meter.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" });
    panel.animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(0 0 100% 0)" }], { duration: 1050, delay: 200, easing: ease, fill: "forwards" });
    // White on the black; it takes the wordmark's colour only once the wipe has passed it, near the top.
    name.animate([{ color: "#fff" }, { color: getComputedStyle(wordmark).color }], { duration: 300, delay: 850, easing: "ease-out", fill: "forwards" });
    name.animate([{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
      { duration: 1150, easing: ease, fill: "forwards" }).finished.then(finish);
  }
})();
