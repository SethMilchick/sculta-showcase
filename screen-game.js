// Screen 3: "Neon run" — the figure runs across rooftop platforms in a neon
// city. Press Play now; then click, tap or Space to jump. Gaps and walls end
// the run, hover drones bob up and down (go under or over), energy orbs score.
import * as THREE from 'three';
import { makeFigure, splitShells, createStage } from './figure-kit.js';

const JUMP = 8.6, GRAVITY = 22, HALF = 0.24, HEIGHT = 1.25, DEPTH = 2.4;
const COYOTE = 0.1, BUFFER = 0.14; // grace periods that make jumps feel fair
const CYAN = 0x22e5ff, MAGENTA = 0xff2bd6, RED = 0xff3355, AMBER = 0xffb84d;

function windowsTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0718';
  g.fillRect(0, 0, 64, 128);
  const lit = ['#22e5ff', '#ff2bd6', '#ffb84d', '#8a7dff'];
  for (let y = 4; y < 128; y += 8) for (let x = 4; x < 64; x += 8) {
    if (Math.random() < 0.55) continue;
    g.fillStyle = lit[Math.floor(Math.random() * lit.length)];
    g.globalAlpha = 0.35 + Math.random() * 0.65;
    g.fillRect(x, y, 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export async function mountGame(section) {
  const holder = section.querySelector('.canvas');
  const scoreEl = section.querySelector('.score'), bestEl = section.querySelector('.best');
  const overlay = section.querySelector('.overlay');
  const [bigEl, smallEl] = overlay.querySelectorAll('span');
  const playBtn = overlay.querySelector('button');
  const stage = createStage(holder, { fov: 30, environment: 0.7 });
  const { scene, camera } = stage;
  scene.fog = new THREE.Fog(0x1a0d3a, 18, 70);

  // ---- lights ----------------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0x9a8cff, 0x14072a, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 1024);
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 6, bottom: -4, near: 0.5, far: 40 });
  scene.add(key, key.target);
  const rimC = new THREE.DirectionalLight(CYAN, 1.6), rimM = new THREE.DirectionalLight(MAGENTA, 1.4);
  scene.add(rimC, rimM);

  // ---- hero ------------------------------------------------------------------
  const { group: hero, model } = await makeFigure(HEIGHT);
  // Each leg (with its shoe) hangs from a hip joint. Sort the pieces by side
  // first: attaching changes their positions, so sorting as we go would grab a
  // leg twice and leave him one-legged.
  const legs = {};
  {
    const pieces = [];
    for (const n of ['legs', 'shoes']) {
      const m = model.getObjectByName(n);
      model.remove(m);
      pieces.push(...splitShells(m));
    }
    const bySide = { left: pieces.filter((p) => p.position.x > 0), right: pieces.filter((p) => p.position.x <= 0) };
    for (const side of ['left', 'right']) {
      const mine = bySide[side];
      const top = Math.max(...mine.map((p) => p.position.y + p.geometry.boundingBox.max.y));
      const hip = new THREE.Group();
      // A little wider than his own stance, so both legs read while he runs.
      hip.position.set((mine.reduce((s, p) => s + p.position.x, 0) / mine.length) * 1.3, top, 0);
      hip.userData.base = hip.position.clone();
      model.add(hip);
      for (const p of mine) { p.position.sub(hip.position); hip.add(p); }
      legs[side] = hip;
    }
  }
  // Toy-style trot for his short legs: each foot lifts and steps forward in turn.
  const step = (leg, a, amount = 1) => {
    const b = leg.userData.base, lift = Math.max(0, Math.sin(a)) * amount;
    leg.position.set(b.x, b.y + lift * 0.006, b.z + Math.cos(a) * 0.006 * amount);
    leg.rotation.x = (-Math.cos(a) * 0.25 - lift * 0.15) * amount;
  };
  const tuck = (leg, k) => { // in the air: knees up a little
    const b = leg.userData.base;
    leg.position.set(b.x, b.y + 0.004 * k, b.z + 0.003 * k);
    leg.rotation.x = -0.35 * k;
  };
  hero.rotation.y = Math.PI / 2 - 1.0; // runs right, turned towards us
  const glow = glowTexture();
  const heroGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: CYAN, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  heroGlow.scale.set(1.4, 0.35, 1);
  scene.add(hero, heroGlow);

  // ---- materials ---------------------------------------------------------------
  const box = new THREE.BoxGeometry(1, 1, 1);
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b1f33, metalness: 0.7, roughness: 0.38 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x2a3150, metalness: 0.6, roughness: 0.3 });
  const neon = (c, i = 3) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: i });
  const mats = { cyan: neon(CYAN), magenta: neon(MAGENTA), seam: neon(0x6a4dff, 1.2), red: neon(RED, 4), orb: neon(CYAN, 2.5) };
  const glowMat = (c, o) => new THREE.SpriteMaterial({ map: glow, color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });

  // ---- world state ---------------------------------------------------------------
  const cols = new Map();          // column index → { h, g }
  const orbs = new Set(), drones = new Set();
  let genI = 0, curH = 0, sinceEvent = 0;

  const add = (parent, mat, sx, sy, sz, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(box, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  function pushCol(h, wall = false) {
    const i = genI++, g = new THREE.Group();
    if (h !== null) {
      const x = i + 0.5;
      add(g, metal, 1, h + 8, DEPTH, x, (h - 8) / 2, 0);
      add(g, panel, 0.96, 0.08, DEPTH - 0.1, x, h + 0.02, 0);
      add(g, wall ? mats.magenta : mats.cyan, 1.001, 0.05, 0.05, x, h - 0.03, DEPTH / 2, false);
      add(g, mats.seam, 0.03, 0.9, 0.02, i + 0.02, h - 0.6, DEPTH / 2 + 0.005, false);
      const prev = cols.get(i - 1);
      if (prev && prev.h !== null && prev.h < h) add(g, mats.magenta, 0.05, h - prev.h, 0.05, i, (h + prev.h) / 2, DEPTH / 2, false);
    }
    scene.add(g);
    cols.set(i, { h, g });
  }
  function addOrb(x, y) {
    const o = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), mats.orb);
    o.position.set(x, y, 0);
    const halo = new THREE.Sprite(glowMat(CYAN, 0.7));
    halo.scale.setScalar(1.1);
    o.add(halo);
    o.userData.base = y;
    scene.add(o);
    orbs.add(o);
  }
  function addDrone(x, ground) {
    const d = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), metal);
    body.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 32), mats.red);
    ring.rotation.x = Math.PI / 2;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), mats.red);
    eye.position.set(-0.2, 0, 0.12);
    const halo = new THREE.Sprite(glowMat(RED, 0.55));
    halo.scale.setScalar(1.3);
    d.add(body, ring, eye, halo);
    d.position.set(x, ground + 1, 0);
    d.userData = { ground, phase: Math.random() * Math.PI * 2, speed: 2 + Math.random() * 1.2, ring };
    scene.add(d);
    drones.add(d);
  }
  function generate(until) {
    while (genI < until) {
      if (genI < 14) { pushCol(0); continue; }
      const run = 3 + Math.floor(Math.random() * 4);
      for (let k = 0; k < run; k++) {
        if (k === 1 && run >= 4 && Math.random() < 0.3) addDrone(genI + 0.5, curH);
        else if (Math.random() < 0.18) addOrb(genI + 0.5, curH + 0.7);
        pushCol(curH);
      }
      const r = Math.random();
      if (r < 0.4) {
        const gap = Math.random() < 0.6 ? 1 : 2;
        for (let k = 0; k < gap + 1; k++) addOrb(genI + 0.2 + k * (gap / (gap + 0.01)) * 0.9, curH + 1.3 + Math.sin(((k + 0.5) / (gap + 1)) * Math.PI) * 0.5);
        for (let k = 0; k < gap; k++) pushCol(null);
      } else if (r < 0.62 && curH < 2) {
        pushCol(++curH, true);
      } else if (r < 0.82 && curH > 0) {
        pushCol(--curH);
      } else {
        addOrb(genI + 0.5, curH + 1.9);
        pushCol(curH + 1, true); // a single block to hop over
      }
      sinceEvent = 0;
    }
  }
  function clearLevel() {
    for (const c of cols.values()) scene.remove(c.g);
    for (const o of orbs) scene.remove(o);
    for (const d of drones) scene.remove(d);
    cols.clear(); orbs.clear(); drones.clear();
    genI = 0; curH = 0;
  }

  // ---- city backdrop (parallax by depth) and moving traffic ------------------------
  const winTex = windowsTexture();
  const city = [];
  let cityX = -20;
  function addBuilding(x) {
    const far = Math.random() < 0.5;
    const w = 2 + Math.random() * 3, h = (far ? 9 : 5) + Math.random() * (far ? 10 : 6), z = far ? -44 - Math.random() * 12 : -18 - Math.random() * 8;
    const tex = winTex.clone();
    tex.repeat.set(w / 2, h / 4);
    tex.needsUpdate = true;
    const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x0d0a20, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: far ? 0.28 : 0.5, map: tex, metalness: 0.3, roughness: 0.6 }));
    m.scale.set(w, h, 2);
    m.position.set(x, h / 2 - 6, z);
    scene.add(m);
    if (!far && Math.random() < 0.5) { // rooftop beacon
      const b = new THREE.Sprite(glowMat(Math.random() < 0.5 ? RED : CYAN, 0.9));
      b.position.set(x, h - 6 + 0.3, z);
      b.scale.setScalar(0.8);
      b.userData.blink = Math.random() * 6;
      scene.add(b);
      city.push({ x, o: b, beacon: true });
    }
    city.push({ x, o: m });
  }
  // Flying cars: light streaks crossing at different depths and speeds.
  const cars = [];
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.6, 4, 8), metal);
    hull.rotation.z = Math.PI / 2;
    const head = new THREE.Sprite(glowMat(i % 3 ? 0xffffff : AMBER, 0.9));
    const tail = new THREE.Sprite(glowMat(i % 2 ? MAGENTA : RED, 0.8));
    head.scale.setScalar(0.6); tail.scale.set(1.4, 0.4, 1);
    c.add(hull, head, tail);
    const dir = Math.random() < 0.5 ? 1 : -1;
    head.position.x = 0.45 * dir; tail.position.x = -0.6 * dir;
    c.userData = { dir, speed: 4 + Math.random() * 8, z: -6 - Math.random() * 22, y: 3 + Math.random() * 7 };
    c.position.set((Math.random() - 0.5) * 60, c.userData.y, c.userData.z);
    scene.add(c);
    cars.push(c);
  }

  const heightAt = (x) => cols.get(Math.floor(x))?.h ?? null;
  const groundUnder = (x) => {
    let best = -Infinity;
    for (const xx of [x - HALF, x, x + HALF]) { const h = heightAt(xx); if (h !== null && h > best) best = h; }
    return best;
  };

  // ---- game state -------------------------------------------------------------------
  let state = 'ready', x = 3, y = 0, vy = 0, onGround = true, sinceGround = 0, jumpQueued = -1;
  let score = 0, orbScore = 0, phase = 0, squash = 1, overT = 0, spin = 0;
  let best = Number(localStorage.getItem('neonrun-best') || 0);
  bestEl.textContent = `BEST ${best}`;

  function reset() {
    clearLevel();
    x = 3; y = 0; vy = 0; onGround = true; score = 0; orbScore = 0; spin = 0;
    generate(40);
    scoreEl.textContent = '0';
    hero.rotation.z = 0;
  }
  function start() {
    reset();
    state = 'running';
    overlay.hidden = true;
  }
  function gameOver() {
    if (state !== 'running') return;
    state = 'over'; overT = 0;
    vy = 7; spin = 0;
    if (score > best) { best = score; localStorage.setItem('neonrun-best', String(best)); }
    bestEl.textContent = `BEST ${best}`;
  }
  const requestJump = () => {
    if (state === 'running') jumpQueued = BUFFER;
  };
  playBtn.addEventListener('click', start);
  holder.addEventListener('pointerdown', requestJump);
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || !stage.visible) return;
    e.preventDefault();
    if (state === 'running') requestJump();
    else if (!overlay.hidden && !e.repeat) start();
  });

  reset();
  camera.position.set(x + 3, 2.4, 9.5);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  stage.onFrame((dt, t) => {
    // Backdrop and traffic run in every state.
    while (cityX < camera.position.x + 45) { addBuilding(cityX); cityX += 2.5 + Math.random() * 4; }
    while (city.length && city[0].x < camera.position.x - 45) scene.remove(city.shift().o);
    for (const b of city) if (b.beacon) b.o.material.opacity = Math.sin(t * 3 + b.o.userData.blink) > 0.6 ? 1 : 0.15;
    for (const c of cars) {
      c.position.x += c.userData.dir * c.userData.speed * dt;
      c.position.y = c.userData.y + Math.sin(t * 0.8 + c.userData.z) * 0.2;
      const rel = c.position.x - camera.position.x;
      if (rel > 45) c.position.x -= 90; else if (rel < -45) c.position.x += 90;
    }

    for (const d of drones) {
      const u = d.userData;
      d.position.y = u.ground + 1.0 + Math.sin(t * u.speed + u.phase) * 0.9;
      u.ring.rotation.z += dt * 4;
    }
    for (const o of orbs) {
      o.rotation.y += dt * 2; o.rotation.x += dt * 1.3;
      if (o.userData.taken) {
        o.position.y += dt * 4; o.scale.multiplyScalar(0.88);
        if (o.scale.x < 0.05) { scene.remove(o); orbs.delete(o); }
      } else o.position.y = o.userData.base + Math.sin(t * 3 + o.position.x) * 0.06;
    }

    if (state === 'running') {
      const speed = 4.2 + Math.min(3.3, x / 120);
      generate(Math.floor(x) + 34);
      // Jump (with a short buffer before landing and grace after leaving an edge).
      jumpQueued -= dt;
      if (jumpQueued > 0 && (onGround || sinceGround < COYOTE)) {
        vy = JUMP; onGround = false; sinceGround = COYOTE; jumpQueued = -1; squash = 0.82;
      }
      const nx = x + speed * dt;
      const ahead = heightAt(nx + HALF);
      if (ahead !== null && ahead > y + 0.04) { gameOver(); }
      else x = nx;
      vy -= GRAVITY * dt;
      y += vy * dt;
      const floor = groundUnder(x);
      if (vy <= 0 && y <= floor && y > floor - 0.5) {
        if (!onGround) squash = 1.15;
        y = floor; vy = 0; onGround = true; sinceGround = 0;
      } else if (y > floor + 0.001 || floor === -Infinity) { onGround = false; sinceGround += dt; }
      if (y < -2.5) gameOver();
      // Drones and orbs.
      const cy = y + HEIGHT / 2;
      for (const d of drones) {
        const p = d.position;
        const qx = Math.max(x - HALF, Math.min(p.x, x + HALF)), qy = Math.max(y, Math.min(p.y, y + HEIGHT));
        if ((p.x - qx) ** 2 + (p.y - qy) ** 2 < 0.3 ** 2) gameOver();
      }
      for (const o of orbs) {
        if (o.userData.taken) continue;
        if (Math.abs(o.position.x - x) < 0.5 && Math.abs(o.position.y - cy) < 0.85) { o.userData.taken = true; orbScore += 10; }
      }
      score = Math.max(0, Math.floor(x - 3)) + orbScore;
      scoreEl.textContent = String(score);
      // Tidy up behind.
      for (const [i, c] of cols) if (i < x - 16) { scene.remove(c.g); cols.delete(i); }
      for (const o of orbs) if (o.position.x < x - 16) { scene.remove(o); orbs.delete(o); }
      for (const d of drones) if (d.position.x < x - 16) { scene.remove(d); drones.delete(d); }
      phase += dt * speed * 2.6;
    } else if (state === 'over') {
      overT += dt;
      vy -= GRAVITY * dt;
      y += vy * dt;
      x -= dt * 1.2;
      spin += dt * 7;
      if (overT > 0.9 && overlay.hidden) {
        bigEl.textContent = 'Game over';
        smallEl.textContent = `Score ${score} · Best ${best}`;
        playBtn.textContent = 'Play again';
        overlay.hidden = false;
      }
    } else {
      phase += dt * 1.5; // idle: a gentle bounce while waiting
    }

    // Hero pose.
    const running = state === 'running';
    if (running && !onGround) { tuck(legs.left, 1); tuck(legs.right, 0.6); }
    else if (running) { step(legs.left, phase); step(legs.right, phase + Math.PI); }
    else { step(legs.left, 0, 0); step(legs.right, 0, 0); }
    squash += (1 - squash) * Math.min(1, dt * 12);
    const s = 1 / Math.sqrt(squash);
    hero.scale.set(s, squash, s);
    const bob = running && onGround ? Math.abs(Math.sin(phase)) * 0.05 : state === 'ready' ? Math.abs(Math.sin(phase)) * 0.03 : 0;
    hero.position.set(x, y + bob, 0);
    model.rotation.x = running ? (onGround ? 0.1 : -vy * 0.012) : 0;
    hero.rotation.z = state === 'over' ? spin : 0;
    const ground = groundUnder(x);
    heroGlow.visible = state !== 'over' && ground > -Infinity;
    heroGlow.position.set(x, (ground > -Infinity ? ground : 0) + 0.05, 0.3);
    heroGlow.material.opacity = 0.5 - Math.min(0.4, (y - ground) * 0.25);

    // Camera, light and rims follow.
    const k = still ? 1 : Math.min(1, dt * 4);
    camera.position.x += (x + 3 - camera.position.x) * k;
    camera.position.y += (Math.max(y, 0) * 0.5 + 2.4 - camera.position.y) * Math.min(1, dt * 2);
    camera.lookAt(camera.position.x, camera.position.y - 0.9, 0);
    key.position.set(camera.position.x + 2, 10, 9);
    key.target.position.set(camera.position.x, 0, 0);
    rimC.position.set(camera.position.x + 8, 4, -6);
    rimM.position.set(camera.position.x - 8, 3, -6);
  });
}
