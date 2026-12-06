// The eagle: a bald eagle. Chocolate-brown wings and body, white head and
// tail, a heavy gold beak and gold feet. Every feather of the wings and tail
// is its own card, so the wings fold, fan and finger like the real thing.
//
//   soar    it circles high over the pointer on broad, fingered wings,
//           banking into the turn, with a few slow beats now and then; its
//           shadow sweeps across the page below.
//   perch   rest the pointer and it glides down beside it, flares, lands and
//           folds its wings; its head snaps from one thing to the next.
//   hunt    a fly you point at, or one that settles, gets a stoop: wings
//           tucked, a dive, talons thrown forward at the last moment. It
//           carries the catch off in its talons, lands, pins it under one
//           foot and mantles over it, then tears bites from it: a dip to the
//           foot, a tug, a swallow and a glance round, and a wipe of the beak.
//   poke    perched, it throws its wings wide in a threat display, arched,
//           tail fanned, screaming. In the air it jinks away and drops a feather.
//   carry   lift it and it beats hard against your hand, talons out; bring
//           it to a fly and it grabs it. Let go and it flies off.
//   sleep   after a long rest it turns its head and tucks its beak into its
//           back feathers.
import { THREE, TAU, clamp, damp, angDiff, smooth, lerp, mulberry, solveLimb, Loft, blobGeometry, skinMaterial, disposeTree, createFly } from "./engine.js"

const SLEEP_AFTER = 14
const D2R = Math.PI / 180
const STAND = 0.15 // body height above the page when standing (units of S)
const SH = [0.05, 0.05, 0.035] // left shoulder in the rig (x forward, y left, z up)
const BONE = [0.13, 0.16, 0.12] // humerus, forearm, hand
// Joint angles (deg) of humerus, forearm and hand in the wing plane: 0 points forward, 90 straight out.
const POSE = { fold: [172, 8, 176], open: [95, 82, 100], flare: [80, 66, 90], stoop: [160, 20, 172], display: [94, 72, 106], mantle: [104, 72, 70] }
const FLYING = new Set(["soar", "land", "takeoff", "stoop", "climb", "carry"])
const BITE = 0.75, BITES = 3 // seconds a bite takes, and how many make a meal

// The wing's feathers (left wing; the right one is its mirror image). s: where the quill
// sits on the bones (0 shoulder, 1 elbow, 2 wrist, 3 hand tip); edge: on the leading edge
// instead; off: how far behind that point; ext: angle to the bone with the wing spread
// (closed: the same with the primaries closed up); fold: the angle folded (from forward);
// z: its layer, so they overlap like shingles, the inner feathers over the outer.
const FEATHERS = []
{
  const add = (o) => FEATHERS.push({ off: 0, edge: false, arch: 0.1, curl: 0.03, ...o, closed: o.closed ?? o.ext })
  const PL = [0.19, 0.2, 0.21, 0.225, 0.24, 0.255, 0.265, 0.27, 0.26, 0.23]
  for (let k = 0; k < 10; k++) { const q = k / 9; add({ s: 2.03 + q * 0.95, len: PL[k], wid: 0.054, slot: k % 2 ? "prim2" : "prim", ext: lerp(72, -2, q), closed: lerp(38, 3, q), fold: 178 + q * 4, z: (9 - k) * 0.0006, curl: 0.05 + q * 0.07 }) }
  for (let k = 0; k < 13; k++) { const q = k / 12; add({ s: 1.97 - q * 0.94, len: 0.2 - q * 0.012, wid: 0.064, slot: k % 2 ? "sec2" : "sec", ext: lerp(93, 101, q), fold: 180 + q * 3, z: 0.006 + q * 0.004 }) }
  for (let k = 0; k < 4; k++) { const q = k / 3; add({ s: 0.95 - q * 0.42, len: 0.18 - q * 0.03, wid: 0.066, slot: "ter", ext: 100, fold: 183 + q * 4, z: 0.011 + q * 0.0006 }) }
  for (let k = 0; k < 9; k++) { const q = k / 8; add({ s: 2.05 + q * 0.85, off: -0.004, len: 0.1 - q * 0.015, wid: 0.05, slot: "cov", ext: lerp(60, 0, q), closed: lerp(32, 2, q), fold: 179 + q * 3, z: 0.013 + (8 - k) * 0.0004 }) }
  for (let k = 0; k < 13; k++) { const q = k / 12; add({ s: 1.97 - q * 0.94, off: -0.006, len: 0.11, wid: 0.055, slot: k % 2 ? "cov2" : "cov", ext: lerp(96, 104, q), fold: 179 + q * 3, z: 0.017 + q * 0.003 }) }
  for (let k = 0; k < 14; k++) { const q = k / 13; add({ s: 2.05 - q * 1.8, edge: true, off: 0.024, len: 0.078, wid: 0.042, slot: k % 2 ? "cov3" : "cov2", ext: 104, fold: 178 + q * 3, z: 0.022 + q * 0.002 }) }
  for (const [off, z] of [[0.012, 0.026], [0.002, 0.03]])
    for (let k = 0; k < 14; k++) { const q = k / 13; add({ s: 2.35 - q * 2.25, edge: true, off, len: 0.056, wid: 0.036, slot: "les", ext: 112, fold: 176 + q * 3, z: z + q * 0.002, arch: 0.14 }) }
  for (let k = 0; k < 3; k++) add({ s: 2.0 + k * 0.06, edge: true, off: 0, len: 0.085 - k * 0.014, wid: 0.03, slot: "les", ext: -14 + k * 7, fold: 175, z: 0.035 + k * 0.0005 })
}
const SCAPS = 9 // scapulars: feathers over the shoulder, bridging back and wing

// ---------------------------------------------------------------------------
// The feathers, painted once into an atlas (colour, and a height map for bump).
// ---------------------------------------------------------------------------
const vane = (t, max, round, notch) => {
  let v = max * smooth(0, 0.12, t) * (0.5 + 0.5 * smooth(0, 0.3, t)) // narrow at the quill
  if (t > 1 - round) { const u = (t - 1 + round) / round; v *= Math.sqrt(Math.max(0, 1 - u * u)) }
  if (notch) v *= 1 - notch[2] * smooth(notch[0], notch[1], t) // the eagle's "fingers"
  return v
}
const SHAPES = {
  prim: { shaft: 0.36, l: 0.34, r: 0.62, round: 0.18, notch: [0.46, 0.6, 0.45] },
  sec: { shaft: 0.42, l: 0.4, r: 0.56, round: 0.1 },
  ter: { shaft: 0.47, l: 0.45, r: 0.51, round: 0.22 },
  cov: { shaft: 0.48, l: 0.47, r: 0.5, round: 0.45 },
  tail: { shaft: 0.48, l: 0.47, r: 0.5, round: 0.14 },
}
const PALETTE = {
  flight: { from: "#33241a", to: "#0f0a07", barb: ["rgba(255,236,210,0.06)", "rgba(0,0,0,0.16)"], shaft: ["rgba(205,182,150,0.85)", "rgba(70,52,38,0.7)"] },
  cover: { from: "#3f2c1f", to: "#24180f", fringe: "rgba(128,94,58,0.5)", barb: ["rgba(255,236,210,0.06)", "rgba(0,0,0,0.14)"], shaft: ["rgba(190,160,120,0.7)", "rgba(80,60,40,0.5)"] },
  lesser: { from: "#47321f", to: "#2e2015", fringe: "rgba(140,104,64,0.5)", barb: ["rgba(255,236,210,0.07)", "rgba(0,0,0,0.12)"], shaft: ["rgba(190,160,120,0.6)", "rgba(90,66,44,0.5)"] },
  white: { from: "#e6e1d8", to: "#f8f6f1", barb: ["rgba(255,255,255,0.14)", "rgba(110,98,86,0.09)"], shaft: ["rgba(214,206,194,0.95)", "rgba(226,220,210,0.8)"] },
}

function paintFeather(d, x0, y0, w, h, K, pal, seed, bump) {
  const rnd = mulberry(seed * 7919 + 1)
  const sx = x0 + w * K.shaft, Y = (t) => y0 + h * (1 - t)
  const notchR = K.notch && [K.notch[0] + 0.05, K.notch[1] + 0.05, K.notch[2] * 0.75]
  const wl = (t) => vane(t, K.l, K.round, K.notch) * w, wr = (t) => vane(t, K.r, K.round, notchR) * w
  const outline = () => {
    d.beginPath()
    d.moveTo(sx, Y(0))
    for (let i = 0; i <= 48; i++) d.lineTo(sx - wl(i / 48), Y(i / 48))
    for (let i = 48; i >= 0; i--) d.lineTo(sx + wr(i / 48), Y(i / 48))
    d.closePath()
  }
  d.save()
  outline()
  d.clip()
  if (bump) d.fillStyle = "#808080"
  else { const g = d.createLinearGradient(0, Y(0), 0, Y(1)); g.addColorStop(0, pal.from); g.addColorStop(1, pal.to); d.fillStyle = g }
  d.fillRect(x0, y0, w, h)
  // barbs: fine lines from the shaft, swept toward the tip
  d.lineWidth = 1.1
  let n = 0
  for (let t = 0.015; t < 0.995; t += 2.3 / h) {
    for (const side of [-1, 1]) {
      const len = (side < 0 ? wl(t) : wr(t)) * 1.08
      if (len < 1.5) continue
      const ya = Y(t), yb = Y(Math.min(1.05, t + (len / h) * 0.85))
      d.strokeStyle = bump ? (n % 2 ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.22)") : pal.barb[n % 2]
      d.beginPath()
      d.moveTo(sx, ya)
      d.quadraticCurveTo(sx + side * len * 0.45, ya - (ya - yb) * 0.15, sx + side * len, yb)
      d.stroke()
      n++
    }
  }
  // a paler fringe round the edge of the covering feathers
  if (pal.fringe) {
    outline()
    d.strokeStyle = bump ? "rgba(96,96,96,0.5)" : pal.fringe
    d.globalAlpha = 0.45
    d.lineWidth = Math.max(10, w * 0.18)
    d.stroke()
    d.globalAlpha = 0.8
    d.lineWidth = Math.max(4, w * 0.06)
    d.stroke()
    d.globalAlpha = 1
  }
  // shade where the next feather overlaps the base
  const sh = d.createLinearGradient(0, Y(0), 0, Y(0.35))
  sh.addColorStop(0, bump ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.38)")
  sh.addColorStop(1, "rgba(0,0,0,0)")
  d.fillStyle = sh
  d.fillRect(x0, Y(0.35), w, h * 0.35)
  d.restore()
  // the shaft, pale at the quill and fading toward the tip
  const sg = d.createLinearGradient(0, Y(0), 0, Y(1))
  sg.addColorStop(0, bump ? "rgba(255,255,255,0.95)" : pal.shaft[0])
  sg.addColorStop(1, bump ? "rgba(255,255,255,0.5)" : pal.shaft[1])
  d.strokeStyle = sg
  for (let i = 0; i < 24; i++) {
    const t0 = i / 24, t1 = (i + 1) / 24
    d.lineWidth = lerp(Math.max(2, w * 0.035), 0.8, t0)
    d.beginPath(); d.moveTo(sx, Y(t0)); d.lineTo(sx, Y(Math.min(t1 + 0.004, 0.985))); d.stroke()
  }
  if (bump) return
  // only the feather is opaque, with a few splits in the vanes (clipped to its slot, or the
  // cut-out would wipe the feathers already in the atlas)
  d.save()
  d.beginPath()
  d.rect(x0 - 4, y0 - 4, w + 8, h + 8)
  d.clip()
  d.globalCompositeOperation = "destination-in"
  outline()
  d.fillStyle = "#000"
  d.fill()
  d.globalCompositeOperation = "destination-out"
  d.lineWidth = 1.6
  for (let k = 0, m = 2 + Math.floor(rnd() * 4); k < m; k++) {
    const t = 0.3 + rnd() * 0.6, side = rnd() < 0.5 ? -1 : 1, len = (side < 0 ? wl(t) : wr(t)) * 1.1
    const ya = Y(t), yb = Y(Math.min(1, t + (len / h) * 0.85))
    d.beginPath()
    d.moveTo(sx + side * len * (0.35 + rnd() * 0.3), lerp(ya, yb, 0.5))
    d.lineTo(sx + side * len * 1.1, yb)
    d.stroke()
  }
  d.restore()
}

function paintAtlas() {
  const N = 1024
  const make = () => { const c = document.createElement("canvas"); c.width = c.height = N; return c }
  const col = make(), hgt = make()
  const dc = col.getContext("2d"), dh = hgt.getContext("2d")
  dh.fillStyle = "#808080"
  dh.fillRect(0, 0, N, N)
  const slots = {}
  let x = 8, y = 8, rowH = 0, seed = 1
  const place = (name, w, h, shape, pal) => {
    if (x + w > N - 8) { x = 8; y += rowH + 16; rowH = 0 }
    paintFeather(dc, x, y, w, h, SHAPES[shape], PALETTE[pal], seed, false)
    paintFeather(dh, x, y, w, h, SHAPES[shape], PALETTE[pal], seed++, true)
    slots[name] = [x / N, 1 - (y + h) / N, (x + w) / N, 1 - y / N] // u0, v at the quill, u1, v at the tip
    x += w + 16
    rowH = Math.max(rowH, h)
  }
  place("prim", 96, 480, "prim", "flight")
  place("prim2", 96, 480, "prim", "flight")
  place("sec", 128, 400, "sec", "flight")
  place("sec2", 128, 400, "sec", "flight")
  place("ter", 136, 372, "ter", "flight")
  place("tail", 128, 440, "tail", "white")
  place("tail2", 128, 440, "tail", "white")
  x = N // next row
  place("cov", 112, 220, "cov", "cover")
  place("cov2", 112, 220, "cov", "cover")
  place("cov3", 112, 220, "cov", "lesser")
  place("les", 96, 150, "cov", "lesser")
  place("scap", 136, 260, "ter", "cover")
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t }
  const map = tex(col)
  map.colorSpace = THREE.SRGBColorSpace
  return { canvas: col, map, bump: tex(hgt), slots }
}

// Feather cards, many to one mesh: each card a quill with a vane either side,
// SEG segments long, arched over the quill and curled along it.
const SEG = 4, CV = (SEG + 1) * 3
class Cards {
  constructor(n, material, depth) {
    const g = new THREE.BufferGeometry()
    this.pos = new Float32Array(n * CV * 3)
    this.uv = new Float32Array(n * CV * 2)
    const idx = []
    for (let c = 0; c < n; c++)
      for (let r = 0; r < SEG; r++)
        for (let k = 0; k < 2; k++) {
          const a = c * CV + r * 3 + k, b = a + 1, d = a + 3, e = a + 4
          idx.push(a, d, b, b, d, e)
        }
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2))
    g.setIndex(idx)
    this.geometry = g
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.customDepthMaterial = depth
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.n = 0
    this.fresh = true
  }
  // a feather from (x, y), pointing at angle a (rad) in the plane, len long, wid wide, z up
  card(x, y, a, len, wid, z, arch, curl, slot) {
    const o = this.n++ * CV, c = Math.cos(a), s = Math.sin(a), P = this.pos, U = this.uv
    for (let r = 0; r <= SEG; r++) {
      const t = r / SEG, l = len * t, zz = z + curl * len * t * t
      for (let k = 0; k < 3; k++) {
        const w = (k - 1) * wid * 0.5, i = o + r * 3 + k
        P[i * 3] = x + c * l - s * w
        P[i * 3 + 1] = y + s * l + c * w
        P[i * 3 + 2] = zz + (k === 1 ? arch * wid * (1 - 0.6 * t) : 0)
        U[i * 2] = lerp(slot[0], slot[2], k / 2)
        U[i * 2 + 1] = lerp(slot[1], slot[3], t)
      }
    }
  }
  done() {
    const g = this.geometry
    g.attributes.position.needsUpdate = true
    if (this.fresh) { g.attributes.uv.needsUpdate = true; this.fresh = false }
    g.computeVertexNormals()
    this.n = 0
  }
}

const GLSL = /* glsl */ `
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  float reg = pat.z;
  if (reg > 3.5 && reg < 4.5) {
    // eye: pale gold iris, black pupil; the third lid sweeps across from the front
    float r = length(pat.xy);
    vec3 iris = mix(uIris, uIris * vec3(0.72, 0.55, 0.3), smoothstep(0.55, 0.95, r));
    col = mix(vec3(0.004), iris, smoothstep(0.3, 0.36, r));
    col = mix(col, vec3(0.72, 0.76, 0.8), step(mix(1.3, -1.3, uLid), -pat.w) * 0.9);
    rough = 0.06;
    return;
  }
  if (reg > 2.5 && reg < 3.5) {
    // beak: gold, the hooked tip darker horn, a paler cere at the base
    float t = pat.w, streak = fbm(vec2(pat.x * 24.0, pat.y * 3.0));
    col = mix(uBeak, uBeak * vec3(0.7, 0.56, 0.36), smoothstep(0.62, 1.0, t));
    col = mix(uBeak * vec3(1.05, 1.03, 0.86), col, smoothstep(0.14, 0.24, t));
    col *= 0.92 + 0.14 * streak;
    bump = streak * 0.25;
    rough = 0.28;
    return;
  }
  if (reg > 4.5) {
    // legs and toes: feathered trousers, then gold scales, black talons
    float u = pat.x;
    if (pat.w > 0.5 && u > 0.74) { col = vec3(0.025, 0.02, 0.02); rough = 0.18; bump = 0.0; return; }
    if (pat.w < 0.5 && u < 0.5) {
      float f = fbm(vec2(u * 30.0, pat.y * 4.0));
      col = uBrown * (0.7 + 0.5 * f);
      bump = f;
      rough = 0.85;
      return;
    }
    vec3 c = cells(vec2(u * (pat.w > 0.5 ? 9.0 : 16.0), pat.y * 2.2), 0.6);
    float gap = 1.0 - smoothstep(0.0, 0.12, c.y - c.x);
    col = uBeak * (0.82 + 0.25 * c.z) * (1.0 - gap * 0.45);
    bump = (1.0 - smoothstep(0.0, 0.6, c.x)) * 0.8 - gap * 0.5;
    rough = 0.4;
    return;
  }
  // feathers: brown on the body, white on the head and the top of the neck
  float white = reg > 1.5 ? 1.0 : reg > 0.5 ? smoothstep(0.3, 0.42, pat.x + 0.08 * fbm(vec2(pat.y * 3.0, pat.x * 9.0))) : 0.0;
  float f = fbm(vec2(pat.x * 28.0, pat.y * 5.0));
  vec3 c = cells(vec2(pat.y * 5.0, pat.x * 16.0), 0.85);
  float edge = smoothstep(0.0, 0.45, c.y - c.x);
  vec3 brown = uBrown * (0.62 + 0.55 * f) * (0.78 + 0.32 * edge);
  vec3 wht = uWhite * (0.86 + 0.14 * f) * (0.93 + 0.07 * edge);
  col = mix(brown, wht, white);
  bump = f * 0.6 + edge * 0.35;
  rough = 0.86;
}
`

export default function eagle(stage, spot) {
  const rand = mulberry(0xea91e)
  const reduced = stage.reduced
  const root = new THREE.Group()
  stage.scene.add(root)
  const body = new THREE.Group()
  body.rotation.order = "ZYX"
  root.add(body)
  const rig = new THREE.Group()
  body.add(rig)
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace)

  // ---------------- materials ----------------
  const atlas = paintAtlas()
  const featherMat = new THREE.MeshPhysicalMaterial({
    map: atlas.map, bumpMap: atlas.bump, bumpScale: 1.6, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide,
    roughness: 0.8, sheen: 0.15, sheenRoughness: 0.5, sheenColor: srgb(0.45, 0.36, 0.28),
  })
  const featherDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas.map, alphaTest: 0.5, side: THREE.DoubleSide })
  const U = { uBrown: { value: srgb(0.2, 0.13, 0.085) }, uWhite: { value: srgb(0.95, 0.93, 0.89) }, uBeak: { value: srgb(0.98, 0.74, 0.22) }, uIris: { value: srgb(0.98, 0.86, 0.4) }, uLid: { value: 0 } }
  const skin = skinMaterial({ uniforms: U, glsl: GLSL, bump: 0.6, physical: { roughness: 0.8, sheen: 0.4, sheenRoughness: 0.6, sheenColor: srgb(0.5, 0.42, 0.34), clearcoat: 0.15, clearcoatRoughness: 0.4 } })

  // ---------------- wings and tail ----------------
  const wings = [1, -1].map((side) => {
    const g = new THREE.Group()
    g.scale.y = side
    rig.add(g)
    const cards = new Cards(FEATHERS.length + SCAPS, featherMat, featherDepth)
    g.add(cards.mesh)
    const edge = new Loft(9, 10, { material: skin, region: 0 })
    g.add(edge.mesh)
    return { side, g, cards, edge }
  })
  const tailG = new THREE.Group()
  tailG.rotation.order = "ZYX"
  tailG.position.set(-0.15, 0, 0.032)
  rig.add(tailG)
  const tail = new Cards(17, featherMat, featherDepth)
  tailG.add(tail.mesh)

  // ---------------- body, head ----------------
  // blob mapping: the sphere's poles on the body's long axis (x, y, z) -> (y, -x, z)
  const torso = new THREE.Mesh(blobGeometry(40, 28, (x, y, z, out) => {
    const a = y, b = -x, c = z
    const wf = 0.072 * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - ((a - 0.25) / 1.25) ** 2)))
    out.p[0] = a * 0.165 - 0.02; out.p[1] = b * wf; out.p[2] = c * (c > 0 ? 0.052 : 0.066) - 0.005
    out.pat[0] = a; out.pat[1] = Math.atan2(b, c); out.pat[2] = 0; out.pat[3] = 0
  }), skin)
  torso.castShadow = true
  rig.add(torso)
  const neck = new Loft(8, 16, { material: skin, region: 1 })
  rig.add(neck.mesh)
  const headG = new THREE.Group()
  headG.rotation.order = "ZYX"
  rig.add(headG)
  const head = new THREE.Mesh(blobGeometry(36, 26, (x, y, z, out) => {
    const a = y, b = -x, c = z
    const wf = 0.043 * (1 - 0.3 * smooth(0.1, 1, a))
    let Y = b * wf, Z = c * (c > 0 ? 0.04 * (1 - 0.12 * c * c) : 0.036)
    // a heavy brow over each eye
    const brow = Math.exp(-((a - 0.42) ** 2) / 0.05 - ((Math.abs(b) - 0.62) ** 2) / 0.06 - ((c - 0.48) ** 2) / 0.08)
    Y += Math.sign(b) * brow * 0.006; Z += brow * 0.007
    out.p[0] = a * 0.058 + 0.018; out.p[1] = Y; out.p[2] = Z
    out.pat[0] = a; out.pat[1] = Math.atan2(b, c); out.pat[2] = 2; out.pat[3] = 0
  }), skin)
  head.castShadow = true
  headG.add(head)
  // the beak: deep at the base, hooked down at the tip
  const beakShape = (lower) => blobGeometry(28, 18, (x, y, z, out) => {
    const b = -x, c = z, t = (y + 1) / 2
    const hw = lower ? 0.014 * (1 - t * 0.8) + 0.0015 : 0.019 * (1 - Math.pow(t, 1.5)) + 0.0018
    const zc = lower ? -0.004 - 0.006 * t : 0.008 - 0.024 * Math.pow(t, 2.6)
    const hz = lower ? 0.006 * (1 - 0.6 * t) : 0.016 * (1 - 0.55 * t) + 0.002
    out.p[0] = (lower ? 0.004 : 0.0) + t * (lower ? 0.062 : 0.078); out.p[1] = b * hw; out.p[2] = zc + c * hz
    out.pat[0] = y; out.pat[1] = Math.atan2(b, c); out.pat[2] = 3; out.pat[3] = t
  })
  const beakGeo = beakShape(false), jawGeo = beakShape(true)
  const beak = new THREE.Mesh(beakGeo, skin)
  beak.position.set(0.058, 0, -0.002)
  headG.add(beak)
  const jaw = new THREE.Group()
  jaw.position.set(0.06, 0, -0.008)
  headG.add(jaw)
  jaw.add(new THREE.Mesh(jawGeo, skin))
  const eyeGeo = blobGeometry(16, 12, (x, y, z, out) => {
    // front of the eye on +x; pat.w is how far forward on it
    out.p[0] = y * 0.0105; out.p[1] = -x * 0.0105; out.p[2] = z * 0.0105
    out.pat[0] = -x; out.pat[1] = z; out.pat[2] = 4; out.pat[3] = y
  })
  for (const side of [1, -1]) {
    const e = new THREE.Mesh(eyeGeo, skin)
    e.position.set(0.042, side * 0.029, 0.007)
    e.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.55, side, 0.12).normalize())
    headG.add(e)
  }

  // ---------------- legs ----------------
  const legs = [1, -1].map((side) => {
    const leg = new Loft(8, 10, { material: skin, region: 5, extra: 0 })
    rig.add(leg.mesh)
    const foot = new THREE.Group() // toes, kept level with the page when standing
    root.add(foot)
    const toes = [0, 1, 2, 3].map(() => { const l = new Loft(6, 8, { material: skin, region: 5, extra: 1 }); foot.add(l.mesh); return l })
    return { side, leg, foot, toes }
  })

  // ---------------- state ----------------
  const fly = createFly(stage, rand)
  const S0 = stage.S
  const sp = {
    x: -S0 * 1.2, y: stage.H * 0.3, z: S0 * 1.05, v: S0 * 0.6, vz: 0, th: 0.2, turn: 0, roll: 0, pitch: 0, jink: 0,
    mode: reduced ? "perch" : "soar", t: 0, mt: 0, cx: stage.W * 0.5, cy: stage.H * 0.42, dir: 1,
    open: 1, stoopW: 0, flareW: 0, displayW: 0, beat: 0, amp: 0, rate: 2.3, flapT: 0, stand: 0, strike: 0, dangle: 0,
    tailSpread: 1, tailPitch: 0, ruffle: 0, rouse: 0,
    headYaw: 0, headTo: 0, headPitch: 0, cock: 0, cockTo: 0, glance: 0, gape: 0, scream: 0, blink: 0, nextBlink: 2, sleep: 0, tuck: 0,
    lx: 0, ly: 0, idleT: 0, ix: 0, iy: 0, hop: 0, grip: false, held: null,
    mantleW: 0, dip: 0, dipTo: 0, tug: 0, preyX: 0, preyY: 0,
  }
  if (reduced) { sp.x = stage.W - S0 * 0.9; sp.y = stage.H - S0 * 0.6; sp.z = STAND * S0; sp.v = 0; sp.th = -2.4; sp.open = 0; sp.stand = 1; sp.tailSpread = 0.1 }
  // out of a transform: perched where the last pet was
  if (spot) { sp.x = spot.x; sp.y = spot.y; sp.z = STAND * S0; sp.v = 0; sp.th = spot.th; sp.open = 0; sp.stand = 1; sp.tailSpread = 0.1; sp.mode = "perch" }
  const drops = [] // feathers drifting down
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, "ZYX")
  const inv = new THREE.Matrix4()
  const page = { x: 0, y: 0 }, beakAt = { x: 0, y: 0 }, gripAt = { x: 0, y: 0, z: 0 }
  const knee = [0, 0, 0, 0, 0, 0]
  const lastBox = { x0: 0, x1: 0, y0: 0, y1: 0 }

  // ---------------- behaviour ----------------
  const setMode = (m) => { sp.mode = m; sp.mt = 0 }
  function steer(dx, dy, maxTurn, dt) {
    const err = angDiff(sp.th, Math.atan2(dy, dx))
    sp.turn += (clamp(err * 2.2, -maxTurn, maxTurn) - sp.turn) * damp(5, dt)
    sp.th += sp.turn * dt
  }
  function landingSpot() {
    // beside the pointer, on the side it is coming from (on a tour, onto the spot itself)
    const S = stage.S, p = stage.ptr, a = Math.atan2(sp.y - p.y, sp.x - p.x), off = p.tour ? 0 : S * 0.55
    const c = stage.clear(clamp(p.x + Math.cos(a) * off, S * 0.4, stage.W - S * 0.4), clamp(p.y + Math.sin(a) * off, S * 0.45, stage.H - S * 0.35)) // never onto the pet picker
    sp.lx = c.x
    sp.ly = c.y
  }

  function think(dt) {
    const S = stage.S, p = stage.ptr, h = sp.held
    sp.t += dt
    sp.mt += dt
    const moved = p.has && stage.time - p.lastMove < 0.25
    const still = stage.time - p.lastMove
    const prey = !reduced && fly.on && !fly.held && (fly.wanted > 0 || (fly.catchable() && still > 1.4))
    const cruise = S * (1.0 + 0.08 * Math.sin(sp.t * 0.23))
    let vT = 0, zT = STAND * S, flap = 0, rate = 2.3, open = 1, stoopW = 0, flareW = 0, displayW = 0
    let stand = 0, strike = 0, dangle = 0, pitchT = 0, tailT = 0.9, rollT = 0, mantle = 0, gapeEat = -1
    const flying = FLYING.has(sp.mode) && !h

    if (h) {
      // carried: it beats hard against your hand, talons out
      const k = damp(10, dt)
      sp.x += (stage.grab.x + h.ox - sp.x) * k
      sp.y += (stage.grab.y + h.oy - sp.y) * k
      zT = S * 0.45; flap = 1; rate = 3.4; dangle = 1; tailT = 1; pitchT = -0.25
      if (fly.on && !fly.held) {
        const d = Math.hypot(fly.x - sp.x, fly.y - sp.y)
        if (d < S * 1.4) sp.th += clamp(angDiff(sp.th, Math.atan2(fly.y - sp.y, fly.x - sp.x)), -2.5 * dt, 2.5 * dt)
        if (Math.hypot(fly.x - gripAt.x, fly.y - gripAt.y) < S * 0.16) { fly.held = true; sp.grip = true }
      }
      if (rand() < dt * 0.5) sp.scream = 0.7
    } else if (reduced) {
      stand = 1; open = 0; tailT = 0.1; pitchT = -0.4
    } else {
      switch (sp.mode) {
        case "soar": {
          // circle the pointer (or the middle of the page) on a thermal
          // the circle stays in the window, the bird's own span in from the edges
          const R = clamp(Math.min(stage.W, stage.H) / 2 - S * 0.62, S * 0.7, S * 1.25), m = R + S * 0.6
          // and the whole circle clear of the pet picker, with room for the loop to run wide
          const c = stage.clear(clamp(p.has ? p.x : stage.W * 0.5, Math.min(m, stage.W / 2), Math.max(stage.W - m, stage.W / 2)), clamp(p.has ? p.y : stage.H * 0.42, Math.min(m, stage.H / 2), Math.max(stage.H - m, stage.H / 2)), R + S * 0.3)
          sp.cx += (c.x - sp.cx) * damp(0.7, dt)
          sp.cy += (c.y - sp.cy) * damp(0.7, dt)
          const dx = sp.x - sp.cx, dy = sp.y - sp.cy, r = Math.hypot(dx, dy) || 1
          const k = clamp(((r - R) / R) * 1.6, -1.2, 1.2)
          // a wide loop (a small screen) heading for the pet picker turns away from it early
          const ax = sp.x + Math.cos(sp.th) * S * 0.9, ay = sp.y + Math.sin(sp.th) * S * 0.9, ah = stage.clear(ax, ay)
          if (ah.x !== ax || ah.y !== ay) steer(ah.x - sp.x, ah.y - sp.y, 1.4, dt)
          else steer((-dy / r) * sp.dir - (dx / r) * k, (dx / r) * sp.dir - (dy / r) * k, 0.9, dt)
          vT = S * 0.58; zT = cruise
          if (sp.flapT <= 0 && (sp.z < cruise - S * 0.12 || rand() < dt / 9)) sp.flapT = 1.1 + rand() * 0.8
          if (prey && sp.mt > 1) setMode("stoop")
          else if (p.has && (still > 2.2 || p.tour) && sp.mt > (p.tour ? 1.5 : 3)) { landingSpot(); setMode("land") } // on a tour, down onto the spot
          break
        }
        case "land": {
          const dx = sp.lx - sp.x, dy = sp.ly - sp.y, d = Math.hypot(dx, dy)
          const err = angDiff(sp.th, Math.atan2(dy, dx))
          if (d > S * 0.3) {
            steer(dx, dy, 2.4, dt)
            vT = clamp(d * 1.8, S * 0.15, S * 0.6) * clamp(Math.cos(err) * 1.2, 0.3, 1) // slow into the turn, or it circles
          } else {
            // the last stretch: backpedal onto the spot, whichever way it is facing
            const k = damp(2.6, dt)
            sp.x += dx * k; sp.y += dy * k
            sp.th += clamp(err, -2 * dt, 2 * dt) * smooth(S * 0.05, S * 0.2, d)
          }
          zT = STAND * S + clamp((d - S * 0.2) * 0.55, 0, cruise - STAND * S)
          const fin = 1 - smooth(S * 0.25, S * 0.6, d)
          flareW = fin; stand = fin; flap = fin * 0.8; pitchT = -0.4 * fin; tailT = 0.9 + 0.1 * fin; rate = 2.6
          if (sp.grip) strike = 0.5 * (1 - fin) // the catch hangs in its talons until it is down
          if (prey) setMode("stoop")
          else if (moved && !sp.grip && Math.hypot(p.x - sp.lx, p.y - sp.ly) > S * 0.9) { sp.flapT = 1.2; setMode("soar") }
          else if (d < S * 0.09 && sp.z < (STAND + 0.05) * S) {
            sp.v = 0; sp.vz = 0; sp.idleT = 0; sp.ix = p.x; sp.iy = p.y
            if (sp.grip && fly.held) {
              // the catch goes down under its right foot, a little ahead of it
              const c = Math.cos(sp.th), sn = Math.sin(sp.th)
              sp.preyX = sp.x + (c * 0.19 - sn * 0.02) * S; sp.preyY = sp.y + (sn * 0.19 + c * 0.02) * S
              setMode("eat")
            } else { sp.grip = false; setMode("perch") }
          }
          break
        }
        case "takeoff": {
          // a few hard beats to climb away, then out into a circle
          vT = S * 0.62; zT = cruise; flap = 1; rate = 3; pitchT = -0.2; tailT = 1
          steer(stage.W / 2 - sp.x, stage.H * 0.45 - sp.y, 0.7, dt) // curving back over the page, not off it
          if (sp.mt > 1.2 && sp.z > S * 0.55) {
            if (p.tour && !sp.grip && !prey) { landingSpot(); setMode("land") } // a hop to the next spot
            else setMode(sp.grip ? "carry" : prey ? "stoop" : "soar")
          }
          break
        }
        case "stoop": {
          // dive at the fly; at the last moment swing forward, talons first
          if (!fly.on || fly.held) { setMode("climb"); break }
          const dx = fly.x - sp.x, dy = fly.y - sp.y, d = Math.hypot(dx, dy)
          steer(dx, dy, d < S * 0.6 ? 3.2 : 2.2, dt)
          const near = 1 - smooth(S * 0.35, S * 0.85, d)
          stoopW = 1 - near; flareW = near; strike = smooth(S * 0.95, S * 0.45, d); flap = near * 0.7; rate = 2.8
          vT = lerp(S * 1.45, clamp(d * 1.6, S * 0.3, S * 0.9), near)
          zT = clamp(d * 0.5, S * 0.14, cruise)
          // the talons reach a fifth of a span ahead of the body, so steering the body alone circles the fly:
          // in the last stretch it brakes and swings the feet onto it
          const gx = fly.x - gripAt.x, gy = fly.y - gripAt.y, g = Math.hypot(gx, gy)
          if (g < S * 0.4) { vT = Math.min(vT, S * 0.2); const k = damp(5, dt) * near; sp.x += gx * k; sp.y += gy * k }
          pitchT = lerp(0.42, -0.35, near); tailT = lerp(0.15, 1, near)
          if (Math.hypot(fly.x - gripAt.x, fly.y - gripAt.y) < S * 0.14 && gripAt.z < S * 0.14 && fly.catchable()) { fly.held = true; sp.grip = true; setMode("carry") }
          else if (sp.mt > 9) setMode("climb")
          break
        }
        case "climb": {
          vT = S * 0.6; zT = cruise; flap = 1; rate = 2.7; pitchT = -0.15; tailT = 1
          steer(stage.W / 2 - sp.x, stage.H * 0.45 - sp.y, 0.7, dt)
          if (sp.mt > 2.2) setMode(sp.grip ? "carry" : "soar")
          break
        }
        case "carry": {
          // the catch in its talons: a few hard beats up and on, then down somewhere to eat it
          vT = S * 0.5; zT = S * 0.45; flap = sp.mt < 1 ? 1 : 0.3; rate = 2.8; pitchT = -0.12; tailT = 1; strike = 0.55
          steer(stage.W / 2 - sp.x, stage.H * 0.5 - sp.y, 0.6, dt) // and back over the page
          if (!fly.held) { sp.grip = false; setMode("soar") }
          else if (sp.mt > 1.3) {
            const a = sp.th + sp.turn * 0.5
            const c = stage.clear(clamp(sp.x + Math.cos(a) * S * 0.75, S * 0.4, stage.W - S * 0.4), clamp(sp.y + Math.sin(a) * S * 0.75, S * 0.45, stage.H - S * 0.35))
            sp.lx = c.x
            sp.ly = c.y
            setMode("land")
          }
          break
        }
        case "eat": {
          // mantled over the catch: wings half open and drooped round it, tail spread, leaning in.
          // Each bite: down to the foot, the beak closes, a tug up, a swallow and a glance round.
          stand = 1; open = 0.4; tailT = 0.6; pitchT = 0.25; mantle = 1
          sp.v = 0
          const n = Math.floor(sp.mt / BITE), ph = (sp.mt % BITE) / BITE
          if (n < BITES) {
            sp.dipTo = ph < 0.38 ? 1 : ph < 0.55 ? 0.6 : 0.12
            sp.tug = ph > 0.38 && ph < 0.55 ? Math.sin(((ph - 0.38) / 0.17) * Math.PI) : 0
            gapeEat = ph < 0.28 ? smooth(0.1, 0.26, ph) * 0.55 : ph > 0.62 ? Math.max(0, Math.sin((ph - 0.62) * 33)) * 0.3 : 0
            if (ph < 0.6) sp.headTo = 0
            else if (ph - dt / BITE <= 0.6) sp.headTo = (rand() - 0.5) * 1.6 // a look round between bites
            fly.size = 1 - 0.28 * n
            if (n === BITES - 1 && ph > 0.45 && fly.held) fly.eaten() // the last of it
          } else {
            // a wipe of the beak, side to side, then done
            sp.dipTo = 0.55; sp.tug = 0
            sp.headTo = Math.sin((sp.mt - BITES * BITE) * 13) * 0.45
            if (sp.mt > BITES * BITE + 0.8) { sp.grip = false; sp.idleT = 0; setMode("perch") }
          }
          // a swipe too close: it takes off with what is left, to finish it somewhere else
          if (sp.mt > 0.3 && fly.held && p.speed > 900 && Math.hypot(p.x - sp.x, p.y - sp.y) < S * 0.6) { setMode("takeoff"); sp.vz = S * 1.2 }
          break
        }
        case "perch":
        case "sleep":
        case "display": {
          stand = 1; open = 0; tailT = 0.1; pitchT = -0.42
          sp.v = 0
          if (sp.mode === "display") {
            // wings thrown wide and arched, a couple of beats, chest up, screaming
            displayW = 1; open = 1; tailT = 1; pitchT = -0.3
            if (sp.mt < 0.45) { flap = 0.5; rate = 3.2 }
            if (sp.mt > 1.7) setMode("perch")
            break
          }
          if (sp.mode === "sleep") {
            if (moved && Math.hypot(p.x - sp.ix, p.y - sp.iy) > 6) { sp.idleT = 0; setMode("perch") }
            break
          }
          sp.idleT = moved ? 0 : sp.idleT + dt
          const dp = p.has ? Math.hypot(p.x - sp.x, p.y - sp.y) : 0
          if (prey) { sp.flapT = 0; setMode("takeoff"); sp.vz = S * 1.2 }
          else if ((moved && dp > S * (p.tour ? 0.35 : 1.7)) || (dp < S * 0.6 && p.speed > 900)) { setMode("takeoff"); sp.vz = S * 1.2; if (dp < S * 0.6) sp.th = Math.atan2(sp.y - p.y, sp.x - p.x) }
          else {
            // hop round to face the pointer when it goes behind
            if (p.has) {
              const err = angDiff(sp.th, Math.atan2(p.y - sp.y, p.x - sp.x))
              if (Math.abs(err) > 2.0 && sp.hop <= 0) sp.hop = 0.45
              if (sp.hop > 0) { sp.th += clamp(err, -5 * dt, 5 * dt); open = 0.35; zT += S * 0.05 * Math.sin((sp.hop / 0.45) * Math.PI) }
            }
            if (sp.rouse <= 0 && rand() < dt / 11) sp.rouse = 0.9
            if (sp.idleT > SLEEP_AFTER && !fly.on) { sp.ix = p.x; sp.iy = p.y; setMode("sleep") }
          }
          break
        }
      }
    }
    sp.hop = Math.max(0, sp.hop - dt)

    // flight: heading and speed; height on a spring
    if (h) { sp.v = 0; sp.turn = 0 }
    else if (FLYING.has(sp.mode)) {
      if (sp.flapT > 0) { sp.flapT -= dt; flap = Math.max(flap, 1) }
      sp.v += (vT - sp.v) * damp(sp.mode === "stoop" ? 2.5 : sp.mode === "land" ? 3 : 1.4, dt)
      sp.x += Math.cos(sp.th) * sp.v * dt
      sp.y += Math.sin(sp.th) * sp.v * dt
      rollT = Math.atan((sp.v * sp.turn) / (S * 0.7))
    } else sp.turn = 0
    const kz = sp.mode === "stoop" ? 10 : sp.mode === "land" ? 9 : 6
    sp.vz += ((zT - sp.z) * kz - sp.vz * 2 * Math.sqrt(kz)) * dt
    sp.z += sp.vz * dt
    if (!h && !FLYING.has(sp.mode)) sp.z = Math.max(sp.z, STAND * S * 0.9)
    sp.jink *= Math.exp(-dt * 2.5)
    sp.roll += (clamp(rollT, -0.75, 0.75) + sp.jink - sp.roll) * damp(4, dt)
    sp.pitch += (pitchT - sp.pitch) * damp(3.5, dt)

    // wings: pose weights, beats
    const kw = sp.mode === "perch" || sp.mode === "sleep" ? 3.5 : 6
    sp.open += (open - sp.open) * damp(kw, dt)
    sp.stoopW += (stoopW - sp.stoopW) * damp(5, dt)
    sp.flareW += (flareW - sp.flareW) * damp(5, dt)
    sp.displayW += (displayW - sp.displayW) * damp(sp.displayW < displayW ? 9 : 3, dt)
    sp.amp += (flap - sp.amp) * damp(5, dt)
    sp.rate += (rate - sp.rate) * damp(3, dt)
    sp.beat += dt * sp.rate * TAU
    sp.stand += (stand - sp.stand) * damp(6, dt)
    sp.strike += (strike - sp.strike) * damp(7, dt)
    sp.dangle += (dangle - sp.dangle) * damp(5, dt)
    sp.tailSpread += (tailT - sp.tailSpread) * damp(4, dt)
    sp.tailPitch += ((sp.flareW * -0.55 + sp.stand * -0.2 + sp.displayW * -0.1) - sp.tailPitch) * damp(4, dt)

    // a rouse: feathers up, a shake, smooth again
    sp.rouse = Math.max(0, sp.rouse - dt)
    sp.sleep += ((sp.mode === "sleep" ? 1 : 0) - sp.sleep) * damp(sp.mode === "sleep" ? 0.9 : 6, dt)
    sp.tuck += ((sp.mode === "sleep" ? 1 : 0) - sp.tuck) * damp(sp.mode === "sleep" ? 1.2 : 7, dt)
    sp.ruffle += ((sp.rouse > 0 ? 1 : 0.5 * sp.sleep + 0.6 * sp.displayW) - sp.ruffle) * damp(6, dt)

    // the meal: mantled wings, the head down to the foot and tugging back
    sp.mantleW += (mantle - sp.mantleW) * damp(mantle ? 5 : 3, dt)
    if (sp.mode !== "eat") { sp.dipTo = 0; sp.tug = 0 }
    sp.dip += (sp.dipTo - sp.dip) * damp(sp.dipTo > sp.dip ? 9 : 13, dt)
    sp.scream = Math.max(0, sp.scream - dt)
    let gapeTo = sp.scream > 0 ? 0.6 + 0.4 * Math.sin(sp.scream * 30) : 0
    if (sp.mode === "display") gapeTo = 0.75 + 0.25 * Math.sin(sp.mt * 22)
    if (gapeEat >= 0) gapeTo = gapeEat
    sp.gape += (gapeTo - sp.gape) * damp(20, dt)

    // the head: bird-quick glances that hold, then snap to the next thing
    let lx = p.has ? p.x : sp.x + Math.cos(sp.th) * S, ly = p.has ? p.y : sp.y + Math.sin(sp.th) * S
    if (fly.on && !fly.held && (prey || h)) { lx = fly.x; ly = fly.y }
    if (flying && !prey) { lx = sp.x + Math.cos(sp.th + sp.turn * 0.8) * S; ly = sp.y + Math.sin(sp.th + sp.turn * 0.8) * S }
    const lim = flying ? 0.8 : 1.9
    const want = clamp(angDiff(sp.th, Math.atan2(ly - sp.y, lx - sp.x)), -lim, lim)
    sp.glance -= dt
    if (sp.mode === "eat") sp.cockTo = 0
    else if (Math.abs(want - sp.headTo) > 0.22 || sp.glance <= 0) { sp.headTo = want; sp.glance = 0.5 + rand() * 1.6; sp.cockTo = flying ? 0 : (rand() - 0.5) * 0.5 }
    sp.headYaw += (sp.headTo - sp.headYaw) * damp(17, dt)
    sp.cock += (sp.cockTo - sp.cock) * damp(10, dt)
    const near = Math.hypot(lx - sp.x, ly - sp.y)
    const pitchTo = sp.mode === "display" ? -0.1 : sp.mode === "eat" ? -0.3 : flying ? 0.15 + sp.stoopW * 0.25 : clamp(0.6 - near / (S * 2), -0.1, 0.45)
    sp.headPitch += (pitchTo - sp.headPitch) * damp(8, dt)
    sp.nextBlink -= dt
    if (sp.nextBlink <= 0) { sp.blink = 0.22; sp.nextBlink = 2.5 + rand() * 4 }
    sp.blink = Math.max(0, sp.blink - dt)
  }

  // ---------------- pose ----------------
  const PT = [[SH[0], SH[1]], [0, 0], [0, 0], [0, 0]], ANG = [0, 0, 0], at = [0, 0], tmp = new Float32Array(3)
  // where s (0 shoulder .. 3 tip) is on the bones, or on the leading edge; returns the bone's angle
  function along(s, edge) {
    const i = Math.min(2, Math.floor(s)), t = s - i
    if (edge && s < 2) {
      const u = s / 2, a = Math.atan2(PT[2][1] - PT[0][1], PT[2][0] - PT[0][0]), bow = 0.012 * Math.sin(Math.PI * u)
      at[0] = lerp(PT[0][0], PT[2][0], u) + Math.cos(a - Math.PI / 2) * bow
      at[1] = lerp(PT[0][1], PT[2][1], u) + Math.sin(a - Math.PI / 2) * bow
    } else {
      at[0] = lerp(PT[i][0], PT[i + 1][0], t)
      at[1] = lerp(PT[i][1], PT[i + 1][1], t)
      if (edge) { at[0] += Math.cos(ANG[2] - Math.PI / 2) * 0.008; at[1] += Math.sin(ANG[2] - Math.PI / 2) * 0.008 }
    }
    return ANG[i]
  }
  // the wing's dihedral: tilted up (or down) about the shoulder, the hand bent further
  let dih = 0, tip = 0
  function bend(P, i) {
    const y = P[i + 1], z = P[i + 2], dy = y - SH[1]
    if (dy <= 0) { P[i + 2] = SH[2] + z; return }
    const d = dih + tip * smooth(0.2, 0.5, dy), c = Math.cos(d), s = Math.sin(d)
    P[i + 1] = SH[1] + dy * c - z * s
    P[i + 2] = SH[2] + dy * s + z * c
  }

  function poseWing(w) {
    const amp = sp.amp * (1 - sp.stoopW) // no beats with the wings tucked
    const up = amp * Math.max(0, Math.cos(sp.beat)) // the upstroke half folds the wing
    const down = amp * Math.max(0, -Math.cos(sp.beat))
    for (let i = 0; i < 3; i++) {
      let a = lerp(POSE.fold[i], POSE.open[i], sp.open)
      a = lerp(a, POSE.stoop[i], sp.stoopW)
      a = lerp(a, POSE.flare[i], sp.flareW)
      a = lerp(a, POSE.display[i], sp.displayW)
      a = lerp(a, POSE.mantle[i], sp.mantleW)
      a = lerp(a, POSE.fold[i], up * 0.3)
      ANG[i] = a * D2R
      PT[i + 1][0] = PT[i][0] + Math.cos(ANG[i]) * BONE[i]
      PT[i + 1][1] = PT[i][1] + Math.sin(ANG[i]) * BONE[i]
    }
    let f = sp.open
    f = lerp(f, 0.1, sp.stoopW); f = lerp(f, 1, sp.flareW); f = lerp(f, 1, sp.displayW); f = lerp(f, 0.9, sp.mantleW); f = lerp(f, 0.7, up * 0.6)
    const spread = clamp(sp.open * (1 - sp.stoopW) * (1 - 0.5 * down) + sp.flareW * 0.3 + sp.mantleW * 0.25, 0, 1)
    const curl = 0.6 + 0.9 * sp.open * (1 - sp.stoopW) + down * 1.2 - up * 0.6
    dih = lerp(-0.3, 0.1, sp.open) + amp * 0.8 * Math.sin(sp.beat) + sp.flareW * 0.22 + sp.displayW * 0.12 + sp.stoopW * 0.08 - sp.mantleW * 0.2
    tip = 0.08 * sp.open + amp * 0.45 * Math.sin(sp.beat - 1.0) - sp.displayW * 0.5 - sp.mantleW * 0.25

    const c = w.cards, sl = atlas.slots
    for (const F of FEATHERS) {
      const bone = along(F.s, F.edge)
      const back = bone + Math.PI / 2
      const x = at[0] + Math.cos(back) * F.off, y = at[1] + Math.sin(back) * F.off
      const a = lerp(F.fold * D2R, bone + lerp(F.closed, F.ext, spread) * D2R, f)
      c.card(x, y, a, F.len, F.wid, F.z, F.arch, F.curl * curl, sl[F.slot])
    }
    // scapulars on the shoulder, fanning out a little over the open wing
    for (let k = 0; k < SCAPS; k++) {
      const q = k / (SCAPS - 1), row = k % 2
      c.card(0.085 - q * 0.13, 0.016 + row * 0.018 + q * 0.008, (180 - (4 + row * 8) * (0.3 + 0.7 * sp.open)) * D2R, 0.095, 0.048, 0.03 + (1 - q) * 0.006 + row * 0.001, 0.12, 0.02, row ? sl.cov : sl.scap)
    }
    const P = c.pos
    for (let i = 0; i < c.n * CV * 3; i += 3) bend(P, i)
    c.done()
    // the leading edge: a rounded bar of small feathers from shoulder to hand
    const e = w.edge
    for (let k = 0; k < 9; k++) {
      along((k / 8) * 2.6, true)
      tmp[0] = at[0]; tmp[1] = at[1]; tmp[2] = 0.018
      bend(tmp, 0)
      e.C[k * 3] = tmp[0]; e.C[k * 3 + 1] = tmp[1]; e.C[k * 3 + 2] = tmp[2]
      e.W[k] = lerp(0.017, 0.006, k / 8); e.H[k] = e.W[k] * 0.8
    }
    e.build()
  }

  function poseTail() {
    const sl = atlas.slots, spread = sp.tailSpread
    for (let k = 0; k < 12; k++) {
      const c = (k - 5.5) / 5.5
      tail.card(0, c * 0.022, Math.PI - c * spread * 40 * D2R, 0.19 - 0.016 * Math.abs(c), 0.056, 0.004 * (1 - Math.abs(c)), 0.08, 0.02, k % 2 ? sl.tail2 : sl.tail)
    }
    for (let k = 0; k < 5; k++) {
      const c = (k - 2) / 2
      tail.card(0.045, c * 0.024, Math.PI - c * spread * 22 * D2R, 0.09, 0.05, 0.012 + 0.002 * (1 - Math.abs(c)), 0.1, 0.02, sl.cov)
    }
    tail.done()
    tailG.rotation.set(-sp.turn * 0.35, -sp.tailPitch, sp.turn * 0.25)
  }

  function pose() {
    const S = stage.S
    const bob = -sp.amp * S * 0.018 * Math.sin(sp.beat) // the body rises as the wings come down
    const shake = sp.rouse > 0 && sp.rouse < 0.55 ? Math.sin(sp.rouse * 70) * 0.09 * Math.sin((sp.rouse / 0.55) * Math.PI) : 0
    body.position.set(sp.x, -sp.y, sp.z + bob)
    body.rotation.set(sp.roll + shake, sp.pitch, -sp.th)
    rig.scale.setScalar(S)
    torso.scale.setScalar(1 + 0.07 * sp.ruffle)
    for (const w of wings) poseWing(w)
    poseTail()

    // neck and head
    const tk = smooth(0, 1, sp.tuck), lean = sp.displayW * 0.015, fwd = sp.open * (1 - sp.stand)
    let hx = lerp(lerp(0.135, 0.15, fwd) + lean, 0.02, tk)
    let hy = lerp(0, -0.04, tk)
    let hz = lerp(lerp(0.05, 0.03, fwd) - lean, 0.072, tk)
    let hp = lerp(sp.headPitch, 0.35, tk)
    if (sp.dip > 0.001 || sp.tug > 0.001) {
      // eating: the beak reaches down to the catch under its foot, then tugs back up
      root.updateMatrixWorld(true)
      inv.copy(rig.matrixWorld).invert()
      v3.set(sp.preyX, -sp.preyY, 0).applyMatrix4(inv)
      const pd = 1.15, c = Math.cos(pd), sn = Math.sin(pd), d = smooth(0, 1, sp.dip)
      // where the head goes so the tip of the beak (0.136, 0, -0.018 in the head) is on it
      hx = lerp(hx, v3.x - (0.136 * c - 0.018 * sn), d) - 0.06 * sp.tug
      hy = lerp(hy, v3.y, d)
      hz = lerp(hz, v3.z + 0.136 * sn + 0.018 * c + 0.004, d) + 0.05 * sp.tug
      hp = lerp(hp, pd, d) - 0.7 * sp.tug
    }
    for (let k = 0; k < 8; k++) {
      const u = k / 7, w = smooth(0, 1, u)
      neck.C[k * 3] = lerp(0.06, hx, u)
      neck.C[k * 3 + 1] = lerp(0, hy, w)
      neck.C[k * 3 + 2] = lerp(0.024, hz, w) + Math.sin(Math.PI * u) * 0.01
      neck.W[k] = lerp(0.055, 0.04, u) * (1 + 0.08 * sp.ruffle)
      neck.H[k] = neck.W[k] * 0.95
    }
    neck.build()
    headG.position.set(hx, hy, hz)
    headG.rotation.set(sp.cock * (1 - tk), hp, lerp(-sp.headYaw, -2.7, tk))
    headG.scale.setScalar(1 + 0.05 * sp.ruffle)
    jaw.rotation.y = sp.gape * 0.42
    beak.rotation.y = -sp.gape * 0.08
    U.uLid.value = Math.max(sp.sleep, sp.blink > 0 ? Math.sin((sp.blink / 0.22) * Math.PI) : 0)

    // legs: tucked back in flight, forward to strike, down to stand, dangling when carried
    root.updateMatrixWorld(true)
    inv.copy(rig.matrixWorld).invert()
    body.getWorldQuaternion(qb)
    eu.set(0, 0, -sp.th)
    qa.setFromEuler(eu)
    for (const L of legs) {
      const s = L.side, hip = [0.03, s * 0.032, -0.03]
      let fx = lerp(-0.1, 0.2, sp.strike), fy = s * lerp(0.012, 0.045, sp.strike), fz = lerp(-0.04, -0.12, sp.strike)
      fx = lerp(fx, 0.02, sp.dangle); fy = lerp(fy, s * 0.05, sp.dangle); fz = lerp(fz, -0.17, sp.dangle)
      if (sp.stand > 0.001) {
        // standing: a spot on the page under the shoulder
        const pin = s < 0 ? sp.mantleW : 0, fw = lerp(0.04, 0.12, pin), lt = s * lerp(0.045, 0.028, pin)
        const c = Math.cos(sp.th), sn = Math.sin(sp.th), gx = sp.x + (c * fw + sn * lt) * S, gy = sp.y + (sn * fw - c * lt) * S
        v3.set(gx, -gy, 0).applyMatrix4(inv)
        fx = lerp(fx, v3.x, sp.stand); fy = lerp(fy, v3.y, sp.stand); fz = lerp(fz, v3.z, sp.stand)
      }
      solveLimb(hip, [fx, fy, fz], 0.09, 0.095, [-1, 0, -0.2], knee)
      const [kx, ky, kz, wx, wy, wz] = knee
      const pts = [hip, [lerp(hip[0], kx, 0.5), lerp(hip[1], ky, 0.5), lerp(hip[2], kz, 0.5)], [kx, ky, kz], [lerp(kx, wx, 0.25), lerp(ky, wy, 0.25), lerp(kz, wz, 0.25)], [lerp(kx, wx, 0.5), lerp(ky, wy, 0.5), lerp(kz, wz, 0.5)], [lerp(kx, wx, 0.75), lerp(ky, wy, 0.75), lerp(kz, wz, 0.75)], [wx, wy, wz + 0.006], [wx, wy, wz]]
      const radii = [0.03, 0.028, 0.022, 0.016, 0.0115, 0.011, 0.0105, 0.009]
      for (let q = 0; q < 8; q++) { L.leg.C[q * 3] = pts[q][0]; L.leg.C[q * 3 + 1] = pts[q][1]; L.leg.C[q * 3 + 2] = pts[q][2]; L.leg.W[q] = L.leg.H[q] = radii[q] }
      L.leg.build()
      // the foot: level with the page when standing, with the body otherwise
      L.foot.position.copy(v3.set(wx, wy, wz).applyMatrix4(rig.matrixWorld))
      L.foot.scale.setScalar(S)
      L.foot.quaternion.copy(qb).slerp(qa, sp.stand)
      // toes: three forward, one back; spread to strike, curled round a fly, flat when standing
      const spread = Math.max(sp.strike * (sp.grip ? 0.2 : 1), sp.dangle * 0.6, sp.stand)
      const curl = sp.mode === "eat" ? (s < 0 ? 0.5 : 0.12) : sp.grip ? 1.1 : lerp(0.7, 0.12, spread)
      L.toes.forEach((T, k) => {
        const yaw = k === 3 ? Math.PI : (k - 1) * lerp(0.15, 0.42, spread) + s * 0.12
        let x = 0, y = 0, z = 0, pitch = lerp(0.5, sp.stand > 0.5 ? 0.04 : 0.15, spread)
        for (let q = 0; q < 6; q++) {
          T.C[q * 3] = x; T.C[q * 3 + 1] = y; T.C[q * 3 + 2] = z
          T.W[q] = T.H[q] = q < 4 ? 0.0085 - q * 0.0008 : q === 4 ? 0.0042 : 0.0008
          const len = q < 3 ? 0.017 : 0.012
          pitch += q < 3 ? curl * 0.25 : 0.7 + curl * 0.3
          x += Math.cos(yaw) * Math.cos(pitch) * len
          y += Math.sin(yaw) * Math.cos(pitch) * len
          z -= Math.sin(pitch) * len
        }
        T.build()
      })
    }

    root.updateMatrixWorld(true)
    stage.toPage(v3.set(0.14, 0, -0.01).applyMatrix4(headG.matrixWorld), beakAt)
    // the talons: where they would close, on the page and how high
    v3.setFromMatrixPosition(legs[0].foot.matrixWorld)
    v4.setFromMatrixPosition(legs[1].foot.matrixWorld)
    v3.add(v4).multiplyScalar(0.5)
    gripAt.x = v3.x; gripAt.y = -v3.y; gripAt.z = v3.z
  }

  // ---------------- a dropped feather ----------------
  function dropFeather() {
    const S = stage.S
    stage.toPage(v3.set(-0.05, 0.25, 0).applyMatrix4(rig.matrixWorld), page)
    drops.push({ x: page.x, y: page.y, h: sp.z, a: rand() * TAU, t: 0, rest: 0, s: S })
  }
  // a contour feather: a curved quill, the vane wider on one side, downy at the base
  function featherPath(ctx, w, l) {
    ctx.beginPath()
    ctx.moveTo(0, l * 0.28)
    ctx.bezierCurveTo(-w * 0.62, l * 0.2, -w * 0.62, -l * 0.28, w * 0.1, -l * 0.5)
    ctx.bezierCurveTo(w * 0.48, -l * 0.3, w * 0.44, l * 0.18, 0, l * 0.28)
  }
  function drawDrops(dt) {
    if (!drops.length) return
    const ctx = stage.fxB
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]
      d.t += dt
      if (d.h > 0) {
        d.h = Math.max(0, d.h - d.s * 0.32 * dt)
        d.x += Math.sin(d.t * 2.4) * d.s * 0.16 * dt
        d.y += d.s * 0.05 * dt
        d.a += Math.cos(d.t * 2.4) * 1.3 * dt
      } else d.rest += dt
      if (d.rest > 3) { drops.splice(i, 1); continue }
      const k = 1 + d.h / 2000, w = d.s * 0.075 * k, l = d.s * 0.2 * k // a touch bigger while high
      ctx.save()
      ctx.globalAlpha = 1 - smooth(2, 3, d.rest)
      // its shadow, off along the light like the bird's
      ctx.save()
      ctx.translate(d.x + 0.281 * d.h, d.y + 0.406 * d.h)
      ctx.rotate(d.a)
      ctx.fillStyle = `rgba(0,0,0,${0.22 - 0.12 * smooth(0, d.s, d.h)})`
      featherPath(ctx, w, l); ctx.fill()
      ctx.restore()
      ctx.translate(d.x, d.y)
      ctx.rotate(d.a)
      const g = ctx.createLinearGradient(0, l * 0.3, 0, -l * 0.5)
      g.addColorStop(0, "#8a6a4a"); g.addColorStop(0.25, "#4a3322"); g.addColorStop(1, "#24170e")
      featherPath(ctx, w, l)
      ctx.fillStyle = g; ctx.fill()
      // barbs, swept to the tip
      ctx.save(); ctx.clip()
      ctx.strokeStyle = "rgba(170,130,90,0.35)"; ctx.lineWidth = Math.max(0.6, w * 0.03)
      ctx.beginPath()
      for (let y = l * 0.25; y > -l * 0.5; y -= l * 0.06) { ctx.moveTo(0, y); ctx.lineTo(-w, y - w * 0.9); ctx.moveTo(0, y); ctx.lineTo(w, y - w * 0.9) }
      ctx.stroke(); ctx.restore()
      // the quill, pale, running past the vane at the base
      ctx.strokeStyle = "#e4d6c0"; ctx.lineWidth = Math.max(1, w * 0.07); ctx.lineCap = "round"
      ctx.beginPath(); ctx.moveTo(0, l * 0.5); ctx.quadraticCurveTo(-w * 0.12, 0, w * 0.1, -l * 0.48); ctx.stroke()
      ctx.restore()
    }
    stage.dirtyB = true
  }


  return {
    update(dt) {
      think(dt)
      pose()
      const S = stage.S
      fly.update(dt, sp.x, sp.y, !reduced && sp.mode !== "sleep")
      // a caught fly rides in the talons until it is eaten
      if (fly.held) { fly.x = sp.mode === "eat" ? sp.preyX : gripAt.x; fly.y = sp.mode === "eat" ? sp.preyY : gripAt.y }
      fly.under = fly.held // in its talons or under its foot, the catch is beneath the bird
      fly.draw(stage.time)
      drawDrops(dt)
      // light and shadow: the shadow falls down and right of the bird, further the higher it flies
      const z = sp.z, sx = sp.x + 0.281 * z, sy = sp.y + 0.406 * z
      stage.light(sx, sy, S * (0.42 + 0.36 * sp.open))
      stage.blob(sp.x, sp.y, S * 0.42, S * 0.34, sp.th, 0.4 * (1 - smooth(S * 0.18, S * 0.45, z)))
      stage.toPage(v3.set(0.05, 0, 0.22).applyMatrix4(rig.matrixWorld), page)
      stage.drawZ(page.x, page.y, sp.sleep, stage.time)
      // what to redraw: the bird as the camera sees it, and its shadow
      stage.toPage(v3.set(0, 0, 0).applyMatrix4(rig.matrixWorld), page)
      const k = stage.camera.position.z / Math.max(1, stage.camera.position.z - z)
      const r = S * (0.42 + 0.34 * sp.open + 0.1 * sp.displayW) * k, rs = S * (0.4 + 0.36 * sp.open)
      lastBox.x0 = Math.min(page.x - r, sx - rs); lastBox.x1 = Math.max(page.x + r, sx + rs)
      lastBox.y0 = Math.min(page.y - r, sy - rs); lastBox.y1 = Math.max(page.y + r, sy + rs)
    },
    box() {
      return lastBox
    },
    // poked: perched, it displays and screams; flying, it jinks and loses a feather
    poke() {
      if (sp.held) return
      if (FLYING.has(sp.mode)) {
        sp.jink = (rand() < 0.5 ? -1 : 1) * 0.9
        sp.flapT = 1.2
        sp.vz += stage.S * 0.9
        dropFeather()
      } else if (sp.mode === "eat") { sp.scream = 0.8; sp.displayW = 0.7 } // it mantles harder over its food and screams
      else { setMode("display"); sp.idleT = 0 }
    },
    lift(x, y) {
      sp.held = { ox: sp.x - x, oy: sp.y - y }
      setMode("held")
      sp.scream = 0.8
    },
    drop() {
      if (!sp.held) return
      sp.held = null
      sp.grip = fly.held
      setMode(sp.grip ? "carry" : "takeoff") // a catch it made in your hand, it takes off to eat
      sp.v = stage.S * 0.3
    },
    // pushed off a wall (stage.walls): where it means to land, and its meal, move with it
    shift(dx, dy) {
      sp.x += dx; sp.y += dy
      sp.lx += dx; sp.ly += dy
      sp.preyX += dx; sp.preyY += dy
    },
    dispose() {
      disposeTree(root)
      atlas.map.dispose()
      atlas.bump.dispose()
      featherDepth.dispose()
    },
    debug: sp,
    fly,
  }
}
