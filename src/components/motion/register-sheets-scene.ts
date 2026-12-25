/**
 * Three.js scene for the sign-in panel: a loose stack of ruled register sheets
 * drifting in place. Budget-conscious by design:
 *  - one InstancedMesh (1 draw call), one CanvasTexture, MeshBasicMaterial (no lights)
 *  - devicePixelRatio capped at 1.5, antialias off on low-end devices
 *  - renders inside the shared gsap.ticker (no second rAF loop)
 *  - paused offscreen and on hidden tabs; a single static frame under reduced motion
 *  - context loss hides the canvas (the panel is complete without it)
 */
import * as THREE from "three";
import { gsap } from "gsap";

function sheetTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 680;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f7f8fb";
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "rgba(29,78,137,0.22)";
  g.lineWidth = 2;
  for (let y = 96; y < c.height - 24; y += 34) {
    g.beginPath();
    g.moveTo(28, y);
    g.lineTo(c.width - 28, y);
    g.stroke();
  }
  // margin rule in kunyit (turmeric) — the register's left margin
  g.strokeStyle = "rgba(224,165,38,0.85)";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(84, 24);
  g.lineTo(84, c.height - 24);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function mountRegisterSheets(canvas: HTMLCanvasElement): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lowEnd =
    (navigator.hardwareConcurrency ?? 8) <= 4 ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, alpha: true, powerPreference: "low-power" });
  } catch {
    canvas.style.display = "none";
    return () => undefined;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowEnd ? 1 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0, 11);

  const COUNT = 14;
  const geometry = new THREE.PlaneGeometry(3.0, 4.0);
  const texture = sheetTexture();
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);

  const seeds = Array.from({ length: COUNT }, (_, i) => ({
    z: -i * 0.22,
    rz: (Math.random() - 0.5) * 0.5,
    x: (Math.random() - 0.5) * 1.1,
    y: (Math.random() - 0.5) * 0.8,
    phase: Math.random() * Math.PI * 2,
    tint: 0.86 + (i / COUNT) * 0.14,
  }));
  const color = new THREE.Color();
  seeds.forEach((s, i) => mesh.setColorAt(i, color.setScalar(s.tint)));

  const dummy = new THREE.Object3D();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let t = 0;

  const layout = (time: number) => {
    seeds.forEach((s, i) => {
      const drift = reduced ? 0 : Math.sin(time * 0.35 + s.phase);
      dummy.position.set(s.x + drift * 0.06 + pointer.x * (i * 0.025), s.y + drift * 0.05 - pointer.y * (i * 0.02), s.z);
      dummy.rotation.set(-0.38 + pointer.y * 0.08, 0.32 + pointer.x * 0.12, s.rz + drift * 0.015);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  let visible = true;
  const io = new IntersectionObserver(([e]) => (visible = Boolean(e?.isIntersecting)));
  io.observe(canvas);

  const onPointer = (e: PointerEvent) => {
    pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (finePointer && !reduced) window.addEventListener("pointermove", onPointer, { passive: true });

  const tick = (_time: number, deltaMs: number) => {
    if (!visible || document.hidden) return;
    const dt = Math.min(deltaMs / 1000, 1 / 30);
    t += dt;
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.pow(0.002, dt));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.pow(0.002, dt));
    layout(t);
    renderer.render(scene, camera);
  };

  const onLost = (e: Event) => {
    e.preventDefault();
    gsap.ticker.remove(tick);
    canvas.style.display = "none";
  };
  canvas.addEventListener("webglcontextlost", onLost);

  layout(0);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  // Fade the canvas in after the first frame so there is no flash of an empty stage.
  gsap.fromTo(canvas, { autoAlpha: 0 }, { autoAlpha: 1, duration: reduced ? 0.15 : 1.2, ease: "expo.out" });
  if (!reduced) gsap.ticker.add(tick);

  return () => {
    gsap.ticker.remove(tick);
    window.removeEventListener("pointermove", onPointer);
    canvas.removeEventListener("webglcontextlost", onLost);
    ro.disconnect();
    io.disconnect();
    geometry.dispose();
    material.dispose();
    texture.dispose();
    mesh.dispose();
    renderer.renderLists.dispose();
    renderer.forceContextLoss();
    renderer.dispose();
  };
}
