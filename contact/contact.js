// Contact laptop: scroll scrubs the lid-opening frames (no loop), the message is mapped onto the
// screen in perspective and types itself out, then the links fade in.
(() => {
  const section = document.querySelector(".contact");
  if (!section) return;
  const track = section.querySelector(".contact-track");
  const stage = section.querySelector(".contact-stage");
  const canvas = section.querySelector(".laptop-frames");
  const screenBox = section.querySelector(".laptop-screen");
  const screen = section.querySelector(".screen-text");
  const links = section.querySelector(".contact-links");
  const context = canvas.getContext("2d");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 767px), (max-aspect-ratio: 1/1)");

  const FRAME_COUNT = 42;                 // assets/laptop/f01..f42.webp, 10 fps of the lid opening
  const SOURCE = { w: 720, h: 727 };      // geometry below was measured at this size
  // Top edge of the lid in each frame, detected from the footage (frames 0–9 checked by eye: the lid has not moved yet).
  const LID_TOP = [395, 395, 395, 395, 395, 395, 395, 395, 395, 395, 390, 384, 379, 376, 374, 370, 367, 363, 356, 350, 341,
    335, 329, 319, 314, 307, 302, 297, 290, 286, 280, 277, 274, 269, 266, 263, 261, 259, 257, 256, 256, 255];
  const LID_BOTTOM = 467;                 // the hinge does not move in the opening shot
  const SCREEN_W = 1000, SCREEN_H = 640;  // layout size of .laptop-screen before it is mapped

  const message = screen.textContent;
  const promptLength = message.indexOf("\n") + 1;   // the first line is the shell prompt, drawn in gold
  const span = (value, start, end) => Math.min(1, Math.max(0, (value - start) / (end - start)));
  const caret = Object.assign(document.createElement("span"), { className: "caret" });
  const frames = [];
  let loaded = false, shown = -1, drawn = -1, scheduled = false;

  function load() {
    if (loaded) return;
    loaded = true;
    for (let i = 1; i <= FRAME_COUNT; i++) {
      const img = new Image();
      img.decoding = "async";
      img.src = `assets/laptop/f${String(i).padStart(2, "0")}.webp`;
      img.onload = schedule;
      frames.push(img);
    }
  }

  // Lid corners (TL, TR, BR, BL) in source pixels, measured against the footage; the overlay covers
  // the whole lid (bezel and glass) so none of the original screen shows round its edges.
  function lidQuad(index) {
    const top = LID_TOP[index] - 1;
    const open = (395 - top) / 140;
    return [[190 + 10 * open, top], [530 - 7 * open, top], [517, LID_BOTTOM], [203, LID_BOTTOM]];
  }

  // CSS matrix3d that maps a w×h box onto the quad (square-to-quad projective mapping).
  function quadMatrix(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
    const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
    return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${x0},${y0},0,1)`;
  }

  // Size and place the frame so the laptop is about as wide as the earlier CSS laptop and sits mid-stage.
  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight;
    const width = narrow.matches ? Math.min(W * 1.9, H * 1.05) : Math.min(W * .9, H * 1.25);
    const height = width * SOURCE.h / SOURCE.w;
    const left = (W - width) / 2;
    const top = H * .6 - height * .6;      // the laptop occupies roughly the 0.35–0.89 band of the frame
    return { left, top, width, height };
  }

  function type(count) {
    if (count === shown) return;
    shown = count;
    const prompt = Object.assign(document.createElement("span"), { className: "prompt", textContent: message.slice(0, Math.min(count, promptLength)) });
    screen.replaceChildren(prompt, message.slice(promptLength, Math.max(promptLength, count)), caret);
  }

  function render() {
    scheduled = false;
    const box = track.getBoundingClientRect();
    if (box.bottom < -innerHeight || box.top > innerHeight * 2) return;
    load();
    const p = reduced.matches ? 1 : span(-box.top, 0, track.offsetHeight - innerHeight);
    const index = Math.round(span(p, 0, .5) * (FRAME_COUNT - 1));
    const place = layout();
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(place.width * ratio)) {
      canvas.width = Math.round(place.width * ratio);
      canvas.height = Math.round(place.height * ratio);
      drawn = -1;
    }
    Object.assign(canvas.style, { left: place.left + "px", top: place.top + "px", width: place.width + "px", height: place.height + "px" });
    const image = frames[index];
    if (image && image.complete && image.naturalWidth && drawn !== index) {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      drawn = index;
    }
    const scale = place.width / SOURCE.w;
    const quad = lidQuad(index).map(([x, y]) => [place.left + x * scale, place.top + y * scale]);
    screenBox.style.transform = quadMatrix(SCREEN_W, SCREEN_H, quad);
    screenBox.style.visibility = drawn === index ? "visible" : "hidden";
    type(Math.round(message.length * span(p, .5, .82)));
    const linkAmount = span(p, .8, .95);
    links.style.setProperty("--links", linkAmount);
    links.style.visibility = linkAmount > 0 ? "" : "hidden";
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(render);
  }

  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", () => { drawn = -1; schedule(); });
  reduced.addEventListener("change", schedule);
  schedule();
})();
