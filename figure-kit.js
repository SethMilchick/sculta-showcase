// Shared pieces for the three figure screens: one load of figure.glb, fresh
// copies per screen, a renderer "stage" that sleeps while off screen, and a
// splitter that turns paired parts (both eyes in one mesh) into separate meshes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let source;
function loadSource() {
  source ??= new GLTFLoader().loadAsync('figure.glb').then((gltf) => {
    const seen = new Set();
    gltf.scene.traverse((o) => {
      if (!o.isMesh || seen.has(o.material)) return;
      seen.add(o.material);
      // Sculta writes colours as typed (sRGB); glTF reads them as linear.
      o.material.color.convertSRGBToLinear();
      o.material.emissive?.convertSRGBToLinear();
    });
    return gltf.scene;
  });
  return source;
}

/**
 * A fresh figure `height` units tall, feet at y=0, centred on x/z, facing +z.
 * Returns { group, model, unit } where `unit` converts 1 figure-height into
 * the model's own local units (for offsets applied to its children).
 */
export async function makeFigure(height = 1, { shadows = true } = {}) {
  const model = (await loadSource()).clone(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const s = height / size.y;
  model.scale.setScalar(s);
  model.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  model.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = shadows; });
  const group = new THREE.Group();
  group.add(model);
  return { group, model, unit: size.y };
}

/** Split a mesh into one mesh per connected shell, each centred on its own origin. */
export function splitShells(mesh) {
  const g = mesh.geometry.index ? mesh.geometry : mergeToIndexed(mesh.geometry);
  const idx = g.index.array, pos = g.attributes.position;
  const parent = new Int32Array(pos.count).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  // Faces with split normals don't share vertex indices, so also join vertices
  // that sit at the same position; otherwise a box would fall into six faces.
  const byPos = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(6)},${pos.getY(i).toFixed(6)},${pos.getZ(i).toFixed(6)}`;
    const j = byPos.get(k);
    if (j === undefined) byPos.set(k, i); else parent[find(i)] = find(j);
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = find(idx[i]), b = find(idx[i + 1]), c = find(idx[i + 2]);
    parent[b] = a; parent[c] = a;
  }
  const groups = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const r = find(idx[i]);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(idx[i], idx[i + 1], idx[i + 2]);
  }
  if (groups.size < 2) {
    mesh.geometry = mesh.geometry.clone(); // clones share geometry; don't move the original
    return [recentre(mesh)];
  }
  return [...groups.values()].map((tris) => {
    // Keep only this shell's vertices, so its bounds are its own.
    const remap = new Map(), local = tris.map((v) => {
      if (!remap.has(v)) remap.set(v, remap.size);
      return remap.get(v);
    });
    const piece = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const n = attr.itemSize, arr = new attr.array.constructor(remap.size * n);
      for (const [from, to] of remap) for (let k = 0; k < n; k++) arr[to * n + k] = attr.array[from * n + k];
      piece.setAttribute(name, new THREE.BufferAttribute(arr, n, attr.normalized));
    }
    piece.setIndex(local);
    const out = new THREE.Mesh(piece, mesh.material);
    out.name = mesh.name;
    out.position.copy(mesh.position);
    out.castShadow = mesh.castShadow; out.receiveShadow = mesh.receiveShadow;
    recentre(out);
    return out;
  });
}

/** Move a mesh's geometry so its bounding-box centre is the mesh origin. */
export function recentre(mesh) {
  const g = mesh.geometry;
  // Bounding box over the vertices this index actually uses.
  const bb = new THREE.Box3(), v = new THREE.Vector3();
  const idx = g.index ? g.index.array : null, n = idx ? idx.length : g.attributes.position.count;
  for (let i = 0; i < n; i++) bb.expandByPoint(v.fromBufferAttribute(g.attributes.position, idx ? idx[i] : i));
  const c = bb.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  g.computeBoundingBox(); g.computeBoundingSphere();
  mesh.position.add(c);
  return mesh;
}

function mergeToIndexed(geo) {
  const g = geo.clone();
  g.setIndex([...Array(g.attributes.position.count).keys()]);
  return g;
}

/**
 * Renderer + scene + camera bound to an element. Renders only while the
 * element is on screen. `stage.scene` may be swapped at any time.
 */
export function createStage(el, { fov = 30, shadows = true, environment = 0.8, stencil = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envMap;
  scene.environmentIntensity = environment;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.01, 500);

  const stage = { el, renderer, scene, camera, envMap, frames: [], visible: false, onFrame: (f) => stage.frames.push(f) };
  const fit = () => {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(fit).observe(el);
  new IntersectionObserver(([e]) => { stage.visible = e.isIntersecting; }).observe(el);

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (!stage.visible) return;
    for (const f of stage.frames) f(dt, t);
    if (stage.render) stage.render(); else renderer.render(stage.scene, stage.camera);
  });
  return stage;
}

/** Soft key light with shadow, cool rim, and an invisible shadow-catching floor. */
export function studioLights(scene, size = 1) {
  const key = new THREE.DirectionalLight(0xfff1e0, 2.2);
  key.position.set(2.5 * size, 6 * size, 4.5 * size);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 6;
  Object.assign(key.shadow.camera, { left: -2 * size, right: 2 * size, top: 2 * size, bottom: -2 * size, near: 0.1, far: 20 * size });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.4);
  rim.position.set(-4 * size, 3 * size, -5 * size);
  scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2 * size, 64), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  return { key, rim, floor };
}

export const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
