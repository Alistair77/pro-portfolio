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

export default function butterfly(stage) {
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
    held: null, spin: 0,
  }
  if (reduced) { sp.x = stage.W - S0 * 0.8; sp.y = stage.H - S0 * 0.6; sp.z = 0; sp.th = -2.3 }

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

    if (sp.held) {
      // held: it beats hard against your fingers
      const h = sp.held, k = damp(12, dt)
      sp.x += (stage.grab.x + h.ox - sp.x) * k
      sp.y += (stage.grab.y + h.oy - sp.y) * k
      sp.vz += ((S * 0.3 - sp.z) * 3.2 - sp.vz) * damp(4, dt)
      sp.z += sp.vz * dt
      sp.startle = 0.3; sp.glide = 0
      sp.roll += (Math.sin(sp.t * 7) * 0.25 - sp.roll) * damp(4, dt)
      if (rand() < dt * 6) shed(1)
    } else if (sp.mode === "perch" || sp.mode === "sleep") {
      sp.perchT += dt
      const near = p.has ? Math.hypot(p.x - sp.x, p.y - sp.y) : 1e9
      const disturbed = !reduced && moved && (Math.hypot(p.x - sp.ix, p.y - sp.iy) > S * 0.35 || (near < S * 0.5 && p.speed > 150))
      if (disturbed && sp.perchT > 0.6) {
        sp.mode = "fly"; sp.flapsLeft = 10; sp.glide = 0; sp.vz = S * 1.6; sp.startle = 0.8
      } else if (!reduced && sp.mode === "perch" && sp.perchT > SLEEP_AFTER) sp.mode = "sleep"
      sp.vx = sp.vy = 0
      sp.z += (0 - sp.z) * damp(10, dt)
    } else {
      // where to go: around the pointer, or down onto it when it rests
      let gx = p.has ? p.x : stage.W * 0.5, gy = p.has ? p.y : stage.H * 0.4
      if (sp.mode !== "land" && !reduced && p.has && still > 1.2 && sp.t > 2.5 && sp.startle <= 0) { sp.mode = "land"; sp.landX = p.x; sp.landY = p.y }
      if (sp.mode === "land") {
        if (moved && Math.hypot(p.x - sp.landX, p.y - sp.landY) > S * 0.3) sp.mode = "fly"
        gx = sp.landX; gy = sp.landY
      } else {
        sp.orbit += dt * (0.9 + 0.4 * Math.sin(sp.t * 0.31))
        const r = S * (0.55 + 0.25 * Math.sin(sp.t * 0.53))
        gx += Math.cos(sp.orbit) * r; gy += Math.sin(sp.orbit) * r * 0.7
      }
      const n = sp.wander + sp.t, k = sp.mode === "land" ? 0.15 : 1
      const dx = gx + (Math.sin(n * 1.7) + Math.sin(n * 2.9)) * S * 0.35 * k - sp.x
      const dy = gy + (Math.cos(n * 1.3) + Math.sin(n * 3.3)) * S * 0.3 * k - sp.y
      const dist = Math.hypot(dx, dy) || 1
      const want = Math.min(S * (sp.mode === "land" ? 1.1 : 2.3), dist * 2.2)
      sp.vx += ((dx / dist) * want - sp.vx) * damp(2.2, dt)
      sp.vy += ((dy / dist) * want - sp.vy) * damp(2.2, dt)
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt
      // height: cruise, sink toward a landing
      const landD = Math.hypot(sp.landX - sp.x, sp.landY - sp.y)
      const zTo = sp.mode === "land" ? smooth(0, S * 0.6, landD) * S * 0.5 : S * (0.62 + 0.15 * Math.sin(sp.t * 0.7))
      sp.vz += ((zTo - sp.z) * 3.2 - sp.vz) * damp(3, dt)
      sp.z += sp.vz * dt
      if (sp.mode === "land" && landD < S * 0.08 && sp.z < S * 0.06) { sp.mode = "perch"; sp.perchT = 0; sp.ix = p.x; sp.iy = p.y; sp.openTo = 0; sp.openT = 1.5 + rand() * 1.5 }
      if (Math.hypot(sp.vx, sp.vy) > S * 0.15) {
        const err = angDiff(sp.th, Math.atan2(sp.vy, sp.vx))
        sp.th += clamp(err, -5 * dt, 5 * dt)
        sp.roll += (clamp(err * 0.8, -0.6, 0.6) - sp.roll) * damp(4, dt)
      }
    }
    const flying = sp.mode === "fly" || sp.mode === "land" || sp.mode === "held"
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
    // perched: mostly shut, now and then opening flat to flash the blue; sip now and then
    if (sp.mode === "perch") {
      sp.openT -= dt
      if (sp.openT <= 0) { sp.openTo = sp.openTo ? 0 : 1; sp.openT = sp.openTo ? 1.4 + rand() * 1.6 : 2.5 + rand() * 3 }
      sp.open += (sp.openTo - sp.open) * damp(2.5, dt)
      sp.sipT -= dt
      if (sp.sipT <= 0) { sp.sip = sp.sip > 0.5 ? 0 : 1; sp.sipT = 2 + rand() * 3 }
    } else { sp.open += (0 - sp.open) * damp(4, dt); sp.sip = 0 }
    sp.sleep += ((sp.mode === "sleep" ? 1 : 0) - sp.sleep) * damp(1.2, dt)
  }

  function pose() {
    const S = stage.S
    const flying = sp.mode === "fly" || sp.mode === "land" || sp.mode === "held"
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
    // proboscis: a coil under the head that unrolls to sip
    const un = smooth(0, 1, sp.sip)
    let x = 0.098, z = -0.005, dir = -0.4
    for (let i = 0; i < 16; i++) {
      const u = i / 15
      if (i > 0) { dir += (1 - un) * 0.5 + un * 0.02; x += Math.cos(dir) * 0.009; z -= Math.sin(dir) * 0.009 }
      proboscis.C[i * 3] = x; proboscis.C[i * 3 + 1] = 0; proboscis.C[i * 3 + 2] = Math.max(z - un * u * 0.02, -0.03)
      proboscis.W[i] = proboscis.H[i] = 0.0024 * (1 - u * 0.4)
    }
    proboscis.build()
    const perched = flying ? 0 : 1
    legs.forEach((l, k) => {
      const side = k % 2 ? -1 : 1, row = Math.floor(k / 2)
      const hx = 0.04 - row * 0.022, fx = hx + (row - 1) * 0.03, low = sp.z / S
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
      if (sp.mode === "perch" || sp.mode === "sleep") { sp.mode = "fly"; sp.flapsLeft = 10; sp.glide = 0; sp.vz = S * 1.6; sp.startle = 1 }
      else { sp.spin = 1; sp.startle = 1; sp.glide = 0; sp.vz += S * 0.8 }
    },
    lift(x, y) {
      sp.held = { ox: sp.x - x, oy: sp.y - y }
      sp.mode = "held"
    },
    drop() {
      if (!sp.held) return
      sp.held = null
      sp.mode = "fly"; sp.flapsLeft = 10; sp.glide = 0; sp.startle = 1; sp.vz = stage.S * 1.4
      shed(10)
    },
    box() {
      const r = stage.S * 0.9 + sp.z * 0.7
      return { x0: sp.x - r, x1: sp.x + r, y0: sp.y - r, y1: sp.y + r }
    },
    dispose() {
      disposeTree(root)
      Object.values(tex).forEach((t) => t.dispose())
      foreGeo.dispose(); hindGeo.dispose(); eyeGeo.dispose()
    },
    debug: sp,
  }
}
