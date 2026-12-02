// node pets/check.mjs: the limb solver keeps its bones and the camouflage stays wearable.
import assert from "node:assert/strict"
import { solveLimb, camo } from "./engine.js"

const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const out = new Float64Array(6)
for (const foot of [[0.5, 0.2, 0], [3, 0, 0], [0.01, 0, 0], [0.3, -0.4, 0.2]]) {
  const hip = [0, 0, 0]
  solveLimb(hip, foot, 1, 0.8, [0, 0, 1], out)
  const knee = [out[0], out[1], out[2]], end = [out[3], out[4], out[5]]
  assert.ok(Math.abs(len(hip, knee) - 1) < 1e-6, "thigh keeps its length")
  assert.ok(Math.abs(len(knee, end) - 0.8) < 1e-6, "shin keeps its length")
  assert.ok(knee[2] >= -1e-9, "knee bends toward the pole")
}
for (const rgb of [[255, 255, 255], [0, 0, 0], [128, 128, 128], [36, 73, 201], [212, 162, 74]]) {
  const c = camo(rgb)
  const l = (Math.max(...c) + Math.min(...c)) / 2
  assert.ok(l >= 0.3 - 1e-9 && l <= 0.66 + 1e-9, `lightness clamped for ${rgb}`)
}
console.log("pets ok")
