// The source model faces the X axis. Keep the camera on that axis so the
// scroll can move from the strap through the glass and into the gallery.
async function createVisor(canvas, repaint) {
  const kit = window.VRKit;
  const renderer = new kit.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  const scene = new kit.Scene();
  const camera = new kit.PerspectiveCamera(45, 1, 0.09, 250);
  camera.position.set(-20, 0, 0);
  camera.lookAt(0, 0, 0);

  const room = new kit.RoomEnvironment();
  const generator = new kit.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(room, 0.035).texture;
  room.dispose();
  generator.dispose();
  scene.add(new kit.HemisphereLight(0xffffff, 0x888493, 1.4));

  const decoder = new kit.LocalDecoder();
  const loader = new kit.GLTFLoader().setDRACOLoader(decoder);
  const buffer = Uint8Array.from(atob(window.headsetGLB), char => char.charCodeAt(0)).buffer;
  const { scene: model } = await loader.parseAsync(buffer, "");
  decoder.dispose();
  model.scale.setScalar(50);
  scene.add(model);

  const fadeMaterials = [];
  let lensMaterial = null;
  model.traverse(part => {
    if (["Object_181", "Object_183", "Object_157", "Object_195"].includes(part.name)) {
      part.material = part.material.clone();
      part.material.transparent = true;
      if (part.name === "Object_195") {
        // The lens shipped with a glowing sky picture; drop it for dark, glossy glass.
        part.material.emissiveMap = null;
        part.material.emissive.setHex(0x000000);
        part.material.color.setHex(0x05070c);
        part.material.envMapIntensity = 0.35;
        part.material.metalness = 0.88;
        part.material.roughness = 0.075;
        part.material.needsUpdate = true;   // the texture was removed, so the shader must recompile
        lensMaterial = part.material;
      }
      fadeMaterials.push(part.material);
    }
  });

  let lastWidth, lastHeight;
  // Keyframes from the original's DATA_VR_MASK_3D: the headset holds its top-down view until .14,
  // turns its lenses to the camera by .25, then the camera passes through the left lens.
  const poses = [
    // progress, x, y, z, roll
    [0, 17, -38, 0, 1.2708],
    [0.14, 17, -27, 0, 1.0708],
    [0.25, -11.24, -2.43, 4.3, 0],
    [0.35, -26.5, -1.7, 4.8, 0],
    [0.45, -30, -1.5, 5, 0],
    [0.60, -40, -1.7, 5.2, 0]
  ];
  const phase = (value, start, end) => Math.min(1, Math.max(0, (value - start) / (end - start)));
  // Like the original, the model eases toward each pose (time constant 0.1s) instead of snapping to it.
  const shown = { x: null, y: 0, z: 0, roll: 0 };
  let lastDraw = 0;
  function draw(progress) {
    if (progress > 0.61) {
      canvas.style.visibility = "hidden";
      shown.x = null;
      return;
    }
    canvas.style.visibility = "visible";
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width !== lastWidth || height !== lastHeight) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      lastWidth = width;
      lastHeight = height;
    }
    const end = poses.findIndex((pose, index) => index > 0 && pose[0] >= progress);
    const b = poses[end < 0 ? poses.length - 1 : end];
    const a = poses[end < 0 ? poses.length - 2 : end - 1];
    const t = Math.min(1, (progress - a[0]) / (b[0] - a[0]));
    const at = column => a[column] + (b[column] - a[column]) * t;
    const target = { x: at(1), y: at(2), z: at(3), roll: at(4) };
    const now = performance.now();
    const dt = Math.min(1, (now - (lastDraw || now)) / 1000);
    lastDraw = now;
    let moving = false;
    if (shown.x === null) Object.assign(shown, target);   // first frame (or after hiding): no easing
    else {
      const k = 1 - Math.exp(-10 * dt);
      for (const key of ["x", "y", "z", "roll"]) {
        shown[key] += (target[key] - shown[key]) * k;
        if (Math.abs(target[key] - shown[key]) > 1e-3) moving = true;
      }
    }
    model.position.set(shown.x, shown.y, shown.z);
    model.rotation.z = shown.roll;
    // The shell fades as 1-e²; the clear lens glass goes much faster, (1-e)^5, as in the original.
    const e = phase(progress, 0.35, 0.45);
    for (const mat of fadeMaterials) mat.opacity = mat === lensMaterial ? (1 - e) ** 5 : 1 - e ** 2;
    renderer.render(scene, camera);
    if (moving) repaint();
  }
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    document.body.classList.remove("model-ready");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    document.body.classList.add("model-ready");
    repaint();
  });
  return draw;
}
