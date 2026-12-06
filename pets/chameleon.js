// The chameleon: walks after the pointer on four IK legs and wears the colour
// of whatever it is standing on.
//
//   walk    the body eases after the pointer and turns to face where it is
//           going. Feet stay planted and step one at a time (two, diagonally,
//           when it hurries), with the stop-start, rocking gait chameleons have.
//           The tail swings against the body and half uncurls.
//   colour  it reads the page under its belly and the new colour runs down
//           the skin from head to tail. Bands deepen when it is excited.
//   eyes    two turrets move on their own: one follows you, the other looks
//           around in quick saccades. Both lock forward when it hunts.
//   hunt    leave the pointer alone while a fly is about, or point at the
//           fly, and it creeps into range, locks both eyes on the fly and
//           fires its tongue.
//   poke    it jumps, puffs itself up and flushes a bright display colour
//           (a different one each time), then fades back to camouflage.
//           Its tail whips out straight, then rolls up tight from the tip
//           like a watch spring, holds, and slowly lets go.
//   tail    prehensile, a fifth limb: it hangs in a loose coil at rest,
//           swings and half uncurls in the walk, and now and then, idling,
//           the chameleon stretches it out and rolls it back up from the tip.
//   carry   drag it and it dangles from your hand, legs paddling and tail
//           curled tight; bring it near a fly and it twists round and
//           tongues it.
//   sleep   after a while it settles, curls its tail tight, shuts its eyes and
//           turns pale, the way chameleons do at night. A move wakes it.
import { THREE, TAU, clamp, damp, angDiff, smooth, lerp, mulberry, solveLimb, camo, Loft, blobGeometry, skinMaterial, disposeTree, createFly } from "./engine.js"

const NB = 26 // body rings, neck to pelvis
const NT = 52 // tail rings
const SLEEP_AFTER = 9
const COIL = 2.9, STRETCH = 3.4 // seconds: the tail rolled up after a touch, and an idle stretch

// Legs in the rig frame (x forward, y left, z up, units of S): left front,
// left hind, right front, right hind. Knees bend toward the pole.
const LEGS = []
for (const side of [1, -1])
  for (const b of [
    { hip: [0.08, 0.05, 0.125], foot: [0.18, 0.168, 0], pole: [-0.65, 0.3, 0.7], l1: 0.12, l2: 0.135, yaw: 0.42, r: 0.033 },
    { hip: [-0.205, 0.046, 0.118], foot: [-0.275, 0.165, 0], pole: [0.6, 0.3, 0.75], l1: 0.13, l2: 0.13, yaw: 0.8, r: 0.037 },
  ])
    LEGS.push({ ...b, side, hip: [b.hip[0], b.hip[1] * side, b.hip[2]], foot: [b.foot[0], b.foot[1] * side, 0], pole: [b.pole[0], b.pole[1] * side, b.pole[2]], yaw: b.yaw * side })
const DIAGONAL = [3, 2, 1, 0]

const GLSL = /* glsl */ `
float sq(float x) { return x * x; }
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  float reg = pat.z, s = pat.x, th = pat.y;
  vec2 q;
  if (reg < 0.5) q = vec2(s * 64.0, th * 3.0);
  else if (reg < 1.5) q = vec2(pat.w * 6.0, th * 2.6);
  else if (reg < 2.5) q = vec2(s * 22.0, th * 1.6);
  else q = vec2(pat.w * 4.0, 0.0) + vec2(cos(th), sin(th)) * 1.4;
  vec3 c = cells(q, 0.85);
  float dome = 1.0 - smoothstep(0.0, 0.62, c.x);
  float gap = 1.0 - smoothstep(0.0, 0.09, c.y - c.x);
  bump = dome * 0.8 - gap * 0.5;
  float along = reg < 0.5 ? s : (reg < 1.5 ? 0.0 : (reg < 2.5 ? 0.3 : 0.03));
  vec3 base = mix(uA, uB, smoothstep(along - 0.12, along + 0.02, uWave * 1.15));
  vec3 dark = base * vec3(0.36, 0.4, 0.44);
  vec3 lite = mix(base, vec3(1.0, 0.97, 0.86), 0.52);
  float up = sin(th);
  float bands = 0.0, stripe = 0.0, belly = 0.0, mouth = 0.0;
  if (reg < 0.5) {
    float tail = smoothstep(0.32, 0.38, s);
    bands = smoothstep(0.2, 0.8, sin(s * 6.2831 * mix(10.0, 14.0, tail) + th * 0.5)) * smoothstep(-0.45, 0.3, up);
    stripe = exp(-sq((up - 0.3) / 0.13)) * (1.0 - tail) * smoothstep(0.02, 0.06, s);
    belly = 1.0 - smoothstep(-0.95, -0.5, up);
    // tubercles get bigger along the flank
    float big = 1.0 - smoothstep(0.0, 0.5, cells(vec2(s * 26.0, th * 1.3), 0.7).x);
    float dorsal = exp(-sq((th - 1.5708) / 0.2));
    bands = max(bands, dorsal * 0.5);
    bump += big * 0.6 * (1.0 - tail) * smoothstep(-0.6, 0.2, up);
  } else if (reg < 1.5) {
    mouth = (1.0 - smoothstep(0.0, 0.07, abs(abs(th) - 1.82))) * smoothstep(-0.45, 0.2, pat.w);
    stripe = exp(-sq((abs(th) - 1.25) / 0.16)) * smoothstep(0.1, -0.5, pat.w) * 0.7;
    bands = smoothstep(0.55, 1.0, sin(pat.w * 14.0 + abs(th) * 3.0)) * 0.35;
  } else if (reg < 2.5) {
    bands = smoothstep(0.4, 0.9, sin(s * 18.0)) * 0.45;
  } else {
    bands = smoothstep(0.78, 0.92, pat.w) * 0.9 + smoothstep(0.2, 1.0, sin(pat.w * 30.0)) * 0.25;
    bump += sin(pat.w * 30.0) * 0.25;
  }
  float spots = step(0.95, c.z) * dome * 0.6;
  float k = 0.68 + 0.32 * uMood;
  vec3 o = mix(base, dark, clamp(bands * k, 0.0, 1.0));
  o = mix(o, lite, clamp(max(stripe, spots) * (0.55 + 0.45 * uMood), 0.0, 1.0));
  o = mix(o, lite, belly * 0.45);
  o *= 0.8 + 0.3 * dome;
  o *= 1.0 - gap * 0.35;
  o = mix(o, base * 0.22, mouth);
  o = mix(o, vec3(0.86, 0.88, 0.76) * (0.8 + 0.2 * dome), uPale * 0.62);
  col = o;
  rough = mix(0.66, 0.36, dome);
}
`

export default function chameleon(stage, at) {
  const rand = mulberry(0xc4a3)
  const reduced = stage.reduced
  const root = new THREE.Group()
  stage.scene.add(root)
  const body = new THREE.Group()
  body.rotation.order = "ZYX"
  root.add(body)
  const rig = new THREE.Group()
  body.add(rig)

  const U = {
    uA: { value: new THREE.Color().setRGB(0.32, 0.55, 0.3, THREE.SRGBColorSpace) },
    uB: { value: new THREE.Color().setRGB(0.32, 0.55, 0.3, THREE.SRGBColorSpace) },
    uWave: { value: 1.2 },
    uPale: { value: 0 },
    uMood: { value: 0 },
  }
  const skin = skinMaterial({ uniforms: U, glsl: GLSL, bump: 0.45, physical: { roughness: 0.55, clearcoat: 0.22, clearcoatRoughness: 0.5 } })

  // ---------------- body, tail, legs, toes ----------------
  const trunk = new Loft(NB + NT, 24, { material: skin, region: 0 })
  rig.add(trunk.mesh)
  const legLofts = LEGS.map(() => {
    const l = new Loft(8, 12, { material: skin, region: 2, u0: 0, u1: 0.6 })
    l.up = [1, 0, 0]
    rig.add(l.mesh)
    return l
  })
  const toeLofts = LEGS.map(() => [0, 1].map(() => {
    const l = new Loft(5, 8, { material: skin, region: 2, u0: 0.6, u1: 1 })
    rig.add(l.mesh)
    return l
  }))
  const legRest = LEGS.map((L) => {
    const d = new THREE.Vector3(L.foot[0] - L.hip[0], L.foot[1] - L.hip[1], L.foot[2] + 0.016 - L.hip[2]).normalize()
    return { dir: d, pole: new THREE.Vector3(...L.pole).normalize() }
  })

  // ---------------- head and eyes ----------------
  const headGroup = new THREE.Group()
  headGroup.rotation.order = "ZYX"
  rig.add(headGroup)
  const headGeo = blobGeometry(48, 32, (x, y, z, out) => {
    let X = x, Y = y, Z = z
    const fr = smooth(-0.2, 1, X)
    Y *= (1 - 0.62 * fr * fr) * (1 + 0.16 * (1 - fr))
    Z *= 1 - 0.34 * fr * fr
    const top = Math.max(0, Z), back = 1 - smooth(-0.9, 0.7, X)
    Z += 1.0 * top * top * back // the casque, rising toward the back
    X -= 0.38 * top * top * back
    Y *= 1 - 0.45 * smooth(0.2, 1.1, Z) // narrowing to a ridge
    Y *= 1 - 0.1 * Math.exp(-(((z + 0.25) / 0.1) ** 2)) * smooth(-0.3, 0.9, X) // mouth groove
    if (Z < 0) Z *= 0.86
    out.p[0] = X * 0.126
    out.p[1] = Y * 0.08
    out.p[2] = Z * 0.075
    out.pat[0] = 0; out.pat[1] = Math.atan2(y, z); out.pat[2] = 1; out.pat[3] = x
  })
  const head = new THREE.Mesh(headGeo, skin)
  head.position.set(0.09, 0, 0)
  head.castShadow = true
  headGroup.add(head)

  const turretGeo = blobGeometry(28, 20, (x, y, z, out) => {
    const X = y, Y = -x, Z = z // apex on +x
    const a = Math.max(0, X)
    const r = 1 - 0.3 * a * a
    out.p[0] = X * (1 + 0.5 * a * a) * 0.05
    out.p[1] = Y * r * 0.05
    out.p[2] = Z * r * 0.05
    out.pat[0] = 0; out.pat[1] = Math.atan2(Z, Y); out.pat[2] = 3; out.pat[3] = X
  })
  const irisMat = new THREE.MeshPhysicalMaterial({ color: 0xc8922e, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 })
  const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0906, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 })
  const irisGeo = new THREE.SphereGeometry(0.015, 18, 14)
  const pupilGeo = new THREE.SphereGeometry(0.0098, 16, 12)
  const eyes = [1, -1].map((side) => {
    const g = new THREE.Group()
    g.position.set(0.09 + 0.022, side * 0.06, 0.03)
    headGroup.add(g)
    const turret = new THREE.Mesh(turretGeo, skin)
    turret.castShadow = true
    const iris = new THREE.Mesh(irisGeo, irisMat)
    iris.position.set(0.0703, 0, 0)
    const pupil = new THREE.Mesh(pupilGeo, pupilMat)
    pupil.position.set(0.0785, 0, 0)
    g.add(turret, iris, pupil)
    const rest = new THREE.Vector3(0.2, side, 0.12).normalize()
    g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), rest)
    return { side, g, iris, pupil, rest, wander: rest.clone(), next: 0 }
  })

  // ---------------- state ----------------
  const fly = createFly(stage, rand)
  const sp = {
    x: stage.W * 0.14, y: stage.H + stage.S * 0.7, vx: 0, vy: 0, th: -Math.PI / 2, z: 0, vz: 0, roll: 0,
    mode: reduced ? "idle" : "enter", t: 0, idleT: 0, sleep: 0, mood: 0, blink: 0, nextBlink: 2.5,
    gait: 0, bend: 0, turn: 0, sway: 0, swing: 0, curl: 1, rock: 0, rockT: 0, zc: 0.14,
    headYaw: 0, headPitch: 0, gulp: 0, lock: 0, ix: 0, iy: 0, sampleT: 0,
    held: null, pitch: 0, puff: 0, showT: 0, showK: 0, coilT: 0, stretchT: 0, tailN: 2,
  }
  if (reduced) { sp.x = stage.W - stage.S * 0.9; sp.y = stage.H - stage.S * 0.55; sp.th = -2.4 }
  if (at) { sp.x = at.x; sp.y = at.y; sp.th = at.th; sp.mode = "idle" } // out of a transform: at rest where the last pet was
  const enter = { x: stage.W * 0.22, y: stage.H * 0.72 }
  const legs = LEGS.map(() => ({ fx: 0, fy: 0, fz: 0, sx: 0, sy: 0, t: 0, stepping: false, dur: 0.24 }))
  const homes = new Float32Array(8)
  const tongue = { phase: 0, t: 0, ext: 0, tx: 0, ty: 0 }
  let colourKey = null

  const homeOf = (i, lead) => {
    const L = LEGS[i], S = stage.S, c = Math.cos(sp.th), s = Math.sin(sp.th), k = 1 - sp.sleep * 0.1
    const lx = L.foot[0] * k, ly = L.foot[1] * k
    homes[i * 2] = sp.x + (lx * c + ly * s) * S + sp.vx * lead
    homes[i * 2 + 1] = sp.y + (lx * s - ly * c) * S + sp.vy * lead
  }
  for (let i = 0; i < 4; i++) { homeOf(i, 0); legs[i].fx = homes[i * 2]; legs[i].fy = homes[i * 2 + 1] }

  // display colours a poke flushes, in turn: panther red, turquoise, sunflower, royal blue
  const SHOW = [[0.93, 0.3, 0.15], [0.08, 0.74, 0.68], [0.98, 0.76, 0.12], [0.2, 0.4, 0.96]]
  const setColour = (c) => {
    const key = c.map((v) => Math.round(v * 40)).join()
    if (key === colourKey) return
    colourKey = key
    // whatever is showing now becomes the old colour, and the new one runs down the body
    U.uA.value.lerp(U.uB.value, clamp(U.uWave.value, 0, 1))
    U.uB.value.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
    U.uWave.value = 0
  }

  // ---------------- behaviour ----------------
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), qT = new THREE.Quaternion(), X1 = new THREE.Vector3(1, 0, 0)
  const inv = new THREE.Matrix4()
  const knee = [0, 0, 0, 0, 0, 0]
  const page = { x: 0, y: 0 }
  const mouth = { x: 0, y: 0 }

  const shoot = (x, y) => { tongue.phase = 1; tongue.t = 0; tongue.tx = x; tongue.ty = y }

  function think(dt) {
    const S = stage.S, p = stage.ptr, h = sp.held
    sp.t += dt
    const moved = p.has && stage.time - p.lastMove < 0.25
    const still = stage.time - p.lastMove
    const want = fly.on && fly.wanted > 0 // you are pointing at it
    let tx = p.has ? p.x : sp.x, ty = p.has ? p.y : sp.y
    let stop = S * 0.05

    if (h) {
      // carried: it hangs from your hand, and twists round to tongue a fly in reach
      const ox = sp.x, oy = sp.y, k = damp(16, dt)
      sp.x += (stage.grab.x + h.ox - sp.x) * k
      sp.y += (stage.grab.y + h.oy - sp.y) * k
      sp.vx = (sp.x - ox) / Math.max(dt, 1e-3)
      sp.vy = (sp.y - oy) / Math.max(dt, 1e-3)
      tx = sp.x; ty = sp.y
      if (fly.on && !fly.held && Math.hypot(fly.x - sp.x, fly.y - sp.y) < S * 1.5) {
        const err = angDiff(sp.th, Math.atan2(fly.y - sp.y, fly.x - sp.x))
        sp.th += clamp(err, -3 * dt, 3 * dt)
        if (Math.abs(err) < 0.45 && tongue.phase === 0 && sp.gulp <= 0 && Math.hypot(fly.x - mouth.x, fly.y - mouth.y) < S * 0.95) shoot(fly.x, fly.y)
      }
    } else if (sp.mode === "enter") {
      tx = enter.x; ty = enter.y
      if (Math.hypot(tx - sp.x, ty - sp.y) < S * 0.12 || sp.t > 7) { sp.mode = "idle"; sp.idleT = 0 }
    } else if (reduced) {
      tx = sp.x; ty = sp.y
    } else if (sp.mode === "sleep") {
      if (moved && Math.hypot(p.x - sp.ix, p.y - sp.iy) > 6) {
        sp.mode = "walk"; sp.idleT = 0; sp.vz += S * 0.55; sp.mood = 1; sp.blink = 0
      }
    } else if ((want || (fly.catchable() && still > 1.4)) && tongue.phase === 0 && sp.gulp <= 0) {
      sp.mode = "hunt"
    } else if (sp.mode === "hunt" && (!fly.on || (moved && !want))) {
      sp.mode = "walk"; sp.lock = 0
    }

    if (sp.mode === "hunt") {
      const reach = S * 0.95
      const dx = fly.x - mouth.x, dy = fly.y - mouth.y, d = Math.hypot(dx, dy)
      if (d > reach * 0.9 && tongue.phase === 0) {
        // creep closer, stopping well short of the fly
        tx = fly.x - (dx / d) * reach * 0.65; ty = fly.y - (dy / d) * reach * 0.65; stop = S * 0.03
        sp.lock = 0
      } else {
        tx = sp.x; ty = sp.y
        const err = angDiff(sp.th, Math.atan2(fly.y - sp.y, fly.x - sp.x))
        sp.th += clamp(err, -1.6 * dt, 1.6 * dt)
        sp.lock += dt
        if (Math.abs(err) < 0.2 && sp.lock > (want ? 0.25 : 0.6) && tongue.phase === 0 && fly.catchable()) shoot(fly.x, fly.y)
      }
    }

    const go = stage.clear(tx, ty) // never onto the pet picker
    tx = go.x; ty = go.y
    const dx = tx - sp.x, dy = ty - sp.y, dist = Math.hypot(dx, dy)
    if (sp.mode === "idle" && (moved || dist > S * 0.18) && !reduced) { sp.mode = "walk"; sp.idleT = 0 }

    const walking = sp.mode === "walk" || sp.mode === "enter" || (sp.mode === "hunt" && sp.lock === 0)
    let speed = Math.hypot(sp.vx, sp.vy)
    const th0 = sp.th
    if (h) {
      // velocity comes from the hand
    } else if (walking && dist > stop) {
      const head = Math.atan2(dy, dx), err = angDiff(sp.th, head)
      let want = Math.min(S * 0.85, (dist - stop) * 2.2)
      want *= clamp(Math.cos(err) * 1.25, 0.12, 1) // big turns mostly on the spot
      want *= 0.62 + 0.38 * Math.cos(sp.gait * TAU * 2) // the stop-start chameleon walk
      sp.vx += (Math.cos(sp.th) * want - sp.vx) * damp(4, dt)
      sp.vy += (Math.sin(sp.th) * want - sp.vy) * damp(4, dt)
      sp.th += clamp(err, -2.6 * dt, 2.6 * dt) * Math.min(1, 0.4 + speed / (S * 0.3))
    } else {
      sp.vx += (0 - sp.vx) * damp(7, dt)
      sp.vy += (0 - sp.vy) * damp(7, dt)
      if (sp.mode === "walk" && !moved && dist <= stop + S * 0.03) { sp.mode = "idle"; sp.idleT = 0; sp.ix = p.x; sp.iy = p.y }
    }
    if (!h) {
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt
    }
    speed = h ? 0 : Math.hypot(sp.vx, sp.vy)
    sp.gait += (speed * dt) / (S * 0.34)
    sp.turn += (angDiff(th0, sp.th) / Math.max(dt, 1e-3) - sp.turn) * damp(6, dt)

    // idle: face the pointer, rock now and then, fall asleep
    if (sp.mode === "idle") {
      sp.idleT += dt
      if (p.has && !reduced) {
        const err = angDiff(sp.th, Math.atan2(p.y - sp.y, p.x - sp.x))
        if (Math.abs(err) > 0.9) sp.th += clamp(err, -0.8 * dt, 0.8 * dt)
      }
      if (sp.rockT <= 0 && rand() < dt * 0.18) sp.rockT = 1.4 + rand()
      if (sp.coilT <= 0 && sp.stretchT <= 0 && sp.idleT > 2 && rand() < dt / 12) sp.stretchT = STRETCH
      if (!reduced && sp.idleT > SLEEP_AFTER && !fly.on) { sp.mode = "sleep"; sp.ix = p.x; sp.iy = p.y }
    }
    sp.rockT = Math.max(0, sp.rockT - dt)
    const walkAmt = clamp(speed / (S * 0.5), 0, 1)
    sp.rock = Math.sin(sp.t * 3.4) * 0.014 * smooth(0, 0.4, sp.rockT) + Math.sin(sp.gait * TAU) * 0.008 * walkAmt

    const sleeping = sp.mode === "sleep"
    sp.sleep += ((sleeping ? 1 : 0) - sp.sleep) * damp(sleeping ? 0.9 : 6, dt)
    sp.zc = 0.14 - 0.035 * sp.sleep + 0.006 * walkAmt
    let curlTo = sleeping ? 1.28 : h ? 1.35 : sp.mode === "hunt" ? 0.55 : lerp(1.0, 0.2, walkAmt)
    // the tail's own moves. n: how the curl is spread along it; high, it is all in the tip
    let n = 2, rate = 1.6
    if (sp.coilT > 0) {
      // touched: out straight, then rolled up from the tip, tighter than in sleep, held, let go
      sp.coilT -= dt
      const t = COIL - sp.coilT
      rate = 9
      if (t < 0.28) curlTo = 0.04
      else if (t < 1.25) { const k = smooth(0.28, 1.25, t); curlTo = lerp(0.04, 1.75, k); n = lerp(7, 2.6, k) }
      else if (t < 2.3) { curlTo = 1.75 + 0.025 * Math.sin(t * 38); n = 2.6 }
      else rate = 2.5
    } else if (sp.stretchT > 0) {
      // idling: a slow stretch out, then the tail winds back up from the tip
      sp.stretchT -= dt
      if (walkAmt > 0.2 || sp.mode !== "idle") sp.stretchT = 0
      const t = STRETCH - sp.stretchT
      rate = 3
      if (t < 1.6) curlTo = 0.3
      else { const k = smooth(1.6, STRETCH, t); curlTo = lerp(0.3, 1.0, k); n = lerp(6, 2, k) }
    }
    sp.curl += (curlTo - sp.curl) * damp(rate, dt)
    sp.tailN += (n - sp.tailN) * damp(6, dt)
    sp.bend += (clamp(sp.turn * 0.22, -0.7, 0.7) - sp.bend) * damp(5, dt)
    sp.sway += (0.16 * walkAmt - sp.sway) * damp(4, dt)
    sp.swing += (0.7 * walkAmt - sp.swing) * damp(3, dt)
    sp.mood = Math.max(h ? 0.8 : sp.mode === "hunt" ? 0.55 : 0, sp.mood - dt * 0.45)
    sp.puff = Math.max(0, sp.puff - dt * 0.55)
    // carried, it swings under your hand like a pendulum
    const lat = -Math.sin(sp.th) * sp.vx + Math.cos(sp.th) * sp.vy, lon = Math.cos(sp.th) * sp.vx + Math.sin(sp.th) * sp.vy
    sp.roll += ((h ? clamp(-lat / (S * 5), -0.45, 0.45) : clamp(-lat / (S * 12), -0.08, 0.08)) - sp.roll) * damp(h ? 4 : 5, dt)
    sp.pitch += ((h ? clamp(lon / (S * 6), -0.35, 0.35) : 0) - sp.pitch) * damp(4, dt)

    // blinks: a turret shuts and opens again
    sp.nextBlink -= dt
    if (sp.nextBlink <= 0 && !sleeping) { sp.blink = 0.22; sp.nextBlink = 3 + rand() * 5 }
    sp.blink = Math.max(0, sp.blink - dt)
    sp.vz += (((h ? S * 0.32 : 0) - sp.z) * 160 - sp.vz * 12) * dt
    sp.z += sp.vz * dt
    sp.gulp = Math.max(0, sp.gulp - dt)
  }

  function stepLegs(dt) {
    const S = stage.S, speed = Math.hypot(sp.vx, sp.vy)
    if (sp.held) {
      // feet hang toward the page (the IK clamps them at full stretch) and paddle
      for (let i = 0; i < 4; i++) {
        homeOf(i, 0)
        const g = legs[i]
        g.fx = homes[i * 2] + Math.cos(sp.t * 9 + i * 1.7) * S * 0.06
        g.fy = homes[i * 2 + 1] + Math.sin(sp.t * 9 + i * 1.7) * S * 0.04
        g.fz = 0; g.stepping = false
      }
      return
    }
    const walking = speed > S * 0.04
    let stepping = 0
    const errs = [0, 0, 0, 0]
    for (let i = 0; i < 4; i++) {
      homeOf(i, 0.2)
      const g = legs[i]
      errs[i] = Math.hypot(g.fx - homes[i * 2], g.fy - homes[i * 2 + 1])
      if (errs[i] > S * 0.55) { g.fx = homes[i * 2]; g.fy = homes[i * 2 + 1]; g.stepping = false; errs[i] = 0 }
      if (g.stepping) stepping++
    }
    const allow = speed > S * 0.45 ? 2 : 1
    if (stepping < allow) {
      let best = -1, be = (walking ? 0.055 : 0.022) * S
      for (let i = 0; i < 4; i++) {
        if (legs[i].stepping) continue
        if (stepping === 1 && !legs[DIAGONAL[i]].stepping) continue
        if (errs[i] > be) { be = errs[i]; best = i }
      }
      if (best >= 0) {
        const g = legs[best]
        g.stepping = true; g.t = 0; g.sx = g.fx; g.sy = g.fy
        g.dur = clamp(0.3 - (speed / S) * 0.1, 0.17, 0.3)
      }
    }
    for (let i = 0; i < 4; i++) {
      const g = legs[i]
      if (!g.stepping) { g.fz += (0 - g.fz) * damp(20, dt); continue }
      g.t += dt / g.dur
      const f = Math.min(1, g.t), e = f * f * (3 - 2 * f)
      g.fx = g.sx + (homes[i * 2] - g.sx) * e
      g.fy = g.sy + (homes[i * 2 + 1] - g.sy) * e
      g.fz = Math.sin(Math.PI * f) * S * 0.075
      if (f >= 1) { g.stepping = false; g.fz = 0 }
    }
  }

  function pose(dt) {
    const S = stage.S
    body.position.set(sp.x, -sp.y, sp.z)
    body.rotation.set(sp.roll, sp.pitch, -sp.th)
    rig.scale.setScalar(S)
    rig.position.set(sp.rock * S, 0, 0)
    root.updateMatrixWorld(true)
    inv.copy(rig.matrixWorld).invert()

    // trunk: neck to pelvis, then the tail curling to one side
    const C = trunk.C
    let px = 0.168, py = 0, a = 0
    const ds = 0.425 / (NB - 1)
    const br = 1 + 0.035 * Math.sin(sp.t * (sp.sleep > 0.5 ? 1.3 : 2.2)) + 0.2 * smooth(0, 0.35, sp.puff)
    for (let k = 0; k < NB; k++) {
      const u = k / (NB - 1)
      a = sp.bend * u * 0.7 + sp.sway * Math.sin(sp.gait * TAU - u * 2) * u
      C[k * 3] = px; C[k * 3 + 1] = py; C[k * 3 + 2] = sp.zc + 0.024 + 0.028 * Math.sin(Math.PI * u)
      const b = 1 + (br - 1) * Math.sin(Math.PI * u)
      trunk.W[k] = (0.042 + 0.034 * Math.pow(Math.sin(Math.PI * clamp(u * 1.04, 0, 1)), 0.8)) * b
      trunk.H[k] = (0.058 + 0.05 * Math.sin(Math.PI * clamp(0.08 + u * 0.9, 0, 1))) * b
      trunk.K[k] = (0.015 + 0.016 * Math.abs(Math.sin(u * Math.PI * 11))) * (1 - 0.5 * u)
      if (k < NB - 1) { px -= Math.cos(a) * ds; py -= Math.sin(a) * ds }
    }
    const Lt = 0.76, dl = Lt / NT, zP = C[(NB - 1) * 3 + 2]
    // curvature grows toward the tip as f^n; the whole tail turns 7.4 * curl radians whatever n is
    const K = ((sp.tailN + 1) * sp.curl * 7.4) / Lt
    let phi = a, tx = px, ty = py
    for (let k = 1; k <= NT; k++) {
      const f = (k * dl) / Lt
      phi += K * Math.pow(f, sp.tailN) * dl + sp.swing * Math.cos(sp.gait * TAU - f * 4) * dl * 2.2
      tx -= Math.cos(phi) * dl; ty -= Math.sin(phi) * dl
      const r = 0.044 * Math.pow(1 - f, 1.1) + 0.0035, i = NB - 1 + k
      C[i * 3] = tx; C[i * 3 + 1] = ty
      // laid along the page, the rolled-up tip riding over the turns outside it
      C[i * 3 + 2] = lerp(zP, r + 0.004, smooth(0, 0.32, f)) + sp.curl * 0.018 * smooth(0.6, 1, f) + Math.max(0, sp.curl - 1) * 0.02 * smooth(0.45, 1, f)
      trunk.W[i] = r; trunk.H[i] = r * (1.25 - 0.25 * f)
      trunk.K[i] = 0.006 * (1 - f) * Math.abs(Math.sin(k * 1.7))
    }
    trunk.build()

    // head: turns toward what it is looking at, nods when it swallows
    const p = stage.ptr
    let lx = null, ly = null
    const onFly = fly.on && (sp.mode === "hunt" || (sp.held && Math.hypot(fly.x - sp.x, fly.y - sp.y) < S * 1.5))
    if (onFly) { lx = fly.x; ly = fly.y } else if (p.has && sp.mode !== "sleep") { lx = p.x; ly = p.y }
    let yaw = 0, pitch = sp.mode === "sleep" ? -0.18 : 0.05
    if (lx !== null) yaw = -clamp(angDiff(sp.th, Math.atan2(ly - sp.y, lx - sp.x)), -0.5, 0.5)
    pitch -= Math.sin(clamp(sp.gulp / 0.7, 0, 1) * Math.PI * 3) * 0.08
    sp.headYaw += (yaw - sp.headYaw) * damp(4, dt)
    sp.headPitch += (pitch - sp.headPitch) * damp(4, dt)
    headGroup.position.set(0.168, 0, sp.zc + 0.034)
    headGroup.rotation.set(0, -sp.headPitch, sp.headYaw)
    head.scale.set(1, 1, 1 + Math.sin(clamp(sp.gulp / 0.7, 0, 1) * Math.PI * 2) * 0.06)
    root.updateMatrixWorld(true)

    // eyes: one on what matters, the other looking about; both on the fly when hunting
    const target = lx !== null ? v4.set(lx, -ly, onFly ? S * 0.02 : 0) : null
    let primary = 0
    if (target) { v3.copy(target); headGroup.worldToLocal(v3); primary = v3.y >= 0 ? 0 : 1 }
    const tgt = target ? target.clone() : null
    const closed = Math.max(sp.sleep, sp.blink > 0 ? Math.sin((sp.blink / 0.22) * Math.PI) : 0)
    for (let e = 0; e < 2; e++) {
      const eye = eyes[e]
      if (tgt && (e === primary || onFly)) {
        v3.copy(tgt); headGroup.worldToLocal(v3); v3.sub(eye.g.position).normalize()
      } else {
        eye.next -= dt
        if (eye.next <= 0) {
          eye.wander.copy(eye.rest).add(v4.set((rand() - 0.4) * 1.3, (rand() - 0.5) * 0.5, (rand() - 0.4) * 0.9)).normalize()
          eye.next = 0.5 + rand() * 1.6
        }
        v3.copy(eye.wander)
      }
      if (sp.mode === "sleep") v3.copy(eye.rest)
      const ang = v3.angleTo(eye.rest)
      if (ang > 1.5) v3.lerp(eye.rest, 1 - 1.5 / ang).normalize()
      qT.setFromUnitVectors(X1, v3)
      eye.g.quaternion.slerp(qT, damp(onFly || e === primary ? 14 : 24, dt))
      const o = 1 - closed
      eye.iris.scale.setScalar(Math.max(0.01, o))
      eye.pupil.scale.setScalar(Math.max(0.01, o))
    }

    // legs: feet in page space, IK in the rig frame
    for (let i = 0; i < 4; i++) {
      const L = LEGS[i], g = legs[i], lf = legLofts[i]
      v3.set(g.fx, -g.fy, g.fz).applyMatrix4(inv)
      const foot = [v3.x, v3.y, v3.z + 0.016]
      v4.set(foot[0] - L.hip[0], foot[1] - L.hip[1], foot[2] - L.hip[2]).normalize()
      qT.setFromUnitVectors(legRest[i].dir, v4)
      const pole = v4.copy(legRest[i].pole).applyQuaternion(qT)
      solveLimb(L.hip, foot, L.l1, L.l2, [pole.x, pole.y, pole.z], knee)
      const h = L.hip, kx = knee[0], ky = knee[1], kz = knee[2], wx = knee[3], wy = knee[4], wz = knee[5]
      const pts = [
        [h[0], h[1] - L.side * 0.03, h[2] + 0.01],
        h,
        [lerp(h[0], kx, 0.5), lerp(h[1], ky, 0.5), lerp(h[2], kz, 0.5)],
        [kx, ky, kz],
        [lerp(kx, wx, 0.35), lerp(ky, wy, 0.35), lerp(kz, wz, 0.35)],
        [lerp(kx, wx, 0.7), lerp(ky, wy, 0.7), lerp(kz, wz, 0.7)],
        [wx, wy, wz],
        [wx, wy, wz - 0.008],
      ]
      const r = L.r
      const radii = [r * 1.15, r, r * 0.9, r * 0.75, r * 0.68, r * 0.6, r * 0.52, r * 0.45]
      for (let k = 0; k < 8; k++) {
        lf.C[k * 3] = pts[k][0]; lf.C[k * 3 + 1] = pts[k][1]; lf.C[k * 3 + 2] = pts[k][2]
        lf.W[k] = lf.H[k] = radii[k]
      }
      lf.build()
      // two toe bundles gripping in a V, narrower while the foot is in the air
      const lift = g.stepping ? Math.sin(Math.PI * Math.min(1, g.t)) : 0
      for (let b = 0; b < 2; b++) {
        const tl = toeLofts[i][b]
        const spread = (b ? 0.78 : -0.6) * (1 - lift * 0.5)
        const ang = L.yaw + spread * L.side
        const cx = Math.cos(ang), cy = Math.sin(ang)
        const curl = (b ? -1 : 1) * L.side * (0.35 + lift * 0.6)
        const cc = Math.cos(ang + curl), cs = Math.sin(ang + curl)
        const seg = [0, 0.016, 0.032, 0.046, 0.056]
        const rad = [0.014, 0.0128, 0.0108, 0.0084, 0.004]
        for (let k = 0; k < 5; k++) {
          const d = seg[k], ux = k < 3 ? cx : cc, uy = k < 3 ? cy : cs
          tl.C[k * 3] = wx + ux * d
          tl.C[k * 3 + 1] = wy + uy * d
          tl.C[k * 3 + 2] = Math.max(0.006 + lift * 0.02, wz - 0.004 - d * 0.25)
          tl.W[k] = tl.H[k] = rad[k]
        }
        tl.build()
      }
    }

    // where the mouth is on the page, for the tongue
    v3.set(0.127, 0, -0.013)
    head.localToWorld(v3)
    stage.toPage(v3, mouth)
  }

  function tongueStep(dt) {
    if (tongue.phase === 0) return
    tongue.t += dt
    if (tongue.phase === 1) {
      if (fly.on && !fly.held) { tongue.tx = fly.x; tongue.ty = fly.y } // the tip follows a fly that moves
      tongue.ext = 1 - (1 - Math.min(1, tongue.t / 0.085)) ** 3
      if (tongue.t >= 0.085) {
        tongue.phase = 2; tongue.t = 0
        if (fly.on && Math.hypot(fly.x - tongue.tx, fly.y - tongue.ty) < stage.S * 0.09) fly.held = true
      }
    } else if (tongue.phase === 2) {
      tongue.ext = 1
      if (tongue.t >= 0.05) { tongue.phase = 3; tongue.t = 0 }
    } else {
      tongue.ext = 1 - Math.min(1, tongue.t / 0.24) ** 2
      if (tongue.t >= 0.24) {
        tongue.phase = 0
        if (fly.held) { fly.eaten(); sp.gulp = 0.7; sp.mood = 0.9 }
        if (!sp.held) { sp.mode = "idle"; sp.idleT = 0 }
        sp.lock = 0
      }
    }
    const tipX = lerp(mouth.x, tongue.tx, tongue.ext), tipY = lerp(mouth.y, tongue.ty, tongue.ext)
    if (fly.held) { fly.x = tipX; fly.y = tipY }
    drawTongue(mouth.x, mouth.y, tipX, tipY)
  }

  function drawTongue(bx, by, tx, ty) {
    const ctx = stage.fxA, S = stage.S
    const dx = tx - bx, dy = ty - by, L = Math.hypot(dx, dy)
    if (L < 2) return
    const nx = -dy / L, ny = dx / L
    const w0 = S * 0.011, w1 = S * 0.0062, sag = Math.min(L * 0.05, S * 0.02)
    const mx = bx + dx * 0.5 + nx * sag, my = by + dy * 0.5 + ny * sag
    const g = ctx.createLinearGradient(bx, by, tx, ty)
    g.addColorStop(0, "#a93f58")
    g.addColorStop(1, "#ec8199")
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(bx + nx * w0, by + ny * w0)
    ctx.quadraticCurveTo(mx + nx * w1, my + ny * w1, tx + nx * w1, ty + ny * w1)
    ctx.lineTo(tx - nx * w1, ty - ny * w1)
    ctx.quadraticCurveTo(mx - nx * w1, my - ny * w1, bx - nx * w0, by - ny * w0)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = "rgba(255,235,240,0.45)"
    ctx.lineWidth = Math.max(1, S * 0.0025)
    ctx.beginPath()
    ctx.moveTo(bx + nx * w0 * 0.3, by + ny * w0 * 0.3)
    ctx.quadraticCurveTo(mx + nx * w1 * 0.4, my + ny * w1 * 0.4, tx, ty)
    ctx.stroke()
    const r = S * 0.022
    const club = ctx.createRadialGradient(tx - r * 0.35, ty - r * 0.35, r * 0.1, tx, ty, r)
    club.addColorStop(0, "#ffc2cf")
    club.addColorStop(0.5, "#e2708b")
    club.addColorStop(1, "#9c3550")
    ctx.fillStyle = club
    ctx.beginPath()
    ctx.arc(tx, ty, r, 0, TAU)
    ctx.fill()
    stage.dirtyA = true
  }

  return {
    update(dt) {
      think(dt)
      stepLegs(dt)
      pose(dt)
      // colour: sample under the belly a few times a second
      sp.sampleT -= dt
      sp.showT = Math.max(0, sp.showT - dt)
      if (sp.sampleT <= 0) {
        sp.sampleT = 0.15
        if (sp.y < stage.H && sp.y > 0) {
          const rgb = stage.sample(sp.x, sp.y)
          if (sp.showT <= 0) setColour(camo(rgb))
          stage.setBounce(rgb)
        }
      }
      U.uWave.value = Math.min(1.3, U.uWave.value + dt / 1.1)
      U.uPale.value = sp.sleep
      U.uMood.value = sp.mood
      const S = stage.S
      fly.update(dt, sp.x, sp.y, !reduced && sp.mode !== "enter" && sp.mode !== "sleep")
      tongueStep(dt)
      fly.draw(stage.time)
      stage.light(sp.x, sp.y, S * 1.05)
      stage.blob(sp.x - Math.cos(sp.th) * S * 0.05, sp.y - Math.sin(sp.th) * S * 0.05, S * 0.62, S * 0.3, sp.th, 0.5 * (1 - sp.z / (S * 0.4)))
      stage.toPage(v3.set(0.2, 0, 0.3).applyMatrix4(rig.matrixWorld), page)
      stage.drawZ(page.x, page.y, sp.sleep, stage.time)
    },
    box() {
      const r = stage.S * 0.9
      return { x0: sp.x - r, x1: sp.x + r, y0: sp.y - r, y1: sp.y + r }
    },
    dispose() {
      disposeTree(root)
      irisGeo.dispose()
      pupilGeo.dispose()
    },
    // poked: a startled jump, puffed up, flushing a bright display colour
    poke() {
      sp.vz += stage.S * 1.1
      sp.puff = 1
      sp.mood = 1
      sp.rockT = 1.2
      sp.showT = 2.6
      sp.coilT = COIL; sp.stretchT = 0
      setColour(SHOW[sp.showK++ % SHOW.length])
      if (sp.mode === "sleep") { sp.mode = "idle"; sp.blink = 0 }
      sp.idleT = 0
    },
    lift(x, y) {
      sp.held = { ox: sp.x - x, oy: sp.y - y }
      sp.mode = "held"; sp.lock = 0
    },
    drop() {
      if (!sp.held) return
      sp.held = null
      sp.mode = "idle"; sp.idleT = 0
      for (let i = 0; i < 4; i++) { homeOf(i, 0); legs[i].fx = homes[i * 2]; legs[i].fy = homes[i * 2 + 1]; legs[i].stepping = false }
    },
    debug: sp,
    fly,
    tongue,
  }
}
