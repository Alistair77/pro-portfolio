// Hero pet picker. three.js and the chosen pet load only when a pet is on,
// and only once the opening loader is gone. The choice is remembered. A new
// pick transforms the pet on screen into it (stage.use), and no pet ever
// covers the picker (stage.walls).
const picker = document.querySelector(".pet-picker")
const PETS = ["chameleon", "snake", "tortoise", "eagle", "butterfly", "none"]
const read = () => { try { return localStorage.getItem("pet") } catch { return null } }
let want = PETS.includes(read()) ? read() : "chameleon"
let stage = null

const html = document.documentElement
const ready = new Promise((resolve) => {
  if (!html.classList.contains("is-loading")) return resolve()
  new MutationObserver((_, o) => { if (!html.classList.contains("is-loading")) { o.disconnect(); resolve() } })
    .observe(html, { attributes: true, attributeFilter: ["class"] })
})

async function show(name) {
  want = name
  for (const b of picker.querySelectorAll("[data-pet]")) b.setAttribute("aria-pressed", String(b.dataset.pet === name))
  await ready
  if (want !== name) return
  if (name === "none") return stage?.use(null)
  try {
    const [{ createStage }, mod] = await Promise.all([import("./engine.js"), import(`./${name}.js`)])
    if (want !== name) return // another pick landed while this one loaded
    if (!stage) {
      stage = createStage()
      stage.spots = [...document.querySelectorAll(".contact-links :is(a, button)")] // the pets tour the contact links
      stage.walls = [picker] // and keep off the picker, so a tap on it is always a pick
    }
    stage.use(mod.default)
  } catch (err) {
    // no WebGL (or a load failure): no pets, and no picker promising them
    console.warn("pets off:", err)
    picker.hidden = true
  }
}

if (picker) {
  picker.hidden = false
  picker.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pet]")
    if (!b || b.dataset.pet === want) return
    try { localStorage.setItem("pet", b.dataset.pet) } catch {}
    show(b.dataset.pet)
  })
  // the other pets load while you reach for the picker, so a pick transforms at once
  const warm = () => { for (const n of PETS) if (n !== "none") import(`./${n}.js`).catch(() => {}) }
  picker.addEventListener("pointerenter", warm, { once: true })
  picker.addEventListener("focusin", warm, { once: true })
  show(want)
}
