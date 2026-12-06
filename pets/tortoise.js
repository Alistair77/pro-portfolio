// The tortoise: an Indian star tortoise. A high domed shell, every plate
// raised into a knob and painted with gold star rays on black.
//
//   walk    it plods after the pointer on four stumpy legs, a foot at a time,
//           the shell rocking a little with each step.
//   look    its neck stretches out and the head follows you; it blinks
//           slowly and now and then chews on nothing.
//   hunt    a fly that lands nearby, or one you point at, gets stalked and
//           snapped up with a lunge of the neck.
//   poke    head and legs shoot into the shell and it drops with a thump;
//           after a moment it peeks out, looks around, and carries on.
//   carry   lift it and it paddles its legs in the air and looks about;
//           bring it to a fly and it snaps.
//   sleep   it draws everything in and sleeps inside its shell.
import { THREE, TAU, clamp, damp, angDiff, smooth, lerp, mulberry, solveLimb, Loft, blobGeometry, skinMaterial, disposeTree, createFly } from "./engine.js"

const SLEEP_AFTER = 12
const SL = 0.3, SW = 0.235, SH = 0.24 // shell half length, half width, dome height (units of S)
const REACH = 0.16 // how far the head moves out per unit of neck extension
const GAUGE = 5 // how square a plate's outline is: higher is sharper

// Plate centres in the top-down unit disk of the shell (a forward, b across):
// five vertebrals down the spine, four costals a side, a ring of marginals.
const PLATES = []
for (const a of [0.64, 0.32, 0, -0.32, -0.62]) PLATES.push([a, 0, 0])
for (const s of [1, -1]) for (const [a, b] of [[0.46, 0.56], [0.15, 0.64], [-0.17, 0.64], [-0.47, 0.56]]) PLATES.push([a, b * s, 1])
for (let k = 0; k < 24; k++) { const t = (k / 24) * TAU; PLATES.push([Math.cos(t) * 0.95, Math.sin(t) * 0.95, 2]) }

// The plate a point on the shell belongs to, and how far out across it the
// point is. The shader paints with the same sums, so the knobs and the stars line up.
function plateAt(a, b) {
  let d1 = 9, i1 = 0
  for (let i = 0; i < PLATES.length; i++) {
    const c = PLATES[i], d = Math.hypot((a - c[0]) * SL, (b - c[1]) * SW)
    if (d < d1) { d1 = d; i1 = i }
  }
  const c1 = PLATES[i1]
  // how far out across its plate the point is: 0 at the centre, 1 at the seams, on rounded
  // polygons (a soft max over the neighbours), so a pyramid's edges are rounded, not cut
  const qx = (a - c1[0]) * SL, qy = (b - c1[1]) * SW
  let sum = 0
  for (let j = 0; j < PLATES.length; j++) {
    if (j === i1) continue
    const dx = (PLATES[j][0] - c1[0]) * SL, dy = (PLATES[j][1] - c1[1]) * SW
    const r = (2 * (qx * dx + qy * dy)) / (dx * dx + dy * dy)
    if (r > 0) sum += Math.pow(r, GAUGE)
  }
  return { rel: Math.pow(sum, 1 / GAUGE), kind: c1[2] }
}

// A plate's knob in profile: a cone whose tip, the areola, is rounded off.
// 1 at the centre, 0 at the seam, where it meets its neighbour's cone in a V.
const R0 = 0.3, KN = Math.hypot(1, R0) - R0
const knob = (rel) => (Math.hypot(1, R0) - Math.hypot(Math.min(rel, 1), R0)) / KN

// Legs in the rig frame (x forward, y left, z up, units of S). Knees bend toward the pole.
const LEGS = []
for (const side of [1, -1])
  for (const b of [
    { hip: [0.13, 0.1, 0.09], foot: [0.21, 0.18, 0], pole: [0.1, 1, 0.6], l1: 0.09, l2: 0.1, r: 0.05 },
    { hip: [-0.14, 0.1, 0.09], foot: [-0.19, 0.18, 0], pole: [-0.1, 1, 0.5], l1: 0.085, l2: 0.09, r: 0.054 },
  ])
    LEGS.push({ ...b, side, hip: [b.hip[0], b.hip[1] * side, b.hip[2]], foot: [b.foot[0], b.foot[1] * side, 0], pole: [b.pole[0], b.pole[1] * side, b.pole[2]] })
const DIAGONAL = [3, 2, 1, 0]

const GLSL = /* glsl */ `
float sq(float x) { return x * x; }
const vec3 PL[${PLATES.length}] = vec3[](${PLATES.map((p) => `vec3(${p.map((v) => v.toFixed(4)).join(",")})`).join(",")});
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  float reg = pat.z;
  if (reg < 0.5) {
    if (pat.w < -0.02) { col = mix(uGold * 0.75, uInk, 0.25); rough = 0.6; return; } // underneath
    // shell: which plate, how far across it, the seam
    vec2 p = pat.xy, k = vec2(${SL}, ${SW});
    float d1 = 9.0, d2 = 9.0; vec3 c1 = vec3(0.0), c2 = vec3(0.0);
    for (int i = 0; i < ${PLATES.length}; i++) {
      float d = length((p - PL[i].xy) * k);
      if (d < d1) { d2 = d1; c2 = c1; d1 = d; c1 = PL[i]; } else if (d < d2) { d2 = d; c2 = PL[i]; }
    }
    float edge = (d2 * d2 - d1 * d1) / (2.0 * length((c2.xy - c1.xy) * k));
    vec2 q0 = (p - c1.xy) * k;
    float sum = 0.0;
    for (int j = 0; j < ${PLATES.length}; j++) {
      vec2 dd = (PL[j].xy - c1.xy) * k;
      float l2 = dot(dd, dd);
      if (l2 < 1e-6) continue;
      float r = 2.0 * dot(q0, dd) / l2;
      if (r > 0.0) sum += pow(r, ${GAUGE}.0);
    }
    float rel = pow(sum, 1.0 / ${GAUGE}.0);
    float id = fract(sin(dot(c1.xy, vec2(12.9898, 78.233))) * 43758.5453);
    // the star: a gold boss in the middle, rays running out to the seams
    vec2 q = (p - c1.xy) * k;
    float n = c1.z > 1.5 ? 3.0 : (c1.z > 0.5 ? 7.0 : 8.0);
    float turn = atan(q.y, q.x) / 6.2831 * n + id * 3.0 + (c1.z > 1.5 ? 0.5 : 0.0);
    float a = abs(fract(turn) - 0.5); // 0 on a ray
    float w = (0.0022 + 0.0042 * rel) / max(d1, 1e-3) / 6.2831 * n; // thin at the boss, wider at the seam
    float aa = length(fwidth(q)) / max(d1, 1e-3) / 6.2831 * n * 1.2; // not fwidth(turn): atan jumps
    float ray = 1.0 - smoothstep(w - aa, w + aa, a);
    float boss = 1.0 - smoothstep(0.25, 0.33, rel + 0.04 * sin(atan(q.y, q.x) * 3.0 + id * 6.0));
    if (c1.z > 1.5) boss *= 0.0;
    float gold = max(ray * smoothstep(0.12, 0.3, rel), boss);
    // growth rings: terraces stepping down the pyramid, crowding toward the seam
    float rings = sin(pow(rel, 0.8) * (c1.z > 1.5 ? 22.0 : 34.0));
    float ringAmt = smoothstep(0.28, 0.5, rel);
    float seam = 1.0 - smoothstep(0.002, 0.0065, edge);
    float grime = fbm(p * 9.0 + id * 7.0);
    vec3 o = mix(uInk, uGold * (0.82 + 0.3 * grime), gold);
    o *= 0.88 + 0.12 * rings * ringAmt * (1.0 - gold * 0.4);
    o *= 0.85 + 0.3 * grime * (1.0 - gold) + 0.1 * id;
    // cavities: the V between two pyramids and the low flanks of the dome sit in shade
    o *= (1.0 - 0.38 * smoothstep(0.6, 1.0, rel)) * mix(0.62, 1.0, smoothstep(0.0, 0.5, pat.w));
    o = mix(o, uInk * 0.35, seam);
    col = o;
    bump = rings * 0.14 * ringAmt - seam * 0.9 + grime * 0.2;
    rough = mix(0.5, 0.4, gold) + 0.3 * seam;
    return;
  }
  if (reg > 3.5 && reg < 4.5) {
    // eye: dark and glassy, a lid sliding down over it
    float r = length(pat.xy);
    vec3 e = mix(vec3(0.008), vec3(0.09, 0.05, 0.02), smoothstep(0.5, 0.95, r));
    float lid = step(mix(1.1, -1.1, uLid), pat.y);
    col = mix(e, uSkin * 0.8, lid);
    rough = mix(0.08, 0.6, lid);
    return;
  }
  // skin: big scales on the legs, small ones on the head, smaller on the neck;
  // the crown of the head is covered in a few broad shields
  float s = reg > 4.5 ? 1.6 : reg > 2.5 ? 3.0 : (reg > 1.5 ? 2.2 : 2.4);
  vec2 cp = vec2(pat.x * 40.0 / s, pat.y * 3.0 / s * 2.0);
  bool crown = reg > 2.5 && reg < 3.5 && cos(pat.y) > 0.4 && pat.x > -0.5;
  if (crown) cp = vec2(pat.x * 4.2, pat.y * 2.4);
  vec3 c = cells(cp, 0.7);
  float dome = 1.0 - smoothstep(0.0, crown ? 0.9 : 0.6, c.x);
  float gap = 1.0 - smoothstep(0.0, crown ? 0.045 : 0.1, c.y - c.x);
  vec3 o = uSkin * (0.85 + 0.3 * c.z);
  o = mix(o, uInk * 1.4, step(crown ? 0.8 : 0.88, c.z) * (crown ? 0.45 : 0.6)); // dark scales here and there, a few blotches on the crown
  o *= 0.82 + 0.28 * dome;
  o = mix(o, uInk, gap * 0.5);
  if (reg > 4.5) {
    // the neck: loose skin gathered in rings of folds
    float f = sin(pat.x * 78.0 + 1.2 * sin(pat.y * 2.0 + pat.x * 11.0));
    float crease = smoothstep(0.55, 1.0, f);
    o *= 1.0 - 0.28 * crease;
    dome = dome * 0.6 + 0.4 * (1.0 - crease);
  }
  if (reg > 2.5 && pat.w > 0.62) { o = mix(uHorn, uHorn * 1.6, smoothstep(0.62, 0.95, pat.w)); dome = 1.0; gap = 0.0; } // the beak
  if (reg > 1.5 && reg < 2.5 && pat.w > 0.5) { float nail = smoothstep(0.5, 0.75, pat.w) * smoothstep(0.45, 0.8, abs(sin(pat.y * 3.0))); o = mix(o, uHorn * 0.7, nail); dome = mix(dome, 1.0, nail); gap *= 1.0 - nail; } // claws
  col = o;
  bump = dome * 0.7 - gap * 0.6;
  rough = 0.7;
}
`

export default function tortoise(stage, at) {
  const rand = mulberry(0x7027)
  const reduced = stage.reduced
  const root = new THREE.Group()
  stage.scene.add(root)
  const body = new THREE.Group()
  body.rotation.order = "ZYX"
  root.add(body)
  const rig = new THREE.Group()
  body.add(rig)
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace)
  const U = { uGold: { value: srgb(0.97, 0.78, 0.32) }, uInk: { value: srgb(0.055, 0.042, 0.032) }, uSkin: { value: srgb(0.74, 0.58, 0.3) }, uHorn: { value: srgb(0.22, 0.17, 0.11) }, uLid: { value: 0 } }
  // a waxy coat on the shell (and the eyes) that follows every ring; the dry skin stays matte
  const skin = skinMaterial({ uniforms: U, glsl: GLSL, bump: 0.5, coatBump: true, physical: { roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.28 } })

  // ---------------- shell ----------------
  const shellGeo = blobGeometry(176, 124, (x, y, z, out) => {
    const a = x, b = -z, c = y // a forward, b across, c up
    let X, Y, Z
    if (c >= 0) {
      X = a * SL; Y = b * SW; Z = Math.pow(c, 0.85) * SH
      // every plate rises into a pyramid, the rim plates only a little
      const pl = plateAt(a, b)
      const kh = (pl.kind === 2 ? 0.007 : 0.036) * knob(pl.rel)
      const nx = a / SL, ny = b / SW, nz = c / SH, nl = Math.hypot(nx, ny, nz) || 1
      X += (nx / nl) * kh; Y += (ny / nl) * kh; Z += (nz / nl) * kh
      // the marginal plates flare out a touch, most at the back
      const flare = 1 + (0.035 + 0.03 * smooth(0, -1, a)) * smooth(0.3, 0, c)
      X *= flare; Y *= flare
    } else {
      const k = 1 - 0.05 * smooth(0, -0.4, c)
      X = a * SL * k; Y = b * SW * k; Z = c * 0.035
    }
    out.p[0] = X; out.p[1] = Y; out.p[2] = Z
    out.pat[0] = a; out.pat[1] = b; out.pat[2] = 0; out.pat[3] = c
  })
  const shell = new THREE.Mesh(shellGeo, skin)
  shell.castShadow = true
  rig.add(shell)

  // ---------------- legs, feet, neck, head, tail ----------------
  const legLofts = LEGS.map(() => { const l = new Loft(8, 14, { material: skin, region: 1 }); l.up = [1, 0, 0]; rig.add(l.mesh); return l })
  const footGeo = blobGeometry(20, 14, (x, y, z, out) => {
    out.p[0] = x * 0.05 + 0.012; out.p[1] = y * 0.052; out.p[2] = z * 0.022 + 0.016
    out.pat[0] = x; out.pat[1] = Math.atan2(y, z); out.pat[2] = 2; out.pat[3] = x
  })
  const feet = LEGS.map(() => { const m = new THREE.Mesh(footGeo, skin); m.castShadow = true; rig.add(m); return m })
  const legRest = LEGS.map((L) => ({
    dir: new THREE.Vector3(L.foot[0] - L.hip[0], L.foot[1] - L.hip[1], L.foot[2] - L.hip[2]).normalize(),
    pole: new THREE.Vector3(...L.pole).normalize(),
  }))
  // the neck: thick, loose and folded, region 5
  const neck = new Loft(12, 18, { material: skin, region: 5 })
  rig.add(neck.mesh)
  const headG = new THREE.Group()
  headG.rotation.order = "ZYX"
  rig.add(headG)
  // The head: a blunt wedge, widest at the temples, its crown flat and plated,
  // a horny beak at the front; the eyes sit on the sides, toward the snout.
  const headShape = (x, y, z, out) => {
    const n = x > 0 ? 2.6 : 2.1
    const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), n)), 1 / n) / Math.max(1e-3, Math.sqrt(Math.max(0, 1 - x * x)))
    const u = (x + 1) / 2 // 0 at the back of the skull, 1 at the snout
    const wide = (1 - 0.4 * Math.pow(smooth(0.4, 1, u), 1.3)) * (0.9 + 0.1 * smooth(0, 0.35, u))
    const Z = z * k
    out[0] = x * 0.06 + 0.052
    out[1] = y * k * 0.043 * wide
    out[2] = Z > 0 ? Math.pow(Z, 0.8) * 0.031 * (1 - 0.3 * smooth(0.55, 1, u)) : Z * 0.02
    return out
  }
  const hp = [0, 0, 0]
  const headGeo = blobGeometry(48, 34, (x, y, z, out) => {
    headShape(x, y, z, hp)
    out.p[0] = hp[0]; out.p[1] = hp[1]; out.p[2] = hp[2]
    out.pat[0] = x; out.pat[1] = Math.atan2(y, z); out.pat[2] = 3; out.pat[3] = x * 0.6 + (z < -0.1 ? 0.45 : 0) // the beak is low at the front
  })
  const head = new THREE.Mesh(headGeo, skin)
  head.castShadow = true
  headG.add(head)
  const jawPivot = new THREE.Group()
  jawPivot.position.set(0.02, 0, -0.014)
  headG.add(jawPivot)
  const jawGeo = blobGeometry(20, 12, (x, y, z, out) => {
    out.p[0] = x * 0.05 + 0.038; out.p[1] = y * 0.03 * (1 - 0.3 * smooth(-0.5, 1, x)); out.p[2] = z * 0.011
    out.pat[0] = x; out.pat[1] = Math.atan2(y, z); out.pat[2] = 3; out.pat[3] = x * 0.6 + 0.4
  })
  jawPivot.add(new THREE.Mesh(jawGeo, skin))
  const eyeGeo = blobGeometry(16, 12, (x, y, z, out) => {
    const X = y, Y = -x, Z = z // front of the eye on +x
    out.p[0] = X * 0.0125; out.p[1] = Y * 0.0125; out.p[2] = Z * 0.0125
    out.pat[0] = Y; out.pat[1] = Z; out.pat[2] = 4; out.pat[3] = X
  })
  for (const side of [1, -1]) {
    const d = new THREE.Vector3(0.45, side * 0.86, 0.3).normalize()
    headShape(d.x, d.y, d.z, hp)
    const e = new THREE.Mesh(eyeGeo, skin)
    e.position.set(hp[0] - 0.002, hp[1] - side * 0.005, hp[2] - 0.002) // half sunk in: the outer cap bulges from the side of the head
    e.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.4, side, 0.3).normalize())
    headG.add(e)
  }
  const tail = new Loft(6, 10, { material: skin, region: 1 })
  rig.add(tail.mesh)

  // ---------------- state ----------------
  const fly = createFly(stage, rand)
  const S0 = stage.S
  const sp = {
    x: stage.W * 0.12, y: stage.H + S0 * 0.5, vx: 0, vy: 0, th: -Math.PI / 2, z: 0, vz: 0, roll: 0, pitch: 0,
    mode: reduced ? "idle" : "enter", t: 0, idleT: 0, sleep: 0, gait: 0,
    ext: 1, legsIn: 0, zc: 0.075, headYaw: 0, headPitch: 0, lookX: 0, lookY: 0,
    blink: 0, nextBlink: 3, chew: 0, gape: 0, snap: null, gulp: 0, shyT: 0, peekT: 0, held: null, ix: 0, iy: 0,
  }
  if (reduced) { sp.x = stage.W - S0 * 0.8; sp.y = stage.H - S0 * 0.7; sp.th = -2.4 }
  if (at) { sp.x = at.x; sp.y = at.y; sp.th = at.th; sp.mode = "idle" } // out of a transform: at rest where the last pet was
  const enter = { x: stage.W * 0.24, y: stage.H * 0.7 }
  const legs = LEGS.map(() => ({ fx: 0, fy: 0, fz: 0, sx: 0, sy: 0, t: 0, stepping: false, dur: 0.4 }))
  const homes = new Float32Array(8)
  const homeOf = (i, lead) => {
    const L = LEGS[i], S = stage.S, c = Math.cos(sp.th), s = Math.sin(sp.th)
    homes[i * 2] = sp.x + (L.foot[0] * c + L.foot[1] * s) * S + sp.vx * lead
    homes[i * 2 + 1] = sp.y + (L.foot[0] * s - L.foot[1] * c) * S + sp.vy * lead
  }
  for (let i = 0; i < 4; i++) { homeOf(i, 0); legs[i].fx = homes[i * 2]; legs[i].fy = homes[i * 2 + 1] }

  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), qT = new THREE.Quaternion()
  const inv = new THREE.Matrix4()
  const knee = [0, 0, 0, 0, 0, 0]
  const page = { x: 0, y: 0 }, mouth = { x: 0, y: 0 }

  // ---------------- behaviour ----------------
  function think(dt) {
    const S = stage.S, p = stage.ptr, h = sp.held
    sp.t += dt
    const moved = p.has && stage.time - p.lastMove < 0.25
    const still = stage.time - p.lastMove
    const want = fly.on && fly.wanted > 0 // you are pointing at it
    let tx = p.has ? p.x : sp.x, ty = p.has ? p.y : sp.y
    let stop = p.tour ? S * 0.12 : S * 0.6 // it stops short, so its head can reach out toward you (but onto a spot it visits)

    if (h) {
      // carried: it hangs from your hand, legs paddling
      const ox = sp.x, oy = sp.y, k = damp(14, dt)
      sp.x += (stage.grab.x + h.ox - sp.x) * k
      sp.y += (stage.grab.y + h.oy - sp.y) * k
      sp.vx = (sp.x - ox) / Math.max(dt, 1e-3)
      sp.vy = (sp.y - oy) / Math.max(dt, 1e-3)
      // near a fly it paddles round to face it, then snaps
      if (fly.on && Math.hypot(fly.x - sp.x, fly.y - sp.y) < S * 1.4) sp.th += clamp(angDiff(sp.th, Math.atan2(fly.y - sp.y, fly.x - sp.x)), -2.2 * dt, 2.2 * dt)
      if (fly.on && !fly.held && !sp.snap && Math.hypot(fly.x - mouth.x, fly.y - mouth.y) < S * 0.25) sp.snap = { t: 0 }
    } else if (sp.mode === "enter") {
      tx = enter.x; ty = enter.y; stop = S * 0.05
      if (Math.hypot(tx - sp.x, ty - sp.y) < S * 0.15 || sp.t > 9) { sp.mode = "idle"; sp.idleT = 0 }
    } else if (reduced) {
      tx = sp.x; ty = sp.y
    } else if (sp.mode === "shy") {
      // in the shell after a poke: wait, peek, then come out
      sp.shyT -= dt
      if (sp.shyT <= 0) { sp.mode = "idle"; sp.idleT = 0; sp.peekT = 1.1 }
    } else if (sp.mode === "sleep") {
      if (moved && Math.hypot(p.x - sp.ix, p.y - sp.iy) > 6) { sp.mode = "idle"; sp.idleT = 0; sp.peekT = 1.4 }
    } else if ((want || (fly.catchable() && still > 1.4)) && !sp.snap && sp.gulp <= 0) {
      sp.mode = "hunt"
    } else if (sp.mode === "hunt" && (!fly.on || (moved && !want))) {
      sp.mode = "walk"
    }
    const shy = sp.mode === "shy" || sp.mode === "sleep"

    if (sp.mode === "hunt" && !h) {
      // walk up until the mouth is nearly there, then lunge
      tx = fly.x; ty = fly.y; stop = S * 0.32
      if (Math.hypot(fly.x - mouth.x, fly.y - mouth.y) < S * 0.15 && fly.catchable() && !sp.snap) sp.snap = { t: 0 }
    }

    const go = stage.clear(tx, ty) // never onto the pet picker
    tx = go.x; ty = go.y
    const dx = tx - sp.x, dy = ty - sp.y, dist = Math.hypot(dx, dy)
    if (sp.mode === "idle" && !reduced && sp.peekT <= 0 && (dist > S * 1.0 || (moved && dist > stop * 1.15))) { sp.mode = "walk"; sp.idleT = 0 }
    const walking = !h && (sp.mode === "walk" || sp.mode === "enter" || sp.mode === "hunt") && !sp.snap
    if (walking && dist > stop) {
      const head = Math.atan2(dy, dx), err = angDiff(sp.th, head)
      let go = Math.min(S * 0.3, (dist - stop) * 1.3)
      go *= clamp(Math.cos(err) * 1.4, 0.1, 1) // big turns mostly on the spot
      sp.vx += (Math.cos(sp.th) * go - sp.vx) * damp(2.2, dt)
      sp.vy += (Math.sin(sp.th) * go - sp.vy) * damp(2.2, dt)
      sp.th += clamp(err, -1.3 * dt, 1.3 * dt)
    } else if (!h) {
      sp.vx += (0 - sp.vx) * damp(6, dt)
      sp.vy += (0 - sp.vy) * damp(6, dt)
      if (sp.mode === "walk" && !moved && dist <= stop + S * 0.05) { sp.mode = "idle"; sp.idleT = 0 }
    }
    if (!h) { sp.x += sp.vx * dt; sp.y += sp.vy * dt }
    const speed = h ? 0 : Math.hypot(sp.vx, sp.vy)
    sp.gait += (speed * dt) / (S * 0.3)

    // idle: face the pointer, chew now and then, nod off in the end
    if (sp.mode === "idle") {
      sp.idleT += dt
      if (p.has && !reduced) {
        const err = angDiff(sp.th, Math.atan2(p.y - sp.y, p.x - sp.x))
        if (Math.abs(err) > 1.0) sp.th += clamp(err, -0.6 * dt, 0.6 * dt)
      }
      if (sp.chew <= 0 && rand() < dt * 0.06) sp.chew = 1.4
      if (!reduced && sp.idleT > SLEEP_AFTER && !fly.on) { sp.mode = "sleep"; sp.ix = p.x; sp.iy = p.y }
    }
    sp.peekT = Math.max(0, sp.peekT - dt)

    // in and out of the shell: fast in, slow out, a peek first
    sp.legsIn += ((shy || sp.peekT > 0.3 ? 1 : 0) - sp.legsIn) * damp(sp.mode === "shy" ? 16 : sp.mode === "sleep" ? 1.5 : 3, dt)
    let extTo = shy ? 0 : sp.peekT > 0 ? 0.35 : 1
    if (sp.snap) {
      // the lunge reaches as far as the fly is: the mouth moves REACH S per unit of ext along the neck
      if (sp.snap.e === undefined) {
        const a = sp.th - sp.headYaw * smooth(0.1, 0.6, sp.ext)
        const along = fly.on ? (fly.x - mouth.x) * Math.cos(a) + (fly.y - mouth.y) * Math.sin(a) : S * 0.05
        sp.snap.e = clamp(sp.ext + along / (S * REACH), 0.6, 1.7)
      }
      extTo = sp.snap.t < 0.12 ? sp.snap.e : 1
    }
    sp.ext += (extTo - sp.ext) * damp(sp.mode === "shy" ? 18 : sp.snap ? 22 : sp.mode === "sleep" ? 1.5 : 3.5, dt)
    sp.zc += (lerp(0.075, 0.036, sp.legsIn) - sp.zc) * damp(sp.mode === "shy" ? 22 : 4, dt)
    sp.sleep += ((sp.mode === "sleep" ? 1 : 0) - sp.sleep) * damp(sp.mode === "sleep" ? 0.8 : 5, dt)

    // the snap: lunge, shut the beak, chew
    const sn = sp.snap
    if (sn) {
      sn.t += dt
      if (sn.t > 0.1 && !sn.shut) { sn.shut = true; if (fly.on && Math.hypot(fly.x - mouth.x, fly.y - mouth.y) < S * 0.12) fly.held = true }
      if (sn.t > 0.45) {
        if (fly.held) { fly.eaten(); sp.gulp = 1; sp.chew = 1.6 }
        sp.snap = null
        if (sp.mode === "hunt") { sp.mode = "idle"; sp.idleT = 0 }
      }
    }
    sp.gulp = Math.max(0, sp.gulp - dt)
    sp.chew = Math.max(0, sp.chew - dt)
    const gapeTo = sn ? (sn.t < 0.1 ? 1 : 0) : sp.chew > 0 ? 0.35 * Math.max(0, Math.sin(sp.chew * 16)) : 0
    sp.gape += (gapeTo - sp.gape) * damp(26, dt)

    // what it looks at
    let lx = p.has ? p.x : sp.x + Math.cos(sp.th) * S, ly = p.has ? p.y : sp.y + Math.sin(sp.th) * S
    if (fly.on && (sp.mode === "hunt" || sn || (h && Math.hypot(fly.x - sp.x, fly.y - sp.y) < S * 1.3))) { lx = fly.x; ly = fly.y }
    else if (sp.peekT > 0) { const a = sp.th + Math.sin(sp.t * 2.2) * 0.8; lx = sp.x + Math.cos(a) * S; ly = sp.y + Math.sin(a) * S }
    sp.lookX += (lx - sp.lookX) * damp(6, dt)
    sp.lookY += (ly - sp.lookY) * damp(6, dt)

    // carried it swings under your hand; walking, the shell rocks with the steps
    const lat = -Math.sin(sp.th) * sp.vx + Math.cos(sp.th) * sp.vy, lon = Math.cos(sp.th) * sp.vx + Math.sin(sp.th) * sp.vy
    const walkAmt = clamp(speed / (S * 0.3), 0, 1)
    sp.roll += ((h ? clamp(-lat / (S * 5), -0.4, 0.4) : Math.sin(sp.gait * TAU) * 0.035 * walkAmt) - sp.roll) * damp(4, dt)
    sp.pitch += ((h ? clamp(lon / (S * 6), -0.3, 0.3) : 0) - sp.pitch) * damp(4, dt)
    sp.vz += (((h ? S * 0.3 : 0) - sp.z) * 150 - sp.vz * 12) * dt
    sp.z += sp.vz * dt

    sp.nextBlink -= dt
    if (sp.nextBlink <= 0 && !shy) { sp.blink = 0.3; sp.nextBlink = 3.5 + rand() * 4 }
    sp.blink = Math.max(0, sp.blink - dt)
  }

  function stepLegs(dt) {
    const S = stage.S, speed = Math.hypot(sp.vx, sp.vy)
    if (sp.held) {
      // paddling in the air, diagonal pairs together
      for (let i = 0; i < 4; i++) {
        homeOf(i, 0)
        const g = legs[i], ph = sp.t * 7 + (i === 0 || i === 3 ? 0 : Math.PI)
        g.fx = homes[i * 2] + Math.cos(ph) * S * 0.07
        g.fy = homes[i * 2 + 1] + Math.sin(ph) * S * 0.04
        g.fz = 0; g.stepping = false
      }
      return
    }
    let stepping = 0
    const errs = [0, 0, 0, 0]
    for (let i = 0; i < 4; i++) {
      homeOf(i, 0.2)
      const g = legs[i]
      errs[i] = Math.hypot(g.fx - homes[i * 2], g.fy - homes[i * 2 + 1])
      if (errs[i] > S * 0.5) { g.fx = homes[i * 2]; g.fy = homes[i * 2 + 1]; g.stepping = false; errs[i] = 0 }
      if (g.stepping) stepping++
    }
    const allow = speed > S * 0.25 ? 2 : 1
    if (stepping < allow && sp.legsIn < 0.5) {
      let best = -1, be = (speed > S * 0.03 ? 0.05 : 0.02) * S
      for (let i = 0; i < 4; i++) {
        if (legs[i].stepping) continue
        if (stepping === 1 && !legs[DIAGONAL[i]].stepping) continue
        if (errs[i] > be) { be = errs[i]; best = i }
      }
      if (best >= 0) {
        const g = legs[best]
        g.stepping = true; g.t = 0; g.sx = g.fx; g.sy = g.fy
        g.dur = clamp(0.4 - (speed / S) * 0.4, 0.26, 0.4)
      }
    }
    for (let i = 0; i < 4; i++) {
      const g = legs[i]
      if (!g.stepping) { g.fz += (0 - g.fz) * damp(20, dt); continue }
      g.t += dt / g.dur
      const f = Math.min(1, g.t), e = f * f * (3 - 2 * f)
      g.fx = g.sx + (homes[i * 2] - g.sx) * e
      g.fy = g.sy + (homes[i * 2 + 1] - g.sy) * e
      g.fz = Math.sin(Math.PI * f) * S * 0.05
      if (f >= 1) { g.stepping = false; g.fz = 0 }
    }
  }

  function pose(dt) {
    const S = stage.S
    body.position.set(sp.x, -sp.y, sp.z)
    body.rotation.set(sp.roll, sp.pitch, -sp.th)
    rig.scale.setScalar(S)
    const bob = Math.abs(Math.sin(sp.gait * Math.PI)) * 0.004
    shell.position.z = sp.zc + bob
    root.updateMatrixWorld(true)
    inv.copy(rig.matrixWorld).invert()
    const lift = sp.zc - 0.075 + bob // hips ride with the shell

    // legs: feet in page space, IK in the rig frame; pulled in, they fold up under the shell
    const tuck = smooth(0, 1, sp.legsIn)
    for (let i = 0; i < 4; i++) {
      const L = LEGS[i], g = legs[i], lf = legLofts[i]
      v3.set(g.fx, -g.fy, g.fz).applyMatrix4(inv)
      const hip = [L.hip[0], L.hip[1], L.hip[2] + lift]
      const foot = [lerp(v3.x, L.hip[0] * 0.9, tuck), lerp(v3.y, L.hip[1] * 0.75, tuck), lerp(v3.z, 0.03, tuck)]
      v4.set(foot[0] - hip[0], foot[1] - hip[1], foot[2] - hip[2]).normalize()
      qT.setFromUnitVectors(legRest[i].dir, v4)
      const pole = v4.copy(legRest[i].pole).applyQuaternion(qT)
      const k = 1 - 0.45 * tuck // pulled in, the leg folds short
      solveLimb(hip, foot, L.l1 * k, L.l2 * k, [pole.x, pole.y, pole.z], knee)
      const kx = knee[0], ky = knee[1], kz = knee[2], wx = knee[3], wy = knee[4], wz = knee[5]
      const pts = [
        [hip[0] * 0.8, hip[1] * 0.8, hip[2] + 0.01], hip,
        [lerp(hip[0], kx, 0.5), lerp(hip[1], ky, 0.5), lerp(hip[2], kz, 0.5)], [kx, ky, kz],
        [lerp(kx, wx, 0.35), lerp(ky, wy, 0.35), lerp(kz, wz, 0.35)], [lerp(kx, wx, 0.7), lerp(ky, wy, 0.7), lerp(kz, wz, 0.7)],
        [wx, wy, wz + 0.02], [wx, wy, wz + 0.012],
      ]
      const r = L.r * (1 - 0.25 * tuck), radii = [r * 1.15, r * 1.12, r * 1.05, r, r * 0.92, r * 0.85, r * 0.78, r * 0.6]
      for (let q = 0; q < 8; q++) { lf.C[q * 3] = pts[q][0]; lf.C[q * 3 + 1] = pts[q][1]; lf.C[q * 3 + 2] = pts[q][2]; lf.W[q] = lf.H[q] = radii[q] }
      lf.build()
      // the foot: a scaly pad pointing away from the body, claws at the front
      const f = feet[i]
      f.position.set(wx, wy, Math.max(0, wz - 0.016))
      f.rotation.set(0, 0, Math.atan2(wy - hip[1] * 0.5, wx - hip[0] * 0.5))
      f.scale.setScalar(1 - 0.3 * tuck)
    }

    // neck and head: out toward what it looks at, or drawn back into the shell
    const yawTo = clamp(angDiff(sp.th, Math.atan2(sp.lookY - sp.y, sp.lookX - sp.x)), -1.0, 1.0)
    sp.headYaw += (-yawTo - sp.headYaw) * damp(5, dt)
    const pitchTo = sp.sleep > 0.5 ? -0.2 : sp.snap ? -0.15 : 0.12 + Math.sin(sp.t * 0.9) * 0.05
    sp.headPitch += (pitchTo - sp.headPitch) * damp(4, dt)
    const e = sp.ext
    const yaw = sp.headYaw * smooth(0.1, 0.6, e)
    const bx = 0.18, bz = sp.zc + 0.045 + bob
    const reach = 0.02 + REACH * e
    const jx = bx + Math.cos(yaw) * reach, jy = Math.sin(yaw) * reach, jz = bz + Math.sin(sp.headPitch) * reach * 0.8
    for (let k = 0; k < 12; k++) {
      const u = k / 11, w = smooth(0, 1, u)
      // the neck leaves the shell low and straight, then rises and bends toward the head;
      // thick at the base, its loose skin bunching up as it pulls in
      neck.C[k * 3] = lerp(bx - 0.1, jx, u)
      neck.C[k * 3 + 1] = lerp(0, jy, w)
      neck.C[k * 3 + 2] = lerp(bz - 0.015, jz, w) + Math.sin(Math.PI * u) * 0.014 * e
      neck.W[k] = lerp(0.045, 0.037, u) * (1 + 0.06 * Math.sin(u * 40) * (1 - e * 0.7))
      neck.H[k] = neck.W[k] * 0.86
    }
    neck.build()
    headG.position.set(jx, jy, jz)
    headG.rotation.set(0, -sp.headPitch, yaw * 1.15)
    jawPivot.rotation.y = sp.gape * 0.45
    U.uLid.value = Math.max(sp.sleep, 1 - smooth(0.15, 0.5, e), sp.blink > 0 ? Math.sin((sp.blink / 0.3) * Math.PI) : 0)

    // a stub of a tail
    for (let k = 0; k < 6; k++) {
      const u = k / 5
      tail.C[k * 3] = -0.24 - u * 0.09 * (1 - 0.6 * tuck); tail.C[k * 3 + 1] = Math.sin(sp.gait * TAU) * 0.01 * u; tail.C[k * 3 + 2] = (sp.zc + 0.02) * (1 - u) + 0.008
      tail.W[k] = tail.H[k] = 0.022 * (1 - u * 0.85)
    }
    tail.build()
    root.updateMatrixWorld(true)
    stage.toPage(v3.set(0.11, 0, -0.012).applyMatrix4(headG.matrixWorld), mouth)
  }

  return {
    update(dt) {
      think(dt)
      stepLegs(dt)
      pose(dt)
      const S = stage.S
      fly.update(dt, sp.x, sp.y, !reduced && sp.mode !== "enter" && sp.mode !== "sleep")
      // a held fly rides in the beak
      if (fly.held) { stage.toPage(v3.set(0.112, 0, -0.008).applyMatrix4(headG.matrixWorld), page); fly.x = page.x; fly.y = page.y }
      fly.draw(stage.time)
      stage.light(sp.x, sp.y, S * 0.95)
      stage.blob(sp.x, sp.y, S * 0.72, S * 0.58, sp.th, 0.5 * (1 - sp.z / (S * 0.45)))
      stage.toPage(v3.set(0.05, 0, 0.32).applyMatrix4(rig.matrixWorld), page)
      stage.drawZ(page.x, page.y, sp.sleep, stage.time)
    },
    box() {
      const r = stage.S * 0.8
      return { x0: sp.x - r, x1: sp.x + r, y0: sp.y - r, y1: sp.y + r }
    },
    // poked: into the shell with a thump; out again after a while
    poke() {
      if (sp.held) return
      sp.mode = "shy"; sp.shyT = 2.2; sp.snap = null; sp.peekT = 0
      sp.vx = sp.vy = 0
    },
    lift(x, y) {
      sp.held = { ox: sp.x - x, oy: sp.y - y }
      sp.mode = "held"; sp.peekT = 0
    },
    drop() {
      if (!sp.held) return
      sp.held = null
      sp.mode = "idle"; sp.idleT = 0
      for (let i = 0; i < 4; i++) { homeOf(i, 0); legs[i].fx = homes[i * 2]; legs[i].fy = homes[i * 2 + 1]; legs[i].stepping = false }
    },
    dispose() {
      disposeTree(root)
    },
    debug: sp,
    fly,
  }
}
