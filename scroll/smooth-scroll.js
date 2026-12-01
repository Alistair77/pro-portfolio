// Smooth wheel scrolling in the manner of Lenis, tuned from the reference sites:
// the opening scene uses jjettas.com's heavier feel (lerp .16, 72px per wheel notch), everything
// from the glasses section on uses La Boite a Slides' lighter feel (lerp .1, 100px per notch).
// Keyboard, scrollbar, touch and other scripts' scrollTo calls stay native; we just follow them.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const root = document.documentElement;
  const HEAVY = { lerp: .16, multiplier: .72 };
  const LIGHT = { lerp: .1, multiplier: 1 };
  const LINE_HEIGHT = 16;
  const easeInOutCubic = t => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const lightZone = document.querySelector(".vr-journey");
  let current = scrollY, target = scrollY, ticking = false, tween = null, lastFrame = 0;

  const maxScroll = () => root.scrollHeight - innerHeight;
  const clampScroll = value => Math.min(maxScroll(), Math.max(0, value));
  const feel = () => (lightZone && current >= lightZone.offsetTop - innerHeight * .5 ? LIGHT : HEAVY);

  function frame(now) {
    ticking = false;
    const dt = Math.min(1000, now - (lastFrame || now - 16.7));   // big steps just finish the easing, so slow devices keep real time
    lastFrame = now;
    if (tween) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      current = target = tween.from + (tween.to - tween.from) * easeInOutCubic(t);
      if (t >= 1) tween = null;
    } else {
      // Lenis-style lerp, made frame-rate independent (the same feel on 60Hz and 120Hz screens).
      current += (target - current) * (1 - Math.pow(1 - feel().lerp, dt / 16.7));
      if (Math.abs(target - current) < .5) current = target;
    }
    window.scrollTo(0, current);
    if (tween || current !== target) tick();
    else lastFrame = 0;
  }
  function tick() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(frame);
  }

  // Let the open project panel, horizontal gestures and zoom gestures scroll natively.
  function shouldIgnore(event) {
    return event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || document.querySelector("dialog[open]");
  }
  addEventListener("wheel", event => {
    if (shouldIgnore(event)) return;
    event.preventDefault();
    // During the glasses section's automatic glide, wheel input the same way is absorbed; the other way stops it.
    const glide = window.vrGlide;
    if (glide && glide.direction) {
      if (Math.sign(event.deltaY) === glide.direction) return;
      glide.cancel();
    }
    tween = null;
    const unit = event.deltaMode === 1 ? LINE_HEIGHT : event.deltaMode === 2 ? innerHeight : 1;
    target = clampScroll(target + event.deltaY * unit * feel().multiplier);
    tick();
  }, { passive: false });

  // Any scroll we did not make (keyboard, scrollbar, touch, another script) becomes the new resting point.
  addEventListener("scroll", () => {
    if (Math.abs(scrollY - current) > 1.5) { current = target = scrollY; tween = null; }
  }, { passive: true });

  // Glide to a position: duration grows with distance, capped, like jjettas' programmatic scrolls.
  function glideTo(y) {
    const to = clampScroll(y);
    tween = { from: current, to, start: performance.now(), duration: Math.min(2400, 600 + Math.abs(to - current) / 1.1) };
    tick();
  }

  // In-page links glide instead of jumping; focus follows for keyboard users.
  document.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey) return;
    const destination = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (!destination) return;
    event.preventDefault();
    glideTo(destination.getBoundingClientRect().top + scrollY);
    history.pushState(null, "", link.hash);
    if (!destination.hasAttribute("tabindex")) destination.setAttribute("tabindex", "-1");
    destination.focus({ preventScroll: true });
  });

  window.smoothScroll = { glideTo, get position() { return current; }, get isGliding() { return Boolean(tween); } };
})();
