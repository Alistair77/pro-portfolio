// Purple lightning. The bolt shader is React Bits' <Lightning /> (reactbits.dev), ported to plain JS
// and run in strike-only mode: no standing bolts, just strikes, each drawn down from the top of the
// screen to a spot, for 1.3 s. They fall during the opening loader, then now and then at random:
// every few seconds while the hero is on screen, far less often further down. A click on the
// hero's bare background calls one down too. The canvas only renders while a strike is alive.
// Each strike is announced as a "lightning" event on window ({ x, y, delay } in CSS px and ms),
// so the hero portrait can catch its light. The toggle in the pet picker turns it off and on;
// the choice is remembered. With reduced motion it starts off.
const MAX_STRIKES = 4
const LEADER = 0.11 // s for a strike to reach its spot
const LIFE = 1.3 // s a strike lasts
const COLOR = [0.69, 0.33, 1.0] // #b054ff

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPhase;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uSize;
uniform float uThickness;
uniform float uGlow;
uniform float uFlicker;
uniform float uBranches;
uniform vec4 uPointer;
uniform vec4 uStrikes[${MAX_STRIKES}];
uniform vec4 uStrikeInfo[${MAX_STRIKES}];
out vec4 outColor;

const float TAU = 6.28318530718;
const float PERIOD = 8.0;
const float WARP = 2.1;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float gnoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(mod(i, period)), f);
  float b = dot(hash22(mod(i + vec2(1.0, 0.0), period)), f - vec2(1.0, 0.0));
  float c = dot(hash22(mod(i + vec2(0.0, 1.0), period)), f - vec2(0.0, 1.0));
  float d = dot(hash22(mod(i + vec2(1.0, 1.0), period)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p, int octaves) {
  float value = 0.0, amplitude = 0.5, period = PERIOD;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    value += amplitude * gnoise(p, period);
    p = p * 2.0 + vec2(17.0, 31.0);
    period *= 2.0;
    amplitude *= 0.5;
  }
  return value;
}
float warpField(vec2 q, float base, float reach, int octaves) {
  float value = 0.0, amplitude = 0.5, period = PERIOD;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    float weight = 1.0;
    if (i >= 3) {
      float estimate = abs(base + value * WARP);
      weight = 1.0 - smoothstep(reach * 0.6, reach, estimate);
      if (weight <= 0.0) break;
      reach *= 0.62;
    }
    value += amplitude * gnoise(q, period) * weight;
    q = q * 2.0 + vec2(17.0, 31.0);
    period *= 2.0;
    amplitude *= 0.5;
  }
  return value * WARP;
}
float glow(float d, float width) {
  float reach = d / (width * 3.5);
  return width / (d + width * 0.08) / (1.0 + reach * reach);
}

vec2 gDrift;
float gWidth;
float gCore;
float gPixel;

vec3 bolt(vec2 p, vec2 offset, float seed, float front, float strength, float branches,
          float branchGain, vec2 range, float heat, int octaves) {
  vec2 q = p * uSize + gDrift + offset;
  float pin = fbm(gDrift + offset, octaves) * WARP;
  float warp = warpField(q, p.x - pin, 1.3 * max(1.0, uGlow), octaves) - pin;
  float crackle = heat > 0.001 ? heat * 0.012 * gnoise(q * 9.0 + vec2(41.0, 7.0), PERIOD * 9.0) : 0.0;
  float x = p.x + warp + crackle;
  float d = length(vec2(x, max(front - p.y, 0.0)));
  float energy = glow(d, gWidth * (1.0 + heat * 0.6)) * strength;
  float core = (1.0 - smoothstep(gCore - gPixel, gCore + gPixel, d)) * min(strength, 1.6);
  for (int k = 0; k < 6; k++) {
    float order = float(k) + 0.5;
    if (order > branches + heat * 2.0) break;
    float h = seed * 31.0 + float(k) * 13.7;
    float start = mix(range.x, range.y, hash11(h));
    float span = mix(0.22, 0.7, hash11(h + 3.0));
    span = min(span, max(start - 0.04, 0.06));
    float along = (start - p.y) / span;
    if (along <= 0.0 || along >= 1.0) continue;
    float side = hash11(h + 1.0) > 0.5 ? 1.0 : -1.0;
    float slope = mix(0.35, 1.15, hash11(h + 2.0));
    float off = x - side * slope * (start - p.y);
    if (abs(off) - 0.12 * along > gWidth * 13.0) continue;
    vec2 jq = q * 3.0 + vec2(order * 11.0, order * 5.0);
    float jag = (gnoise(jq, PERIOD * 3.0) * 0.12 + gnoise(jq * 3.0 + vec2(5.0, 9.0), PERIOD * 9.0) * 0.035) * along;
    float bd = abs(off - jag);
    float taper = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.2, along) * smoothstep(front, front + 0.08, p.y);
    energy += glow(bd, gWidth * 0.4) * taper * branchGain;
    core += (1.0 - smoothstep(gCore * 0.6 - gPixel, gCore * 0.6 + gPixel, bd)) * taper * min(branchGain, 1.0) * 0.8;
  }
  return vec3(energy, core, 0.0);
}

void main() {
  vec2 uv = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;
  gPixel = 2.0 / uResolution.y;
  gDrift = vec2(PERIOD) * uPhase;
  gWidth = 0.07 * uGlow;
  gCore = 0.0032 * uThickness;
  vec2 toPointer = uv - uPointer.xy;
  float heat = uPointer.z * exp(-dot(toPointer, toPointer) / 0.09);
  int octaves = uResolution.y > 1400.0 ? 8 : 7;
  float energy = 0.0, core = 0.0;
  for (int j = 0; j < ${MAX_STRIKES}; j++) {
    vec4 strike = uStrikes[j];
    if (strike.w <= 0.001) continue;
    vec4 info = uStrikeInfo[j];
    vec2 p = uv - strike.xy;
    vec3 hit = bolt(p, vec2(info.x * 0.731, info.x * 1.377), info.x, strike.z, strike.w,
                    uBranches * 6.0, strike.w, vec2(0.12, info.y), heat, octaves);
    energy += hit.x + info.z * strike.w * (glow(length(p), gWidth * 0.5) * 0.12 + 0.06); // + the sky flash
    core += hit.y;
  }
  float e = energy * uIntensity * 0.6;
  float hot = clamp(core + smoothstep(6.0, 20.0, e) * 0.55, 0.0, 1.0);
  vec3 lit = 1.0 - exp(-uColor * e * 0.9);
  vec3 rgb = mix(lit, vec3(1.0), hot);
  float alpha = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0);
  outColor = vec4(rgb, alpha);
}
`

const html = document.documentElement
const hero = document.querySelector(".jj-hero")
const toggle = document.querySelector(".fx-toggle")
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
const saved = (() => { try { return localStorage.getItem("lightning") } catch { return null } })()
let on = saved ? saved === "on" : !reduced

const canvas = document.createElement("canvas")
canvas.className = "fx-lightning"
canvas.setAttribute("aria-hidden", "true")
const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false, antialias: false })
const program = gl && build(gl)
if (!program) toggle?.remove() // no WebGL2: no lightning, and no switch for it
else start()

function build(gl) {
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
  const p = gl.createProgram()
  gl.attachShader(p, shader(gl.VERTEX_SHADER, "#version 300 es\nin vec2 aPosition;\nvoid main() { gl_Position = vec4(aPosition, 0.0, 1.0); }"))
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(p)
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null
}

function start() {
  document.body.append(canvas)
  if (toggle) toggle.hidden = false
  const u = Object.fromEntries(["uResolution", "uPhase", "uColor", "uIntensity", "uSize", "uThickness", "uGlow", "uBranches", "uPointer", "uStrikes", "uStrikeInfo"]
    .map((n) => [n, gl.getUniformLocation(program, n)]))
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const aPosition = gl.getAttribLocation(program, "aPosition")
  gl.useProgram(program)
  gl.enableVertexAttribArray(aPosition)
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

  const view = { w: 1, h: 1 }
  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, 1.5)
    view.w = innerWidth
    view.h = innerHeight
    canvas.width = Math.round(view.w * ratio)
    canvas.height = Math.round(view.h * ratio)
  }
  resize()
  addEventListener("resize", resize)
  const toUv = (x, y) => [(2 * x - view.w) / view.h, (view.h - 2 * y) / view.h]

  // the cursor warms the bolts near it: they crackle and glow wider
  const pointer = { x: 0, y: 0, presence: 0, inside: false }
  addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = e.pointerType === "mouse" }, { passive: true })
  addEventListener("pointerout", (e) => { if (!e.relatedTarget) pointer.inside = false })

  const strikes = Array.from({ length: MAX_STRIKES }, () => ({ x: 0, y: 0, born: -1, seed: 0, reach: 2 }))
  const sData = new Float32Array(MAX_STRIKES * 4), iData = new Float32Array(MAX_STRIKES * 4)
  let next = 0, phase = Math.random(), raf = 0, last = 0

  const strike = (x, y) => {
    const [ux, uy] = toUv(x, y)
    const s = strikes[next]
    next = (next + 1) % MAX_STRIKES
    Object.assign(s, { x: ux, y: uy, reach: 1 - uy + 0.2, born: performance.now(), seed: Math.random() * 100 })
    dispatchEvent(new CustomEvent("lightning", { detail: { x, y, delay: LEADER * 1000 } }))
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame) }
  }

  const smoother = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (x * 6 - 15) + 10) }
  function frame(now) {
    raf = 0
    const dt = Math.min(0.05, (now - last) / 1000 || 0)
    last = now
    phase = (phase + dt / 10) % 1
    pointer.presence += ((pointer.inside ? 1 : 0) - pointer.presence) * (1 - Math.exp(-dt / 0.3))
    let alive = false
    for (let j = 0; j < MAX_STRIKES; j++) {
      const s = strikes[j], age = s.born < 0 ? -1 : (now - s.born) / 1000, b = j * 4
      if (age < 0 || age > LIFE) { sData.fill(0, b, b + 4); iData.fill(0, b, b + 4); continue }
      alive = true
      const progress = Math.min(1, age / LEADER), since = age - LEADER
      let env = 0.45 + 0.35 * progress
      if (since >= 0) { // the strike, then two return strokes, as real lightning flickers
        env = 1.8 * Math.exp(-since * 5.5) * (0.85 + 0.2 * Math.sin(since * 70))
        if (since > 0.17) env += Math.exp(-(since - 0.17) * 9)
        if (since > 0.33) env += 0.7 * Math.exp(-(since - 0.33) * 10)
      }
      env *= 1 - smoother((age - (LIFE - 0.4)) / 0.4)
      sData.set([s.x, s.y, s.reach * (1 - progress ** 1.6), env], b)
      iData.set([s.seed, s.reach, since >= 0 ? 1 : 0, 0], b)
    }
    const [px, py] = toUv(pointer.x, pointer.y)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (!alive) return
    gl.uniform2f(u.uResolution, canvas.width, canvas.height)
    gl.uniform1f(u.uPhase, phase)
    gl.uniform3f(u.uColor, ...COLOR)
    gl.uniform1f(u.uIntensity, 1.1)
    gl.uniform1f(u.uSize, 1)
    gl.uniform1f(u.uThickness, 6)
    gl.uniform1f(u.uGlow, 1.8)
    gl.uniform1f(u.uBranches, 0.6)
    gl.uniform4f(u.uPointer, px, py, pointer.presence, 1)
    gl.uniform4fv(u.uStrikes, sData)
    gl.uniform4fv(u.uStrikeInfo, iData)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    raf = requestAnimationFrame(frame)
  }

  // When the next strikes fall: thick and fast behind the loader, often over the hero, rarely below it.
  const rand = (a, b) => a + Math.random() * (b - a)
  const heroShare = () => {
    if (!hero) return 0
    const r = hero.getBoundingClientRect()
    return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / innerHeight
  }
  const loading = () => html.classList.contains("is-loading")
  let timer = 0
  const plan = () => {
    clearTimeout(timer)
    if (!on) return
    timer = setTimeout(() => {
      if (!document.hidden) {
        const x = rand(0.1, 0.9) * innerWidth, y = rand(loading() ? 0.3 : 0.45, 0.92) * innerHeight
        strike(x, y)
        if (Math.random() < 0.3) setTimeout(() => strike(Math.min(innerWidth * 0.95, Math.max(innerWidth * 0.05, x + rand(-0.3, 0.3) * innerWidth)), y + rand(-0.1, 0.1) * innerHeight), rand(70, 160))
      }
      plan()
    }, loading() ? rand(380, 820) : heroShare() > 0.4 ? rand(1800, 4800) : rand(7000, 15000))
  }

  // Over the loader while it runs; afterwards just under the header. A last double strike as the hero opens.
  canvas.classList.toggle("is-over-loader", loading())
  if (loading()) new MutationObserver((_, o) => {
    if (loading()) return
    o.disconnect()
    setTimeout(() => canvas.classList.remove("is-over-loader"), 1300)
    if (on) { strike(innerWidth * 0.5, innerHeight * 0.72); setTimeout(() => strike(innerWidth * rand(0.25, 0.4), innerHeight * 0.6), 140) }
  }).observe(html, { attributes: true, attributeFilter: ["class"] })

  // a click on the hero's bare background calls a strike down on that spot
  hero?.addEventListener("pointerdown", (e) => {
    if (on && !e.target.closest("a, button, input, [data-cursor], .pet-picker, .jj-social")) strike(e.clientX, e.clientY)
  })

  const set = (value) => {
    on = value
    toggle?.setAttribute("aria-pressed", String(on))
    try { localStorage.setItem("lightning", on ? "on" : "off") } catch {}
    if (on) { strike(rand(0.3, 0.7) * innerWidth, rand(0.5, 0.8) * innerHeight); plan() } else clearTimeout(timer)
  }
  toggle?.setAttribute("aria-pressed", String(on))
  toggle?.addEventListener("click", () => set(!on))
  plan()
}
