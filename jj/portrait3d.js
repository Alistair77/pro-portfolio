// The hero portrait as a living 3D bust: the photo laid on a mesh pushed out by a depth map
// (assets/me/portrait-depth.png, made by tools/portrait-depth.py from a face mesh of the photo),
// and rigged like a character: the head sits on its own neck and turns apart from the shoulders,
// the eyes lead it toward the cursor and blink, the chest breathes, and purple lightning
// (fx/lightning.js, its "lightning" event) lights up the face and the eyes and makes him blink.
// On touch screens he looks about on his own. Without WebGL, or with reduced motion, the flat <img> stays.
import * as THREE from "../assets/vendor/three.module.min.js"

const img = document.querySelector(".jj-portrait")
const hero = document.querySelector(".jj-hero")
if (img && hero && !matchMedia("(prefers-reduced-motion: reduce)").matches) start().catch(() => {})

// The rig, in photo px (the photo is 1536×1024). Measured from the face mesh of the photo.
const P = { x: 783, y: 500, z: 230 } // origin of the mesh: inside the head, level with the eyes
const NECK = { x: 786, y: 760, z: 120 } // the head turns about this
const HIPS = { x: 786, y: 1024, z: 0 } // the shoulders sway about this
const seamY = (x) => 610 + 180 * Math.exp(-(((x - 786) / 160) ** 2)) // head above, body below; under the chin it dips to the neck
const EYES = [ // corners (x0, y0, x1, y1); upper and lower lid bulge, iris centre
  { a: [654, 464, 733, 469], s: [11, 8, 688, 461] },
  { a: [826, 470, 904, 458], s: [14, 7, 866, 457] },
]
const MAX_YAW = 7, MAX_PITCH = 4 // degrees the head turns, at most: one photo has no sides, so further thins the jaw
const PURPLE = new THREE.Vector3(0.62, 0.3, 1.0)

async function start() {
  const [bmp] = await Promise.all([
    fetch(new URL("../assets/me/portrait-depth.png", import.meta.url))
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" })), // the exact bytes
    img.decode(),
  ])
  if (!/portrait\.webp/.test(img.currentSrc)) return // the placeholder stood in: the depth is not for it
  const W = img.naturalWidth, H = img.naturalHeight // the photo, 1 px = 1 unit
  const GW = 384, GH = 256 // depth grid, matches the generator
  if (bmp.width !== GW || bmp.height !== GH) return
  const cx = Object.assign(document.createElement("canvas"), { width: GW, height: GH }).getContext("2d")
  cx.drawImage(bmp, 0, 0)
  const px = cx.getImageData(0, 0, GW, GH).data
  const d = new Float32Array(GW * GH) // depth toward the camera in photo px: red is the high byte, green the low, in 1/100 px
  for (let k = 0; k < d.length; k++) d[k] = (px[k * 4] * 256 + px[k * 4 + 1]) / 100

  const canvas = document.createElement("canvas")
  canvas.className = "jj-portrait-3d"
  canvas.setAttribute("aria-hidden", "true")
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" })
  renderer.setClearColor(0x000000, 0)

  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const pos = new Float32Array(GW * GH * 3), uv = new Float32Array(GW * GH * 2), head = new Float32Array(GW * GH)
  for (let j = 0, k = 0; j < GH; j++) for (let i = 0; i < GW; i++, k++) {
    const u = i / (GW - 1), v = j / (GH - 1), x = u * W, y = v * H
    pos[k * 3] = x - P.x
    pos[k * 3 + 1] = -(y - P.y)
    pos[k * 3 + 2] = d[k] - P.z
    uv[k * 2] = u
    uv[k * 2 + 1] = 1 - v
    head[k] = 1 - smooth(seamY(x) - 30, seamY(x) + 30, y) // how much of this point follows the head
  }
  const index = []
  for (let j = 0; j < GH - 1; j++) for (let i = 0; i < GW - 1; i++) {
    const a = j * GW + i, b = a + 1, c = a + GW, e = c + 1
    index.push(a, c, b, b, c, e)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3))
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
  geo.setAttribute("aHead", new THREE.BufferAttribute(head, 1))
  geo.setIndex(index)
  geo.computeVertexNormals()

  const map = new THREE.Texture(img)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false // shown near its own size: plain linear keeps the hair and beard crisp
  map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const uniforms = {
    map: { value: map },
    uSize: { value: new THREE.Vector2(W, H) },
    uHead: { value: new THREE.Matrix4() },
    uBody: { value: new THREE.Matrix4() },
    uEye: { value: EYES.map((e) => new THREE.Vector4(...e.a)) },
    uEyeShape: { value: EYES.map((e) => new THREE.Vector4(...e.s)) },
    uGaze: { value: 0 },
    uBlink: { value: 0 },
    uFlash: { value: 0 },
    uFlashDir: { value: new THREE.Vector3(1, 0.5, 0.6) },
    uPurple: { value: PURPLE },
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aHead;
      uniform mat4 uHead, uBody;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        // two bones: points above the neck seam follow the head, those below the shoulders, blended across it
        vec3 p = mix((uBody * vec4(position, 1.0)).xyz, (uHead * vec4(position, 1.0)).xyz, aHead);
        vec3 n = mix(mat3(uBody) * normal, mat3(uHead) * normal, aHead);
        vN = normalize(normalMatrix * n);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec2 uSize;
      uniform vec4 uEye[2], uEyeShape[2];
      uniform float uGaze, uBlink, uFlash;
      uniform vec3 uFlashDir, uPurple;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;

      // Eyes, drawn by moving where the photo is read from. Lids are curves between the corners.
      // Gaze slides the iris sideways (the white squeezes on one side, stretches on the other);
      // a blink brings the upper lid down to the lower, the skin above it stretching down with it.
      vec2 eye(vec2 q, vec4 a, vec4 s, inout float iris) {
        float t = (q.x - a.x) / (a.z - a.x);
        if (t <= 0.0 || t >= 1.0) return q;
        float line = mix(a.y, a.w, t), bulge = 4.0 * t * (1.0 - t);
        float up = line - s.x * bulge, lo = line + s.y * bulge;
        float lid = mix(up, lo, uBlink), band = 12.0;
        if (q.y > up - band && q.y < lid) return vec2(q.x, up - band + (q.y - up + band) / (lid - up + band) * band);
        if (q.y < lid || q.y > lo + 1.5) return q;
        float c = clamp(s.z + uGaze, a.x + 18.0, a.z - 18.0);
        float x = q.x < c ? a.x + (q.x - a.x) * (s.z - a.x) / (c - a.x) : s.z + (q.x - c) * (a.z - s.z) / (a.z - c);
        float f = smoothstep(lid, lid + 2.0, q.y) * smoothstep(lo + 1.5, lo - 1.0, q.y);
        iris = max(iris, f * (1.0 - smoothstep(12.0, 16.0, length(vec2(q.x - c, q.y - s.w)))));
        return vec2(mix(q.x, x, f), q.y);
      }

      void main() {
        vec2 q = vec2(vUv.x, 1.0 - vUv.y) * uSize;
        float iris = 0.0;
        q = eye(q, uEye[0], uEyeShape[0], iris);
        q = eye(q, uEye[1], uEyeShape[1], iris);
        vec4 c = texture2D(map, vec2(q.x / uSize.x, 1.0 - q.y / uSize.y));
        if (c.a < 0.02) discard;
        vec3 n = normalize(vN), v = normalize(vV);
        // the photo's own lights, kept alive as the head turns: blue from the left, red from the right
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        float l = max(dot(n, normalize(vec3(-1.0, 0.25, 0.35))), 0.0);
        float r = max(dot(n, normalize(vec3(1.0, 0.25, 0.35))), 0.0);
        c.rgb += rim * (l * vec3(0.10, 0.22, 0.65) + r * vec3(0.65, 0.08, 0.16));
        // shade only where the surface turns away from the front, so facing you it is the photo itself
        c.rgb *= 0.9 + 0.1 * smoothstep(0.2, 0.9, dot(n, v));
        // lightning: a purple light from the strike's side, a wash over the face, and the eyes catch fire
        float fl = max(dot(n, normalize(uFlashDir)), 0.0);
        c.rgb += uFlash * uPurple * (rim * fl * 1.6 + fl * 0.22 + 0.05);
        c.rgb += uFlash * iris * uPurple * 1.1;
        gl_FragColor = c;
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(P.x - W / 2, -(P.y - H / 2), P.z)
  mesh.frustumCulled = false // the bones move it beyond its resting bounds
  const scene = new THREE.Scene()
  scene.add(mesh)

  // Framed so the plane through the face (depth P.z) lands exactly on the flat photo's box.
  const M = 0.12 // room round the photo so a turned head is never cut off
  const camera = new THREE.PerspectiveCamera(14, W / H, 10, 20000)
  const dist = (H * (1 + 2 * M) / 2) / Math.tan(THREE.MathUtils.degToRad(7))
  camera.position.set(0, 0, P.z + dist)
  camera.updateProjectionMatrix()

  const fit = () => {
    // The flat image's untransformed box; its CSS centres it with translateX(-50%).
    const w = img.offsetWidth, h = img.offsetHeight
    if (!w || !h) return
    const x = img.offsetLeft - w / 2, y = img.offsetTop
    Object.assign(canvas.style, { left: x - w * M + "px", top: y - h * M + "px", width: w * (1 + 2 * M) + "px", height: h * (1 + 2 * M) + "px" })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    renderer.setSize(w * (1 + 2 * M), h * (1 + 2 * M), false)
  }
  img.after(canvas)
  fit()
  new ResizeObserver(fit).observe(img)

  // Where he looks: at the mouse while it moves; otherwise he glances about on his own.
  const headOnScreen = () => {
    const r = canvas.getBoundingClientRect(), k = r.width / (W * (1 + 2 * M))
    return { x: r.left + (W * M + P.x) * k, y: r.top + (H * M + P.y) * k }
  }
  const clamp = (v) => Math.max(-1, Math.min(1, v))
  const look = { x: 0, y: 0 }, aim = { x: 0, y: 0 }
  let lastMouse = -1e9, wanderAt = 0, glanceUntil = 0
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return
    const c = headOnScreen()
    aim.x = clamp((e.clientX - c.x) / (innerWidth * 0.45))
    aim.y = clamp((e.clientY - c.y) / (innerHeight * 0.6))
    lastMouse = performance.now()
  }, { passive: true })

  // Lightning: he blinks, glances toward it, and its light plays across him.
  let flashAt = -1e9, nextBlink = performance.now() + 1500, blinkAt = -1e9
  addEventListener("lightning", (e) => {
    const now = performance.now(), c = headOnScreen(), side = Math.sign(e.detail.x - c.x) || 1
    flashAt = now + e.detail.delay
    uniforms.uFlashDir.value.set(side, 0.6 - clamp((e.detail.y - c.y) / innerHeight), 0.6)
    if (now - blinkAt > 400) blinkAt = flashAt
    aim.x = clamp((e.detail.x - c.x) / (innerWidth * 0.45))
    aim.y = clamp((e.detail.y - c.y) / (innerHeight * 0.6)) * 0.6
    glanceUntil = flashAt + 900
  })

  const blinkShape = (s) => (s < 0 ? 0 : s < 0.07 ? s / 0.07 : s < 0.2 ? 1 - (s - 0.07) / 0.13 : 0) // shut fast, open slower
  const flashShape = (s) => (s < 0 ? 0 : 1.1 * Math.exp(-s * 5) * (0.85 + 0.15 * Math.sin(s * 60)) + (s > 0.17 ? 0.8 * Math.exp(-(s - 0.17) * 8) : 0) + (s > 0.33 ? 0.5 * Math.exp(-(s - 0.33) * 9) : 0))
  const deg = THREE.MathUtils.degToRad
  const state = { yaw: 0, pitch: 0, gaze: 0 }
  const qRot = new THREE.Quaternion(), e3 = new THREE.Euler(), scale = new THREE.Vector3(), move = new THREE.Vector3(), back = new THREE.Matrix4()
  const local = (p) => new THREE.Vector3(p.x - P.x, -(p.y - P.y), p.z - P.z)
  const neck = local(NECK), hips = local(HIPS)
  const bone = (out, pivot, yaw, pitch, roll, lift, breathe) => { // turn about the pivot, then lift and breathe
    qRot.setFromEuler(e3.set(pitch, yaw, roll, "YXZ"))
    out.compose(move.set(0, lift, 0).add(pivot), qRot, scale.set(1, breathe, 1))
    return out.multiply(back.makeTranslation(-pivot.x, -pivot.y, -pivot.z))
  }

  let shown = false, onScreen = true, last = performance.now()
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting }).observe(canvas)
  const frame = (now) => {
    requestAnimationFrame(frame)
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    if (!onScreen || hero.style.visibility === "hidden") return
    const t = now / 1000
    if (now - lastMouse > 2500 && now > glanceUntil && now > wanderAt) { // nobody steering: look somewhere new now and then
      aim.x = (Math.random() * 2 - 1) * 0.6
      aim.y = (Math.random() * 2 - 1) * 0.3
      wanderAt = now + 1500 + Math.random() * 2500
    }
    const ease = (tau) => 1 - Math.exp(-dt / tau)
    look.x += (aim.x - look.x) * ease(0.05) // the eyes jump to it
    look.y += (aim.y - look.y) * ease(0.05)
    state.yaw += (look.x - state.yaw) * ease(0.5) // the head follows, slowly
    state.pitch += (look.y - state.pitch) * ease(0.6)
    state.gaze = 7 * clamp(look.x * 0.45 + (look.x - state.yaw) * 1.4) // eyes lead, then settle part way as the head arrives
    uniforms.uGaze.value = state.gaze

    if (now > nextBlink) { blinkAt = now; nextBlink = now + 2500 + Math.random() * 3500; if (Math.random() < 0.15) nextBlink = now + 260 }
    uniforms.uBlink.value = blinkShape((now - blinkAt) / 1000)
    uniforms.uFlash.value = flashShape((now - flashAt) / 1000)

    const breath = Math.sin(t * Math.PI * 2 / 4.2)
    const yaw = deg(MAX_YAW * state.yaw + 1.2 * Math.sin(t * 0.37) + 0.6 * Math.sin(t * 0.91 + 2))
    const pitch = deg(MAX_PITCH * state.pitch + 0.8 * Math.sin(t * 0.53 + 1) - 0.4 * breath)
    const roll = deg(-2.2 * state.yaw + 0.9 * Math.sin(t * 0.29 + 4))
    bone(uniforms.uHead.value, neck, yaw, pitch, roll, 2.5 * breath, 1)
    bone(uniforms.uBody.value, hips, yaw * 0.15, 0, -roll * 0.2, 0, 1 + 0.004 * breath)

    const pan = img.style.getPropertyValue("--px") // pointer.js's slow drift of the flat photo, kept
    if (pan) canvas.style.translate = `${pan} ${img.style.getPropertyValue("--py")}`
    renderer.render(scene, camera)
    if (!shown) { shown = true; img.style.opacity = "0" } // the 3D bust stands in for the photo from its first frame
  }
  requestAnimationFrame(frame)
}
