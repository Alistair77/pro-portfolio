// Glasses journey: the headset flies in, the camera passes through the lens into a globe of
// repository tiles (six featured projects highlighted), and each project's tile then flies out of the globe into its own box below.
const $ = selector => document.querySelector(selector);
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const phase = (value, start, end) => clamp((value - start) / (end - start));
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
const journey = $(".vr-journey");
const stage = $(".vr-stage");
const world = $(".world");
const sphere = $(".sphere");
const innerCopy = $(".inside-copy");
const visor = $(".visor");
const projectsSection = $(".projects");
const caseGrid = $(".case-grid");
const cases = [...caseGrid.querySelectorAll(".case")];
const TILE_COUNT = 80;
let drawVisor;
let lastProgress = -1;
let scheduled = false;

function scriptAsset(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function loadModel() {
  try {
    await Promise.all(["assets/vendor/vr-kit.js", "assets/labas/headset.js", "vr.js"].map(scriptAsset));
    drawVisor = await createVisor(visor, schedule);
    document.body.classList.add("model-ready");
    schedule();
  } catch {
    // The same headset is available as a prerender for devices without WebGL.
    document.body.classList.remove("model-ready");
  }
}

// Recent public repositories (pushed in 2026), shown round the globe beside the six featured projects.
const RECENT_REPOS = [
  ["template-one", "CSS"], ["comos_Alistair_portfolio", "HTML"], ["FC-India", "HTML"], ["bizaura", "TypeScript"],
  ["professional-portfolio-website", "JavaScript"], ["pylearnweb", "JavaScript"], ["zetsu-voice-agent", "Python"],
  ["openjev", "Python"], ["Jericho-Agentic-Space-Station", "HTML"], ["semantic-cache", "Python"], ["agent-evals", "Python"],
  ["pythonsphere", "JavaScript"], ["qretical-nomad-hero", "HTML"], ["Alistair", "TypeScript"], ["study_snipp", "Kotlin"],
  ["portfolio_v1", "TypeScript"], ["obisa_cv_impr", "Repo"], ["health-weight-app-compose", "Kotlin"],
];
const FEATURED_EVERY = 3;   // every third globe tile is one of the six featured projects

function makeTile(className, nameText, tagText) {
  const tile = document.createElement("span");
  tile.className = className;
  const name = document.createElement("b");
  name.textContent = nameText;
  const tags = document.createElement("i");
  tags.textContent = tagText;
  tile.append(name, tags);
  return tile;
}

// A featured project tile: name, tags and accent come from its project box.
function projectTile(index) {
  const source = cases[index];
  const tile = makeTile("slide is-featured", source.querySelector("h3").textContent, source.querySelector(".case-tags").textContent);
  tile.dataset.p = index;
  tile.style.setProperty("--accent", source.style.getPropertyValue("--accent"));
  return tile;
}

const tiles = [];
function buildGallery() {
  if (tiles.length) return;
  const fragment = document.createDocumentFragment();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < TILE_COUNT; i++) {
    const y = 1 - 2 * i / (TILE_COUNT - 1);
    const tile = i % FEATURED_EVERY === 0
      ? projectTile((i / FEATURED_EVERY) % cases.length)
      : makeTile("slide is-repo", ...RECENT_REPOS[(i - Math.ceil(i / FEATURED_EVERY)) % RECENT_REPOS.length]);
    tiles.push({ tile, latitude: Math.asin(y), longitude: i * goldenAngle });
    fragment.append(tile);
  }
  sphere.append(fragment);
}

// Globe: a centred sphere the camera dollies into, as in the original (fov 45, radius 10 units,
// camera 105.8 → 10 units away, ease-out). Tiles keep their size while the sphere spreads them apart,
// and the sphere turns slowly on its own (0.1 rad/s) while you are inside it.
const GLOBE_UNIT = 60;           // px per world unit of the original scene
const easeOutQuad = t => 1 - (1 - t) ** 2;
let spin = 0, lastGlobeTime = 0;
function drawGallery(p, width, height) {
  const now = performance.now();
  const dt = Math.min(1, (now - (lastGlobeTime || now)) / 1000);
  lastGlobeTime = now;
  const spinning = p > .4 && p < .9;
  if (spinning) spin += dt * .1;
  const focal = height / 2 / Math.tan(Math.PI / 8);
  const grown = easeOutQuad(phase(p, .4, .6));
  const dolly = easeOutQuad(phase(p, .4, .71));
  const spread = 1 + .7 * phase(p, .5, .9) ** 2;
  const distance = (105.8 - 95.8 * dolly) * GLOBE_UNIT;
  const radius = 10 * grown * spread * GLOBE_UNIT;
  world.style.perspective = focal + "px";
  sphere.style.transform = "translateZ(" + (focal - distance) + "px)";
  sphere.style.setProperty("--tile-width", 3 * grown * GLOBE_UNIT + "px");
  const turn = -Math.PI * dolly - spin;
  for (const { tile, latitude, longitude } of tiles) {
    const angle = longitude + turn;
    const ring = Math.cos(latitude) * radius;
    const x = Math.sin(angle) * ring;
    const y = -Math.sin(latitude) * radius;
    const z = Math.cos(angle) * ring;
    // Fade tiles as they reach the camera, hide those behind it.
    tile.style.opacity = phase(distance - z, .5 * GLOBE_UNIT, 3 * GLOBE_UNIT);
    // A tile's outer face points at the camera only when distance·cos(angle) > ring; otherwise
    // turn it round so its name never reads mirrored, whether the camera is inside or outside.
    const flip = distance * Math.cos(angle) > ring ? "" : " rotateY(180deg)";
    tile.style.transform = "translate3d(" + x + "px," + y + "px," + z + "px) rotateY(" + angle + "rad) rotateX(" + latitude + "rad)" + flip;
  }
  return spinning;
}

const title = $(".intro-title");
const titleWords = [...document.querySelectorAll(".intro-title b")];
const titleLines = [...document.querySelectorAll(".intro-title .line")];
const ctaButton = innerCopy.querySelector(".dual-button");
// Split the copy into words so they can fade in one after another; the sentence stays readable to screen readers.
const copyParagraph = innerCopy.querySelector("p");
copyParagraph.setAttribute("aria-label", copyParagraph.textContent);
const copyWords = copyParagraph.textContent.split(/\s+/).filter(Boolean).map(text => {
  const word = Object.assign(document.createElement("span"), { textContent: text + " " });
  word.setAttribute("aria-hidden", "true");
  return word;
});
copyParagraph.replaceChildren(...copyWords);
const easeInOut = t => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// Colour split while diving through the lens (the original's RGBShift pass): red and blue shift apart
// along a 2-radian angle, pulsing over p .25–.60 and peaking near .37. Off on touch devices, as there.
const splitFilter = document.getElementById("rgb-split");
const [redShift, blueShift] = splitFilter ? splitFilter.querySelectorAll("feOffset") : [];
function drawColourSplit(p, width, height) {
  if (!splitFilter) return;
  const e = phase(p, .25, .6);
  const amount = finePointer.matches && e > 0 && e < 1 ? .00128 + Math.sin(Math.PI * (1 - (1 - e) ** 1.7)) / 30 : 0;
  if (amount < .002) { stage.style.filter = ""; stage.style.transform = ""; return; }
  const dx = amount * Math.cos(2) * width, dy = amount * Math.sin(2) * height;
  redShift.setAttribute("dx", dx.toFixed(1)); redShift.setAttribute("dy", dy.toFixed(1));
  blueShift.setAttribute("dx", (-dx).toFixed(1)); blueShift.setAttribute("dy", (-dy).toFixed(1));
  stage.style.filter = "url(#rgb-split)";
  // Shifted channels leave a coloured fringe at the frame edge; a matching slight zoom pushes it off-screen.
  stage.style.transform = "scale(" + (1 + 2.2 * Math.max(Math.abs(dx) / width, Math.abs(dy) / height)) + ")";
}

// Timeline measured on the original, all driven by scroll progress p (0..1 through the section).
function drawJourney(p, height, width) {
  // Title: each word rises from its line mask in turn, then the lines fade out bottom-first.
  titleWords.forEach((word, index) => {
    const reveal = easeOutQuad(phase(p, .0125 * index, .0125 * index + .105));
    word.style.transform = "translateY(" + (1 - reveal) * 130 + "%) scale(" + (1.05 - .05 * reveal) + ")";
  });
  titleLines.forEach((line, index) => {
    const fromBottom = titleLines.length - 1 - index;
    line.style.opacity = 1 - easeInOut(phase(p, .17 + .015 * fromBottom, .22 + .015 * fromBottom));
  });
  title.style.transform = "translateY(" + (100 - 150 * easeOutQuad(phase(p, 0, .25))) + "px)";
  world.style.opacity = phase(p, .35, .47);
  // Shade: half by .7, full by .9; it then stays on so the globe hands over to the projects without a seam.
  $(".world-shade").style.opacity = p < .7 ? .5 * phase(p, .65, .7) : .5 + .5 * phase(p, .8, .9);
  if (p > .17 && !tiles.length) buildGallery();
  const spinning = p >= .38 && p < .99 ? drawGallery(p, width, height) : false;
  // Copy: words fade in one by one, then the button; it all leaves by .9 so the tiles can fly out.
  copyWords.forEach((word, index) => { word.style.opacity = easeOutQuad(phase(p, .63 + .005 * index, .75 + .005 * index)); });
  const copyOut = 1 - phase(p, .84, .9);
  innerCopy.style.opacity = copyOut;
  innerCopy.style.visibility = p > .62 && copyOut > .005 ? "visible" : "hidden";
  ctaButton.style.opacity = phase(p, .70, .84);
  ctaButton.style.transform = "translateY(" + (5 - 10 * phase(p, .70, .98)) + "px)";
  $(".pearl").style.transform = "scale(1.08) translate(" + (-p * 2) + "%," + (p * 3) + "%)";
  drawColourSplit(p, width, height);
  if (drawVisor) drawVisor(p);
  else {
    const poster = $(".visor-poster");
    poster.style.top = (93 - phase(p, 0, .25) * 75) + "%";
    poster.style.transform = "translateX(-50%) scale(" + (1 + phase(p, .2, .46) * 5) + ")";
    poster.style.opacity = 1 - phase(p, .38, .52);
  }
  return spinning;
}

// Landing: each project's tile leaves the globe and settles exactly on its box.
const ghostLayer = document.createElement("div");
ghostLayer.className = "ghosts";
ghostLayer.setAttribute("aria-hidden", "true");
const ghosts = cases.map((_, index) => ghostLayer.appendChild(projectTile(index)));
document.body.append(ghostLayer);
let ghostStarts = null;

function snapshotStarts() {
  const onScreen = tiles
    .map(({ tile }) => ({ tile, rect: tile.getBoundingClientRect() }))
    .filter(({ tile, rect }) => +tile.style.opacity > .5 && rect.width && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight);
  const fallback = new DOMRect(innerWidth / 2 - 48, innerHeight / 2 - 27, 96, 54);
  // The largest visible tile of each project is the one that flies to that project's box.
  return cases.map((_, index) => onScreen
    .filter(({ tile }) => +tile.dataset.p === index)
    .reduce((best, entry) => (!best || entry.rect.width > best.width ? entry.rect : best), null) || fallback);
}

function drawLanding() {
  const distance = journey.offsetHeight - stage.offsetHeight;
  const t = phase(scrollY, journey.offsetTop + distance * .9, projectsSection.offsetTop);
  if (t <= 0 || t >= 1) {
    ghostLayer.style.visibility = "hidden";
    caseGrid.style.opacity = t >= 1 ? "" : 0;
    if (t <= 0) ghostStarts = null;
    return;
  }
  if (!ghostStarts) ghostStarts = snapshotStarts();
  const eased = t * t * (3 - 2 * t);
  const mix = (a, b) => a + (b - a) * eased;
  ghostLayer.style.visibility = "visible";
  ghostLayer.style.opacity = 1 - phase(t, .9, 1);
  caseGrid.style.opacity = phase(t, .8, 1);
  ghosts.forEach((ghost, i) => {
    const from = ghostStarts[i], to = cases[i].getBoundingClientRect();
    ghost.style.transform = "translate(" + mix(from.left, to.left) + "px," + mix(from.top, to.top) + "px) scale(" + mix(from.width, to.width) / 100 + "," + mix(from.height, to.height) / 100 + ")";
    ghost.style.setProperty("--label", 1 - phase(t, .15, .45));
  });
}

// Automatic glide between the two rest points (.20 and .65), as on the original: crossing .25 going
// down cruises forward at a steady ~860px/s, crossing .60 going up cruises back at ~1150px/s, each
// easing into its stop. Wheel input the same way is absorbed; the other way, or a touch/click/key, stops it.
let automaticFrame = 0;
let previousFrameAuto = false;
let glideDirection = 0;
function cancelPassage() {
  if (!automaticFrame) return;
  cancelAnimationFrame(automaticFrame);
  automaticFrame = 0;
  glideDirection = 0;
}
function flyThrough(to) {
  const distance = journey.offsetHeight - stage.offsetHeight;
  const destination = journey.offsetTop + to * distance;
  glideDirection = Math.sign(destination - scrollY);
  // A target cruises at constant speed (0.83 px/ms forward, 1.1 back, at a 900px-tall screen) and
  // the page eases after it (lerp .1 per 60fps frame), which also gives the soft stop. Frame-rate independent.
  const speed = (glideDirection > 0 ? .83 : 1.1) * innerHeight / 900;
  let target = scrollY, current = scrollY, last = performance.now();
  function step(now) {
    const dt = Math.min(1000, now - last);
    last = now;
    target = glideDirection > 0 ? Math.min(destination, target + speed * dt) : Math.max(destination, target - speed * dt);
    current += (target - current) * (1 - Math.pow(.9, dt / 16.67));
    previousFrameAuto = true;
    scrollTo(0, current);
    automaticFrame = Math.abs(destination - current) > .5 ? requestAnimationFrame(step) : 0;
    if (!automaticFrame) glideDirection = 0;
  }
  automaticFrame = requestAnimationFrame(step);
}
for (const event of ["touchstart", "pointerdown", "keydown"]) {
  addEventListener(event, cancelPassage, { passive: true });
}
window.vrGlide = { get direction() { return glideDirection; }, cancel: cancelPassage };

function refresh() {
  scheduled = false;
  const rect = journey.getBoundingClientRect();
  const height = stage.offsetHeight;
  const p = clamp(-rect.top / Math.max(1, rect.height - height));
  let spinning = false;
  if (!motion.matches && rect.bottom > 0 && rect.top < innerHeight) {
    spinning = drawJourney(p, height, stage.clientWidth);
    const linkGlide = window.smoothScroll && window.smoothScroll.isGliding;
    // Like the original, the automatic glide is for mouse/trackpad scrolling only; touch stays manual.
    if (finePointer.matches && !automaticFrame && !previousFrameAuto && !linkGlide) {
      if (lastProgress < .25 && p >= .25 && p < .6) flyThrough(.65);
      else if (lastProgress > .6 && p <= .6 && p > .25) flyThrough(.2);
    }
  }
  if (!motion.matches) drawLanding();
  previousFrameAuto = false;
  lastProgress = p;
  if (spinning) schedule();     // the globe keeps turning while you are inside it
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(refresh);
}
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", schedule);
motion.addEventListener("change", () => location.reload());

if (!motion.matches) loadModel();
schedule();
