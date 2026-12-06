// The butterfly: a blue morpho. Iridescent blue above, bronze with eyespots
// below, painted into the wings when it is made.
//
//   fly     it flutters after the pointer in a loose orbit, bursts of beats
//           between short glides, banking into turns; its shadow falls on
//           the page further off the higher it flies.
//   land    when the pointer rests it comes down on whatever is under it,
//           folds its wings up, then basks: opening and closing them slowly,
//           uncurling its proboscis to sip now and then.
//   startle move close or fast and it lifts off in a flurry.
//   poke    perched, it bursts up in a flurry; in the air it does a barrel
//           roll. Either way it sheds a glitter of blue scales.
//   carry   hold it and it beats its wings hard to get away, and flies off
//           the moment you let go.
//   sleep   after a long rest the wings stay shut and the antennae droop.
//   flower  now and then a pink cosmos opens on the page. Rest the pointer, or
//           point at the flower, and it flies over and drinks with its wings
//           shut; set it down on the flower and it drinks from your hand.
import { THREE, TAU, clamp, damp, angDiff, smooth, lerp, mulberry, Loft, blobGeometry, skinMaterial, disposeTree } from "./engine.js"

const SLEEP_AFTER = 12
// wing outlines in wing space: x along the body (forward +), y out along the span
// margin: [from, to, width] runs of the outline painted black on the upper side
const FORE = { x0: -0.17, x1: 0.2, y0: 0, y1: 0.5, margin: [[0, 3, 20], [3, 8, 84]], path: [[0.055, 0], [0.11, 0.12], [0.16, 0.3], [0.17, 0.44], [0.14, 0.485], [0.07, 0.47], [-0.04, 0.43], [-0.12, 0.36], [-0.15, 0.3], [-0.09, 0.14], [-0.05, 0.03]] }
const HIND = { x0: -0.32, x1: 0.06, y0: 0, y1: 0.4, margin: [[2, 7, 56], [7, 8, 24]], path: [[0.035, 0], [0.04, 0.12], [0.01, 0.28], [-0.06, 0.36], [-0.15, 0.37], [-0.24, 0.32], [-0.29, 0.22], [-0.27, 0.12], [-0.17, 0.04], [-0.06, 0.0]] }

function paintWing(W, under, hind) {
  const N = 512, c = document.createElement("canvas")
  c.width = c.height = N
  const d = c.getContext("2d")
  const px = (x, y) => [((y - W.y0) / (W.y1 - W.y0)) * N, ((W.x1 - x) / (W.x1 - W.x0)) * N]
  const P = W.path.map(([x, y]) => px(x, y))
  // the outline through midpoints, the path points as controls; a run of it for the margins
  const curve = (i0, i1) => {
    d.moveTo(P[i0][0], P[i0][1])
    for (let i = i0 + 1; i <= i1; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i]
      d.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2)
    }
    d.lineTo(P[i1][0], P[i1][1])
  }
  const outline = () => { d.beginPath(); curve(0, P.length - 1); d.closePath() }
  const [rx, ry] = px(hind ? -0.02 : 0.0, 0)
  outline()
  d.save()
  d.clip()
  if (!under) {
    // structural blue: deep at the root, electric in the middle, violet toward the margin
    const g = d.createRadialGradient(rx, ry, 0, rx, ry, N * 0.95)
    g.addColorStop(0, "#0e1f6e")
    g.addColorStop(0.18, "#1f47d8")
    g.addColorStop(0.5, "#3b8dff")
    g.addColorStop(0.78, "#2f5ff0")
    g.addColorStop(1, "#3a2fb8")
    d.fillStyle = g
    d.fillRect(0, 0, N, N)
    // black margins along the outer edges, wide at the apex
    d.lineJoin = d.lineCap = "round"
    d.strokeStyle = "#05060f"
    for (const [i0, i1, w] of W.margin) { d.beginPath(); curve(i0, i1); d.lineWidth = w; d.stroke() }
    if (!hind) {
      const [ax, ay] = px(0.16, 0.42)
      const gg = d.createRadialGradient(ax, ay, 0, ax, ay, N * 0.32)
      gg.addColorStop(0, "rgba(7,8,26,0.95)")
      gg.addColorStop(1, "rgba(7,8,26,0)")
      d.fillStyle = gg
      d.fillRect(0, 0, N, N)
    }
    // a row of white spots in the dark margin
    d.fillStyle = "rgba(240,244,255,0.92)"
    const spots = hind ? [[-0.07, 0.33], [-0.15, 0.335], [-0.22, 0.29], [-0.255, 0.21]] : [[0.13, 0.435], [0.085, 0.45], [0.02, 0.43], [-0.05, 0.395]]
    spots.forEach(([x, y], i) => { const [sx, sy] = px(x, y); d.beginPath(); d.arc(sx, sy, hind ? 5 : 8 - i, 0, TAU); d.fill() })
  } else {
    // bronze underside with pale zigzags and eyespots
    const g = d.createLinearGradient(rx, ry, N, N * 0.3)
    g.addColorStop(0, "#3b2614")
    g.addColorStop(0.45, "#7a5531")
    g.addColorStop(1, "#a7804f")
    d.fillStyle = g
    d.fillRect(0, 0, N, N)
    d.strokeStyle = "rgba(232,206,160,0.55)"
    d.lineWidth = 4
    for (const off of [0.32, 0.55, 0.8]) {
      d.beginPath()
      for (let k = 0; k <= 12; k++) {
        const [sx, sy] = px(lerp(W.x1, W.x0, k / 12), W.y1 * off + (k % 2 ? 0.02 : -0.02))
        k ? d.lineTo(sx, sy) : d.moveTo(sx, sy)
      }
      d.stroke()
    }
    const eyes = hind ? [[-0.12, 0.25, 44], [-0.22, 0.19, 34]] : [[0.02, 0.33, 40]]
    for (const [x, y, r] of eyes) {
      const [sx, sy] = px(x, y)
      for (const [rr, col] of [[1, "#e8b13a"], [0.78, "#2a160a"], [0.5, "#0b0604"], [0.16, "#f2ead8"]]) {
        const o = rr < 0.2 ? r * 0.15 : 0
        d.fillStyle = col
        d.beginPath()
        d.arc(sx - o, sy - o, r * rr, 0, TAU)
        d.fill()
      }
    }
  }
  // veins
  d.strokeStyle = under ? "rgba(30,18,8,0.45)" : "rgba(5,8,30,0.4)"
  d.lineWidth = 2.2
  const tips = hind ? [[0.0, 0.3], [-0.07, 0.36], [-0.15, 0.37], [-0.23, 0.31], [-0.28, 0.2]] : [[0.16, 0.36], [0.15, 0.47], [0.09, 0.47], [0.0, 0.45], [-0.08, 0.4], [-0.13, 0.33]]
  for (const [x, y] of tips) {
    const [sx, sy] = px(x, y), [mx, my] = px(lerp(hind ? -0.02 : 0, x, 0.5) + 0.02, y * 0.45)
    d.beginPath(); d.moveTo(rx, ry); d.quadraticCurveTo(mx, my, sx, sy); d.stroke()
  }
  // a dusting of scales
  const img = d.getImageData(0, 0, N, N), a = img.data
  const rand = mulberry(under ? 7 : 3)
  for (let i = 0; i < a.length; i += 4) { const n = (rand() - 0.5) * 18; a[i] += n; a[i + 1] += n; a[i + 2] += n }
  d.putImageData(img, 0, 0)
  d.restore()
  // the outline alone sets the alpha (outside the wing stays clear)
  d.globalCompositeOperation = "destination-in"
  outline()
  d.fillStyle = "#000"
  d.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function wingGeometry(W) {
  const g = new THREE.PlaneGeometry(W.y1 - W.y0, W.x1 - W.x0, 14, 18)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    // plane x -> span (wing y), plane y -> along the body (wing x)
    const y = p.getX(i) + (W.y1 + W.y0) / 2, x = p.getY(i) + (W.x1 + W.x0) / 2
    p.setXYZ(i, x, y, 0)
    uv.setXY(i, (y - W.y0) / (W.y1 - W.y0), (x - W.x0) / (W.x1 - W.x0))
  }
  // swapping the axes mirrored the plane: flip the winding so the top faces +z again
  const idx = g.index.array
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t }
  g.computeVertexNormals()
  g.userData.base = Float32Array.from(p.array)
  return g
}

// ---------------------------------------------------------------------------
// The flower: a pink cosmos that opens on the page now and then for the
// butterfly to drink from. Eight cupped, ridged petals with toothed ends round
// a disc of florets on a sunflower spiral, over sprays of feathery leaves;
// lit like the pets, under the butterfly.
// ---------------------------------------------------------------------------
const PETALS = 8
const FR = 0.235, P0 = 0.03, PL = FR - P0 // the flower's radius open, where the petals start, their length (units of S)
const DISC = 0.052, DZ = 0.03, DH = 0.018 // the disc: radius, height of its rim, and of its dome above that

const FLOWER_GLSL = /* glsl */ `
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  if (pat.z < 0.5) {
    // a petal: u from the base to the teeth, v across (-1..1)
    float u = pat.x, v = pat.y;
    vec3 c = mix(uDeep, uPink, smoothstep(0.03, 0.3, u));
    c = mix(c, uPale, smoothstep(0.45, 1.05, u) * 0.5);
    // veins fanning out to the teeth, each in a shallow groove, finer ones between
    float vein = 1.0 - smoothstep(0.0, 0.2, abs(fract(v * 5.5 + 0.5) - 0.5));
    float fine = 1.0 - smoothstep(0.05, 0.42, abs(fract(v * 11.0) - 0.5));
    vein *= smoothstep(0.03, 0.25, u); fine *= smoothstep(0.12, 0.5, u);
    // fade them out where they crowd closer than a pixel or two (toward the base), or they shimmer
    vein *= 1.0 - smoothstep(0.2, 0.45, fwidth(v * 5.5)); fine *= 1.0 - smoothstep(0.2, 0.45, fwidth(v * 11.0));
    c *= 1.0 - 0.14 * vein - 0.05 * fine;
    c *= 0.93 + 0.14 * vnoise(vec2(u * 8.0, v * 3.0 + 7.0));
    col = c;
    glow = uPink * 0.07 * smoothstep(0.15, 1.0, u); // light coming through the thin petal
    bump = -vein * 0.4 - fine * 0.06;
    rough = 0.5;
    return;
  }
  if (pat.z < 1.5) {
    // the disc: florets on a sunflower spiral; buds in the middle, open gold stars with pollen round the rim
    vec2 q = pat.xy;
    float rr = length(q), n0 = floor(rr * rr * 260.0), best = 9.0, bn = 0.0;
    vec2 bc = vec2(0.0);
    for (int j = -26; j <= 26; j++) {
      float n = n0 + float(j);
      if (n < 0.0 || n > 259.0) continue;
      float a = n * 2.39996, r = sqrt((n + 0.5) / 260.0);
      vec2 cc = r * vec2(cos(a), sin(a));
      float d = length(q - cc);
      if (d < best) { best = d; bn = n; bc = cc; }
    }
    float t = best / 0.062, ro = sqrt(bn / 260.0);
    float open = smoothstep(0.6, 0.78, ro);
    float dome = 1.0 - smoothstep(0.0, 1.0, t);
    vec3 bud = mix(uBudIn, uBudOut, smoothstep(0.1, 0.65, ro)) * (0.55 + 0.45 * dome);
    float ang = atan(q.y - bc.y, q.x - bc.x);
    float star = 1.0 - smoothstep(0.62, 0.8, t / (0.78 + 0.22 * cos(5.0 * ang + bn)));
    vec3 o = mix(uGold * 0.45, uGold, star);
    o = mix(o, uAnther, 1.0 - smoothstep(0.2, 0.34, t)); // the dark tube of anthers
    o += uGold * 0.5 * step(0.82, h21(floor(q * 140.0))) * (1.0 - smoothstep(0.25, 0.55, t)); // pollen on it
    vec3 c = mix(bud, o, open);
    c *= 1.0 - 0.5 * smoothstep(0.82, 1.05, t); // the gaps between florets
    c *= 1.0 - 0.3 * smoothstep(0.86, 1.0, rr); // shade under the rim
    col = c;
    bump = dome * 0.8 + star * open * 0.3;
    rough = 0.6;
    return;
  }
  // a leaf: a feathery spray, darker at the base, each thread rounded with a paler middle
  float a = 1.0 - abs(pat.y);
  vec3 c = mix(uLeafDeep, uLeaf, smoothstep(0.0, 0.9, pat.x));
  c *= 0.8 + 0.3 * a;
  col = c;
  bump = a * 0.4;
  rough = 0.5;
}
`

// a petal, its base at the origin, pointing along +x: narrow at the base, broad and toothed at the end,
// cupped across, arched along, ridged with its veins
function petalGeometry() {
  const NU = 18, NV = 18, pos = [], pat = [], idx = []
  const hw = (u) => 0.014 + 0.066 * (1 - Math.pow(1 - Math.min(1, u / 0.9), 1.8))
  for (let i = 0; i <= NU; i++)
    for (let j = 0; j <= NV; j++) {
      const v = (j / NV) * 2 - 1
      const u = (i / NU) * (0.97 + 0.03 * Math.cos(v * Math.PI * 3)) // three shallow teeth at the end
      const w = hw(u)
      const z = 0.014 * Math.sin(Math.PI * u * 0.9) * smooth(0, 0.25, u) // arched along
        + 0.2 * w * v * v // cupped across
        + 0.0012 * Math.cos(v * Math.PI * 4.5) * smooth(0.1, 0.5, u) // ridged
        - 0.008 * smooth(0.75, 1, u) // the end curls down
      pos.push(u * PL, v * w, z)
      pat.push(u, v, 0, 0)
    }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j, b = a + NV + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  return ribbonsDone(pos, pat, idx)
}

// a feathery cosmos leaf along +x: a midrib with pairs of thread-thin leaflets, all ribbons facing up
function leafGeometry() {
  const pos = [], pat = [], idx = []
  const ribbon = (pts, w0, w1, rib) => {
    const base = pos.length / 3
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], q = pts[Math.min(pts.length - 1, k + 1)], o = pts[Math.max(0, k - 1)]
      let tx = q[0] - o[0], ty = q[1] - o[1]
      const tl = Math.hypot(tx, ty) || 1
      tx /= tl; ty /= tl
      const s = k / (pts.length - 1), w = lerp(w0, w1, s)
      pos.push(p[0] - ty * w, p[1] + tx * w, p[2], p[0] + ty * w, p[1] - tx * w, p[2])
      pat.push(s, -1, 2, rib, s, 1, 2, rib)
      if (k) idx.push(base + (k - 1) * 2, base + k * 2, base + (k - 1) * 2 + 1, base + k * 2, base + k * 2 + 1, base + (k - 1) * 2 + 1)
    }
  }
  const L = 0.3, at = (s) => [0.02 + s * L, 0.018 * Math.sin(Math.PI * s), 0.004 + 0.01 * Math.sin(Math.PI * s * 0.8)]
  ribbon(Array.from({ length: 12 }, (_, k) => at(k / 11)), 0.0035, 0.001, 1)
  for (let k = 0; k < 10; k++) {
    const s = 0.12 + k * 0.088, c = at(s), len = 0.022 + 0.07 * (1 - s) * (1 - s * 0.3)
    for (const side of [1, -1]) {
      const a0 = side * (0.95 - 0.45 * s), pts = []
      for (let q = 0; q <= 5; q++) {
        const t = q / 5, a = a0 * (1 - 0.35 * t) // each thread curves toward the tip
        const x = c[0] + Math.cos(a) * len * t, y = c[1] + Math.sin(a) * len * t
        pts.push([x, y, c[2] + 0.004 * Math.sin(Math.PI * t) - 0.003 * t])
      }
      ribbon(pts, 0.0028, 0.0008, 0)
    }
  }
  return ribbonsDone(pos, pat, idx)
}

function ribbonsDone(pos, pat, idx) {
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("pat", new THREE.Float32BufferAttribute(pat, 4))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function createFlower(stage, rand) {
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace)
  const U = {
    uDeep: { value: srgb(0.6, 0.04, 0.28) }, uPink: { value: srgb(0.9, 0.29, 0.56) }, uPale: { value: srgb(0.98, 0.6, 0.79) },
    uBudIn: { value: srgb(0.56, 0.58, 0.1) }, uBudOut: { value: srgb(0.93, 0.55, 0.07) }, uGold: { value: srgb(1, 0.8, 0.14) }, uAnther: { value: srgb(0.33, 0.16, 0.03) },
    uLeaf: { value: srgb(0.38, 0.64, 0.27) }, uLeafDeep: { value: srgb(0.12, 0.3, 0.1) },
  }
  const mat = skinMaterial({ uniforms: U, glsl: FLOWER_GLSL, bump: 0.6, physical: { roughness: 0.5, sheen: 0.35, sheenRoughness: 0.45, sheenColor: srgb(1, 0.78, 0.9), side: THREE.DoubleSide } })
  const group = new THREE.Group()
  group.visible = false
  group.userData.noHit = true // scenery: the engine never moves it with the butterfly
  stage.scene.add(group)
  const part = (geo, parent) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.userData.noHit = true; parent.add(m); return m }
  const leafGeo = leafGeometry(), petalGeo = petalGeometry()
  const leafMeshes = [0, 1, 2].map(() => part(leafGeo, group))
  const petalMeshes = Array.from({ length: PETALS }, () => { const pivot = new THREE.Group(); group.add(pivot); return { pivot, m: part(petalGeo, pivot) } })
  const disc = part(blobGeometry(56, 28, (x, y, z, out) => {
    const a = x, b = -z, c = y
    out.p[0] = a * DISC; out.p[1] = b * DISC; out.p[2] = DZ + (c >= 0 ? Math.pow(c, 0.6) * DH : c * 0.012)
    out.pat[0] = a; out.pat[1] = b; out.pat[2] = 1; out.pat[3] = c
  }), group)

  const fl = { on: false, state: "off", x: 0, y: 0, t: 0, open: 0, fade: 1, nectar: 1, life: 0, next: 6 + rand() * 6, wanted: 0, bob: 0, rot: 0, seed: 0, scale: 0, petals: [], leaves: [] }
  // open, and not yet drunk dry: worth a visit
  fl.ready = () => fl.on && fl.state !== "close" && fl.open > 0.5 && fl.nectar > 0
  // how high the flower stands at a point on the page (px): the disc, the petals round it, nothing past them
  fl.heightAt = (x, y) => {
    if (!fl.on || fl.scale <= 0) return 0
    const r = Math.hypot(x - fl.x, y - fl.y) / fl.scale
    if (r < DISC) return (DZ + DH * Math.pow(Math.max(0, 1 - (r / DISC) ** 2), 0.3)) * fl.scale
    const u = (r - P0) / PL
    if (u > 1) return 0
    const o = smooth(0, 1, fl.open)
    return (0.01 + Math.sin(lerp(1.45, 0.08, o)) * u * PL + 0.014 * Math.sin(Math.PI * u * 0.9) + 0.006) * fl.scale
  }
  fl.update = (dt, hx, hy, allowed) => {
    const S = stage.S, p = stage.ptr
    if (!fl.on) {
      fl.next -= dt
      if (fl.next > 0 || !allowed) return
      // it comes up somewhere near the butterfly, well inside the page
      const a = rand() * TAU, r = S * (0.9 + rand() * 0.8)
      Object.assign(fl, {
        on: true, state: "bloom", t: 0, open: 0, fade: 1, nectar: 1, life: 30 + rand() * 12, wanted: 0, bob: 0, rot: rand() * TAU, seed: rand() * 100,
        x: clamp(hx + Math.cos(a) * r, S * 0.45, stage.W - S * 0.45), y: clamp(hy + Math.sin(a) * r, S * 0.55, stage.H - S * 0.45),
        petals: Array.from({ length: PETALS }, (_, i) => [(i / PETALS) * TAU + (rand() - 0.5) * 0.14, 0.92 + rand() * 0.12, (rand() - 0.5) * 0.12]),
        leaves: [0, 1, 2].map((i) => [((i + rand() * 0.6) / 3) * TAU, 0.85 + rand() * 0.3]),
      })
      const c = stage.clear(fl.x, fl.y, S * 0.12) // never on the pet picker, butterfly and all
      fl.x = c.x
      fl.y = c.y
    }
    fl.t += dt
    fl.bob *= Math.exp(-dt * 2.5)
    if (fl.state === "bloom" && (fl.open = Math.min(1, fl.open + dt / 1.8)) >= 1) fl.state = "open"
    if (fl.nectar <= 0) fl.life = Math.min(fl.life, fl.t + 1.5) // drunk dry: it closes soon after
    if (fl.state !== "close" && fl.t > fl.life) fl.state = "close"
    if (fl.state === "close") {
      fl.open = Math.max(0, fl.open - dt / 1.6)
      fl.fade = smooth(0, 0.6, fl.open)
      if (fl.open <= 0) { fl.on = false; fl.state = "off"; fl.next = 12 + rand() * 10 }
    }
    // pointed at, it calls the butterfly over, like a fly you point at
    const pd = p.has && !p.tour ? Math.hypot(p.x - fl.x, p.y - fl.y) : 1e9
    fl.wanted = pd < S * 0.22 && !stage.grab.on && fl.state !== "close" ? 2.5 : Math.max(0, fl.wanted - dt)
  }
  fl.draw = (time) => {
    group.visible = fl.on
    if (!fl.on) { fl.scale = 0; return }
    const S = stage.S, o = smooth(0, 1, fl.open)
    const dip = 1 - 0.05 * fl.bob * Math.sin(fl.t * 16) // it bobs when the butterfly lands
    fl.scale = S * lerp(0.45, 1, fl.fade) * dip
    group.position.set(fl.x, -fl.y, 0)
    group.rotation.z = -(fl.rot + Math.sin(time * 0.8 + fl.seed) * 0.03)
    group.scale.setScalar(fl.scale)
    // a bud that unfurls: the petals stand up round the disc, twisted shut, then lean out flat
    petalMeshes.forEach(({ pivot, m }, i) => {
      const [a, k, tw] = fl.petals[i], up = lerp(1.45, 0.08, o) + (i % 2) * 0.045 + Math.sin(time * 1.9 + i * 1.3) * 0.012 * (1 + 4 * fl.bob)
      pivot.rotation.z = -a
      m.position.set(P0, 0, 0.012 + (i % 2) * 0.002)
      m.rotation.set(tw + (1 - o) * 0.3, -up, 0)
      m.scale.set(k * lerp(0.6, 1, o), lerp(0.55, 1, o), 1)
    })
    disc.scale.setScalar(lerp(0.55, 1, smooth(0.2, 1, o)))
    leafMeshes.forEach((m, i) => {
      const [a, k] = fl.leaves[i]
      m.rotation.z = -a
      m.scale.setScalar(k * lerp(0.4, 1, o))
    })
    // a soft shadow on the page: the petals stand a little off it
    const ctx = stage.fxB, R = FR * fl.scale * lerp(0.4, 1, o)
    const sx = fl.x + S * 0.014, sy = fl.y + S * 0.02, g = ctx.createRadialGradient(sx, sy, R * 0.25, sx, sy, R * 1.15)
    g.addColorStop(0, `rgba(0,0,0,${0.3 * fl.fade})`)
    g.addColorStop(1, "rgba(0,0,0,0)")
    ctx.fillStyle = g
    ctx.fillRect(sx - R * 1.2, sy - R * 1.2, R * 2.4, R * 2.4)
    stage.dirtyB = true
  }
  fl.box = (out) => {
    const r = (FR + 0.1) * fl.scale
    out.x0 = Math.min(out.x0, fl.x - r); out.x1 = Math.max(out.x1, fl.x + r)
    out.y0 = Math.min(out.y0, fl.y - r); out.y1 = Math.max(out.y1, fl.y + r)
    return out
  }
  fl.dispose = () => disposeTree(group)
  return fl
}

export default function butterfly(stage, at) {
  const rand = mulberry(0xb077)
  const reduced = stage.reduced
  const root = new THREE.Group()
  stage.scene.add(root)
  const body = new THREE.Group()
  body.rotation.order = "ZYX"
  root.add(body)
  const rig = new THREE.Group()
  body.add(rig)

  // ---------------- wings ----------------
  const tex = { fore: paintWing(FORE, false, false), foreU: paintWing(FORE, true, false), hind: paintWing(HIND, false, true), hindU: paintWing(HIND, true, true) }
  const wingMat = (top, bottom) => {
    const m = new THREE.MeshPhysicalMaterial({
      map: top, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.48, metalness: 0,
      sheen: 1, sheenColor: new THREE.Color(0.25, 0.55, 1.0), sheenRoughness: 0.3, iridescence: 0.5, iridescenceIOR: 1.4,
    })
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uUnder = { value: bottom }
      sh.fragmentShader = "uniform sampler2D uUnder;\n" + sh.fragmentShader.replace(
        "#include <map_fragment>",
        `vec4 wingTexel = gl_FrontFacing ? texture2D( map, vMapUv ) : texture2D( uUnder, vMapUv );
        diffuseColor *= wingTexel;
        // only the blue scales shine: black margins and the bronze underside stay matte
        float wingSheen = gl_FrontFacing ? smoothstep(0.12, 0.4, wingTexel.b - max(wingTexel.r, wingTexel.g)) : 0.0;
        totalEmissiveRadiance += wingTexel.rgb * wingSheen * 0.3;`,
      ).replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.78, 0.36, wingSheen);",
      ).replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        #ifdef USE_SHEEN
        material.sheenColor *= wingSheen;
        #endif
        #ifdef USE_IRIDESCENCE
        material.iridescence *= wingSheen;
        #endif`,
      )
    }
    return m
  }
  const depthMat = (top) => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: top, alphaTest: 0.5, side: THREE.DoubleSide })
  const foreGeo = wingGeometry(FORE), hindGeo = wingGeometry(HIND)
  const foreMat = wingMat(tex.fore, tex.foreU), hindMat = wingMat(tex.hind, tex.hindU)
  const wings = []
  for (const side of [1, -1])
    for (const hind of [false, true]) {
      const hinge = new THREE.Group()
      hinge.position.set(hind ? 0.0 : 0.035, side * 0.012, hind ? 0.006 : 0.012)
      const src = hind ? hindGeo : foreGeo
      const geo = src.clone()
      geo.userData.base = src.userData.base
      const m = new THREE.Mesh(geo, hind ? hindMat : foreMat)
      m.customDepthMaterial = depthMat(hind ? tex.hind : tex.fore)
      m.castShadow = true
      m.scale.y = side
      hinge.add(m)
      rig.add(hinge)
      wings.push({ side, hind, hinge, mesh: m })
    }

  // ---------------- body ----------------
  const fur = skinMaterial({
    uniforms: {}, bump: 0.6, physical: { roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color(0.16, 0.17, 0.22), sheenRoughness: 0.6 },
    glsl: /* glsl */ `
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  float f = fbm(vec2(pat.x * 40.0, pat.y * 6.0));
  col = mix(vec3(0.025, 0.02, 0.018), vec3(0.1, 0.072, 0.05), f);
  if (pat.z < 0.5) col *= 0.75 + 0.25 * smoothstep(0.3, 0.6, fract(pat.x * 7.0)); // abdomen rings
  bump = f;
  rough = 0.85;
}`,
  })
  const thorax = new THREE.Mesh(blobGeometry(24, 16, (x, y, z, out) => {
    out.p[0] = x * 0.05 + 0.02; out.p[1] = y * 0.028; out.p[2] = z * 0.03
    out.pat[0] = x; out.pat[1] = Math.atan2(y, z); out.pat[2] = 1; out.pat[3] = 0
  }), fur)
  const headM = new THREE.Mesh(blobGeometry(18, 12, (x, y, z, out) => {
    out.p[0] = x * 0.02 + 0.078; out.p[1] = y * 0.024; out.p[2] = z * 0.022 + 0.004
    out.pat[0] = x; out.pat[1] = Math.atan2(y, z); out.pat[2] = 1; out.pat[3] = 0
  }), fur)
  const eyeGeo = new THREE.SphereGeometry(0.016, 14, 10)
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0a10, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 })
  for (const side of [1, -1]) { const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(0.086, side * 0.018, 0.009); rig.add(e) }
  thorax.castShadow = headM.castShadow = true
  rig.add(thorax, headM)
  const abdomen = new Loft(10, 12, { material: fur, region: 0 })
  rig.add(abdomen.mesh)
  const antennae = [1, -1].map(() => { const l = new Loft(10, 6, { material: fur, region: 1 }); rig.add(l.mesh); return l })
  const proboscis = new Loft(16, 5, { material: fur, region: 1 })
  rig.add(proboscis.mesh)
  const legs = Array.from({ length: 6 }, () => { const l = new Loft(4, 5, { material: fur, region: 1 }); rig.add(l.mesh); return l })

  // ---------------- state ----------------
  const S0 = stage.S
  const sp = {
    x: -S0, y: stage.H * 0.3, z: S0 * 0.7, vx: 0, vy: 0, vz: 0, th: 0, roll: 0,
    mode: reduced ? "perch" : "fly", t: 0, beat: 0, glide: 0, flapsLeft: 6, orbit: rand() * TAU,
    perchT: 0, landX: 0, landY: 0, open: 0, openTo: 0, openT: 0, lean: rand() < 0.5 ? 1 : -1, sip: 0, sipT: 0, sleep: 0, ix: 0, iy: 0, wander: rand() * 100, flap: 0, startle: 0,
    held: null, spin: 0, toFlower: false, feeding: false, sipTo: 0, probe: 0, away: 0, floor: 0,
  }
  if (reduced) { sp.x = stage.W - S0 * 0.8; sp.y = stage.H - S0 * 0.6; sp.z = 0; sp.th = -2.3 }
  // out of a transform: perched where the last pet was, minding the pointer from where it is now
  if (at) { sp.x = at.x; sp.y = at.y; sp.z = 0; sp.th = at.th; sp.mode = "perch"; sp.ix = stage.ptr.x; sp.iy = stage.ptr.y }
  const flower = createFlower(stage, rand)
  const isFlying = () => (sp.mode === "fly" || sp.mode === "land" || sp.mode === "held") && !sp.feeding
  // a drink: the flower empties slowly, and stays open while it is being drunk from
  const drink = (dt) => { flower.nectar -= dt / 7; flower.life = Math.max(flower.life, flower.t + 1.2) }

  const v3 = new THREE.Vector3()
  const page = { x: 0, y: 0 }

  // glitter: loose scales that catch the light and drift down
  const glints = []
  function shed(n) {
    const S = stage.S
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU, v = S * (0.15 + rand() * 0.6)
      glints.push({ x: sp.x + Math.cos(a) * S * 0.08, y: sp.y + Math.sin(a) * S * 0.08, vx: Math.cos(a) * v, vy: Math.sin(a) * v - S * 0.15, life: 0, max: 0.8 + rand() * 0.8, r: 0.8 + rand() * 2, k: rand() })
    }
  }
  function drawGlints(dt) {
    if (!glints.length) return
    const ctx = stage.fxA, S = stage.S
    ctx.save()
    ctx.globalCompositeOperation = "lighter"
    for (let i = glints.length - 1; i >= 0; i--) {
      const g = glints[i]
      g.life += dt
      if (g.life > g.max) { glints.splice(i, 1); continue }
      g.vx -= g.vx * damp(2.4, dt)
      g.vy += (S * 0.3 - g.vy) * damp(2.4, dt)
      g.x += g.vx * dt; g.y += g.vy * dt
      ctx.globalAlpha = (1 - g.life / g.max) * (0.55 + 0.45 * Math.sin(g.life * 26 + g.k * 9))
      ctx.fillStyle = g.k < 0.7 ? "#6fa8ff" : "#eaf3ff"
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, TAU); ctx.fill()
    }
    ctx.restore()
    stage.dirtyA = true
  }

  function think(dt) {
    const S = stage.S, p = stage.ptr
    sp.t += dt
    const moved = p.has && stage.time - p.lastMove < 0.25
    const still = stage.time - p.lastMove
    sp.startle = Math.max(0, sp.startle - dt)
    sp.spin = Math.max(0, sp.spin - dt / 0.7)
    sp.feeding = false
    sp.away = Math.max(0, sp.away - dt)

    if (sp.held) {
      const h = sp.held, k = damp(12, dt)
      sp.x += (stage.grab.x + h.ox - sp.x) * k
      sp.y += (stage.grab.y + h.oy - sp.y) * k
      // held over the flower it settles and drinks; anywhere else it beats hard against your fingers
      sp.feeding = flower.ready() && Math.hypot(flower.x - sp.x, flower.y - sp.y) < S * 0.35
      sp.floor = sp.feeding ? flower.heightAt(sp.x, sp.y) + S * 0.012 : 0
      sp.vz += (((sp.feeding ? sp.floor : S * 0.3) - sp.z) * 3.2 - sp.vz) * damp(4, dt)
      sp.z += sp.vz * dt
      if (sp.feeding) {
        sp.th += clamp(angDiff(sp.th, Math.atan2(flower.y - sp.y, flower.x - sp.x)), -3 * dt, 3 * dt)
        drink(dt)
      } else {
        sp.startle = 0.3; sp.glide = 0
        sp.roll += (Math.sin(sp.t * 7) * 0.25 - sp.roll) * damp(4, dt)
        if (rand() < dt * 6) shed(1)
      }
    } else if (sp.mode === "perch" || sp.mode === "sleep" || sp.mode === "sip") {
      sp.perchT += dt
      const near = p.has ? Math.hypot(p.x - sp.x, p.y - sp.y) : 1e9
      // drinking, it only minds a fast pass close by
      const disturbed = !reduced && moved && (sp.mode === "sip" ? near < S * 0.45 && p.speed > 500 : Math.hypot(p.x - sp.ix, p.y - sp.iy) > S * 0.35 || (near < S * 0.5 && p.speed > 150))
      if (sp.mode === "sip") drink(dt)
      sp.floor = sp.mode === "sip" ? flower.heightAt(sp.x, sp.y) + S * 0.01 : 0
      if (disturbed && sp.perchT > 0.6) {
        sp.mode = "fly"; sp.flapsLeft = 10; sp.glide = 0; sp.vz = S * 1.6; sp.startle = 0.8
      } else if (sp.mode === "sip" && !flower.ready()) {
        sp.mode = "fly"; sp.flapsLeft = 8; sp.glide = 0; sp.vz = S * 1.1; sp.away = 3 // drunk dry: off for a while, unhurried
      } else if (sp.mode === "perch" && flower.ready() && (flower.wanted > 0 || sp.perchT > 5)) {
        sp.mode = "land"; sp.toFlower = true; sp.flapsLeft = 8; sp.glide = 0; sp.vz = S * 1.1 // a flower is out: over to it
      } else if (!reduced && sp.mode === "perch" && sp.perchT > SLEEP_AFTER) sp.mode = "sleep"
      sp.vx = sp.vy = 0
      sp.z += (sp.floor - sp.z) * damp(10, dt)
    } else {
      // where to go: around the pointer, or down onto it when it rests
      let gx = p.has ? p.x : stage.W * 0.5, gy = p.has ? p.y : stage.H * 0.4
      if (sp.mode !== "land" && !reduced && sp.t > 2.5 && sp.startle <= 0 && sp.away <= 0) {
        // to a flower when you point at it or rest; with none out, down by the resting pointer
        if (flower.ready() && (flower.wanted > 0 || (still > 1.2 && !p.tour))) { sp.mode = "land"; sp.toFlower = true }
        else if (p.has && (still > 1.2 || p.tour)) { // on a tour, straight down onto the spot (but never onto the pet picker)
          const c = stage.clear(p.x, p.y)
          sp.mode = "land"; sp.toFlower = false; sp.landX = c.x; sp.landY = c.y
        }
      }
      if (sp.mode === "land") {
        if (sp.toFlower) {
          if (!flower.ready()) sp.mode = "fly"
          // the head over the middle of the flower, where the nectar is
          sp.landX = flower.x - Math.cos(sp.th) * S * 0.14; sp.landY = flower.y - Math.sin(sp.th) * S * 0.14
        } else if (moved && Math.hypot(p.x - sp.landX, p.y - sp.landY) > S * 0.3) sp.mode = "fly"
        gx = sp.landX; gy = sp.landY
      } else {
        sp.orbit += dt * (0.9 + 0.4 * Math.sin(sp.t * 0.31))
        const r = S * (0.55 + 0.25 * Math.sin(sp.t * 0.53))
        gx += Math.cos(sp.orbit) * r; gy += Math.sin(sp.orbit) * r * 0.7
      }
      const n = sp.wander + sp.t, k = sp.mode === "land" ? 0.15 : 1
      const go = stage.clear(gx + (Math.sin(n * 1.7) + Math.sin(n * 2.9)) * S * 0.35 * k, gy + (Math.cos(n * 1.3) + Math.sin(n * 3.3)) * S * 0.3 * k) // never over the pet picker
      const dx = go.x - sp.x
      const dy = go.y - sp.y
      const dist = Math.hypot(dx, dy) || 1
      const want = Math.min(S * (sp.mode === "land" ? 1.1 : 2.3), dist * 2.2)
      sp.vx += ((dx / dist) * want - sp.vx) * damp(2.2, dt)
      sp.vy += ((dy / dist) * want - sp.vy) * damp(2.2, dt)
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt
      // height: cruise, sink toward a landing
      const landD = Math.hypot(sp.landX - sp.x, sp.landY - sp.y)
      sp.floor = sp.mode === "land" && sp.toFlower ? flower.heightAt(sp.landX, sp.landY) + S * 0.01 : 0
      const zTo = sp.mode === "land" ? sp.floor + smooth(0, S * 0.6, landD) * S * 0.5 : S * (0.62 + 0.15 * Math.sin(sp.t * 0.7))
      sp.vz += ((zTo - sp.z) * 3.2 - sp.vz) * damp(3, dt)
      sp.z += sp.vz * dt
      if (sp.mode === "land" && landD < S * 0.08 && sp.z < sp.floor + S * 0.06) {
        sp.mode = sp.toFlower ? "sip" : "perch"; sp.perchT = 0; sp.ix = p.x; sp.iy = p.y; sp.openTo = 0; sp.openT = 1.5 + rand() * 1.5
        if (sp.toFlower) flower.bob = 1
      }
      if (Math.hypot(sp.vx, sp.vy) > S * 0.15) {
        const err = angDiff(sp.th, Math.atan2(sp.vy, sp.vx))
        sp.th += clamp(err, -5 * dt, 5 * dt)
        sp.roll += (clamp(err * 0.8, -0.6, 0.6) - sp.roll) * damp(4, dt)
      }
    }
    const flying = isFlying()
    // folded, it leans its wings over to bask side-on (and to show off the underside)
    if (!flying) sp.roll += (sp.lean * 0.7 * (1 - smooth(0.05, 0.4, sp.open)) - sp.roll) * damp(2.5, dt)

    // wingbeats in bursts, with short glides between
    if (flying) {
      if (sp.glide > 0) {
        sp.glide -= dt
        if (sp.glide <= 0) sp.flapsLeft = 3 + Math.floor(rand() * 6)
      } else {
        const before = Math.floor(sp.beat)
        sp.beat += dt * (sp.startle > 0 ? 9 : 6.5)
        if (Math.floor(sp.beat) > before && --sp.flapsLeft <= 0 && sp.startle <= 0 && sp.mode === "fly") { sp.glide = 0.25 + rand() * 0.45; sp.beat = Math.ceil(sp.beat) }
      }
    }
    // perched: mostly shut, now and then opening flat to flash the blue; sip now and then.
    // On a flower: shut for longer, drinking all the while.
    const onFlower = sp.mode === "sip" || sp.feeding
    if (sp.mode === "perch" || onFlower) {
      sp.openT -= dt
      if (sp.openT <= 0) { sp.openTo = sp.openTo ? 0 : 1; sp.openT = sp.openTo ? 1.4 + rand() * 1.6 : (onFlower ? 4 : 2.5) + rand() * 3 }
      sp.open += (sp.openTo - sp.open) * damp(2.5, dt)
      sp.sipT -= dt
      if (sp.sipT <= 0) { sp.sipTo = sp.sipTo ? 0 : 1; sp.sipT = 2 + rand() * 3 }
      if (onFlower) sp.sipTo = 1
    } else { sp.open += (0 - sp.open) * damp(4, dt); sp.sipTo = 0 }
    sp.sip += (sp.sipTo - sp.sip) * damp(5, dt)
    sp.probe += ((onFlower ? 1 : 0) - sp.probe) * damp(3, dt)
    sp.sleep += ((sp.mode === "sleep" ? 1 : 0) - sp.sleep) * damp(1.2, dt)
  }

  function pose() {
    const S = stage.S
    const flying = isFlying()
    const beat = sp.glide > 0 || !flying ? 0 : Math.sin(sp.beat * TAU)
    // wing angle: wide strokes in flight, flat in a glide, folded up when perched
    let fore, hind
    if (flying) {
      const g = sp.glide > 0 ? 1 : 0
      fore = lerp(0.25 + beat * 0.95, 0.12, g)
      hind = lerp(0.2 + Math.sin(sp.beat * TAU - 0.5) * 0.85, 0.1, g)
    } else {
      fore = lerp(1.45, 0.1, sp.open)
      hind = lerp(1.4, 0.08, sp.open)
    }
    sp.flap += (fore - sp.flap) * 0.6
    body.position.set(sp.x, -sp.y, sp.z + (flying ? -beat * S * 0.03 : 0))
    const roll = sp.roll + (sp.spin > 0 ? TAU * smooth(0, 1, 1 - sp.spin) : 0) // a barrel roll when poked in the air
    body.rotation.set(roll, flying ? -0.12 - beat * 0.08 : 0.05, -sp.th)
    rig.scale.setScalar(S)
    for (const w of wings) {
      w.hinge.rotation.x = w.side * (w.hind ? hind : sp.flap)
      // the wing bends a little along its span, tips trailing the stroke
      const flex = flying ? -beat * 0.08 : 0
      const p = w.mesh.geometry.attributes.position, base = w.mesh.geometry.userData.base
      for (let i = 0; i < p.count; i++) { const y = base[i * 3 + 1]; p.setZ(i, flex * y * y * 2.4) }
      p.needsUpdate = true
      w.mesh.geometry.computeVertexNormals()
    }
    // abdomen, antennae, proboscis, legs
    for (let i = 0; i < 10; i++) {
      const u = i / 9
      abdomen.C[i * 3] = -0.015 - u * 0.19
      abdomen.C[i * 3 + 1] = Math.sin(sp.t * 2 + u * 2) * 0.004
      abdomen.C[i * 3 + 2] = -0.004 - u * 0.02 + beat * 0.01 * u
      abdomen.W[i] = abdomen.H[i] = 0.024 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.88))) + 0.003
    }
    abdomen.build()
    antennae.forEach((l, k) => {
      const side = k ? -1 : 1, droop = sp.sleep * 0.06, tw = Math.sin(sp.t * 3 + k) * 0.01
      for (let i = 0; i < 10; i++) {
        const u = i / 9
        l.C[i * 3] = 0.09 + u * 0.19
        l.C[i * 3 + 1] = side * (0.012 + u * 0.09 + tw * u)
        l.C[i * 3 + 2] = 0.02 + u * 0.07 - u * u * 0.03 - droop * u
        l.W[i] = l.H[i] = 0.0028 + (u > 0.82 ? (u - 0.82) * 0.045 : 0)
      }
      l.build()
    })
    // proboscis: a coil under the head that unrolls to sip; into a flower it bends down
    const un = smooth(0, 1, sp.sip), bend = lerp(0.02, 0.14, sp.probe)
    let x = 0.098, z = -0.005, dir = -0.4
    for (let i = 0; i < 16; i++) {
      const u = i / 15
      if (i > 0) { dir += (1 - un) * 0.5 + un * bend; x += Math.cos(dir) * 0.009; z -= Math.sin(dir) * 0.009 }
      proboscis.C[i * 3] = x; proboscis.C[i * 3 + 1] = 0; proboscis.C[i * 3 + 2] = Math.max(z - un * u * 0.02, -0.03)
      proboscis.W[i] = proboscis.H[i] = 0.0024 * (1 - u * 0.4)
    }
    proboscis.build()
    const perched = flying ? 0 : 1
    legs.forEach((l, k) => {
      const side = k % 2 ? -1 : 1, row = Math.floor(k / 2)
      const hx = 0.04 - row * 0.022, fx = hx + (row - 1) * 0.03, low = Math.max(0, sp.z - sp.floor) / S
      const pts = [
        [hx, side * 0.012, -0.015],
        [hx + (row - 1) * 0.012, side * lerp(0.03, 0.045, perched), lerp(-0.02, 0.0, perched)],
        [fx, side * lerp(0.03, 0.06, perched), lerp(-0.035, -0.03 - low, perched)],
        [fx, side * lerp(0.031, 0.062, perched), lerp(-0.04, -0.032 - low, perched)],
      ]
      pts.forEach((q, i) => { l.C[i * 3] = q[0]; l.C[i * 3 + 1] = q[1]; l.C[i * 3 + 2] = q[2]; l.W[i] = l.H[i] = 0.0025 })
      l.build()
    })
  }

  return {
    update(dt) {
      think(dt)
      pose()
      const S = stage.S
      flower.update(dt, sp.x, sp.y, !reduced && sp.mode !== "sleep" && !sp.held)
      flower.draw(stage.time)
      stage.light(sp.x, sp.y, S * 1.25 + sp.z * 0.5)
      stage.blob(sp.x, sp.y, S * 0.5, S * 0.42, sp.th, 0.35 * (1 - smooth(0, S * 0.25, sp.z)))
      root.updateMatrixWorld(true)
      stage.toPage(v3.set(0.1, 0, 0.12).applyMatrix4(rig.matrixWorld), page)
      stage.drawZ(page.x, page.y, sp.sleep, stage.time)
      drawGlints(dt)
    },
    poke() {
      const S = stage.S
      shed(26)
      if (sp.mode === "perch" || sp.mode === "sleep" || sp.mode === "sip") { sp.mode = "fly"; sp.flapsLeft = 10; sp.glide = 0; sp.vz = S * 1.6; sp.startle = 1 }
      else { sp.spin = 1; sp.startle = 1; sp.glide = 0; sp.vz += S * 0.8 }
    },
    lift(x, y) {
      sp.held = { ox: sp.x - x, oy: sp.y - y }
      sp.mode = "held"
    },
    drop() {
      if (!sp.held) return
      sp.held = null
      // set down on the flower: it settles there and drinks
      if (sp.feeding) { sp.feeding = false; sp.mode = "land"; sp.toFlower = true; sp.startle = 0; sp.flapsLeft = 4; sp.glide = 0; return }
      sp.mode = "fly"; sp.flapsLeft = 10; sp.glide = 0; sp.startle = 1; sp.vz = stage.S * 1.4
      shed(10)
    },
    box() {
      const r = stage.S * 0.9 + sp.z * 0.7
      const b = { x0: sp.x - r, x1: sp.x + r, y0: sp.y - r, y1: sp.y + r }
      return flower.on ? flower.box(b) : b
    },
    dispose() {
      disposeTree(root)
      flower.dispose()
      Object.values(tex).forEach((t) => t.dispose())
      foreGeo.dispose(); hindGeo.dispose(); eyeGeo.dispose()
    },
    // pushed off a wall (stage.walls): where it means to land moves with it
    shift(dx, dy) {
      sp.x += dx; sp.y += dy
      sp.landX += dx; sp.landY += dy
    },
    debug: sp,
    flower,
  }
}
