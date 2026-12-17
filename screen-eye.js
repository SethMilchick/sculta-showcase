// Screen 2: a large figure whose eyes are windows into a galaxy. Click him and
// the camera flies into his eye; the universe inside grows until it is all
// there is. "Back out" flies back out through the same eye.
//
// The eyes are stencil portals: they are drawn into the stencil buffer only,
// the universe is then drawn where the stencil is set, and a glassy shell plus
// the catch-light go on top.
import * as THREE from 'three';
import { makeFigure, splitShells, createStage, studioLights } from './figure-kit.js';

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const HOME = { pos: new THREE.Vector3(-0.36, 0.66, 1.95), look: new THREE.Vector3(-0.36, 0.6, 0), fov: 32 };
const FAR_Z = 130, NEAR_Z = 34, INSIDE_Z = 16; // universe camera distance: seen from outside → arriving → inside
const PORTAL = 1, GLASS = 1; // stencil value; camera layer for the eye glass and catch-lights

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function buildUniverse() {
  const scene = new THREE.Scene();
  const dot = softDot();
  const additive = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };
  const pointsMat = (size) => new THREE.ShaderMaterial({
    uniforms: { uSize: { value: size }, uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      uniform float uSize, uScale;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float s = uSize * uScale / -mv.z;
        float ps = max(s, 1.6);
        vFade = min(1.0, (s * s) / (ps * ps)); // keep the light a tiny star would give
        vColor = color;
        gl_PointSize = ps;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(0.0, 1.0 - d), 1.8) * vFade;
        gl_FragColor = vec4(vColor, a);
        #include <colorspace_fragment>
      }`,
    ...additive,
  });
  const pointMaterials = [];
  const trackPoints = (m) => { pointMaterials.push(m); return m; };

  // Deep-space backdrop as geometry (not scene.background) so the stencil clips it too.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x02030a, side: THREE.BackSide, depthWrite: false, depthTest: false }));
  sky.renderOrder = -10;
  scene.add(sky);

  // Background stars on a far shell.
  const N = 9000, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3), v = new THREE.Vector3(), col = new THREE.Color();
  const tints = [0xffffff, 0xcfe0ff, 0xffe2c4, 0xaecbff];
  for (let i = 0; i < N; i++) {
    v.randomDirection().multiplyScalar(420 + Math.random() * 600).toArray(sp, i * 3);
    col.set(tints[i % tints.length]).multiplyScalar(0.5 + Math.random() * 0.5).toArray(sc, i * 3);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry(), trackPoints(pointsMat(3.2)));
  stars.geometry.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  stars.geometry.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  scene.add(stars);

  // A three-armed spiral galaxy: warm core, blue arms.
  const G = 26000, gp = new Float32Array(G * 3), gc = new Float32Array(G * 3);
  const inner = new THREE.Color(0xffb36b), outer = new THREE.Color(0x5b7cff);
  for (let i = 0; i < G; i++) {
    const r = Math.pow(Math.random(), 1.5) * 14, arm = ((i % 3) / 3) * Math.PI * 2, swirl = r * 0.45;
    const scatter = () => Math.pow(Math.random(), 3) * (Math.random() < 0.5 ? -1 : 1) * (0.4 + r * 0.22);
    gp[i * 3] = Math.cos(arm + swirl) * r + scatter();
    gp[i * 3 + 1] = scatter() * 0.35;
    gp[i * 3 + 2] = Math.sin(arm + swirl) * r + scatter();
    col.copy(inner).lerp(outer, Math.min(1, r / 10)).toArray(gc, i * 3);
  }
  const galaxy = new THREE.Points(new THREE.BufferGeometry(), trackPoints(pointsMat(0.16)));
  galaxy.geometry.setAttribute('position', new THREE.BufferAttribute(gp, 3));
  galaxy.geometry.setAttribute('color', new THREE.BufferAttribute(gc, 3));
  const tilt = new THREE.Group();
  tilt.rotation.set(1.05, 0, 0.35);
  tilt.add(galaxy);
  scene.add(tilt);

  // Faint nebula clouds around it.
  const hues = [0x8a4dff, 0x2ec4ff, 0xff4d9d, 0x4dffc3, 0x6b5bff];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: hues[i % hues.length], opacity: 0.14, ...additive }));
    s.position.set((Math.random() - 0.5) * 90, (Math.random() - 0.5) * 50, -30 - Math.random() * 50);
    s.scale.setScalar(30 + Math.random() * 40);
    scene.add(s);
  }
  // A soft glow at the core, so it reads as a bright point even from far away.
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xffc58a, opacity: 0.55, ...additive }));
  core.scale.setScalar(9);
  scene.add(core);

  const materials = [];
  scene.traverse((o) => { if (o.material) materials.push(o.material); });
  // Clip to the eyes (portal) or draw everywhere (inside).
  const clipToEyes = (on) => {
    for (const m of materials) {
      m.stencilWrite = on; // in three.js this switches the stencil test on
      m.stencilRef = PORTAL;
      m.stencilFunc = THREE.EqualStencilFunc;
      m.stencilZPass = m.stencilFail = m.stencilZFail = THREE.KeepStencilOp;
    }
  };
  // Point sizes follow the camera's lens and the canvas height, like three's own points.
  const setLens = (heightPx, fovDeg) => {
    for (const m of pointMaterials) m.uniforms.uScale.value = heightPx / 2 / Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2) * Math.tan(THREE.MathUtils.degToRad(30));
  };
  return { scene, galaxy, clipToEyes, setLens };
}

export async function mountEye(section) {
  const holder = section.querySelector('.canvas');
  const button = section.querySelector('button');
  const title = section.querySelector('h2'), hint = section.querySelector('p');
  const stage = createStage(holder, { fov: HOME.fov, stencil: true });
  stage.camera.near = 0.002; // the camera ends a hair's breadth from the eye; don't clip it
  stage.camera.updateProjectionMatrix();
  // Smoothness: the universe is all additive particles over the full screen, so cap
  // the pixel ratio, and draw the shadow map once per frame (not once per pass).
  stage.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  stage.renderer.shadowMap.autoUpdate = false;
  const lights = studioLights(stage.scene, 1);
  for (const l of [lights.key, lights.rim]) l.layers.enable(GLASS);
  const figureScene = stage.scene;
  const universe = buildUniverse();
  const ucam = new THREE.PerspectiveCamera(60, 1, 0.1, 4000);

  const { group, model } = await makeFigure(1);
  figureScene.add(group);
  const meshes = [];
  model.traverse((o) => { if (o.isMesh) meshes.push(o); });

  // Eyes → stencil masks drawn after everything else, so only their visible pixels mark the portal.
  const eyes = model.getObjectByName('eyes');
  const eyePieces = splitShells(eyes);
  model.remove(eyes);
  const mask = new THREE.MeshBasicMaterial({
    colorWrite: false, stencilWrite: true, stencilRef: PORTAL,
    stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x000000, roughness: 0.06, metalness: 0, envMapIntensity: 0.7,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  for (const e of eyePieces) {
    e.material = mask;
    e.renderOrder = 10;
    e.castShadow = false;
    const shell = new THREE.Mesh(e.geometry, glass);
    shell.scale.setScalar(1.003);
    shell.layers.set(GLASS);
    e.add(shell);
    model.add(e);
    meshes.push(e);
  }
  // No white catch-light bubbles here: the eyes are windows, not glossy beads.
  for (const o of model.children.filter((c) => c.name === 'shine')) model.remove(o);
  // The eye we fly into: the biggest piece on the viewer's left (−x; he faces +z).
  const eye = eyePieces
    .filter((e) => e.position.x < 0)
    .sort((a, b) => b.geometry.boundingSphere.radius - a.geometry.boundingSphere.radius)[0] ?? eyePieces[0];

  const cam = stage.camera;
  cam.position.copy(HOME.pos);
  cam.lookAt(HOME.look);
  ucam.position.set(0, 0, FAR_Z);

  // ---- rendering -----------------------------------------------------------
  let inside = false;
  const eyeNdc = new THREE.Vector3(), lensSize = new THREE.Vector2();
  stage.render = () => {
    const r = stage.renderer;
    ucam.aspect = cam.aspect;
    universe.setLens(r.getDrawingBufferSize(lensSize).y, ucam.fov);
    if (inside) {
      ucam.clearViewOffset();
      universe.clipToEyes(false);
      r.autoClear = true;
      r.render(universe.scene, ucam);
      return;
    }
    // Put the universe's centre where the eye is on screen, so it sits inside the eye.
    // Use this frame's matrices (the renderer would only update them after), or it trails by a frame.
    group.updateMatrixWorld(true);
    cam.updateMatrixWorld();
    eye.getWorldPosition(eyeNdc).project(cam);
    const W = 1000 * cam.aspect, H = 1000;
    ucam.setViewOffset(W, H, (-eyeNdc.x * W) / 2, (eyeNdc.y * H) / 2, W, H);
    universe.clipToEyes(true);
    r.autoClear = false;
    r.clear(true, true, true);
    cam.layers.set(0);
    r.shadowMap.needsUpdate = true;
    r.render(figureScene, cam);       // figure; eyes only mark the stencil
    r.render(universe.scene, ucam);   // the universe, only inside the eyes
    cam.layers.set(GLASS);
    r.render(figureScene, cam);       // glassy eye surface and catch-lights on top
    cam.layers.set(0);
  };

  // ---- flight --------------------------------------------------------------
  let mode = 'figure', t = 0;
  const from = new THREE.Vector3(), eyeCentre = new THREE.Vector3(), eyeFront = new THREE.Vector3(), look = new THREE.Vector3();
  let fromUZ = FAR_Z;
  const measureEye = () => {
    group.updateMatrixWorld(true);
    eye.getWorldPosition(eyeCentre);
    const r = eye.geometry.boundingSphere.radius * model.scale.x;
    eyeFront.copy(eyeCentre).add(new THREE.Vector3(0, 0, r * 1.3));
  };
  // The words follow the flight: they fade out as we set off and the new ones fade
  // in as we arrive, driven by the same clock as the camera.
  const TEXT = {
    out: ['Look closer.', 'There’s something in his eyes. Click him to go in.'],
    in: ['There’s a universe in there.', 'Move your mouse to look around.'],
  };
  const words = [title, hint, button];
  const setWords = ([h, p]) => { title.textContent = h; hint.textContent = p; };
  const fadeWords = (o) => { for (const el of words) el.style.opacity = o; button.style.pointerEvents = o > 0.5 ? '' : 'none'; };
  let arrivedFor = 0;
  const dive = () => {
    if (mode !== 'figure') return;
    mode = 'diving'; t = 0;
    from.copy(cam.position);
    button.hidden = true;
    holder.style.cursor = 'default';
  };
  button.addEventListener('click', () => {
    if (mode !== 'universe') return;
    mode = 'leaving'; t = 0; inside = false;
    fromUZ = ucam.position.z;
    group.rotation.set(0, 0, 0);
    measureEye();
  });

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), mouse = new THREE.Vector2();
  const toNdc = (e) => {
    const r = holder.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  holder.addEventListener('pointermove', (e) => {
    toNdc(e);
    mouse.copy(ndc);
    if (mode !== 'figure') return;
    ray.setFromCamera(ndc, cam);
    holder.style.cursor = ray.intersectObjects(meshes, false).length ? 'zoom-in' : 'default';
  });
  holder.addEventListener('click', (e) => {
    if (mode !== 'figure') return;
    toNdc(e);
    ray.setFromCamera(ndc, cam);
    if (ray.intersectObjects(meshes, false).length) dive();
  });

  stage.onFrame((dt, time) => {
    universe.galaxy.rotation.y += dt * 0.06;
    if (mode === 'figure') {
      group.rotation.y = Math.sin(time * 0.5) * 0.18 + mouse.x * 0.12;
      group.rotation.x = -mouse.y * 0.05;
      // Looking into the eye from slightly different angles shifts the universe behind it.
      ucam.position.x += (mouse.x * 40 - ucam.position.x) * dt * 2;
      ucam.position.y += (mouse.y * 25 - ucam.position.y) * dt * 2;
      ucam.lookAt(0, 0, 0);
      return;
    }
    if (mode === 'diving') {
      t = Math.min(1, t + dt / 2.6);
      group.rotation.y *= 0.9; group.rotation.x *= 0.9; // face us before we fly in
      measureEye();
      const k = easeInOut(t);
      cam.position.lerpVectors(from, eyeFront, k);
      look.lerpVectors(HOME.look, eyeCentre, Math.min(1, easeInOut(Math.min(1, t * 1.4))));
      cam.lookAt(look);
      cam.fov = HOME.fov - 10 * k; cam.updateProjectionMatrix();
      glass.opacity = 1 - Math.min(1, k * 1.6); // the eye's sheen melts away so the cut inside is invisible
      fadeWords(Math.max(0, 1 - t / 0.25));
      // The universe comes closer as the eye fills the view.
      ucam.position.multiplyScalar(0.92);
      ucam.position.z = FAR_Z + (NEAR_Z - FAR_Z) * Math.pow(k, 2.2);
      ucam.lookAt(0, 0, 0);
      if (t === 1) {
        mode = 'universe'; inside = true; arrivedFor = 0;
        setWords(TEXT.in);
        button.hidden = false;
      }
      return;
    }
    if (mode === 'universe') {
      arrivedFor += dt;
      fadeWords(Math.min(1, arrivedFor / 0.7));
      ucam.position.z += (INSIDE_Z - ucam.position.z) * dt * 0.35;
      ucam.position.x += (mouse.x * 6 - ucam.position.x) * dt * 1.5;
      ucam.position.y += (mouse.y * 4 - ucam.position.y) * dt * 1.5;
      ucam.lookAt(0, 0, 0);
      return;
    }
    if (mode === 'leaving') {
      t = Math.min(1, t + dt / 2.4);
      const k = easeInOut(t);
      cam.position.lerpVectors(eyeFront, HOME.pos, k);
      look.lerpVectors(eyeCentre, HOME.look, k);
      cam.lookAt(look);
      cam.fov = HOME.fov - 10 * (1 - k); cam.updateProjectionMatrix();
      glass.opacity = Math.max(0, k * 1.6 - 0.6);
      // Old words leave at once; the figure's words return as he comes back into view.
      if (t < 0.2) fadeWords(Math.max(0, 1 - t / 0.12));
      else { if (title.textContent !== TEXT.out[0]) { setWords(TEXT.out); button.hidden = true; } fadeWords(Math.max(0, (t - 0.7) / 0.3)); }
      ucam.position.x *= 0.92; ucam.position.y *= 0.92;
      ucam.position.z = fromUZ + (FAR_Z - fromUZ) * Math.pow(k, 0.6);
      ucam.lookAt(0, 0, 0);
      if (t === 1) mode = 'figure';
    }
  });
}
