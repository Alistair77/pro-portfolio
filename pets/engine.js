// Shared stage for the page pets (chameleon, snake, tortoise, eagle, butterfly).
//
// One fixed overlay holds three layers: a 2D canvas under the pet (ink), a
// WebGL canvas for the pet itself, rendered only inside a scissor box around
// it, and a 2D canvas above it (tongue, fly, z's). The stage owns the lights,
// the shadow catcher, the pointer, the flies that pets hunt, the tour of the
// page's spots (stage.spots), a tube builder (Loft) for bodies, tails and arms,
// and the procedural skin shader.
import * as THREE from "../assets/vendor/three.module.min.js"
import { RoomEnvironment } from "../assets/vendor/RoomEnvironment.js"

export { THREE }

export const TAU = Math.PI * 2
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const damp = (k, dt) => 1 - Math.exp(-k * dt)
export const lerp = (a, b, t) => a + (b - a) * t
export const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function mulberry(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Two-bone IK: hip h, foot target f, bone lengths, a pole the knee bends
// toward. Writes the knee into out[0..2] and the (reach-clamped) foot into out[3..5].
export function solveLimb(h, f, l1, l2, pole, out) {
  let dx = f[0] - h[0], dy = f[1] - h[1], dz = f[2] - h[2]
  const d = Math.hypot(dx, dy, dz) || 1e-6
  const dc = clamp(d, Math.abs(l1 - l2) * 1.001 + 1e-6, (l1 + l2) * 0.999)
  dx /= d; dy /= d; dz /= d
  const a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc)
  const k = Math.sqrt(Math.max(0, l1 * l1 - a * a))
  let px = pole[0], py = pole[1], pz = pole[2]
  const dot = px * dx + py * dy + pz * dz
  px -= dx * dot; py -= dy * dot; pz -= dz * dot
  const pl = Math.hypot(px, py, pz) || 1
  out[0] = h[0] + dx * a + (px / pl) * k
  out[1] = h[1] + dy * a + (py / pl) * k
  out[2] = h[2] + dz * a + (pz / pl) * k
  out[3] = h[0] + dx * dc
  out[4] = h[1] + dy * dc
  out[5] = h[2] + dz * dc
  return out
}

// A colour a camouflaging animal can actually wear on top of a page colour:
// same hue, never washed out, never black. rgb 0..255 in, sRGB 0..1 out.
export function camo(rgb) {
  const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
  const l = (mx + mn) / 2, d = mx - mn
  let h = 0, s = 0
  if (d > 1e-6) {
    s = d / (1 - Math.abs(2 * l - 1))
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  if (s < 0.08) { h = 96; s = 0.18 } // greys: a quiet olive grey
  return hsl(h, clamp(s * 1.1, 0.22, 0.85), clamp(l, 0.3, 0.66))
}

export function hsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [r + m, g + m, b + m]
}

// ---------------------------------------------------------------------------
// GLSL shared by every skin: hashes, value noise, cells, and a bump-to-normal.
// ---------------------------------------------------------------------------

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n * 17.0)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
// x: distance to the nearest cell centre, y: to the second nearest, z: cell id
vec3 cells(vec2 p, float jitter) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = h22(i + g);
    vec2 r = g + 0.5 + (o - 0.5) * jitter - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = o.x; } else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
vec3 petPerturb(vec3 surfPos, vec3 n, float h, float scale, float face) {
  vec3 sx = normalize(dFdx(surfPos)), sy = normalize(dFdy(surfPos));
  vec2 dh = vec2(dFdx(h), dFdy(h)) * scale;
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - grad);
}
`

const glslType = (v) => (v && v.isColor ? "vec3" : v && v.isVector2 ? "vec2" : v && v.isVector3 ? "vec3" : v && v.isVector4 ? "vec4" : v && v.isTexture ? "sampler2D" : "float")
let skinId = 0

// A physical material whose colour, roughness, glow and bump come from
// petSkin(pat, col, bump, rough, glow) in `glsl`. `pat` is a per-vertex vec4
// the pet fills in (where on the body a vertex is), so patterns stay glued to
// the skin while the mesh bends. coatBump: the clearcoat follows the bump too,
// so a glossy skin glints scale by scale instead of like a smooth tube.
export function skinMaterial({ uniforms, glsl, bump = 1, physical = {}, coatBump = false }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, ...physical })
  const decl = Object.entries(uniforms).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join("\n")
  const key = "pet-skin-" + skinId++
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = "attribute vec4 pat;\nvarying vec4 vPat;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvPat = pat;")
    sh.fragmentShader =
      `varying vec4 vPat;\n${decl}\n${NOISE_GLSL}\n${glsl}\n` +
      sh.fragmentShader
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\nfloat pBump = 0.0; float pRough = -1.0; vec3 pGlow = vec3(0.0);\npetSkin(vPat, diffuseColor.rgb, pBump, pRough, pGlow);\ntotalEmissiveRadiance += pGlow;",
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (pRough >= 0.0) roughnessFactor = pRough;")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\nnormal = petPerturb(-vViewPosition, normal, pBump, ${bump.toFixed(3)}, faceDirection);`)
        .replace("#include <clearcoat_normal_fragment_maps>", "#include <clearcoat_normal_fragment_maps>" + (coatBump ? "\nclearcoatNormal = normal;" : ""))
        // and no coat where the skin is rough (the seams between scales), or every seam glints
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>" + (coatBump ? "\nmaterial.clearcoat *= 1.0 - smoothstep(0.45, 0.65, roughnessFactor);" : ""))
  }
  m.customProgramCacheKey = () => key
  return m
}

// ---------------------------------------------------------------------------
// Loft: a tube through a list of ring centres, each ring an ellipse (w across,
// h up) with an optional crest along the top. Frames are parallel-transported
// from a reference up, so a tube lying on the page keeps its belly down.
// level: wherever the tube is not standing upright, its frame is turned back
// to the page's up, so a long body that rises and bends never rolls over.
// pat = (u along the tube, angle around it, region, extra).
// ---------------------------------------------------------------------------

export class Loft {
  constructor(rings, M, { material, region = 0, u0 = 0, u1 = 1, belly = 0.86, crestWidth = 0.24, cast = true, receive = false, extra = 0, level = 0 }) {
    this.n = rings
    this.M = M
    this.belly = belly
    this.level = level
    this.C = new Float32Array(rings * 3)
    this.W = new Float32Array(rings)
    this.H = new Float32Array(rings)
    this.K = new Float32Array(rings)
    this.up = [0, 0, 1]
    const cols = M + 1 // the seam column (on the belly) is doubled so the pattern does not smear
    this.cos = new Float32Array(cols)
    this.sin = new Float32Array(cols)
    this.crest = new Float32Array(cols)
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(rings * cols * 3)
    const pat = new Float32Array(rings * cols * 4)
    for (let j = 0; j < cols; j++) {
      const th = -Math.PI / 2 + (j / M) * TAU
      this.cos[j] = Math.cos(th)
      this.sin[j] = Math.sin(th)
      this.crest[j] = Math.exp(-(((th - Math.PI / 2) / crestWidth) ** 2))
      for (let i = 0; i < rings; i++) pat.set([u0 + ((u1 - u0) * i) / Math.max(1, rings - 1), th, region, extra], (i * cols + j) * 4)
    }
    const idx = []
    for (let i = 0; i < rings - 1; i++)
      for (let j = 0; j < M; j++) {
        const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1
        idx.push(a, b, c, b, d, c)
      }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    g.setAttribute("pat", new THREE.BufferAttribute(pat, 4))
    g.setIndex(idx)
    this.geometry = g
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.castShadow = cast
    this.mesh.receiveShadow = receive
    this.mesh.frustumCulled = false
  }

  build() {
    const { C, W, H, K, n, M, belly } = this
    const cols = M + 1
    const P = this.geometry.attributes.position.array
    let ux = this.up[0], uy = this.up[1], uz = this.up[2]
    let tx = 1, ty = 0, tz = 0
    for (let i = 0; i < n; i++) {
      const a = (i > 0 ? i - 1 : 0) * 3, b = (i < n - 1 ? i + 1 : n - 1) * 3
      let x = C[b] - C[a], y = C[b + 1] - C[a + 1], z = C[b + 2] - C[a + 2]
      const l = Math.hypot(x, y, z)
      if (l > 1e-7) { tx = x / l; ty = y / l; tz = z / l }
      const d = ux * tx + uy * ty + uz * tz
      ux -= tx * d; uy -= ty * d; uz -= tz * d
      let ul = Math.hypot(ux, uy, uz)
      if (ul < 1e-5) {
        // tangent ran into the old up: pick any perpendicular
        if (Math.abs(tz) < 0.9) { ux = -tx * tz; uy = -ty * tz; uz = 1 - tz * tz } else { ux = 1 - tx * tx; uy = -tx * ty; uz = -tx * tz }
        ul = Math.hypot(ux, uy, uz)
      }
      ux /= ul; uy /= ul; uz /= ul
      const lv = this.level * smooth(0.97, 0.75, Math.abs(tz))
      if (lv > 0) {
        const wx = -tx * tz, wy = -ty * tz, wz = 1 - tz * tz, wl = Math.hypot(wx, wy, wz) || 1
        ux += (wx / wl - ux) * lv; uy += (wy / wl - uy) * lv; uz += (wz / wl - uz) * lv
        const e = ux * tx + uy * ty + uz * tz
        ux -= tx * e; uy -= ty * e; uz -= tz * e
        const el = Math.hypot(ux, uy, uz) || 1
        ux /= el; uy /= el; uz /= el
      }
      const bx = uy * tz - uz * ty, by = uz * tx - ux * tz, bz = ux * ty - uy * tx
      const cx = C[i * 3], cy = C[i * 3 + 1], cz = C[i * 3 + 2]
      const w = W[i], h = H[i], k = K[i]
      for (let j = 0; j < cols; j++) {
        const s = this.sin[j], c = this.cos[j]
        const up = (s < 0 ? h * belly : h) * s + k * this.crest[j]
        const o = (i * cols + j) * 3
        P[o] = cx + bx * w * c + ux * up
        P[o + 1] = cy + by * w * c + uy * up
        P[o + 2] = cz + bz * w * c + uz * up
      }
    }
    this.geometry.attributes.position.needsUpdate = true
    this.geometry.computeVertexNormals()
    // the doubled seam column shares one normal
    const N = this.geometry.attributes.normal.array
    for (let i = 0; i < n; i++) {
      const a = i * cols * 3, b = (i * cols + M) * 3
      for (let q = 0; q < 3; q++) N[a + q] = N[b + q] = (N[a + q] + N[b + q]) / 2
    }
    this.geometry.attributes.normal.needsUpdate = true
  }
}

// A sphere reshaped by fn(x, y, z, out) -> out.p (position), out.pat. Seam and
// pole vertices are welded in the normals so no seams show in the lighting.
export function blobGeometry(wSeg, hSeg, fn) {
  const g = new THREE.SphereGeometry(1, wSeg, hSeg)
  g.deleteAttribute("uv")
  const pos = g.attributes.position, n = pos.count
  const pat = new Float32Array(n * 4), out = { p: [0, 0, 0], pat: [0, 0, 0, 0] }
  const groups = new Map()
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const key = Math.round(x * 1e4) + "," + Math.round(y * 1e4) + "," + Math.round(z * 1e4)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(i)
    fn(x, y, z, out)
    pos.setXYZ(i, out.p[0], out.p[1], out.p[2])
    pat.set(out.pat, i * 4)
  }
  g.setAttribute("pat", new THREE.BufferAttribute(pat, 4))
  g.userData.weld = [...groups.values()].filter((v) => v.length > 1)
  g.userData.base = Float32Array.from(pos.array)
  reweld(g)
  return g
}

export function reweld(g) {
  g.computeVertexNormals()
  const N = g.attributes.normal.array
  for (const grp of g.userData.weld) {
    let x = 0, y = 0, z = 0
    for (const i of grp) { x += N[i * 3]; y += N[i * 3 + 1]; z += N[i * 3 + 2] }
    const l = Math.hypot(x, y, z) || 1
    for (const i of grp) { N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l }
  }
  g.attributes.normal.needsUpdate = true
}

// ---------------------------------------------------------------------------
// The stage
// ---------------------------------------------------------------------------

const layerCss = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none"

export function createStage({ zIndex = 80, maxDpr = 2 } = {}) {
  const wrap = document.createElement("div")
  wrap.className = "pet-layer"
  wrap.setAttribute("aria-hidden", "true")
  wrap.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${zIndex};overflow:hidden;contain:strict`
  const below = document.createElement("canvas")
  const glc = document.createElement("canvas")
  const above = document.createElement("canvas")
  for (const c of [below, glc, above]) c.style.cssText = layerCss
  wrap.append(below, glc, above)

  const renderer = new THREE.WebGLRenderer({ canvas: glc, alpha: true, antialias: true, powerPreference: "high-performance" })
  document.body.append(wrap)
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = env
  scene.environmentIntensity = 0.6
  const hemi = new THREE.HemisphereLight(0xfff4e6, 0x6a7280, 0.55)
  hemi.position.set(0, 0, 1)
  const key = new THREE.DirectionalLight(0xfff1de, 2.2)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 5
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.5
  const rim = new THREE.DirectionalLight(0xbcd0ff, 0.85)
  scene.add(hemi, key, key.target, rim, rim.target)
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 20000)

  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ color: 0x07101f, opacity: 0.34 }))
  catcher.receiveShadow = true
  scene.add(catcher)
  const blobCanvas = document.createElement("canvas")
  blobCanvas.width = blobCanvas.height = 64
  {
    const b = blobCanvas.getContext("2d")
    const gr = b.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, "rgba(0,0,0,0.6)")
    gr.addColorStop(0.55, "rgba(0,0,0,0.2)")
    gr.addColorStop(1, "rgba(0,0,0,0)")
    b.fillStyle = gr
    b.fillRect(0, 0, 64, 64)
  }
  const blobTex = new THREE.CanvasTexture(blobCanvas)
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, color: 0x07101f }))
  blob.renderOrder = -1
  scene.add(blob)

  const stage = {
    THREE, renderer, scene, camera, hemi, key, rim, wrap,
    W: 1, H: 1, dpr: 1, S: 180, time: 0,
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    ptr: { x: 0, y: 0, has: false, lastMove: -1e9, speed: 0, vx: 0, vy: 0 },
    fxA: above.getContext("2d"),
    fxB: below.getContext("2d"),
    dirtyA: false, dirtyB: false,
    pet: null,
  }

  let raf = 0, last = 0, prevBox = null
  const resize = () => {
    const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight)
    const dpr = Math.min(maxDpr, devicePixelRatio || 1)
    stage.W = W; stage.H = H; stage.dpr = dpr
    for (const c of [below, above]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
    renderer.setPixelRatio(dpr)
    renderer.setSize(W, H, false)
    const dist = H / 2 / Math.tan((camera.fov * Math.PI) / 360)
    camera.aspect = W / H
    camera.position.set(W / 2, -H / 2, dist)
    camera.near = dist * 0.3
    camera.far = dist * 1.6
    camera.lookAt(W / 2, -H / 2, 0)
    camera.updateProjectionMatrix()
    stage.S = clamp(Math.min(W, H * 1.4) * 0.27, 150, 320)
    prevBox = null
    stage.pet?.resize?.()
  }

  // ---------------- pointer ----------------
  const onMove = (x, y) => {
    const p = stage.ptr
    const now = stage.time
    if (p.has) {
      const dt = Math.max(1 / 240, now - (p.t ?? now))
      const vx = (x - p.x) / dt, vy = (y - p.y) / dt
      p.vx += (vx - p.vx) * 0.35
      p.vy += (vy - p.vy) * 0.35
      p.speed = Math.hypot(p.vx, p.vy)
      if (Math.hypot(x - p.x, y - p.y) > 0.5) p.lastMove = now
    } else p.lastMove = now
    p.t = now
    p.x = x
    p.y = y
    p.has = true
  }
  const pm = (e) => onMove(e.clientX, e.clientY)
  const tm = (e) => { const t = e.touches[0]; if (t) onMove(t.clientX, t.clientY) }
  addEventListener("pointermove", pm, { passive: true })
  addEventListener("pointerdown", pm, { passive: true })
  addEventListener("touchstart", tm, { passive: true })
  addEventListener("touchmove", tm, { passive: true })
  addEventListener("resize", resize)
  resize()

  // ---------------- helpers for pets ----------------
  const v = new THREE.Vector3()
  stage.toPage = (p, out = { x: 0, y: 0 }) => {
    v.copy(p).project(camera)
    out.x = (v.x * 0.5 + 0.5) * stage.W
    out.y = (0.5 - v.y * 0.5) * stage.H
    return out
  }
  // Key light, rim, shadow catcher and contact shade, centred on the pet.
  stage.light = (cx, cy, span) => {
    const S = stage.S
    key.position.set(cx - S * 0.9, -cy + S * 1.3, S * 3.2)
    key.target.position.set(cx, -cy, 0)
    const sc = key.shadow.camera
    sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span
    sc.near = 1; sc.far = S * 8
    sc.updateProjectionMatrix()
    rim.position.set(cx + S, -cy - S * 1.5, S)
    rim.target.position.set(cx, -cy, 0)
    catcher.position.set(cx, -cy, 0)
    catcher.scale.set(span * 2.4, span * 2.4, 1)
  }
  stage.blob = (x, y, w, h, rot, alpha) => {
    blob.visible = alpha > 0.01
    blob.position.set(x, -y, 0.3)
    blob.rotation.z = -rot
    blob.scale.set(w, h, 1)
    blob.material.opacity = clamp(alpha, 0, 1)
  }
  stage.setBounce = (rgb) => hemi.groundColor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace)

  // What colour is the page under (x, y)? An element's petSample(x, y) or data-pet-color wins, then an
  // element's own background, then an image's average; transparent elements
  // pass through to whatever is behind them.
  const probe = document.createElement("canvas")
  probe.width = probe.height = 8
  const pctx = probe.getContext("2d", { willReadFrequently: true })
  const cssCache = new Map(), imgCache = new Map()
  const css = (str) => {
    if (cssCache.has(str)) return cssCache.get(str)
    pctx.clearRect(0, 0, 1, 1)
    pctx.fillStyle = "#000"
    pctx.fillStyle = str
    pctx.fillRect(0, 0, 1, 1)
    const d = pctx.getImageData(0, 0, 1, 1).data
    const c = [d[0], d[1], d[2], d[3] / 255]
    if (cssCache.size > 200) cssCache.clear()
    cssCache.set(str, c)
    return c
  }
  const imgAvg = (img) => {
    const k = img.currentSrc || img.src
    if (imgCache.has(k)) return imgCache.get(k)
    let c = null
    try {
      pctx.clearRect(0, 0, 8, 8)
      pctx.drawImage(img, 0, 0, 8, 8)
      const d = pctx.getImageData(0, 0, 8, 8).data
      let r = 0, g = 0, b = 0, a = 0
      for (let i = 0; i < d.length; i += 4) { const w = d[i + 3]; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; a += w }
      if (a > 0) c = [r / a, g / a, b / a, 1]
    } catch { c = null }
    imgCache.set(k, c)
    return c
  }
  stage.sample = (x, y) => {
    const els = document.elementsFromPoint(clamp(x, 0, stage.W - 1), clamp(y, 0, stage.H - 1))
    for (const el of els) {
      if (wrap.contains(el)) continue
      if (el.petSample) return el.petSample(x, y) // a painted background (the hero silk) knows its own colour
      const tag = el.dataset?.petColor
      if (tag) return css(tag)
      if (el.tagName === "IMG" && el.complete && el.naturalWidth) {
        const c = imgAvg(el)
        if (c) return c
      }
      const c = css(getComputedStyle(el).backgroundColor)
      if (c[3] > 0.45) return c
    }
    return css(getComputedStyle(document.body).backgroundColor)
  }

  // ---------------- poke and drag ----------------
  // A press on the pet itself belongs to the pet: a click pokes it (pet.poke),
  // a drag or a long press carries it (pet.lift, then stage.grab follows the
  // pointer, then pet.drop). Presses anywhere else reach the page as usual.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), meshes = [], hits = []
  const RING = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]
  stage.hit = (x, y, slop = 0) => {
    const b = stage.pet?.box()
    if (!b || x < b.x0 - slop || x > b.x1 + slop || y < b.y0 - slop || y > b.y1 + slop) return false
    meshes.length = 0
    scene.traverseVisible((o) => {
      if (!o.isMesh || o === catcher || o === blob || o.userData.noHit) return // noHit: scenery, like a pet's flower
      o.geometry.computeBoundingSphere() // pet meshes are rebuilt every frame
      meshes.push(o)
    })
    for (let k = 0; k < (slop ? RING.length : 1); k++) {
      ndc.set(((x + RING[k][0] * slop) / stage.W) * 2 - 1, 1 - ((y + RING[k][1] * slop) / stage.H) * 2)
      ray.setFromCamera(ndc, camera)
      hits.length = 0
      if (ray.intersectObjects(meshes, false, hits).length) return true
    }
    return false
  }
  const grab = (stage.grab = { on: false, drag: false, id: -1, x0: 0, y0: 0, t0: 0, x: 0, y: 0 })
  let swallowClick = 0, hoverAt = 0, hover = ""
  const fine = matchMedia("(hover: hover)").matches
  const setHover = (h) => {
    if (h === hover) return
    hover = h
    const html = document.documentElement
    html.style.cursor = h
    // the site's cursor label (interaction/pointer.js) reads the nearest [data-cursor]
    if (h === "grab") html.dataset.cursor = "Poke · drag"
    else delete html.dataset.cursor
  }
  const lift = () => {
    grab.drag = true
    setHover("grabbing")
    stage.pet?.lift?.(grab.x0, grab.y0)
  }
  const down = (e) => {
    if (grab.on || e.button > 0 || stage.reduced) return
    if (!stage.hit(e.clientX, e.clientY, e.pointerType === "touch" ? 16 : 5) || onSpot(e.clientX, e.clientY)) return
    e.preventDefault()
    e.stopPropagation()
    Object.assign(grab, { on: true, drag: false, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: stage.time })
    onMove(e.clientX, e.clientY)
  }
  const drag = (e) => {
    if (!grab.on || e.pointerId !== grab.id) return
    if (e.pointerType === "mouse" && !e.buttons) return release(e) // let go outside the window
    grab.x = e.clientX; grab.y = e.clientY
    if (!grab.drag && Math.hypot(grab.x - grab.x0, grab.y - grab.y0) > 6) lift()
  }
  const release = (e) => {
    if (!grab.on || (e.pointerId !== undefined && e.pointerId !== grab.id)) return
    grab.on = false
    swallowClick = performance.now() + 600
    if (grab.drag) { grab.drag = false; stage.pet?.drop?.() } else if (e.type === "pointerup") stage.pet?.poke?.(grab.x0, grab.y0)
    setHover("")
    hoverAt = 0
  }
  const block = (e) => { if (grab.on && e.cancelable) e.preventDefault() }
  const touch = (e) => {
    const t = e.touches[0] // some browsers send touchstart before pointerdown
    if (e.cancelable && (grab.on || (t && !stage.reduced && stage.hit(t.clientX, t.clientY, 16) && !onSpot(t.clientX, t.clientY)))) e.preventDefault()
  }
  const click = (e) => {
    if (performance.now() > swallowClick) return
    swallowClick = 0
    e.preventDefault()
    e.stopPropagation()
  }
  const cancel = () => release({ type: "cancel" })
  addEventListener("pointerdown", down, { capture: true })
  addEventListener("pointermove", drag, { passive: true })
  addEventListener("pointerup", release)
  addEventListener("pointercancel", release)
  addEventListener("blur", cancel)
  addEventListener("click", click, { capture: true })
  // touch: a press on the pet must not scroll the page or open a menu
  addEventListener("touchstart", touch, { passive: false })
  for (const t of ["selectstart", "dragstart", "contextmenu"]) addEventListener(t, block, { capture: true })

  // Called once a frame: long press lifts, and the cursor turns to a hand over the pet.
  const pointerFrame = () => {
    if (grab.on && !grab.drag && stage.time - grab.t0 > 0.35) lift()
    if (!fine || grab.on || stage.time < hoverAt) return
    hoverAt = stage.time + 0.08
    const p = stage.ptr
    setHover(p.has && !stage.reduced && stage.hit(p.x, p.y) && !onSpot(p.x, p.y) ? "grab" : "")
  }

  // z z z over a sleeping pet
  stage.drawZ = (x, y, amount, t) => {
    if (amount < 0.4) return
    const ctx = stage.fxA, S = stage.S
    const a = (amount - 0.4) / 0.6, base = clamp(S / 200, 0.7, 1.3)
    ctx.fillStyle = "#f4efe6"
    ctx.textBaseline = "middle"
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.42 + k / 3) % 1
      ctx.globalAlpha = a * Math.sin(ph * Math.PI)
      ctx.font = "italic 700 " + Math.round((13 + ph * 12) * base) + "px ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
      ctx.fillText("z", x + S * 0.1 + ph * S * 0.14 + Math.sin(t * 1.4 + k * 2) * 4, y - S * 0.1 - ph * S * 0.38)
    }
    ctx.globalAlpha = 1
    stage.dirtyA = true
  }

  // ---------------- tour ----------------
  // stage.spots: page elements (the contact links) the pet visits in turn while they are on screen and the
  // pointer rests. The pet follows a lure that stands in for the pointer (p.tour is set on it), from the
  // spot nearest it toward the far end and back. A spot with the pet over it gets the class "pet-over";
  // a press on a spot goes to the page, pet or no pet, so the links always work.
  stage.spots = []
  const DWELL = 3 // seconds on a spot before moving on
  const lure = { x: 0, y: 0, has: true, lastMove: 0, speed: 0, vx: 0, vy: 0, tour: true }
  const tour = { list: [], at: null, dir: 1, stay: 0, t: 0, scan: 0 }
  const POINTS = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.2], [0.5, 0.8]]
  const inRect = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  const onSpot = (x, y) => tour.list.some((el) => inRect(el.getBoundingClientRect(), x, y))
  const shown = (r, el) => r.width > 0 && r.top >= 0 && r.bottom <= stage.H && (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true)
  const tourFrame = (dt, pet) => {
    const p = stage.ptr
    tour.scan -= dt
    if (tour.scan <= 0) {
      // the page is read ten times a second, not every frame
      tour.scan = 0.1
      tour.list = []
      const b = pet.box()
      for (const el of stage.spots) {
        const r = el.getBoundingClientRect(), on = !stage.reduced && shown(r, el)
        if (on) tour.list.push(el)
        const over = on && r.right > b.x0 && r.left < b.x1 && r.bottom > b.y0 && r.top < b.y1 && POINTS.some(([u, v]) => stage.hit(r.left + u * r.width, r.top + v * r.height))
        el.classList.toggle("pet-over", over)
        if (el === tour.at) { lure.x = r.left + r.width / 2; lure.y = r.top + r.height / 2 }
      }
    }
    const n = tour.list.length
    if (!n || grab.on || (p.has && stage.time - p.lastMove < 1.5)) { tour.at = null; return p } // your pointer leads
    let i = tour.list.indexOf(tour.at)
    if (i >= 0) {
      tour.t += dt
      if (tour.at.classList.contains("pet-over")) tour.stay += dt
    }
    if (i < 0 || tour.stay > DWELL || tour.t > 14) { // seen it, or never got there: on to the next
      if (i < 0) {
        // start at the spot nearest the pet, heading for the far end
        const b = pet.box(), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2
        const d = (el) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) }
        i = tour.list.reduce((a, el, k) => (d(el) < d(tour.list[a]) ? k : a), 0)
        tour.dir = i < (n - 1) / 2 ? 1 : -1
      } else if (n > 1) {
        if (i + tour.dir < 0 || i + tour.dir >= n) tour.dir = -tour.dir
        i += tour.dir
      }
      tour.at = tour.list[i]; tour.stay = 0; tour.t = 0
      const r = tour.at.getBoundingClientRect()
      lure.x = r.left + r.width / 2; lure.y = r.top + r.height / 2
    }
    if (!tour.at.classList.contains("pet-over")) lure.lastMove = stage.time // it keeps calling until the pet is there
    return lure
  }

  // ---------------- loop ----------------
  const frame = (now) => {
    raf = requestAnimationFrame(frame)
    const t = now / 1000
    const dt = Math.min(last ? t - last : 1 / 60, 1 / 20)
    last = t
    stage.time += dt
    for (const [c, k] of [[stage.fxA, "dirtyA"], [stage.fxB, "dirtyB"]]) {
      c.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0)
      if (stage[k]) c.clearRect(0, 0, stage.W, stage.H)
      stage[k] = false
    }
    const pet = stage.pet
    if (!pet) return
    pointerFrame()
    const ptr = stage.ptr
    stage.ptr = tourFrame(dt, pet) // the pet reads stage.ptr: during a tour, the lure
    pet.update(dt)
    stage.ptr = ptr
    const b = pet.box()
    let x0 = clamp(Math.floor(b.x0), 0, stage.W), x1 = clamp(Math.ceil(b.x1), 0, stage.W)
    let y0 = clamp(Math.floor(b.y0), 0, stage.H), y1 = clamp(Math.ceil(b.y1), 0, stage.H)
    const cur = { x0, x1, y0, y1 }
    if (prevBox) { x0 = Math.min(x0, prevBox.x0); x1 = Math.max(x1, prevBox.x1); y0 = Math.min(y0, prevBox.y0); y1 = Math.max(y1, prevBox.y1) }
    prevBox = cur
    if (x1 <= x0 || y1 <= y0) return
    renderer.setScissorTest(true)
    renderer.setScissor(x0, stage.H - y1, x1 - x0, y1 - y0)
    renderer.render(scene, camera)
  }
  const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame) } }
  const stop = () => { cancelAnimationFrame(raf); raf = 0 }
  const vis = () => (document.hidden || !stage.pet ? stop() : start())
  document.addEventListener("visibilitychange", vis)

  const wipe = () => {
    renderer.setScissorTest(false)
    renderer.clear()
    for (const c of [stage.fxA, stage.fxB]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height) }
    prevBox = null
  }
  // Swap the pet: the old one's meshes and materials are disposed.
  stage.use = (factory) => {
    if (stage.pet) { stage.pet.dispose(); stage.pet = null }
    for (const el of stage.spots) el.classList.remove("pet-over")
    tour.at = null
    grab.on = grab.drag = false
    setHover("")
    wipe()
    if (factory) stage.pet = factory(stage)
    vis() // no pet, no frame loop
  }
  stage.destroy = () => {
    stage.use(null)
    stop()
    document.removeEventListener("visibilitychange", vis)
    removeEventListener("pointermove", pm)
    removeEventListener("pointerdown", pm)
    removeEventListener("touchstart", tm)
    removeEventListener("touchmove", tm)
    removeEventListener("pointerdown", down, { capture: true })
    removeEventListener("pointermove", drag)
    removeEventListener("pointerup", release)
    removeEventListener("pointercancel", release)
    removeEventListener("blur", cancel)
    removeEventListener("click", click, { capture: true })
    removeEventListener("touchstart", touch)
    for (const t of ["selectstart", "dragstart", "contextmenu"]) removeEventListener(t, block, { capture: true })
    removeEventListener("resize", resize)
    env.dispose()
    pmrem.dispose()
    blobTex.dispose()
    renderer.dispose()
    wrap.remove()
  }
  return stage
}

// Free every geometry and material under an object.
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose()
    const m = o.material
    if (Array.isArray(m)) m.forEach((x) => x.dispose())
    else m?.dispose()
  })
  root.removeFromParent()
}

// ---------------------------------------------------------------------------
// The flies: each buzzes in now and then, hangs around near the pet, lands for a
// second or two, flees a fast swipe, and gets eaten. Point at it and it
// settles where it is, and the pet comes for it.
// ---------------------------------------------------------------------------

const sprite = (w, h, paint) => {
  const c = document.createElement("canvas")
  c.width = w * 4
  c.height = h * 4
  const d = c.getContext("2d")
  d.scale(4, 4)
  d.translate(w / 2, h / 2)
  paint(d)
  return c
}
let flySprites = null
const makeFlySprites = () => ({
  body: sprite(24, 14, (d) => {
    const g = d.createLinearGradient(0, -4, 0, 4)
    g.addColorStop(0, "#5b5f66")
    g.addColorStop(0.5, "#1d1f24")
    g.addColorStop(1, "#0c0d10")
    d.fillStyle = g
    d.beginPath(); d.ellipse(-4.5, 0, 6, 3.6, 0, 0, TAU); d.fill()
    d.beginPath(); d.ellipse(1.8, 0, 3.6, 3.2, 0, 0, TAU); d.fill()
    d.fillStyle = "rgba(255,255,255,0.18)"
    for (let k = 0; k < 3; k++) d.fillRect(-8 + k * 2.6, -2.8, 1.1, 5.6)
    d.fillStyle = "#8c1a12"
    for (const s of [-1, 1]) { d.beginPath(); d.ellipse(5.2, s * 1.9, 1.9, 1.7, 0, 0, TAU); d.fill() }
    d.fillStyle = "rgba(255,220,210,0.7)"
    d.fillRect(5.4, -2.6, 0.7, 0.7)
  }),
  wing: sprite(20, 10, (d) => {
    const g = d.createLinearGradient(6, 0, -6, 0)
    g.addColorStop(0, "rgba(235,240,255,0.65)")
    g.addColorStop(1, "rgba(190,205,255,0.18)")
    d.fillStyle = g
    d.beginPath(); d.ellipse(0, 0, 8.5, 3.6, 0, 0, TAU); d.fill()
    d.strokeStyle = "rgba(40,40,60,0.35)"
    d.lineWidth = 0.35
    d.stroke()
  }),
})

// Up to two flies are about at once. A pet sees one of them, the focus (the one it holds, else the one you
// point at, else the nearest easy catch), through the same fields a lone fly has; `all` holds both.
export function createFly(stage, rand) {
  flySprites ??= makeFlySprites()
  const all = [makeFly(stage, rand, 6 + rand() * 6), makeFly(stage, rand, 12 + rand() * 8)]
  let focus = all[0], lock = 0
  const cost = (g, hx, hy) => Math.hypot(g.x - hx, g.y - hy) + (g.catchable() ? 0 : stage.S * 2)
  const pick = (hx, hy) => {
    const held = all.find((g) => g.held)
    if (held) return held
    let pointed = null
    for (const g of all) if (g.on && g.wanted > (pointed ? pointed.wanted : 0)) pointed = g
    if (pointed) return pointed
    if (lock > 0 && focus.on) return focus // no flitting between the two
    const on = all.filter((g) => g.on)
    return on.length ? on.reduce((a, b) => (cost(a, hx, hy) <= cost(b, hx, hy) ? a : b)) : focus
  }
  const api = {
    all,
    update(dt, hx, hy, allowed) {
      for (const g of all) g.update(dt, hx, hy, allowed)
      lock -= dt
      const g = pick(hx, hy)
      if (g !== focus) { focus = g; lock = 1.5 }
    },
    draw(time) { for (const g of all) g.draw(time) },
  }
  for (const k of Object.keys(all[0])) if (!(k in api)) Object.defineProperty(api, k, { get: () => focus[k], set: (v) => { focus[k] = v } })
  return api
}

function makeFly(stage, rand, next) {
  // wanted > 0: the pointer is (or just was) on the fly, and pets go for it at once
  const f = { on: false, state: "off", x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0, next, ax: 0, ay: 0, seed: 0, held: false, angle: 0, land: 0, wanted: 0, size: 1, under: false }
  const pickAnchor = (hx, hy) => {
    const S = stage.S, a = rand() * TAU, r = S * (0.75 + rand() * 0.7)
    f.ax = clamp(hx + Math.cos(a) * r, 40, stage.W - 40)
    f.ay = clamp(hy + Math.sin(a) * r, 90, stage.H - 40)
  }
  f.catchable = () => f.on && !f.held && (f.state === "land" || Math.hypot(f.vx, f.vy) < 80)
  f.eaten = () => { f.on = false; f.held = false; f.state = "off"; f.wanted = 0; f.size = 1; f.under = false; f.next = 9 + rand() * 8 }
  f.update = (dt, hx, hy, allowed) => {
    const S = stage.S, p = stage.ptr
    if (!f.on) {
      f.next -= dt
      if (f.next <= 0 && allowed) {
        f.on = true; f.state = "buzz"; f.t = 0; f.life = 18 + rand() * 8; f.seed = rand() * 100; f.held = false
        const side = Math.floor(rand() * 4)
        f.x = side === 0 ? -20 : side === 1 ? stage.W + 20 : rand() * stage.W
        f.y = side === 2 ? -20 : side === 3 ? stage.H + 20 : stage.H * (0.2 + rand() * 0.6)
        f.vx = (stage.W / 2 - f.x) * 0.3
        f.vy = (stage.H / 2 - f.y) * 0.3
        pickAnchor(hx, hy)
      }
      return
    }
    if (f.held) return
    f.t += dt
    // pointed at, it settles on the spot (an easy catch) and stays while you point
    const pd = p.has && !p.tour ? Math.hypot(p.x - f.x, p.y - f.y) : 1e9 // the tour's lure is not you pointing
    if (pd < Math.max(26, S * 0.16) && !stage.grab.on && f.state !== "leave") {
      if (f.wanted <= 0 && f.state !== "land") { f.state = "approach"; f.ax = f.x; f.ay = f.y }
      f.wanted = 2.5
      f.life = Math.max(f.life, f.t + 5)
    } else f.wanted = Math.max(0, f.wanted - dt)
    // a fast swipe close by scares it off
    if (p.has && p.speed > 700 && pd < S * 0.3 && f.wanted <= 0 && !stage.grab.on && f.state !== "leave") {
      f.state = "buzz"
      f.vx += (f.x - p.x) * 4
      f.vy += (f.y - p.y) * 4
      f.life = Math.min(f.life, f.t + 3)
    }
    if (f.t > f.life && f.state !== "leave") f.state = "leave"
    if (f.state === "land") {
      f.vx = f.vy = 0
      if (f.wanted <= 0) f.land -= dt
      if (f.land <= 0) { f.state = "buzz"; f.vy = -120; pickAnchor(hx, hy) }
      return
    }
    const n = f.seed, t = f.t
    let gx = f.ax, gy = f.ay
    if (f.state === "leave") { gx = f.x < stage.W / 2 ? -200 : stage.W + 200; gy = f.y - 100 }
    const wob = f.state === "approach" ? 0.25 : 1
    const ax = (Math.sin(t * 1.7 + n) * 260 + Math.sin(t * 4.3 + n * 2) * 150) * wob + (gx - f.x) * 1.4
    const ay = (Math.cos(t * 1.3 + n * 3) * 220 + Math.sin(t * 5.1 + n) * 130) * wob + (gy - f.y) * 1.4
    f.vx += ax * dt
    f.vy += ay * dt
    const drag = f.state === "approach" ? damp(3.5, dt) : damp(0.6, dt)
    f.vx -= f.vx * drag
    f.vy -= f.vy * drag
    const v = Math.hypot(f.vx, f.vy), maxV = 240
    if (v > maxV) { f.vx *= maxV / v; f.vy *= maxV / v }
    f.x += f.vx * dt
    f.y += f.vy * dt
    if (f.state === "buzz" && rand() < dt * 0.45 && f.t > 1.5) f.state = "approach"
    if (f.state === "approach" && Math.hypot(f.ax - f.x, f.ay - f.y) < 7) { f.state = "land"; f.land = 1.6 + rand() * 2.2; f.angle = Math.atan2(f.vy, f.vx) }
    if (f.state === "leave" && (f.x < -80 || f.x > stage.W + 80 || f.y < -80)) { f.on = false; f.state = "off"; f.next = 9 + rand() * 8 }
  }
  f.draw = (time) => {
    if (!f.on) return
    // under: drawn beneath the pets (pinned under a foot, say), not over them
    const ctx = f.under ? stage.fxB : stage.fxA, { body, wing } = flySprites
    const landed = f.state === "land" || f.held
    const ang = landed ? f.angle : Math.atan2(f.vy, f.vx)
    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.rotate(ang)
    const s = clamp(stage.S / 210, 0.72, 1.2) * f.size // size: a pet eating it bite by bite shrinks it
    ctx.scale(s, s)
    ctx.globalAlpha = 0.2
    ctx.drawImage(body, landed ? -10 : -6, landed ? -5 : 4, 24, 14)
    ctx.globalAlpha = 1
    const beat = landed ? (f.held ? Math.sin(time * 30) * 0.2 : 0) : Math.sin(time * 90)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.rotate(side * (landed ? 0.18 : 0.5 + beat * 0.35))
      ctx.drawImage(wing, -16, side * 4.2 - 5, 20, 10)
      ctx.restore()
    }
    ctx.drawImage(body, -12, -7, 24, 14)
    ctx.restore()
    if (f.under) stage.dirtyB = true
    else stage.dirtyA = true
  }
  return f
}
