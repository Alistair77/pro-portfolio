// The octopus: a blue-ringed octopus. Sand-gold skin whose electric-blue rings
// glow and pulse when it is excited.
//
//   crawl   eight arms plant their tips on the page and step, a few at a time,
//           as the body glides after the pointer; free arms bow and curl.
//   curious when the pointer rests nearby, the closest arm reaches out and
//           curls toward it, and the eyes follow it.
//   hunt    a fly that lands within reach gets grabbed by an arm and passed
//           to the mouth.
//   startle a fast swipe right past it: the rings flash, it squirts ink and
//           darts away.
//   sleep   the arms curl in, the eyes close, and slow waves of colour roll
//           over the skin, the way sleeping octopuses seem to dream.
import { THREE, TAU, clamp, damp, angDiff, smooth, lerp, mulberry, Loft, blobGeometry, skinMaterial, disposeTree, createFly } from "./engine.js"

const ARM = 0.74 // arm length, units of S
const NA = 26 // rings per arm
const SLEEP_AFTER = 10
const ARMS = Array.from({ length: 8 }, (_, k) => {
  const a = (k + 0.5) * (TAU / 8) // 22.5°, 67.5°, ... around the crown; arms 0 and 7 lead
  return { a, side: k % 2 ? 1 : -1, base: [0.035 + Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0.055] }
})

const GLSL = /* glsl */ `
float sq(float x) { return x * x; }
void petSkin(vec4 pat, inout vec3 col, inout float bump, inout float rough, inout vec3 glow) {
  float reg = pat.z, u = pat.x, th = pat.y, up = sin(th);
  if (reg > 1.5) {
    // eye: gold iris with a horizontal bar pupil, a lid sliding down over it
    float lidLine = mix(1.1, -1.1, uLid);
    vec3 iris = mix(vec3(0.95, 0.76, 0.3), vec3(0.55, 0.35, 0.1), smoothstep(0.0, 0.8, length(pat.xy)));
    float bar = (1.0 - smoothstep(0.1, 0.16, abs(pat.y))) * (1.0 - smoothstep(0.42, 0.5, abs(pat.x)));
    vec3 e = mix(iris, vec3(0.02, 0.02, 0.03), bar);
    e = mix(uSkin * 0.6, e, smoothstep(0.15, 0.35, pat.w));
    float lid = step(lidLine, pat.y);
    col = mix(e, uSkin * 0.85, lid);
    rough = mix(0.1, 0.5, lid);
    bump = lid * 0.3;
    return;
  }
  vec2 q = reg < 0.5 ? vec2(u * 16.0, th * 1.1 + pat.w * 7.3) : vec2(u * 8.5, th * 1.6);
  vec3 c = cells(q, 0.7);
  float d = c.x;
  float inner = 1.0 - smoothstep(0.16, 0.22, d);
  float ring = smoothstep(0.22, 0.27, d) * (1.0 - smoothstep(0.35, 0.4, d));
  float edge = smoothstep(0.17, 0.22, d) * (1.0 - smoothstep(0.24, 0.27, d)) + smoothstep(0.36, 0.4, d) * (1.0 - smoothstep(0.42, 0.46, d));
  ring *= step(0.25, c.z);
  vec3 sand = uSkin;
  vec3 brown = uSkin * vec3(0.5, 0.36, 0.24);
  vec3 o = mix(sand, brown, clamp(inner * 0.75 + edge * 0.95, 0.0, 1.0));
  float blotch = smoothstep(0.45, 0.75, fbm(q * 0.45 + 3.0));
  o = mix(o, brown * 1.15, blotch * 0.45);
  vec3 blue = vec3(0.06, 0.42, 1.0);
  float pulse = 0.5 + 0.5 * sin(uTime * 7.0 + c.z * 6.2831);
  float g = mix(0.18, 1.0, uMood) * mix(1.0, 0.35 + 0.65 * pulse, uMood) + uFlash;
  o = mix(o, blue * (0.55 + 0.45 * clamp(g, 0.0, 1.0)), ring);
  glow = blue * ring * g * 1.1;
  float pap = fbm(q * 2.4);
  bump = pap * (0.45 + 0.5 * uMood) + ring * 0.15 - inner * 0.1;
  if (reg < 0.5) {
    // suckers along the underside of each arm
    float row = fract(u * 46.0), across = abs(cos(th));
    float sk = (1.0 - smoothstep(0.18, 0.3, length(vec2(row - 0.5, across * 1.4)))) * (1.0 - smoothstep(-0.25, 0.1, up));
    o = mix(o, vec3(0.94, 0.86, 0.74), sk * 0.85);
    bump += sk * 0.6;
    o = mix(o, sand * 1.08, (1.0 - smoothstep(-0.6, -0.2, up)) * 0.35);
  }
  // dreaming: slow waves of colour roll down the body
  vec3 dream = mix(vec3(1.15, 0.85, 0.62), vec3(0.62, 0.7, 1.05), 0.5 + 0.5 * sin(uTime * 1.2 - u * 7.0 + pat.w));
  o = mix(o, o * dream, uDream * 0.7);
  o = mix(o, vec3(0.96, 0.92, 0.84), uPale * 0.35);
  o *= 1.0 - uFlash * 0.35 * (1.0 - ring);
  col = o;
  rough = 0.4 - ring * 0.15;
}
`

export default function octopus(stage) {
  const rand = mulberry(0x0c70)
  const reduced = stage.reduced
  const root = new THREE.Group()
  stage.scene.add(root)
  const body = new THREE.Group()
  body.rotation.order = "ZYX"
  root.add(body)
  const rig = new THREE.Group()
  body.add(rig)
  const U = {
    uSkin: { value: new THREE.Color().setRGB(0.83, 0.66, 0.34, THREE.SRGBColorSpace) },
    uTime: { value: 0 }, uMood: { value: 0 }, uFlash: { value: 0 }, uDream: { value: 0 }, uPale: { value: 0 }, uLid: { value: 0 },
  }
  const skin = skinMaterial({ uniforms: U, glsl: GLSL, bump: 0.5, physical: { roughness: 0.4, clearcoat: 0.55, clearcoatRoughness: 0.25 } })

  // ---------------- mantle, eyes, arms ----------------
  const NM = 26
  const mantle = new Loft(NM, 26, { material: skin, region: 1 })
  rig.add(mantle.mesh)
  const eyeGeo = blobGeometry(20, 14, (x, y, z, out) => {
    const X = y, Y = -x, Z = z // front on +x
    out.p[0] = X * 0.026; out.p[1] = Y * 0.026; out.p[2] = Z * 0.026
    out.pat[0] = Y; out.pat[1] = Z; out.pat[2] = 2; out.pat[3] = X
  })
  const eyes = [1, -1].map((side) => {
    const e = new THREE.Mesh(eyeGeo, skin)
    e.castShadow = true
    e.position.set(0.045, side * 0.05, 0.128)
    e.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.35, side, 0.55).normalize())
    rig.add(e)
    return e
  })
  const arms = ARMS.map((A, k) => {
    const l = new Loft(NA, 12, { material: skin, region: 0, extra: k })
    rig.add(l.mesh)
    return l
  })
  const armR = (u) => 0.041 * Math.pow(1 - u, 0.9) + 0.0035

  // ---------------- state ----------------
  const fly = createFly(stage, rand)
  const sp = {
    x: stage.W * 0.86, y: stage.H + stage.S * 0.8, vx: 0, vy: 0, th: -Math.PI / 2, z: 0, vz: 0,
    mode: reduced ? "idle" : "enter", t: 0, idleT: 0, sleep: 0, mood: 0, flash: 0, bend: 0, turn: 0, breath: 0,
    reach: -1, reachAmt: 0, rx: 0, ry: 0, grab: null, ix: 0, iy: 0, startleT: 0, lid: 0, nextBlink: 3,
  }
  if (reduced) { sp.x = stage.W - stage.S * 0.9; sp.y = stage.H - stage.S * 0.8; sp.th = -2.2 }
  const enter = { x: stage.W * 0.78, y: stage.H * 0.68 }
  const tips = ARMS.map(() => ({ fx: 0, fy: 0, fz: 0, sx: 0, sy: 0, t: 0, stepping: false, dur: 0.34 }))
  const homes = new Float32Array(16)
  const ink = []
  const homeOf = (k, lead) => {
    const A = ARMS[k], r = ARM * (0.7 - sp.sleep * 0.35), S = stage.S
    const lx = A.base[0] + Math.cos(A.a) * r + 0.06, ly = A.base[1] + Math.sin(A.a) * r
    const c = Math.cos(sp.th), s = Math.sin(sp.th)
    homes[k * 2] = sp.x + (lx * c + ly * s) * S + sp.vx * lead
    homes[k * 2 + 1] = sp.y + (lx * s - ly * c) * S + sp.vy * lead
  }
  for (let k = 0; k < 8; k++) { homeOf(k, 0); tips[k].fx = homes[k * 2]; tips[k].fy = homes[k * 2 + 1] }

  const v3 = new THREE.Vector3()
  const inv = new THREE.Matrix4()
  const page = { x: 0, y: 0 }

  function squirt() {
    const S = stage.S, c = Math.cos(sp.th), s = Math.sin(sp.th)
    const ox = sp.x - c * S * 0.3, oy = sp.y - s * S * 0.3
    for (let i = 0; i < 16; i++) {
      const a = sp.th + Math.PI + (rand() - 0.5) * 1.4, v = S * (0.4 + rand() * 1.1)
      ink.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: S * (0.05 + rand() * 0.05), life: 0, max: 2.4 + rand() * 1.4 })
    }
  }
  function drawInk(dt) {
    if (!ink.length) return
    const ctx = stage.fxB, S = stage.S
    for (let i = ink.length - 1; i >= 0; i--) {
      const q = ink[i]
      q.life += dt
      if (q.life > q.max) { ink.splice(i, 1); continue }
      q.vx *= 1 - damp(2.2, dt); q.vy *= 1 - damp(2.2, dt)
      q.x += q.vx * dt; q.y += q.vy * dt
      q.r += S * 0.09 * dt
      const a = 0.62 * (1 - q.life / q.max) * smooth(0, 0.15, q.life)
      const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r)
      g.addColorStop(0, `rgba(8,10,26,${a})`)
      g.addColorStop(0.6, `rgba(10,14,40,${a * 0.6})`)
      g.addColorStop(1, "rgba(10,14,40,0)")
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, TAU); ctx.fill()
    }
    stage.dirtyB = true
  }

  function think(dt) {
    const S = stage.S, p = stage.ptr
    sp.t += dt
    const moved = p.has && stage.time - p.lastMove < 0.25
    const still = stage.time - p.lastMove
    let tx = p.has ? p.x : sp.x, ty = p.has ? p.y : sp.y
    const near = p.has ? Math.hypot(p.x - sp.x, p.y - sp.y) : 1e9

    // startle: a fast swipe right past it
    sp.startleT = Math.max(0, sp.startleT - dt)
    if (!reduced && p.has && p.speed > 900 && near < S * 0.9 && sp.startleT <= 0 && sp.mode !== "enter") {
      sp.startleT = 4; sp.flash = 1; sp.mood = 1
      const ax = sp.x - p.x, ay = sp.y - p.y, al = Math.hypot(ax, ay) || 1
      sp.vx += (ax / al) * S * 2.6; sp.vy += (ay / al) * S * 2.6
      if (sp.mode === "sleep") sp.mode = "idle"
      squirt()
    }

    if (sp.mode === "enter") {
      tx = enter.x; ty = enter.y
      if (Math.hypot(tx - sp.x, ty - sp.y) < S * 0.15 || sp.t > 8) { sp.mode = "idle"; sp.idleT = 0 }
    } else if (reduced) { tx = sp.x; ty = sp.y }
    else if (sp.mode === "sleep" && moved && Math.hypot(p.x - sp.ix, p.y - sp.iy) > 6) { sp.mode = "idle"; sp.idleT = 0; sp.mood = 0.7; sp.vz += S * 0.4 }

    const dx = tx - sp.x, dy = ty - sp.y, dist = Math.hypot(dx, dy)
    const stop = S * 0.55 // it stops short, so an arm can reach the pointer
    if (sp.mode === "idle" && !reduced && (dist > S * 0.85 || (moved && dist > stop * 1.1))) { sp.mode = "walk"; sp.idleT = 0 }
    const th0 = sp.th
    if ((sp.mode === "walk" || sp.mode === "enter") && dist > (sp.mode === "enter" ? S * 0.1 : stop)) {
      const head = Math.atan2(dy, dx), err = angDiff(sp.th, head)
      const want = Math.min(S * 0.7, (dist - stop * 0.8) * 1.6) * clamp(Math.cos(err) * 1.2, 0.25, 1)
      sp.vx += (Math.cos(head) * want - sp.vx) * damp(2.6, dt)
      sp.vy += (Math.sin(head) * want - sp.vy) * damp(2.6, dt)
      sp.th += clamp(err, -1.6 * dt, 1.6 * dt)
    } else {
      sp.vx += (0 - sp.vx) * damp(3, dt)
      sp.vy += (0 - sp.vy) * damp(3, dt)
      if (sp.mode === "walk" && !moved) { sp.mode = "idle"; sp.idleT = 0; sp.ix = p.x; sp.iy = p.y }
    }
    sp.x += sp.vx * dt
    sp.y += sp.vy * dt
    sp.turn += (angDiff(th0, sp.th) / Math.max(dt, 1e-3) - sp.turn) * damp(5, dt)

    // the reaching arm: toward a fly within reach, or the pointer when it rests nearby
    let target = null
    if (!reduced && sp.mode !== "sleep" && sp.mode !== "enter") {
      if (sp.grab) target = sp.grab.phase === "out" ? { x: fly.x, y: fly.y } : { x: sp.rx, y: sp.ry }
      else if (fly.catchable() && still > 1.4 && Math.hypot(fly.x - sp.x, fly.y - sp.y) < S * 0.85) { sp.grab = { phase: "out", t: 0 }; target = { x: fly.x, y: fly.y } }
      else if (p.has && near < S * 1.05 && p.speed < 500) target = { x: p.x, y: p.y }
    }
    if (target) {
      let best = -1, bd = 9
      const ang = angDiff(sp.th, Math.atan2(target.y - sp.y, target.x - sp.x))
      for (let k = 0; k < 8; k++) { const d = Math.abs(angDiff(-ARMS[k].a, ang)); if (d < bd) { bd = d; best = k } }
      if (sp.reach >= 0 && sp.reach !== best && sp.reachAmt > 0.15) best = sp.reach
      sp.reach = best
      sp.rx = target.x; sp.ry = target.y
    }
    sp.reachAmt += ((target ? 1 : 0) - sp.reachAmt) * damp(target ? 3 : 4, dt)
    if (sp.reachAmt < 0.02 && !target) sp.reach = -1

    // grabbing a fly: arm out to it, then curl it back under to the mouth
    const g = sp.grab
    if (g) {
      g.t += dt
      if (g.phase === "out" && (!fly.on || stage.time - p.lastMove < 0.2)) { sp.grab = null; fly.held = false }
      else if (g.phase === "out" && sp.reachAmt > 0.85 && g.t > 0.7) { g.phase = "in"; g.t = 0; fly.held = true }
      else if (g.phase === "in" && g.t > 0.9) { fly.eaten(); sp.grab = null; sp.mood = 0.9 }
    }

    if (sp.mode === "idle") {
      sp.idleT += dt
      if (!reduced && sp.idleT > SLEEP_AFTER && !fly.on && near > S * 1.2) { sp.mode = "sleep"; sp.ix = p.x; sp.iy = p.y }
    }
    const sleeping = sp.mode === "sleep"
    sp.sleep += ((sleeping ? 1 : 0) - sp.sleep) * damp(sleeping ? 0.7 : 5, dt)
    sp.mood = Math.max(sp.reach >= 0 ? 0.35 : 0, sp.mood - dt * 0.3)
    sp.flash = Math.max(0, sp.flash - dt * 1.6)
    sp.bend += (clamp(-sp.turn * 0.35, -0.8, 0.8) - sp.bend) * damp(3, dt)
    sp.breath += dt * (sleeping ? 0.25 : 0.45)
    sp.nextBlink -= dt
    if (sp.nextBlink <= 0 && !sleeping) { sp.lid = 0.25; sp.nextBlink = 3 + rand() * 4 }
    sp.lid = Math.max(0, sp.lid - dt)
    sp.vz += (-sp.z * 120 - sp.vz * 10) * dt
    sp.z += sp.vz * dt
  }

  function stepTips(dt) {
    const S = stage.S, speed = Math.hypot(sp.vx, sp.vy)
    let stepping = 0
    const errs = new Float32Array(8)
    for (let k = 0; k < 8; k++) {
      homeOf(k, 0.32)
      const g = tips[k]
      errs[k] = Math.hypot(g.fx - homes[k * 2], g.fy - homes[k * 2 + 1])
      if (errs[k] > S * 0.7) { g.fx = homes[k * 2]; g.fy = homes[k * 2 + 1]; g.stepping = false; errs[k] = 0 }
      if (g.stepping) stepping++
    }
    const allow = speed > S * 0.25 ? 3 : 1
    const thresh = (speed > S * 0.05 ? 0.09 : 0.03) * S
    while (stepping < allow) {
      let best = -1, be = thresh
      for (let k = 0; k < 8; k++) if (!tips[k].stepping && k !== sp.reach && errs[k] > be && !tips[(k + 1) % 8].stepping && !tips[(k + 7) % 8].stepping) { be = errs[k]; best = k }
      if (best < 0) break
      const g = tips[best]
      g.stepping = true; g.t = 0; g.sx = g.fx; g.sy = g.fy; g.dur = clamp(0.42 - (speed / S) * 0.15, 0.26, 0.42)
      stepping++
    }
    for (let k = 0; k < 8; k++) {
      const g = tips[k]
      if (!g.stepping) { g.fz += (0 - g.fz) * damp(12, dt); continue }
      g.t += dt / g.dur
      const f = Math.min(1, g.t), e = f * f * (3 - 2 * f)
      g.fx = g.sx + (homes[k * 2] - g.sx) * e
      g.fy = g.sy + (homes[k * 2 + 1] - g.sy) * e
      g.fz = Math.sin(Math.PI * f)
      if (f >= 1) { g.stepping = false; g.fz = 0 }
    }
  }

  // One arm: from its base on the crown down to its tip, bowing sideways
  // where it is longer than the gap, then curling at the end.
  const AX = new Float32Array(NA), AY = new Float32Array(NA), AZ = new Float32Array(NA)
  function shapeArm(k, tx, ty, tz, lift, curl) {
    const A = ARMS[k], L = arms[k], C = L.C
    const bx = A.base[0], by = A.base[1], bz = A.base[2]
    const cx = tx - bx, cy = ty - by, c = Math.hypot(cx, cy) || 1e-4
    const nx = -cy / c, ny = cx / c
    const bow = Math.sqrt(Math.max(0, ARM * ARM - c * c)) * 0.34 * A.side + Math.sin(sp.t * 0.9 + k * 1.7) * 0.02
    const tipGround = armR(1) * 0.85 + 0.004
    for (let i = 0; i < NA; i++) {
      const u = i / (NA - 1), b = bow * Math.sin(Math.PI * u)
      AX[i] = bx + cx * u + nx * b
      AY[i] = by + cy * u + ny * b
      AZ[i] = lerp(bz, armR(u) * 0.85 + 0.004, smooth(0, 0.3, u)) + lift * 0.12 * Math.sin(Math.PI * Math.min(1, u * 1.15)) + (tz - tipGround) * smooth(0.3, 1, u)
    }
    // each segment past 55% of the way turns a little more than the last: a spiral tip
    let x = AX[0], y = AY[0]
    for (let i = 0; i < NA; i++) {
      const u = i / (NA - 1), r = armR(u), w = u > 0.55 ? (u - 0.55) / 0.45 : 0
      if (i > 0) {
        const sx = AX[i] - AX[i - 1], sy = AY[i] - AY[i - 1]
        const ang = curl * w * w * 5.5 * -A.side
        const ca = Math.cos(ang), sa = Math.sin(ang)
        x += sx * ca - sy * sa
        y += sx * sa + sy * ca
      }
      C[i * 3] = x; C[i * 3 + 1] = y; C[i * 3 + 2] = Math.max(AZ[i] + curl * 0.02 * w, r * 0.7)
      const web = 1 - smooth(0, 0.2, u)
      L.W[i] = r * (1 + 1.4 * web)
      L.H[i] = r * 0.85 * (1 - 0.35 * web)
    }
    L.build()
  }

  function pose() {
    const S = stage.S
    body.position.set(sp.x, -sp.y, sp.z)
    body.rotation.set(0, 0, -sp.th)
    rig.scale.setScalar(S)
    root.updateMatrixWorld(true)
    inv.copy(rig.matrixWorld).invert()

    // head and mantle: one tube, closed at both ends, the mantle swinging and breathing
    const br = 1 + 0.045 * Math.sin(sp.breath * TAU) * (1 - sp.sleep * 0.5)
    const low = sp.sleep * 0.03
    for (let i = 0; i < NM; i++) {
      const v = -0.04 + (1.06 * i) / (NM - 1)
      const headR = 0.07 * Math.sqrt(Math.max(0, 1 - ((v - 0.16) / 0.2) ** 2))
      const mantR = 0.108 * Math.sqrt(Math.max(0, 1 - ((v - 0.6) / 0.42) ** 2)) * (v > 0.3 ? br : 1)
      const r = Math.max(headR, mantR)
      mantle.C[i * 3] = 0.11 - 0.47 * v
      mantle.C[i * 3 + 1] = sp.bend * smooth(0.3, 1, v) * 0.16 + Math.sin(sp.t * 1.3) * 0.012 * smooth(0.5, 1, v)
      mantle.C[i * 3 + 2] = 0.082 + 0.05 * smooth(0.25, 0.85, v) - low
      mantle.W[i] = r
      mantle.H[i] = r * 0.94
    }
    mantle.build()
    for (const e of eyes) e.position.z = 0.128 - low

    // arms: planted tips, the reaching arm, the curled ones
    const calm = 1 - smooth(0, 0.3, Math.hypot(sp.vx, sp.vy) / S)
    for (let k = 0; k < 8; k++) {
      const g = tips[k]
      v3.set(g.fx, -g.fy, 0).applyMatrix4(inv)
      let tx = v3.x, ty = v3.y, tz = armR(1) * 0.85 + 0.004
      let lift = g.fz, curl = 0.18 + 0.35 * calm + sp.sleep * 0.9
      if (k === sp.reach && sp.reachAmt > 0.01) {
        let rx = sp.rx, ry = sp.ry
        if (sp.grab && sp.grab.phase === "in") { const w = smooth(0, 0.9, sp.grab.t); rx = lerp(sp.rx, sp.x, w); ry = lerp(sp.ry, sp.y, w) }
        v3.set(rx, -ry, 0).applyMatrix4(inv)
        const A = ARMS[k], dx = v3.x - A.base[0], dy = v3.y - A.base[1], d = Math.hypot(dx, dy) || 1, m = Math.min(d, ARM * 0.92)
        const w = smooth(0, 1, sp.reachAmt)
        tx = lerp(tx, A.base[0] + (dx / d) * m, w); ty = lerp(ty, A.base[1] + (dy / d) * m, w)
        tz = lerp(tz, 0.1, w)
        lift = Math.max(lift, w * 0.6)
        curl = lerp(curl, sp.grab ? 0.55 : 0.32 + Math.sin(sp.t * 2.4) * 0.12, w)
        if (fly.held) {
          v3.set(tx, ty, tz).applyMatrix4(rig.matrixWorld)
          stage.toPage(v3, page)
          fly.x = page.x; fly.y = page.y
        }
      }
      shapeArm(k, tx, ty, tz, lift, curl)
    }
    U.uLid.value = Math.max(sp.sleep, sp.lid > 0 ? Math.sin((sp.lid / 0.25) * Math.PI) : 0)
  }

  return {
    update(dt) {
      think(dt)
      stepTips(dt)
      pose()
      U.uTime.value = stage.time
      U.uMood.value = sp.mood
      U.uFlash.value = sp.flash
      U.uDream.value = sp.sleep
      U.uPale.value = sp.sleep * 0.5
      const S = stage.S
      fly.update(dt, sp.x, sp.y, !reduced && sp.mode !== "enter" && sp.mode !== "sleep")
      drawInk(dt)
      fly.draw(stage.time)
      stage.light(sp.x, sp.y, S * 1.15)
      stage.blob(sp.x - Math.cos(sp.th) * S * 0.08, sp.y - Math.sin(sp.th) * S * 0.08, S * 0.55, S * 0.4, sp.th, 0.45)
      stage.toPage(v3.set(0.02, 0, 0.22).applyMatrix4(rig.matrixWorld), page)
      stage.drawZ(page.x, page.y, sp.sleep, stage.time)
    },
    box() {
      const r = stage.S * 1.0
      return { x0: sp.x - r, x1: sp.x + r, y0: sp.y - r, y1: sp.y + r }
    },
    dispose() {
      disposeTree(root)
    },
    debug: sp,
    fly,
  }
}
