// Mouse-driven feel, measured from jjettas.com (hero portrait drift, card tilts, cursor label,
// footer light). Only for a fine pointer on a wide screen, and never with reduced motion.
(() => {
  const allowed = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 768px) and (prefers-reduced-motion: no-preference)");
  if (!allowed.matches) return;

  const clamp = (value, min = -1, max = 1) => Math.min(max, Math.max(min, value));
  // Frame-rate independent easing: `rate` is the share covered per 60fps frame.
  const ease = (rate, dt) => 1 - Math.pow(1 - rate, dt * 60 / 1000);
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, moved: false };
  const portrait = document.querySelector(".jj-portrait");
  const hero = document.querySelector(".jj-hero");
  const miniCard = document.querySelector(".jj-mini-card");
  const slots = [...document.querySelectorAll(".jj-slot")];
  const contactStage = document.querySelector(".contact-stage");
  const pill = Object.assign(document.createElement("div"), { className: "cursor-pill" });
  pill.setAttribute("aria-hidden", "true");
  document.body.append(pill);

  addEventListener("pointermove", event => {
    mouse.x = event.clientX; mouse.y = event.clientY;
    mouse.nx = event.clientX / innerWidth * 2 - 1;
    mouse.ny = event.clientY / innerHeight * 2 - 1;
    mouse.moved = true;
  }, { passive: true });

  // Hero portrait: a very slow follow (~2s to settle) and a gentle breathing sway, as on the reference.
  // The reference turns a depth-mapped 3D head ±6.9°; a flat cut-out is turned less so it does not skew.
  const head = { x: 0, y: 0, panX: 0, panY: 0, orbit: 0 };
  const introStart = performance.now();
  function drawPortrait(now, dt) {
    if (!portrait || hero.style.visibility === "hidden" || hero.getBoundingClientRect().bottom < 0) return;
    const gate = Math.min(1, Math.max(0, (now - introStart - 900) / 1200));   // fades in after the intro
    head.x += (mouse.nx * gate - head.x) * ease(.025, dt);
    head.y += (mouse.ny * gate - head.y) * ease(.025, dt);
    head.panX += (mouse.nx * gate - head.panX) * ease(.022, dt);
    head.panY += (mouse.ny * gate - head.panY) * ease(.022, dt);
    const sway = Math.sin(now / 1000 * .75);
    head.orbit += (sway * (sway > 0 ? 1.7 : 1.15) - head.orbit) * ease(.012, dt);
    const scale = innerWidth / 1440;
    portrait.style.setProperty("--px", -52 * scale * head.panX + "px");
    portrait.style.setProperty("--py", 11 * scale * head.panY + "px");
    portrait.style.setProperty("--pry", 3.2 * head.x + "deg");
    portrait.style.setProperty("--prx", -.9 * head.y + head.orbit * .35 + "deg");
  }

  // Cards tilt toward the cursor relative to half the viewport, so the angle stays small and calm.
  function tiltFor(box, strength) {
    const nx = clamp((mouse.x - (box.left + box.width / 2)) / (innerWidth / 2));
    const ny = clamp((mouse.y - (box.top + box.height / 2)) / (innerHeight / 2));
    return { ry: 13 * nx * strength, rx: -9 * ny * strength, mx: clamp((mouse.x - box.left) / box.width, 0, 1) };
  }
  function setTilt(host, hover, tilt) {
    host.style.setProperty("--hover", hover.toFixed(3));
    host.style.setProperty("--ry-cursor", tilt.ry.toFixed(2) + "deg");
    host.style.setProperty("--rx", tilt.rx.toFixed(2) + "deg");
    host.style.setProperty("--mx", tilt.mx.toFixed(3));
  }
  function drawCards() {
    if (miniCard && miniCard.style.visibility !== "hidden") {
      const box = miniCard.getBoundingClientRect();
      const inside = mouse.x >= box.left && mouse.x <= box.right && mouse.y >= box.top && mouse.y <= box.bottom;
      setTilt(miniCard, inside ? 1 : 0, inside ? tiltFor(box, 1) : { ry: 0, rx: 0, mx: .5 });
    }
    // Rail cards always lean a little toward the cursor (35%), more as it comes within 60% of a card's size.
    for (const slot of slots) {
      const box = slot.querySelector(".jj-card").getBoundingClientRect();
      if (box.right < 0 || box.left > innerWidth) continue;
      const dx = Math.max(box.left - mouse.x, 0, mouse.x - box.right) / box.width;
      const dy = Math.max(box.top - mouse.y, 0, mouse.y - box.bottom) / box.height;
      const hover = clamp(1 - Math.hypot(dx, dy) / .6, 0, 1);
      setTilt(slot, hover, tiltFor(box, .35 + .65 * hover));
    }
  }

  // A small label that trails the cursor over things you can open (shown via data-cursor).
  const label = { x: mouse.x, y: mouse.y, text: "" };
  function drawPill(dt) {
    const target = document.elementFromPoint(mouse.x, mouse.y)?.closest("[data-cursor]");
    const text = target?.dataset.cursor || "";
    if (text !== label.text) {
      label.text = text;
      if (text) pill.textContent = text;
      pill.classList.toggle("on", Boolean(text));
    }
    const k = ease(.22, dt);
    label.x += (Math.min(mouse.x + 22, innerWidth - 120) - label.x) * k;
    label.y += (Math.min(mouse.y + 20, innerHeight - 48) - label.y) * k;
    pill.style.transform = `translate(${label.x}px, ${label.y}px)`;
  }

  // Contact: the light behind the laptop drifts with the mouse (±4.5% of the width).
  const light = { x: 0 };
  function drawContactLight(dt) {
    if (!contactStage) return;
    const box = contactStage.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    light.x += (mouse.nx * .045 * innerWidth - light.x) * ease(.06, dt);
    contactStage.style.setProperty("--light-x", light.x.toFixed(1) + "px");
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(1000, now - last);   // large steps just complete the easing, so slow devices keep real-time speed
    last = now;
    drawPortrait(now, dt);
    if (mouse.moved) drawCards();
    drawPill(dt);
    drawContactLight(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
