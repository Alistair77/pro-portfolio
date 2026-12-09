// The hero portrait turns its head. Made from views of the same portrait (assets/me/views/, built by
// tools/portrait-views.py): the page morphs between neighbouring views along the motion of every
// pixel (flow.png), so in between it is a real turn, not a fade, and the jaw, beard and hair stay his.
// He turns toward the mouse (the head follows slowly; the shoulders stay), tips his chin up and down
// with it, blinks, breathes, and purple lightning (fx/lightning.js, its "lightning" event) lights
// him and his eyes and makes him blink. On touch screens he looks about on his own.
// Without WebGL2, or with reduced motion, the flat <img> stays.
const img = document.querySelector(".jj-portrait")
const hero = document.querySelector(".jj-hero")
if (img && hero && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const go = () => start().catch(() => {})
  document.readyState === "complete" ? go() : addEventListener("load", go, { once: true })
}

// Printed by tools/portrait-views.py: how far each view is turned (+ toward the viewer's right).
const TURN = { left: -0.306, leftNear: -0.21, right: 0.365 }
const RIGHT_REACH = 0.3 // of the way to the right view: one view that side, too far apart to morph further cleanly
const SHUT_BOX = [600, 400, 384, 128] // x, y, w, h of the eyes-shut crop, in photo px
// flow.png: fields of 192×128, 3 to a row, 4 rows, in this order
const F = { frontLeftNear: 0, leftNearFront: 1, leftNearLeft: 2, leftLeftNear: 3, frontRight: 4, rightFront: 5, frontUp: 6, frontDown: 7, frontShut: 8, upFront: 9 }
const RANGE = 256

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uA, uB, uShut, uFlow, uUp;
uniform vec2 uSize, uCanvas;
uniform float uT, uMix, uPitch, uBlink, uFlash, uUpMix;
uniform int uAB, uBA, uPitchField;
uniform bool uAFront, uBFront;
uniform vec4 uShutBox;
out vec4 outColor;

vec2 field(int i, vec2 p) { // offset in photo px of field i at photo px p
  vec2 uv = clamp(p / uSize, vec2(0.5 / 192.0, 0.5 / 128.0), vec2(1.0 - 0.5 / 192.0, 1.0 - 0.5 / 128.0));
  return texture(uFlow, (vec2(float(i % 3), float(i / 3)) + uv) / vec2(3.0, 4.0)).rg;
}
vec4 read(sampler2D s, vec2 p) { vec4 c = texture(s, p / uSize); return vec4(c.rgb * c.a, c.a); } // premultiplied
float eyes(vec2 p) { // where the eyes are in the front view
  vec2 a = (p - vec2(693.0, 464.0)) / vec2(62.0, 30.0), b = (p - vec2(866.0, 461.0)) / vec2(62.0, 30.0);
  return 1.0 - smoothstep(0.7, 1.0, min(length(a), length(b)));
}
vec2 lift; // how far the chin-up morph moved this pixel, to find it again in the chin-up view
vec4 front(sampler2D s, vec2 p) { // the front view, looking up as far as uUpMix says, eyes shut as far as uBlink says
  vec4 c = read(s, p);
  if (uUpMix > 0.001) { vec2 q = p + lift; c = mix(c, read(uUp, q - (1.0 - uPitch) * field(${F.upFront}, q)), uUpMix); }
  float k = uBlink * eyes(p) * (1.0 - uUpMix); // the shut eyes are the front view's
  if (k > 0.001) {
    vec2 q = (p + field(${F.frontShut}, p) - uShutBox.xy) / uShutBox.zw;
    vec4 shut = texture(uShut, q);
    c = mix(c, vec4(shut.rgb * shut.a, shut.a), k);
  }
  return c;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uCanvas * uSize;
  lift = uPitch * field(uPitchField, p);
  p -= lift;
  vec2 pa = p - uT * field(uAB, p), pb = p - (1.0 - uT) * field(uBA, p);
  vec4 a = uAFront ? front(uA, pa) : read(uA, pa);
  vec4 b = uBFront ? front(uB, pb) : read(uB, pb);
  vec4 c = mix(a, b, uMix);
  if (uFlash > 0.001) { // lightning: purple light over him, and the blue of his eyes catches it
    vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
    float lum = dot(rgb, vec3(0.3, 0.5, 0.2));
    float iris = smoothstep(0.18, 0.4, rgb.b - max(rgb.r, rgb.g)) * step(380.0, p.y) * step(p.y, 560.0) * step(560.0, p.x) * step(p.x, 1000.0);
    rgb += uFlash * (vec3(0.62, 0.3, 1.0) * (0.08 + 0.35 * lum) + vec3(0.7, 0.35, 1.0) * iris * 0.9);
    c.rgb = rgb * c.a;
  }
  outColor = c;
}
`

async function start() {
  await img.decode()
  if (!/portrait\.webp/.test(img.currentSrc)) return // the placeholder stood in: the views are not of it
  const canvas = document.createElement("canvas")
  canvas.className = "jj-portrait-3d"
  canvas.setAttribute("aria-hidden", "true")
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false })
  if (!gl) return
  const program = build(gl)
  if (!program) return

  const base = new URL("../assets/me/views/", import.meta.url)
  const bitmap = (name, raw) => fetch(new URL(name, base)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(name))))
    .then((b) => createImageBitmap(b, raw ? { colorSpaceConversion: "none", premultiplyAlpha: "none" } : { premultiplyAlpha: "none" }))
  const [flowBmp, left, leftNear, right, up, shut] = await Promise.all([bitmap("flow.png", true), bitmap("left.webp"), bitmap("left-near.webp"), bitmap("right.webp"), bitmap("up.webp"), bitmap("shut.webp")])
  const W = img.naturalWidth, H = img.naturalHeight

  // the motion fields: 12 bits a component (red and green the high bytes, blue the low nibbles), in ±256 px
  const cx = Object.assign(document.createElement("canvas"), { width: flowBmp.width, height: flowBmp.height }).getContext("2d")
  cx.drawImage(flowBmp, 0, 0)
  const px = cx.getImageData(0, 0, flowBmp.width, flowBmp.height).data
  const flow = new Float32Array(flowBmp.width * flowBmp.height * 2)
  for (let k = 0; k < flow.length / 2; k++) {
    const r = px[k * 4], g = px[k * 4 + 1], b = px[k * 4 + 2]
    flow[k * 2] = ((r << 4) | (b >> 4)) / 8 - RANGE
    flow[k * 2 + 1] = ((g << 4) | (b & 15)) / 8 - RANGE
  }
  const texture = (unit, source, mips) => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    if (source instanceof Float32Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, flowBmp.width, flowBmp.height, 0, gl.RG, gl.FLOAT, source)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    if (mips) gl.generateMipmap(gl.TEXTURE_2D) // the phone shows the photo at a third of its size: keep the hair from shimmering
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
    return t
  }
  // units 0-1 hold the two views being morphed, 2 the shut eyes, 3 the fields, 8 the chin-up view
  const views = { front: texture(4, img, true), leftNear: texture(5, leftNear, true), left: texture(6, left, true), right: texture(7, right, true) }
  texture(8, up, true)
  texture(2, shut, false)
  texture(3, flow, false)

  gl.useProgram(program)
  const u = (n) => gl.getUniformLocation(program, n)
  gl.uniform1i(u("uA"), 0); gl.uniform1i(u("uB"), 1); gl.uniform1i(u("uShut"), 2); gl.uniform1i(u("uFlow"), 3); gl.uniform1i(u("uUp"), 8)
  gl.uniform2f(u("uSize"), W, H)
  gl.uniform4f(u("uShutBox"), ...SHUT_BOX)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const aPosition = gl.getAttribLocation(program, "aPosition")
  gl.enableVertexAttribArray(aPosition)
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0)

  const fit = () => {
    // The flat image's untransformed box; its CSS centres it with translateX(-50%).
    const w = img.offsetWidth, h = img.offsetHeight
    if (!w || !h) return
    Object.assign(canvas.style, { left: img.offsetLeft - w / 2 + "px", top: img.offsetTop + "px", width: w + "px", height: h + "px" })
    const ratio = Math.min(Math.min(devicePixelRatio || 1, 1.5), W / w) // no more pixels than the photo has
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  img.after(canvas)
  fit()
  new ResizeObserver(fit).observe(img)

  // Where he looks: at the mouse while it moves; otherwise he glances about on his own.
  const headOnScreen = () => {
    const r = canvas.getBoundingClientRect()
    return { x: r.left + r.width * 783 / W, y: r.top + r.height * 500 / H }
  }
  const clamp = (v) => Math.max(-1, Math.min(1, v))
  const aim = { x: 0, y: 0 }, head = { x: 0, y: 0 }
  let lastMouse = -1e9, wanderAt = 0, glanceUntil = 0
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return
    const c = headOnScreen()
    aim.x = clamp((e.clientX - c.x) / (innerWidth * 0.4))
    aim.y = clamp((e.clientY - c.y) / (innerHeight * 0.5))
    lastMouse = performance.now()
  }, { passive: true })

  // Lightning: he blinks and glances toward it, and its light plays across him.
  let flashAt = -1e9, nextBlink = performance.now() + 1500, blinkAt = -1e9
  addEventListener("lightning", (e) => {
    const now = performance.now(), c = headOnScreen()
    flashAt = now + e.detail.delay
    if (now - blinkAt > 400) blinkAt = flashAt
    aim.x = clamp((e.detail.x - c.x) / (innerWidth * 0.4))
    aim.y = clamp((e.detail.y - c.y) / (innerHeight * 0.5)) * 0.6
    glanceUntil = flashAt + 900
  })
  const blinkShape = (s) => (s < 0 ? 0 : s < 0.08 ? s / 0.08 : s < 0.22 ? 1 - (s - 0.08) / 0.14 : 0) // shut fast, open slower
  const flashShape = (s) => (s < 0 ? 0 : 1.1 * Math.exp(-s * 5) * (0.85 + 0.15 * Math.sin(s * 60)) + (s > 0.17 ? 0.8 * Math.exp(-(s - 0.17) * 8) : 0) + (s > 0.33 ? 0.5 * Math.exp(-(s - 0.33) * 9) : 0))
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

  const pair = (a, b, ab, ba, t, mixFrom, mixTo) => {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, views[a])
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, views[b])
    gl.uniform1i(u("uAFront"), a === "front"); gl.uniform1i(u("uBFront"), b === "front")
    gl.uniform1i(u("uAB"), ab); gl.uniform1i(u("uBA"), ba)
    gl.uniform1f(u("uT"), t)
    gl.uniform1f(u("uMix"), smooth(mixFrom, mixTo, t)) // the shape travels the whole way; the colour hands over in the middle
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
      aim.x = (Math.random() * 2 - 1) * 0.7
      aim.y = (Math.random() * 2 - 1) * 0.35
      wanderAt = now + 1800 + Math.random() * 2600
    }
    const ease = (tau) => 1 - Math.exp(-dt / tau)
    head.x += (aim.x - head.x) * ease(0.45)
    head.y += (aim.y - head.y) * ease(0.55)

    // the turn, in the views' own measure, then which two views it lies between
    const x = clamp(head.x + 0.04 * Math.sin(t * 0.37) + 0.02 * Math.sin(t * 0.91 + 2))
    const s = x < 0 ? -x * TURN.left : x * TURN.right * RIGHT_REACH
    if (s >= 0) pair("front", "right", F.frontRight, F.rightFront, s / TURN.right, 0.38, 0.62)
    else if (s >= TURN.leftNear) pair("front", "leftNear", F.frontLeftNear, F.leftNearFront, s / TURN.leftNear, 0.2, 0.8)
    else pair("leftNear", "left", F.leftNearLeft, F.leftLeftNear, (s - TURN.leftNear) / (TURN.left - TURN.leftNear), 0.2, 0.8)
    const y = clamp(head.y + 0.08 * Math.sin(t * 0.53 + 1)) * (x < 0 ? 1 + 0.9 * x : 1) // the up and down views face front: less of them the further he turns
    gl.uniform1i(u("uPitchField"), y < 0 ? F.frontUp : F.frontDown)
    gl.uniform1f(u("uPitch"), y < 0 ? -y : y * 0.85) // up goes all the way to the chin-up view; down only bends the front one
    gl.uniform1f(u("uUpMix"), y < 0 ? smooth(0.2, 0.8, -y) : 0)

    if (now > nextBlink) { blinkAt = now; nextBlink = now + 2500 + Math.random() * 3500; if (Math.random() < 0.15) nextBlink = now + 280 }
    gl.uniform1f(u("uBlink"), blinkShape((now - blinkAt) / 1000))
    gl.uniform1f(u("uFlash"), flashShape((now - flashAt) / 1000))

    gl.uniform2f(u("uCanvas"), canvas.width, canvas.height)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    canvas.style.scale = `1 ${1 + 0.0035 * Math.sin(t * Math.PI * 2 / 4.2)}` // breathing
    const pan = img.style.getPropertyValue("--px") // pointer.js's slow drift of the flat photo, kept
    if (pan) canvas.style.translate = `${pan} ${img.style.getPropertyValue("--py")}`
    if (!shown) { shown = true; img.style.opacity = "0" } // the moving head stands in for the photo from its first frame
  }
  requestAnimationFrame(frame)
}

function build(gl) {
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
  const p = gl.createProgram()
  gl.attachShader(p, shader(gl.VERTEX_SHADER, "#version 300 es\nin vec2 aPosition;\nvoid main() { gl_Position = vec4(aPosition, 0.0, 1.0); }"))
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p), gl.getShaderInfoLog(gl.getAttachedShaders(p)[1])); return null }
  return p
}
