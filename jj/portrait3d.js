// The hero portrait as a 3D head: the photo laid on a mesh pushed out by a depth map
// (assets/me/portrait-depth.png, made by tools/portrait-depth.py from a face mesh of the photo).
// It turns with the same slow mouse follow interaction/pointer.js gives the flat image, only
// further, since a real relief does not skew; on touch screens it sways on its own.
// Without WebGL, or with reduced motion, the flat <img> simply stays.
import * as THREE from "../assets/vendor/three.module.min.js"

const img = document.querySelector(".jj-portrait")
const hero = document.querySelector(".jj-hero")
if (img && hero && !matchMedia("(prefers-reduced-motion: reduce)").matches) start().catch(() => {})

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

  // The head turns about a point inside it, level with the eyes.
  const P = { x: 783, y: 500, z: 230 }
  const pos = new Float32Array(GW * GH * 3), uv = new Float32Array(GW * GH * 2)
  for (let j = 0, k = 0; j < GH; j++) for (let i = 0; i < GW; i++, k++) {
    const u = i / (GW - 1), v = j / (GH - 1)
    pos[k * 3] = u * W - P.x
    pos[k * 3 + 1] = -(v * H - P.y)
    pos[k * 3 + 2] = d[k] - P.z
    uv[k * 2] = u
    uv[k * 2 + 1] = 1 - v
  }
  const index = []
  for (let j = 0; j < GH - 1; j++) for (let i = 0; i < GW - 1; i++) {
    const a = j * GW + i, b = a + 1, c = a + GW, e = c + 1
    index.push(a, c, b, b, c, e)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3))
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()

  const map = new THREE.Texture(img)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false // shown near its own size: plain linear keeps the hair and beard crisp
  map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { map: { value: map } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vN = normalize(normalMatrix * normal);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vV = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.02) discard;
        vec3 n = normalize(vN), v = normalize(vV);
        // the photo's own lights, kept alive as the head turns: blue from the left, red from the right
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        float l = max(dot(n, normalize(vec3(-1.0, 0.25, 0.35))), 0.0);
        float r = max(dot(n, normalize(vec3(1.0, 0.25, 0.35))), 0.0);
        c.rgb += rim * (l * vec3(0.10, 0.22, 0.65) + r * vec3(0.65, 0.08, 0.16));
        // shade only where the surface turns away from the front, so facing you it is the photo itself
        c.rgb *= 0.9 + 0.1 * smoothstep(0.2, 0.9, dot(n, v));
        gl_FragColor = c;
        #include <colorspace_fragment>
      }`,
  })
  const head = new THREE.Mesh(geo, mat)
  head.position.set(P.x - W / 2, -(P.y - H / 2), P.z)
  const scene = new THREE.Scene()
  scene.add(head)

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

  let shown = false, onScreen = true
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting }).observe(canvas)
  const deg = THREE.MathUtils.degToRad
  const frame = (now) => {
    requestAnimationFrame(frame)
    if (!onScreen || hero.style.visibility === "hidden") return
    const pry = parseFloat(img.style.getPropertyValue("--pry"))
    let yaw, pitch
    if (Number.isNaN(pry)) { // no mouse follow (touch, small screens): a slow look about
      const t = now / 1000
      yaw = deg(6) * Math.sin(t * 0.4)
      pitch = deg(1.5) * Math.sin(t * 0.55 + 1)
    } else {
      yaw = deg(pry * 2.6) // pointer.js turns the flat photo ±3.2°; the head goes ±8.3°
      pitch = deg(parseFloat(img.style.getPropertyValue("--prx")) * 2.2)
      canvas.style.translate = `${img.style.getPropertyValue("--px")} ${img.style.getPropertyValue("--py")}`
    }
    head.rotation.set(-pitch, yaw, 0)
    renderer.render(scene, camera)
    if (!shown) { shown = true; img.style.opacity = "0" } // the 3D head stands in for the photo from its first frame
  }
  requestAnimationFrame(frame)
}
