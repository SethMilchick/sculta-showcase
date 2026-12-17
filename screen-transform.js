// Screen 1: click him (or the button) and he becomes a car. Every part slides,
// turns and stretches into a car part, and changes from figure colours to car
// paint as it goes: jacket → body, head → tinted glass cabin, hair → roof,
// arms → side skirts, legs → bumpers, shoes → rear wing, cuffs → headlights,
// hands → tail lights, eyes → fog lights, belt → grille, tie → hood stripe,
// ears → mirrors. Face details fold away inside. Then the wheels roll out.
import * as THREE from 'three';
import { makeFigure, splitShells, createStage, studioLights, easeInOut, clamp01 } from './figure-kit.js';

const DURATION = 2.6;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const H = Math.PI / 2;
const qFromBasis = (bx, by, bz) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx, by, bz));

// Car finishes.
const FINISH = {
  paint: { color: 0xff9a4d, metalness: 0.5, roughness: 0.24 },
  glass: { color: 0x0b1220, metalness: 0.9, roughness: 0.04 },
  trim: { color: 0x14161b, metalness: 0.3, roughness: 0.55 },
  chrome: { color: 0xd8dde8, metalness: 1, roughness: 0.18 },
  stripe: { color: 0xf4f4f4, metalness: 0.2, roughness: 0.3 },
  head: { color: 0xfff6e0, metalness: 0, roughness: 0.2, emissive: 0xfff1cc, glow: 2.2 },
  tail: { color: 0x3a0508, metalness: 0, roughness: 0.3, emissive: 0xff2030, glow: 2 },
  fog: { color: 0x5a3a10, metalness: 0, roughness: 0.3, emissive: 0xffb84d, glow: 1.6 },
};

// The car faces +x, in figure heights. `size` is the target size along the piece's
// OWN axes (before its rotation). side = ±1 for paired parts.
function carSlot(name, side) {
  const z = side;
  switch (name) {
    case 'jacket':    return { pos: V(0, 0.25, 0), size: V(1.36, 0.2, 0.56), finish: 'paint', delay: 0.1, dur: 0.5 };
    case 'head':      return { pos: V(-0.06, 0.43, 0), size: V(0.64, 0.2, 0.5), finish: 'glass', delay: 0.22, dur: 0.55, lift: 0.2 };
    case 'hair_base': return { pos: V(-0.07, 0.54, 0), size: V(0.52, 0.035, 0.46), finish: 'paint', delay: 0.3, dur: 0.5, lift: 0.3 };
    case 'arms':      return { pos: V(0, 0.15, 0.285 * z), quat: Q(0, 0, H), size: V(0.05, 0.9, 0.05), finish: 'trim', delay: 0.15, dur: 0.45 };
    // Left leg → front bumper, right leg → rear bumper: turned so the leg spans the car's width.
    case 'legs':      return { pos: V(0.69 * z, 0.18, 0), quat: Q(H, 0, 0), size: V(0.07, 0.58, 0.08), finish: 'trim', delay: 0.05, dur: 0.5, lift: 0.12 };
    case 'shoes':     return { pos: V(-0.6, 0.385, 0.12 * z), size: V(0.14, 0.03, 0.24), finish: 'trim', delay: 0.4, dur: 0.45, lift: 0.3 };
    case 'cuffs':     return { pos: V(0.685, 0.3, 0.19 * z), quat: Q(0, 0, H), size: V(0.07, 0.02, 0.1), finish: 'head', delay: 0.5, dur: 0.4 };
    case 'hands':     return { pos: V(-0.685, 0.3, 0.19 * z), size: V(0.03, 0.05, 0.12), finish: 'tail', delay: 0.5, dur: 0.4, lift: 0.15 };
    case 'eyes':      return { pos: V(0.69, 0.19, 0.2 * z), size: V(0.04, 0.04, 0.05), finish: 'fog', delay: 0.45, dur: 0.45, lift: 0.15 };
    case 'belt':      return { pos: V(0.69, 0.265, 0), quat: Q(0, H, 0), size: V(0.3, 0.07, 0.02), finish: 'chrome', delay: 0.45, dur: 0.4 };
    case 'buckle':    return { pos: V(0.70, 0.325, 0), quat: Q(0, H, 0), size: V(0.06, 0.03, 0.01), finish: 'chrome', delay: 0.5, dur: 0.4 };
    case 'ears':      return { pos: V(0.17, 0.41, 0.3 * z), size: V(0.05, 0.04, 0.06), finish: 'paint', delay: 0.5, dur: 0.4, lift: 0.1 };
    // Tie lies flat along the hood: its length (y) runs forward, its front (z) faces up.
    case 'tie':       return { pos: V(0.4, 0.352, 0), quat: qFromBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)), size: V(0.08, 0.5, 0.01), finish: 'stripe', delay: 0.55, dur: 0.4 };
    default: return null; // folds away inside the body
  }
}
const WHEELS = [[0.44, 1], [0.44, -1], [-0.44, 1], [-0.44, -1]];
const WHEEL_R = 0.13;

export async function mountTransform(section) {
  const holder = section.querySelector('.canvas');
  const button = section.querySelector('button');
  const stage = createStage(holder);
  studioLights(stage.scene, 1);

  const { group, model } = await makeFigure(1);
  stage.scene.add(group);

  const pieces = [];
  for (const part of [...model.children]) {
    if (!part.isMesh) continue;
    model.remove(part);
    for (const p of splitShells(part)) { model.add(p); pieces.push(p); }
  }

  // World (figure-height) ↔ the model's own units.
  const s = model.scale.x, off = model.position.clone();
  const toLocal = (w) => w.clone().sub(off).divideScalar(s);
  const sizeOf = (p) => p.geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(s);
  const tuckTo = toLocal(V(0, 0.25, 0));

  for (const p of pieces) {
    // Each piece gets its own material so it can change colour on its own.
    const m = p.material.clone();
    p.material = m;
    const from = { color: m.color.clone(), metalness: m.metalness, roughness: m.roughness, emissive: m.emissive.clone() };
    const home = { pos: p.position.clone(), quat: new THREE.Quaternion(), scale: V(1, 1, 1) };
    const side = Math.sign(p.position.x * s + off.x) || 1;
    const slot = carSlot(p.name, side);
    let car;
    if (slot) {
      const size = sizeOf(p);
      car = {
        pos: toLocal(slot.pos), quat: slot.quat ?? new THREE.Quaternion(),
        scale: V(slot.size.x / size.x, slot.size.y / size.y, slot.size.z / size.z),
        delay: slot.delay, dur: slot.dur, lift: slot.lift ?? 0.08, finish: FINISH[slot.finish],
      };
    } else {
      car = { pos: tuckTo.clone(), quat: new THREE.Quaternion(), scale: V(0.12, 0.12, 0.12), delay: 0, dur: 0.4, lift: 0, finish: FINISH.paint };
    }
    const f = car.finish;
    const to = {
      color: new THREE.Color(f.color).convertSRGBToLinear(), metalness: f.metalness, roughness: f.roughness,
      emissive: new THREE.Color(f.emissive ?? 0).convertSRGBToLinear().multiplyScalar(f.glow ?? 1),
    };
    p.userData = { home, car, from, to };
  }

  // Wheels roll out of the chassis at the end.
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd8dde8, metalness: 1, roughness: 0.25 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf2733a, metalness: 0.3, roughness: 0.35 });
  const tireGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.09, 40).rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.095, 6).rotateX(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.1, 16).rotateX(Math.PI / 2);
  const wheels = WHEELS.map(([x, z]) => {
    const w = new THREE.Group(), spin = new THREE.Group();
    for (const [geo, mat] of [[tireGeo, tireMat], [rimGeo, rimMat], [capGeo, capMat]]) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      spin.add(m);
    }
    w.add(spin);
    w.userData = { to: V(x, WHEEL_R, 0.29 * z), spin };
    w.scale.setScalar(0.001);
    w.visible = false;
    group.add(w);
    return w;
  });
  const WHEEL = { delay: 0.72, dur: 0.28 };

  // ---- state & input -------------------------------------------------------------
  let target = 0, progress = 0;
  const setCar = (car) => {
    target = car ? 1 : 0;
    button.textContent = car ? 'Stand up' : 'Transform';
    button.setAttribute('aria-pressed', String(car));
  };
  button.addEventListener('click', () => setCar(target === 0));

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let angle = 0.6, vel = 0, dragging = false, moved = 0, lastX = 0, pointerIn = false;
  const hits = (e) => {
    const r = holder.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, stage.camera);
    return ray.intersectObjects([...pieces, ...wheels], true).length > 0;
  };
  holder.addEventListener('pointerenter', () => { pointerIn = true; });
  holder.addEventListener('pointerleave', () => { pointerIn = false; });
  holder.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; lastX = e.clientX; vel = 0;
    holder.setPointerCapture(e.pointerId);
  });
  holder.addEventListener('pointermove', (e) => {
    if (dragging) {
      const d = (e.clientX - lastX) * 0.01;
      lastX = e.clientX; moved += Math.abs(d); angle += d; vel = d;
    }
    holder.style.cursor = dragging && moved > 0.05 ? 'grabbing' : hits(e) ? 'pointer' : 'grab';
  });
  holder.addEventListener('pointerup', (e) => {
    dragging = false;
    if (moved < 0.05 && hits(e)) setCar(target === 0);
  });
  holder.addEventListener('pointercancel', () => { dragging = false; });

  // ---- animation -----------------------------------------------------------------------
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tmpQ = new THREE.Quaternion();
  const local = (p, delay, dur) => easeInOut(clamp01((p - delay) / dur));
  stage.onFrame((dt, t) => {
    progress = target ? Math.min(1, progress + dt / DURATION) : Math.max(0, progress - dt / DURATION);
    if (still) progress = target;
    for (const p of pieces) {
      const { home, car } = p.userData;
      const k = local(progress, car.delay, car.dur);
      p.position.lerpVectors(home.pos, car.pos, k);
      p.position.y += (Math.sin(Math.PI * k) * car.lift) / s; // parts hop as they move
      p.quaternion.copy(tmpQ.copy(home.quat).slerp(car.quat, k));
      p.scale.lerpVectors(home.scale, car.scale, k);
      // Colours change through the middle of each part's move.
      const c = clamp01((k - 0.25) / 0.5), { from, to } = p.userData, m = p.material;
      m.color.lerpColors(from.color, to.color, c);
      m.emissive.lerpColors(from.emissive, to.emissive, c);
      m.metalness = from.metalness + (to.metalness - from.metalness) * c;
      m.roughness = from.roughness + (to.roughness - from.roughness) * c;
    }
    const kw = local(progress, WHEEL.delay, WHEEL.dur);
    for (const w of wheels) {
      w.visible = kw > 0.001;
      w.scale.setScalar(Math.max(0.001, kw));
      w.position.lerpVectors(V(0, 0.25, 0), w.userData.to, kw);
      if (progress === 1) w.userData.spin.rotation.z -= dt * 6; // idling wheels
    }
    // A little engine rumble once he's a car.
    const driving = progress === 1 && !still;
    model.position.y = off.y + (driving ? Math.abs(Math.sin(t * 18)) * 0.004 : 0);
    if (!dragging) {
      angle += vel; vel *= 0.94;
      if (!pointerIn && !still) angle += dt * 0.15;
    }
    group.rotation.y = angle;
    const k = easeInOut(progress);
    stage.camera.position.set(0, 0.62 - 0.1 * k, 3.6 - 0.2 * k);
    stage.camera.lookAt(0, 0.5 - 0.22 * k, 0);
  });
}
