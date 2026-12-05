// Silk: slow folds of colour behind the hero, after SkillHawk's SilkBackground (one WebGL
// shader, no library), lit like the portrait: blue from the left, red from the right.
// <html data-silk="night"> darkens the hero; "day" keeps it cream with pastel folds.
{
  const bg = document.querySelector(".jj-hero-bg")
  const scene = document.querySelector(".jj-scene")
  const TONES = {
    // Per side, four sRGB colours (0 to 1) the folds blend through: base, fold, highlight, shadow.
    night: [
      [[0.03, 0.05, 0.13], [0.07, 0.16, 0.48], [0.24, 0.45, 1.0], [0.03, 0.07, 0.2]],
      [[0.06, 0.03, 0.08], [0.38, 0.05, 0.15], [0.92, 0.2, 0.32], [0.1, 0.03, 0.08]],
    ],
    day: [
      [[0.83, 0.78, 0.73], [0.72, 0.78, 0.93], [0.96, 0.94, 0.9], [0.62, 0.71, 0.92]],
      [[0.83, 0.78, 0.73], [0.91, 0.73, 0.71], [0.96, 0.94, 0.9], [0.87, 0.62, 0.65]],
    ],
  }
  const tone = TONES[document.documentElement.dataset.silk]
  const canvas = document.createElement("canvas")
  const gl = bg && tone && canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" })
  if (gl) {
    canvas.className = "jj-silk"
    canvas.setAttribute("aria-hidden", "true")
    bg.prepend(canvas)

    const FRAG = `precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform vec3 u_left[4];
uniform vec3 u_right[4];
float grain(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 ramp(vec3 a, vec3 b, vec3 c, vec3 d, float x) {
  float f = clamp(x, 0.0, 1.0) * 3.0;
  vec3 col = mix(a, b, smoothstep(0.0, 1.0, clamp(f, 0.0, 1.0)));
  col = mix(col, c, smoothstep(0.0, 1.0, clamp(f - 1.0, 0.0, 1.0)));
  return mix(col, d, smoothstep(0.0, 1.0, clamp(f - 2.0, 0.0, 1.0)));
}
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y) * 1.26 + vec2(-0.23, 0.0);
  vec2 q = p * 1.6;
  for (float i = 1.0; i < 5.0; i += 1.0) {
    q.x += 0.3265 / i * cos(i * 2.4 * q.y + u_time * 0.8 + 3.0);
    q.y += 0.3265 / i * cos(i * 1.7 * q.x + u_time * 0.6);
  }
  float t = 0.5 + 0.5 * sin(q.x + q.y);
  float side = smoothstep(0.28, 0.72, gl_FragCoord.x / u_res.x + 0.09 * sin(q.y * 1.3 + q.x * 0.7));
  vec3 col = mix(ramp(u_left[0], u_left[1], u_left[2], u_left[3], t), ramp(u_right[0], u_right[1], u_right[2], u_right[3], t), side);
  col = (col - 0.5) * 1.113 + 0.5;
  col += (grain(gl_FragCoord.xy) - 0.5) * 0.08;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
    const prog = gl.createProgram()
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}"))
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG))
    gl.bindAttribLocation(prog, 0, "a")
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); throw new Error("silk: shader did not link") } // the CSS gradient stays
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.uniform3fv(gl.getUniformLocation(prog, "u_left"), tone[0].flat())
    gl.uniform3fv(gl.getUniformLocation(prog, "u_right"), tone[1].flat())
    const uRes = gl.getUniformLocation(prog, "u_res"), uTime = gl.getUniformLocation(prog, "u_time")

    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    const start = performance.now()
    let frame = 0, time = 4, onScreen = true
    const resize = () => {
      const box = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2)
      const scale = Math.min(1, Math.sqrt(2e6 / Math.max(1, box.width * dpr * box.height * dpr))) // ponytail: 2 MP cap, as in SkillHawk
      canvas.width = Math.max(1, Math.round(box.width * dpr * scale))
      canvas.height = Math.max(1, Math.round(box.height * dpr * scale))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(uRes, canvas.width, canvas.height)
    }
    const draw = (now) => {
      time = still ? 4 : ((now - start) / 1000) * 0.309
      // once the scroll wipe has cut the hero away there is nothing to paint
      if ((parseFloat(scene?.style.getPropertyValue("--w")) || 0) < 0.999) {
        gl.uniform1f(uTime, time)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      frame = !still && onScreen && !document.hidden ? requestAnimationFrame(draw) : 0
    }
    const restart = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) }
    new ResizeObserver(() => { resize(); restart() }).observe(canvas)
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) restart() }).observe(canvas)
    document.addEventListener("visibilitychange", restart)

    // The same folds worked out on the CPU, so a camouflaging pet can match the silk under it.
    const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
    const ramp = (c, x) => {
      const f = Math.min(1, Math.max(0, x)) * 3, out = [...c[0]]
      for (let k = 1; k < 4; k++) { const w = smooth(0, 1, f - (k - 1)); for (let j = 0; j < 3; j++) out[j] += (c[k][j] - out[j]) * w }
      return out
    }
    bg.petSample = (x, y) => {
      const r = canvas.getBoundingClientRect(), W = canvas.width, H = canvas.height, m = Math.min(W, H)
      const fx = ((x - r.left) / r.width) * W, fy = ((r.bottom - y) / r.height) * H
      let qx = (((fx - W / 2) / m) * 1.26 - 0.23) * 1.6, qy = ((fy - H / 2) / m) * 1.26 * 1.6
      for (let i = 1; i < 5; i++) {
        qx += (0.3265 / i) * Math.cos(i * 2.4 * qy + time * 0.8 + 3)
        qy += (0.3265 / i) * Math.cos(i * 1.7 * qx + time * 0.6)
      }
      const t = 0.5 + 0.5 * Math.sin(qx + qy), side = smooth(0.28, 0.72, fx / W + 0.09 * Math.sin(qy * 1.3 + qx * 0.7))
      const a = ramp(tone[0], t), b = ramp(tone[1], t)
      return [0, 1, 2].map((j) => Math.min(255, Math.max(0, ((a[j] + (b[j] - a[j]) * side - 0.5) * 1.113 + 0.5) * 255))).concat(1)
    }
  }
}
