// The snake: royal blue with gold, iridescent scales, and a body that follows
// the exact path its head took, so it moves in real S-curves.
//
//   go      it steers after the pointer in a serpentine wave; where its path
//           crosses its own body, the body rides over itself.
//   coil    when the pointer rests it spirals in on itself, then lifts its
//           neck into an S and watches you, flicking its tongue to taste the air.
//   hunt    a fly that lands nearby gets stalked, aimed at, struck with an open
//           jaw, and swallowed: the lump travels down the body.
//   sleep   it lowers its head onto the coil (snakes have no eyelids, so the
//           eyes stay open) and breathes slowly.
import { THREE, TAU, clamp, damp, angDiff, smooth, lerp, mulberry, Loft, blobGeometry, skinMaterial, disposeTree, createFly } from "./engine.js"

const N = 120 // body rings, neck to tail tip
const LEN = 2.1 // body length in units of S
const PIVOT = 22 // the ring the raised neck bends up from
const SLEEP_AFTER = 10

const GLSL = /* glsl */ `
float sq(float x) { return x * x; }
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  float reg = pat.z, s = pat.x, th = pat.y, up = sin(th);
  if (reg > 3.5) {
    // eye: gold iris, dark round centre, glassy
    float r = length(pat.xy);
    vec3 iris = mix(vec3(0.98, 0.78, 0.25), vec3(0.6, 0.34, 0.06), smoothstep(0.1, 0.75, r));
    col = mix(vec3(0.02), iris, smoothstep(0.26, 0.34, r)) * (pat.w > 0.2 ? 1.0 : 0.25);
    rough = 0.08;
    return;
  }
  if (reg > 2.5) { col = vec3(0.72, 0.28, 0.34); rough = 0.35; return; } // mouth lining
  if (reg > 0.5) {
    // head: big plates, gold, dark lip line, pale chin
    vec3 c = cells(vec2(pat.w * 5.0, th * 2.2), 0.6);
    float plate = 1.0 - smoothstep(0.0, 0.07, c.y - c.x);
    bump = (1.0 - smoothstep(0.1, 0.7, c.x)) * 0.5 - plate * 0.6;
    vec3 o = uGold * (0.85 + 0.25 * c.z);
    o = mix(o, uGold * 0.35, plate * 0.7);
    float lip = 1.0 - smoothstep(0.0, 0.09, abs(abs(th) - 1.95));
    o = mix(o, vec3(0.05, 0.04, 0.08), lip * step(-0.6, pat.w));
    float mask = exp(-sq((abs(th) - 1.15) / 0.16)) * smoothstep(-0.9, -0.2, pat.w) * smoothstep(0.75, 0.3, pat.w);
    o = mix(o, uBody * 0.3, mask * 0.85);
    o = mix(o, uBelly, 1.0 - smoothstep(-0.85, -0.55, up));
    if (pat.x < -0.5) o = mix(uBelly, uGold, 0.25); // lower jaw
    col = mix(o, o * vec3(0.8, 0.84, 0.95), uSleep * 0.3);
    rough = 0.3;
    return;
  }
  // body: overlapping scale rows, wide belly plates
  vec2 q = vec2(s * 96.0, th / 6.2831 * 16.0);
  float row = floor(q.x);
  q.y += mod(row, 2.0) * 0.5;
  vec2 f = fract(q) - 0.5;
  float d = abs(f.x) * 1.15 + abs(f.y);
  float scaleMask = 1.0 - smoothstep(0.42, 0.6, d);
  bump = scaleMask * (0.55 + 0.45 * f.x);
  float ventral = 1.0 - smoothstep(-0.8, -0.58, up);
  bump = mix(bump, smoothstep(0.0, 0.85, fract(s * 48.0)) * 0.7, ventral);
  float stripe = exp(-sq((up - 0.18) / 0.13));
  float tail = smoothstep(0.84, 0.95, s), headEnd = 1.0 - smoothstep(0.0, 0.035, s);
  vec3 o = mix(uBody, uGold, clamp(max(stripe * 0.92, max(tail, headEnd)), 0.0, 1.0));
  o = mix(o, uBody * 0.42, exp(-sq((th - 1.5708) / 0.3)) * 0.55 * (1.0 - tail));
  o *= 0.72 + 0.36 * scaleMask;
  o = mix(o, uBelly * (0.8 + 0.2 * fract(s * 48.0)), ventral);
  col = o;
  rough = mix(0.42, 0.24, scaleMask);
}
`

export default function snake(stage) {
  const rand = mulberry(0x5a4e)
  const reduced = stage.reduced
  const root = new THREE.Group()
  stage.scene.add(root)
  const U = { uBody: { value: new THREE.Color(0x2449c9) }, uGold: { value: new THREE.Color(0xd2942a) }, uBelly: { value: new THREE.Color(0xc9d0e6) }, uSleep: { value: 0 } }
  const skin = skinMaterial({
    uniforms: U, glsl: GLSL, bump: 0.5,
    physical: { roughness: 0.35, clearcoat: 0.75, clearcoatRoughness: 0.16, iridescence: 0.6, iridescenceIOR: 1.35, iridescenceThicknessRange: [160, 460] },
  })

  // ---------------- body ----------------
  const body = new Loft(N, 18, { material: skin, region: 0, belly: 0.62 })
  root.add(body.mesh)
  const radius = (s) => {
    const neck = 0.7 + 0.3 * smooth(0, 0.1, s)
    const tail = s > 0.76 ? Math.max(0.07, Math.pow(1 - (s - 0.76) / 0.24, 1.3)) : 1
    return 0.05 * neck * (0.93 + 0.07 * Math.sin(Math.PI * Math.min(1, s / 0.7))) * tail
  }

  // ---------------- head, jaw, eyes, tongue ----------------
  const headG = new THREE.Group()
  root.add(headG)
  const headGeo = blobGeometry(40, 28, (x, y, z, out) => {
    let X = x, Y = y, Z = z
    const fr = smooth(-0.5, 1, X)
    Y *= (1 + 0.2 * (1 - fr)) * (1 - 0.42 * fr * fr)
    Z *= (Z > 0 ? 0.78 : 0.58) * (1 - 0.3 * fr * fr)
    if (X < 0) X *= 1.1
    out.p[0] = X * 0.098; out.p[1] = Y * 0.05; out.p[2] = Z * 0.044
    out.pat[0] = 0; out.pat[1] = Math.atan2(y, z); out.pat[2] = 1; out.pat[3] = x
  })
  const head = new THREE.Mesh(headGeo, skin)
  head.castShadow = true
  headG.add(head)
  const jawPivot = new THREE.Group()
  jawPivot.position.set(-0.07, 0, -0.012)
  headG.add(jawPivot)
  const jawGeo = blobGeometry(28, 18, (x, y, z, out) => {
    const fr = smooth(-0.4, 1, x)
    out.p[0] = x * 0.088; out.p[1] = y * 0.045 * (1 - 0.4 * fr * fr); out.p[2] = z * 0.014
    out.pat[0] = -1; out.pat[1] = Math.atan2(y, z); out.pat[2] = 1; out.pat[3] = x
  })
  const jaw = new THREE.Mesh(jawGeo, skin)
  jaw.position.set(0.072, 0, -0.004)
  jaw.castShadow = true
  jawPivot.add(jaw)
  const mouthGeo = blobGeometry(20, 12, (x, y, z, out) => {
    out.p[0] = x * 0.078; out.p[1] = y * 0.036; out.p[2] = z * 0.01
    out.pat[0] = 0; out.pat[1] = 0; out.pat[2] = 3; out.pat[3] = 0
  })
  const mouth = new THREE.Mesh(mouthGeo, skin)
  mouth.position.set(0.012, 0, -0.016)
  headG.add(mouth)
  const eyeGeo = blobGeometry(18, 12, (x, y, z, out) => {
    const X = y, Y = -x, Z = z // front of the eye on +x
    out.p[0] = X * 0.016; out.p[1] = Y * 0.016; out.p[2] = Z * 0.016
    out.pat[0] = Y; out.pat[1] = Z; out.pat[2] = 4; out.pat[3] = X
  })
  for (const side of [1, -1]) {
    const e = new THREE.Mesh(eyeGeo, skin)
    e.position.set(0.045, side * 0.032, 0.013)
    e.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.45, side, 0.35).normalize())
    headG.add(e)
  }
  const tongueMat = new THREE.MeshPhysicalMaterial({ color: 0x7d0f22, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 })
  const tStem = new Loft(6, 8, { material: tongueMat })
  const tines = [new Loft(5, 6, { material: tongueMat }), new Loft(5, 6, { material: tongueMat })]
  headG.add(tStem.mesh, tines[0].mesh, tines[1].mesh)

  // ---------------- state ----------------
  const fly = createFly(stage, rand)
  const S0 = stage.S
  const sp = {
    x: stage.W * 0.08, y: stage.H + S0 * 0.4, base: -1.2, head: -1.2, speed: 0, phase: 0, mode: reduced ? "rest" : "enter", t: 0,
    alert: reduced ? 1 : 0, sleep: 0, idleT: 0, coil: null, lookX: 0, lookY: 0,
    tongueT: 0, nextFlick: 1.5, gape: 0, strike: null, bulge: -1, ix: 0, iy: 0, yawnT: 0, breath: 0,
  }
  if (reduced) { sp.x = stage.W - S0 * 1.2; sp.y = stage.H - S0 * 0.9 }
  const enterTo = { x: stage.W * 0.2, y: stage.H * 0.66 }
  // the head's path, newest last, with a height where it crossed its own body
  let PX = [], PY = [], PZ = []
  if (reduced) {
    // already coiled in a corner
    const cx = sp.x, cy = sp.y
    for (let k = 0; k <= 200; k++) {
      const u = k / 200, r = (0.42 - 0.28 * u) * S0, a = u * TAU * 1.7
      PX.push(cx + Math.cos(a) * r); PY.push(cy + Math.sin(a) * r); PZ.push(0)
    }
    sp.head = Math.atan2(PY[200] - PY[199], PX[200] - PX[199])
    sp.x = PX[200]; sp.y = PY[200]
  } else {
    const dx = -Math.cos(sp.head), dy = -Math.sin(sp.head)
    for (let k = 60; k >= 0; k--) { PX.push(sp.x + dx * k * ((LEN * S0) / 60)); PY.push(sp.y + dy * k * ((LEN * S0) / 60)); PZ.push(0) }
  }
  sp.lookX = sp.x; sp.lookY = sp.y - S0
  const RX = new Float32Array(N), RY = new Float32Array(N), RZ = new Float32Array(N)

  const v3 = new THREE.Vector3(), fwd = new THREE.Vector3(), left = new THREE.Vector3(), upv = new THREE.Vector3(), m4 = new THREE.Matrix4()
  const page = { x: 0, y: 0 }
  let bx0 = 0, bx1 = 0, by0 = 0, by1 = 0

  // Rings sit on the path at equal spacing behind the head.
  function samplePath() {
    const ds = (LEN / (N - 1)) * stage.S
    let k = PX.length - 1, x = PX[k], y = PY[k], z = PZ[k], need = ds, i = 1
    RX[0] = x; RY[0] = y; RZ[0] = z
    while (i < N && k > 0) {
      const qx = PX[k - 1], qy = PY[k - 1], d = Math.hypot(qx - x, qy - y)
      if (d >= need) {
        const f = need / d
        x += (qx - x) * f; y += (qy - y) * f; z += (PZ[k - 1] - z) * f
        RX[i] = x; RY[i] = y; RZ[i] = z; i++; need = ds
      } else { need -= d; x = qx; y = qy; z = PZ[k - 1]; k-- }
    }
    while (i < N) {
      const dx = RX[i - 1] - RX[i - 2], dy = RY[i - 1] - RY[i - 2], l = Math.hypot(dx, dy) || 1
      RX[i] = RX[i - 1] + (dx / l) * ds; RY[i] = RY[i - 1] + (dy / l) * ds; RZ[i] = 0; i++
    }
    if (k > 40) { PX = PX.slice(k - 20); PY = PY.slice(k - 20); PZ = PZ.slice(k - 20) }
  }

  function pushHead() {
    const k = PX.length - 1
    if (Math.hypot(sp.x - PX[k], sp.y - PY[k]) < 1) return
    // riding over its own body?
    let over = 0
    const S = stage.S
    for (let i = 14; i < N; i += 2) {
      const r = radius(i / (N - 1)) * S
      if (Math.hypot(RX[i] - sp.x, RY[i] - sp.y) < r * 1.9) over = Math.max(over, r * 1.55 + RZ[i])
    }
    PX.push(sp.x); PY.push(sp.y); PZ.push(over)
  }

  // ---------------- behaviour ----------------
  function startCoil() {
    const S = stage.S, side = angDiff(sp.base, Math.atan2(stage.ptr.y - sp.y, stage.ptr.x - sp.x)) >= 0 ? 1 : -1
    const r0 = 0.29, r1 = 0.09, turns = 1.9
    const nx = -Math.sin(sp.head) * side, ny = Math.cos(sp.head) * side
    const c = { x: sp.x + nx * r0 * S, y: sp.y + ny * r0 * S, r0, r1, turns, dir: side, u: 0 }
    c.a0 = Math.atan2(sp.y - c.y, sp.x - c.x)
    c.len = TAU * ((r0 + r1) / 2) * turns * S
    sp.coil = c
    sp.mode = "coil"
  }

  function think(dt) {
    const S = stage.S, p = stage.ptr
    sp.t += dt
    const moved = p.has && stage.time - p.lastMove < 0.25
    const still = stage.time - p.lastMove
    let tx = p.has ? p.x : sp.x, ty = p.has ? p.y : sp.y
    let stopAt = S * 0.12, want = 0

    if (sp.mode === "enter") {
      tx = enterTo.x; ty = enterTo.y
      if (Math.hypot(tx - sp.x, ty - sp.y) < S * 0.25 || sp.t > 8) sp.mode = "go"
    }

    // a fly in reach is worth the trouble when you leave the snake alone
    if (!reduced && fly.catchable() && still > 1.4 && !sp.strike && sp.mode !== "enter" && sp.mode !== "sleep" && sp.mode !== "coil") {
      const d = Math.hypot(fly.x - RX[PIVOT], fly.y - RY[PIVOT])
      if (d < S * 0.56 && sp.alert > 0.5) sp.strike = { phase: "aim", t: 0, x: fly.x, y: fly.y }
      else if (sp.mode !== "stalk" && !sp.strike) sp.mode = "stalk"
    }
    if (sp.mode === "stalk") {
      if (!fly.on || moved) sp.mode = "go"
      else { tx = fly.x; ty = fly.y; stopAt = S * 0.34 }
    }
    if (sp.mode === "sleep" && moved && Math.hypot(p.x - sp.ix, p.y - sp.iy) > 6) { sp.mode = "rest"; sp.idleT = 0; sp.nextFlick = 0.1 }
    if ((sp.mode === "rest" || sp.mode === "coil") && !reduced && !sp.strike) {
      const c = sp.coil
      if (moved && (!c || Math.hypot(tx - c.x, ty - c.y) > S * 0.75)) { sp.mode = "go"; sp.coil = null }
    }

    const dx = tx - sp.x, dy = ty - sp.y, dist = Math.hypot(dx, dy)
    if (sp.mode === "go" || sp.mode === "enter" || sp.mode === "stalk") {
      if (dist > stopAt) want = Math.min(S * 1.25, (dist - stopAt) * 1.9 + S * 0.15)
      const turnMax = 0.6 + sp.speed / (S * 0.24)
      sp.base += clamp(angDiff(sp.base, Math.atan2(dy, dx)), -turnMax * dt, turnMax * dt)
      if (sp.mode === "go" && dist < stopAt * 1.4 && sp.speed < S * 0.35 && !moved && still > 0.4) startCoil()
      if (sp.mode === "stalk" && dist < stopAt * 1.15) want = 0
    }
    if (sp.mode === "coil") {
      const c = sp.coil
      c.u = Math.min(1, c.u + (dt * S * 0.75) / c.len)
      const r = c.r0 + (c.r1 - c.r0) * c.u, a = c.a0 + c.dir * c.turns * TAU * c.u
      const nx = c.x + Math.cos(a) * r * S, ny = c.y + Math.sin(a) * r * S
      sp.head = Math.atan2(ny - sp.y, nx - sp.x)
      sp.base = sp.head
      sp.x = nx; sp.y = ny
      sp.speed = 0
      if (c.u >= 1) { sp.mode = "rest"; sp.idleT = 0 }
    } else if (sp.mode !== "rest" && sp.mode !== "sleep" && !sp.strike) {
      sp.speed += (want - sp.speed) * damp(2.6, dt)
      sp.phase += (sp.speed * dt) / (S * 0.62)
      const A = 0.85 * smooth(0, S * 0.6, sp.speed)
      sp.head = sp.base + A * Math.sin(sp.phase * TAU)
      sp.x += Math.cos(sp.head) * sp.speed * dt
      sp.y += Math.sin(sp.head) * sp.speed * dt
    } else sp.speed = 0
    pushHead()

    // resting: watch, flick the tongue, yawn now and then, fall asleep
    const resting = sp.mode === "rest"
    if (resting) {
      sp.idleT += dt
      if (!reduced && sp.idleT > SLEEP_AFTER && !fly.on && !sp.strike) { sp.mode = "sleep"; sp.ix = p.x; sp.iy = p.y }
      if (sp.yawnT <= 0 && !sp.strike && rand() < dt * 0.025) sp.yawnT = 1.6
    }
    const alertTo = sp.strike ? 1 : resting ? 1 : sp.mode === "stalk" && dist < S * 0.6 ? 0.8 : 0
    sp.alert += (alertTo - sp.alert) * damp(alertTo > sp.alert ? 2.4 : 4, dt)
    sp.sleep += ((sp.mode === "sleep" ? 1 : 0) - sp.sleep) * damp(sp.mode === "sleep" ? 0.8 : 5, dt)
    if (sp.mode === "sleep") sp.alert += (0 - sp.alert) * damp(1.2, dt)

    // what it looks at
    let lx = p.has ? p.x : sp.x + Math.cos(sp.head) * S, ly = p.has ? p.y : sp.y + Math.sin(sp.head) * S
    if (sp.strike) { lx = sp.strike.x; ly = sp.strike.y } else if (fly.on && (sp.mode === "stalk" || still > 1.4)) { lx = fly.x; ly = fly.y }
    sp.lookX += (lx - sp.lookX) * damp(5, dt)
    sp.lookY += (ly - sp.lookY) * damp(5, dt)

    // the strike: draw back, lunge with the jaw open, bite, come back up
    const st = sp.strike
    if (st) {
      st.t += dt
      if (st.phase === "aim" && st.t > 0.55) { st.phase = "lunge"; st.t = 0; if (fly.on) { st.x = fly.x; st.y = fly.y } }
      else if (st.phase === "lunge" && st.t > 0.09) {
        st.phase = "bite"; st.t = 0
        if (fly.on && Math.hypot(fly.x - st.x, fly.y - st.y) < S * 0.12) fly.held = true
      } else if (st.phase === "bite" && st.t > 0.06) { st.phase = "back"; st.t = 0 }
      else if (st.phase === "back" && st.t > 0.4) {
        if (fly.held) { fly.eaten(); sp.bulge = 0 }
        sp.strike = null; sp.mode = "rest"; sp.idleT = 0
      }
    }
    const gapeTo = st ? (st.phase === "lunge" ? 1 : st.phase === "aim" ? 0.15 : 0) : sp.yawnT > 0 ? Math.sin((1 - sp.yawnT / 1.6) * Math.PI) * 0.9 : 0
    sp.gape += (gapeTo - sp.gape) * damp(st ? 30 : 6, dt)
    sp.yawnT = Math.max(0, sp.yawnT - dt)
    if (sp.bulge >= 0) { sp.bulge += dt / 3.2; if (sp.bulge > 1) sp.bulge = -1 }

    // tongue flicks: more often when something moves nearby
    sp.nextFlick -= dt
    const near = p.has && Math.hypot(p.x - sp.x, p.y - sp.y) < S * 1.4 && p.speed > 40
    if (sp.nextFlick <= 0 && sp.mode !== "sleep" && !st && sp.gape < 0.2) { sp.tongueT = 0.62; sp.nextFlick = (near || sp.mode === "stalk" ? 0.6 : 1.8) + rand() * 2 }
    sp.tongueT = Math.max(0, sp.tongueT - dt)
    sp.breath += dt * (sp.mode === "sleep" ? 1.1 : 2)
  }

  // ---------------- pose ----------------
  const B = new Float32Array(12)
  const bez = (t, i) => {
    const u = 1 - t
    return u * u * u * B[i] + 3 * u * u * t * B[i + 3] + 3 * u * t * t * B[i + 6] + t * t * t * B[i + 9]
  }
  function pose() {
    const S = stage.S
    samplePath()
    // raised neck: from the pivot ring up into an S toward what it watches
    const amt = smooth(0, 1, sp.alert)
    if (amt > 0.001) {
      const px = RX[PIVOT], py = RY[PIVOT]
      let tdx = RX[PIVOT - 2] - RX[PIVOT + 2], tdy = RY[PIVOT - 2] - RY[PIVOT + 2]
      const tl = Math.hypot(tdx, tdy) || 1
      tdx /= tl; tdy /= tl
      const base = Math.atan2(tdy, tdx)
      const look = base + clamp(angDiff(base, Math.atan2(sp.lookY - py, sp.lookX - px)), -1.9, 1.9)
      const lc = Math.cos(look), ls = Math.sin(look)
      const st = sp.strike, rz = radius(0) * S * 0.9
      let hx = px + lc * 0.27 * S, hy = py + ls * 0.27 * S, hz = (0.2 - 0.06 * sp.sleep) * S
      if (st && st.phase === "aim") { hx = px + lc * 0.17 * S; hy = py + ls * 0.17 * S; hz = 0.24 * S }
      if (st && (st.phase === "lunge" || st.phase === "bite")) {
        const k = st.phase === "bite" ? 1 : smooth(0, 1, st.t / 0.09)
        hx = lerp(px + lc * 0.17 * S, st.x, k); hy = lerp(py + ls * 0.17 * S, st.y, k); hz = lerp(0.24 * S, rz, k)
      }
      if (st && st.phase === "back") { const k = smooth(0, 1, st.t / 0.4); hx = lerp(st.x, hx, k); hy = lerp(st.y, hy, k); hz = lerp(rz, hz, k) }
      B[0] = px; B[1] = py; B[2] = RZ[PIVOT]
      B[3] = px + tdx * 0.11 * S; B[4] = py + tdy * 0.11 * S; B[5] = RZ[PIVOT] + hz * 0.55
      B[6] = hx - lc * 0.12 * S; B[7] = hy - ls * 0.12 * S; B[8] = hz * 1.05
      B[9] = hx; B[10] = hy; B[11] = hz
      for (let i = 0; i < PIVOT; i++) {
        const t = 1 - i / PIVOT
        RX[i] = lerp(RX[i], bez(t, 0), amt); RY[i] = lerp(RY[i], bez(t, 1), amt); RZ[i] = lerp(RZ[i], bez(t, 2), amt)
      }
    }
    // rings: radius, swallowed lump, breathing; resting on the page or on itself
    const breathe = 1 + 0.025 * Math.sin(sp.breath * TAU * 0.35)
    bx0 = by0 = Infinity; bx1 = by1 = -Infinity
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1)
      let r = radius(s) * S
      if (sp.bulge >= 0) r *= 1 + 0.38 * Math.exp(-(((s - (0.06 + sp.bulge * 0.75)) / 0.035) ** 2))
      if (s > 0.15 && s < 0.7) r *= breathe
      body.C[i * 3] = RX[i]; body.C[i * 3 + 1] = -RY[i]; body.C[i * 3 + 2] = RZ[i] + r * 0.86 * 0.62 + 0.4
      body.W[i] = r; body.H[i] = r * 0.86
      bx0 = Math.min(bx0, RX[i]); bx1 = Math.max(bx1, RX[i]); by0 = Math.min(by0, RY[i]); by1 = Math.max(by1, RY[i])
    }
    body.build()

    // head: on the neck, pointing along it
    const c0x = body.C[0], c0y = body.C[1], c0z = body.C[2]
    fwd.set(c0x - body.C[9], c0y - body.C[10], c0z - body.C[11]).normalize()
    if (amt > 0.3) fwd.z = lerp(fwd.z, -0.25, smooth(0.3, 1, amt) * (sp.strike ? 0.3 : 1))
    fwd.normalize()
    left.crossVectors(upv.set(0, 0, 1), fwd).normalize()
    upv.crossVectors(fwd, left)
    m4.makeBasis(fwd, left, upv)
    headG.quaternion.setFromRotationMatrix(m4)
    headG.scale.setScalar(S)
    headG.position.set(c0x, c0y, c0z).addScaledVector(fwd, 0.085 * S)
    jawPivot.rotation.y = sp.gape * 0.95
    mouth.visible = sp.gape > 0.05
    root.updateMatrixWorld(true)

    // forked tongue
    const te = sp.tongueT > 0 ? Math.sin(Math.min(1, (0.62 - sp.tongueT) / 0.62) * Math.PI) : 0
    tStem.mesh.visible = tines[0].mesh.visible = tines[1].mesh.visible = te > 0.02
    if (te > 0.02) {
      const L = 0.09 * te, flick = Math.sin(sp.t * 38) * 0.014 * te
      for (let k = 0; k < 6; k++) {
        const f = k / 5
        tStem.C[k * 3] = 0.08 + L * 0.55 * f; tStem.C[k * 3 + 1] = 0; tStem.C[k * 3 + 2] = -0.012 + flick * f * f
        tStem.W[k] = tStem.H[k] = 0.0042 * (1 - f * 0.3)
      }
      tStem.build()
      for (let b = 0; b < 2; b++) {
        const tn = tines[b], sgn = b ? 1 : -1
        for (let k = 0; k < 5; k++) {
          const f = k / 4
          tn.C[k * 3] = 0.08 + L * (0.55 + 0.45 * f)
          tn.C[k * 3 + 1] = sgn * L * 0.22 * f
          tn.C[k * 3 + 2] = -0.012 + flick * (1 + f) - sgn * Math.sin(sp.t * 31) * 0.004 * f * te
          tn.W[k] = tn.H[k] = 0.0029 * (1 - f * 0.75)
        }
        tn.build()
      }
    }
    // a held fly rides in the jaws
    if (fly.held) {
      v3.set(0.11, 0, -0.01)
      headG.localToWorld(v3)
      stage.toPage(v3, page)
      fly.x = page.x; fly.y = page.y
    }
  }

  return {
    update(dt) {
      think(dt)
      pose()
      U.uSleep.value = sp.sleep
      const S = stage.S
      fly.update(dt, sp.x, sp.y, !reduced && sp.mode !== "enter" && sp.mode !== "sleep")
      fly.draw(stage.time)
      const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2
      stage.light(cx, cy, Math.max(bx1 - bx0, by1 - by0) / 2 + S * 0.45)
      stage.blob(0, 0, 1, 1, 0, 0)
      stage.toPage(v3.set(0, 0, 0.06).applyMatrix4(headG.matrixWorld), page)
      stage.drawZ(page.x, page.y, sp.sleep, stage.time)
    },
    box() {
      const pad = stage.S * 0.5
      return { x0: bx0 - pad, x1: bx1 + pad, y0: by0 - pad - stage.S * 0.3, y1: by1 + pad }
    },
    dispose() {
      disposeTree(root)
    },
    debug: sp,
    fly,
  }
}
