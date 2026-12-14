// 원본 소스 — 빌드: npx esbuild dev/pk3d.src.js --bundle --format=esm --minify --outfile=js/pk3d.js (three@0.170.0)
// No More Pickles in Hell — 포트폴리오 3D 연출 두 개
//  data-toy="break" : 피클병이 화면으로 날아와 깨지고 돈이 튐 (장치 1)
//  data-toy="toys"  : 리볼버 · 런닝머신 · 모루 드론이 차례로 열리고 작동 (장치 2)
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, HemisphereLight, DirectionalLight, PointLight, Group, Mesh,
  MeshStandardMaterial, MeshBasicMaterial, LatheGeometry, CylinderGeometry, CapsuleGeometry, SphereGeometry,
  ExtrudeGeometry, Shape, Vector2, Vector3, Box3, AnimationMixer, LoopOnce, LoopRepeat, TextureLoader,
  SRGBColorSpace, CanvasTexture, PlaneGeometry, DoubleSide, AdditiveBlending, MathUtils, Clock, Fog, CircleGeometry
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const BASE = new URL('../img/3d/', import.meta.url).href;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BG = 0x17100e;

function makeRenderer(host) {
  const r = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  r.outputColorSpace = SRGBColorSpace;
  r.setClearColor(BG, 1);
  host.prepend(r.domElement);
  r.domElement.setAttribute('aria-hidden', 'true');
  return r;
}
function lights(scene) {
  scene.add(new HemisphereLight(0xfff1dc, 0x2a1410, 1.6));
  const key = new DirectionalLight(0xffe2c0, 2.4); key.position.set(3, 5, 4); scene.add(key);
  const rim = new DirectionalLight(0xff4a28, 2.2); rim.position.set(-4, 2, -3); scene.add(rim);
}
// 화면에 보일 때만 돌린다
function runWhenVisible(host, tick, renderOnce) {
  let raf = 0, on = false, clock = new Clock(false);
  const loop = () => { raf = requestAnimationFrame(loop); tick(Math.min(clock.getDelta(), 1 / 20)); };
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting && !on) { on = true; clock.start(); if (REDUCED) renderOnce(); else loop(); }
    else if (!e.isIntersecting && on) { on = false; cancelAnimationFrame(raf); clock.stop(); }
  }), { threshold: 0.25 });
  io.observe(host);
}
function fit(renderer, camera, host, aspectFn) {
  const resize = () => {
    const w = host.clientWidth, h = Math.round(w / aspectFn(w));
    host.style.height = h + 'px'; renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host); resize();
}

/* ---------------- 장치 1: 던져서 깨기 ---------------- */
function labelTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#efe3c4'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#b3261e'; g.fillRect(0, 0, 512, 14); g.fillRect(0, 114, 512, 14);
  g.fillStyle = '#2a1a12'; g.font = '900 54px Pretendard, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PICKLES', 256, 66);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
function makeJar() {
  const jar = new Group();
  const prof = [[0, -0.62], [0.33, -0.62], [0.37, -0.56], [0.38, -0.2], [0.38, 0.38], [0.33, 0.48], [0.29, 0.52], [0.29, 0.6]].map(([x, y]) => new Vector2(x, y));
  const glass = new Mesh(new LatheGeometry(prof, 28), new MeshStandardMaterial({ color: 0xcfe8b8, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1, side: DoubleSide, depthWrite: false }));
  const brine = new Mesh(new CylinderGeometry(0.35, 0.35, 0.98, 24), new MeshStandardMaterial({ color: 0xb9c24a, transparent: true, opacity: 0.45, roughness: 0.3, depthWrite: false }));
  brine.position.y = -0.12;
  const lid = new Mesh(new CylinderGeometry(0.32, 0.32, 0.14, 28), new MeshStandardMaterial({ color: 0xc9a13a, metalness: 0.85, roughness: 0.32 }));
  lid.position.y = 0.64;
  const label = new Mesh(new CylinderGeometry(0.385, 0.385, 0.34, 28, 1, true), new MeshStandardMaterial({ map: labelTex(), roughness: 0.7 }));
  label.position.y = -0.08;
  const pm = new MeshStandardMaterial({ color: 0x5f7f22, roughness: 0.55 });
  const pickles = [];
  [[-0.14, -0.1, 0.06, 0.25], [0.13, -0.05, -0.08, -0.2], [0.02, -0.18, 0.14, 0.1], [-0.04, 0.05, -0.15, -0.35]].forEach(([x, y, z, rz]) => {
    const p = new Mesh(new CapsuleGeometry(0.085, 0.42, 4, 10), pm); p.position.set(x, y, z); p.rotation.z = rz; pickles.push(p); jar.add(p);
  });
  jar.add(brine, glass, label, lid);
  return { jar, lid, pickles, pm };
}
function shardGeo() {
  const s = new Shape(); const n = 3 + (Math.random() * 2 | 0); const r = 0.06 + Math.random() * 0.12;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.random() * 0.6; const rr = r * (0.5 + Math.random()); i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  return new ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false });
}
function initBreak(host) {
  const renderer = makeRenderer(host);
  const scene = new Scene(); scene.background = new Color(BG); scene.fog = new Fog(BG, 6, 14);
  const camera = new PerspectiveCamera(40, 2, 0.05, 50); camera.position.set(0, 0.3, 5); camera.lookAt(0, 0, 0);
  lights(scene);
  const floor = new Mesh(new CircleGeometry(30, 48), new MeshStandardMaterial({ color: 0x2a1612, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.6; scene.add(floor);
  const flash = new PointLight(0xfff0c0, 0, 6); scene.add(flash);
  fit(renderer, camera, host, w => w < 600 ? 1.25 : 2.1);

  const { jar, lid } = makeJar(); scene.add(jar);
  const glassMat = new MeshStandardMaterial({ color: 0xd8f0c8, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.2, side: DoubleSide });
  const brineMat = new MeshStandardMaterial({ color: 0xc6cf55, roughness: 0.25 });
  const pickleMat = new MeshStandardMaterial({ color: 0x5f7f22, roughness: 0.55 });
  const slice = new CylinderGeometry(0.11, 0.11, 0.03, 12), drop = new SphereGeometry(0.035, 6, 5), stick = new CapsuleGeometry(0.07, 0.3, 4, 8);
  const shards = Array.from({ length: 10 }, shardGeo);
  const parts = [];
  const hud = host.querySelector('.hud'), crack = host.querySelector('.crack'), combo = host.querySelector('.combo b');
  let t = -0.4, phase = 'fly', comboN = 0, lastBreak = -9, hold = 0, idle = 0;
  const from = new Vector3(), to = new Vector3();
  function throwJar() {
    jar.visible = true; jar.scale.setScalar(1); lid.position.set(0, 0.64, 0); lid.rotation.set(0, 0, 0);
    from.set(MathUtils.randFloat(-3.2, 3.2), -2.2, -3.5); to.set(MathUtils.randFloat(-0.5, 0.5), MathUtils.randFloat(-0.1, 0.35), 2.6);
    t = 0; phase = 'fly';
  }
  function burst(at) {
    const add = (geo, mat, n, sp, life, scale) => { for (let i = 0; i < n; i++) {
      const m = new Mesh(geo, mat); m.position.copy(at).add(new Vector3(MathUtils.randFloatSpread(0.3), MathUtils.randFloatSpread(0.3), MathUtils.randFloatSpread(0.2)));
      if (scale) m.scale.setScalar(MathUtils.randFloat(0.7, 1.4));
      const v = new Vector3(MathUtils.randFloatSpread(1), MathUtils.randFloat(-0.2, 1), MathUtils.randFloat(-1.2, 0.1)).normalize().multiplyScalar(MathUtils.randFloat(sp * 0.5, sp));
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      parts.push({ m, v, w: new Vector3(MathUtils.randFloatSpread(14), MathUtils.randFloatSpread(14), MathUtils.randFloatSpread(14)), life, age: 0 }); scene.add(m);
    } };
    shards.forEach(g => add(g, glassMat, 3, 5.5, 1.5, true));
    add(slice, pickleMat, 9, 4.2, 1.6, true); add(stick, pickleMat, 3, 3.2, 1.7, false); add(drop, brineMat, 26, 6, 1.0, true);
    lid.visible = true;
  }
  function money(at) {
    const p = at.clone().project(camera);
    const x = (p.x * 0.5 + 0.5) * 100, y = (-p.y * 0.5 + 0.5) * 100;
    crack.style.left = x + '%'; crack.style.top = y + '%'; crack.classList.remove('go'); void crack.offsetWidth; crack.classList.add('go');
    comboN = (t - lastBreak < 3.5 || comboN === 0) ? comboN + 1 : 1; combo.textContent = comboN; combo.parentElement.classList.remove('go'); void combo.offsetWidth; combo.parentElement.classList.add('go');
    const vals = [120, 85, 40, 240].map(v => Math.round(v * (1 + (comboN - 1) * 0.15)));
    vals.slice(0, 2 + (Math.random() * 2 | 0)).forEach((v, i) => setTimeout(() => {
      const d = document.createElement('span'); d.className = 'pop'; d.textContent = '+' + v.toLocaleString();
      const o = [[-11, -4], [11, -10], [-2, -20], [13, -24]][i]; d.style.left = (x + o[0]) + '%'; d.style.top = (y + o[1]) + '%';
      hud.appendChild(d); setTimeout(() => d.remove(), 1300);
    }, i * 110));
  }
  host.addEventListener('click', () => { if (phase !== 'fly') { throwJar(); } });
  const tick = dt => {
    if (hold > 0) { hold -= dt; renderer.render(scene, camera); return; }
    t += dt; idle += dt;
    if (phase === 'fly' && t >= 0) {
      const k = Math.min(t / 0.62, 1), e = k * k;
      jar.position.lerpVectors(from, to, e); jar.position.y += Math.sin(k * Math.PI) * 1.4;
      jar.rotation.set(k * 5.5, k * 3.2, k * 1.4);
      if (k >= 1) { // 임팩트
        phase = 'broken'; jar.visible = false; lastBreak = t + 100 * 0; burst(jar.position); money(jar.position);
        lid.visible = false; flash.position.copy(jar.position); flash.intensity = 30; hold = 0.07; idle = 0; t = 0;
      }
    } else if (phase === 'broken' && t > 2.3) { throwJar(); }
    flash.intensity *= Math.pow(0.02, dt);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt; p.v.y -= 9 * dt; p.v.multiplyScalar(Math.pow(0.6, dt));
      p.m.position.addScaledVector(p.v, dt); p.m.rotation.x += p.w.x * dt; p.m.rotation.y += p.w.y * dt;
      if (p.m.position.y < -1.58) { p.m.position.y = -1.58; p.v.y *= -0.25; p.v.x *= 0.6; p.v.z *= 0.6; p.w.multiplyScalar(0.5); }
      if (p.age > p.life) { scene.remove(p.m); parts.splice(i, 1); }
    }
    renderer.render(scene, camera);
  };
  const renderOnce = () => { jar.visible = true; jar.position.set(0, -0.2, 0.6); jar.rotation.set(0.15, 0.6, 0.12); renderer.render(scene, camera); };
  // 첫 투척은 화면에 들어오면 바로
  from.set(-3, -2.2, -3.5); to.set(0.2, 0.15, 2.6); jar.visible = true;
  runWhenVisible(host, tick, renderOnce);
}

/* ---------------- 장치 2: 매일 새 장난감 ---------------- */
async function loadAll() {
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
  const tl = new TextureLoader();
  const tex = (f, flip) => { const t = tl.load(BASE + f); t.colorSpace = SRGBColorSpace; t.flipY = true; return t; };
  const T = { gun: tex('t_gun.webp'), atlas: tex('t_hamster.webp'), drone: tex('t_drone.webp'), blur: tex('t_propblur.png'), anvil: tex('t_anvil.webp') };
  const names = ['revolver', 'treadmill', 'hamster', 'drone', 'anvil'];
  const D = (await import(/* @vite-ignore */ new URL('./pk3d-models.js', import.meta.url).href)).default;
  const ab = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  const g = await Promise.all(names.map(n => gl.parseAsync(ab(D[n]), BASE)));
  const M = Object.fromEntries(names.map((n, i) => [n, g[i]]));
  const assign = (root, fn) => root.traverse(c => { if (c.isMesh) { const m = fn(c.material.name || '', c); if (m) c.material = m; } });
  const std = o => new MeshStandardMaterial(o);
  assign(M.revolver.scene, () => std({ map: T.gun, roughness: 0.5, metalness: 0.35 }));
  assign(M.treadmill.scene, () => std({ map: T.atlas, roughness: 0.8 }));
  const ham = std({ map: T.atlas, roughness: 0.85, alphaTest: 0.16 });
  assign(M.hamster.scene, () => ham);
  assign(M.anvil.scene, () => std({ map: T.anvil, roughness: 0.42, metalness: 0.15, emissive: 0x2a1a14 }));
  assign(M.drone.scene, (n, c) => /PropBlur/.test(n) ? std({ map: T.blur, transparent: true, depthWrite: false, opacity: 0.9 }) : /LED/.test(n) ? null : std({ map: T.drone, roughness: 0.45, metalness: 0.45 }));
  return M;
}
function normalizeMax(obj, size) {
  const s = new Box3().setFromObject(obj).getSize(new Vector3()); obj.scale.multiplyScalar(size / Math.max(s.x, s.y, s.z));
  const b = new Box3().setFromObject(obj), c = b.getCenter(new Vector3()); obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= b.min.y;
}
function normalize(obj, height) { // 바닥을 y=0에, 높이를 height로
  const b = new Box3().setFromObject(obj), s = b.getSize(new Vector3());
  const k = height / s.y; obj.scale.multiplyScalar(k);
  const b2 = new Box3().setFromObject(obj), c = b2.getCenter(new Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= b2.min.y;
  return k;
}
async function initToys(host) {
  const renderer = makeRenderer(host);
  const scene = new Scene(); scene.background = new Color(BG); scene.fog = new Fog(BG, 6, 13);
  const camera = new PerspectiveCamera(30, 2.6, 0.05, 60);
  lights(scene); const fill = new DirectionalLight(0xfff4e6, 1.4); fill.position.set(0, 2, 6); scene.add(fill);
  const floor = new Mesh(new PlaneGeometry(60, 40), new MeshStandardMaterial({ color: 0x24130f, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  let mobile = false;
  fit(renderer, camera, host, w => { mobile = w < 600; return mobile ? 1.15 : 2.6; });
  const M = await loadAll();
  const mixers = [];
  const slots = [new Group(), new Group(), new Group()];
  slots.forEach(s => { s.visible = false; scene.add(s); });

  // 01 리볼버: 공중에서 돌며 트월 → 발사
  const gun = M.revolver.scene; const gunHold = new Group(); gunHold.add(gun); normalizeMax(gun, 1.05); gun.position.y -= new Box3().setFromObject(gun).getSize(new Vector3()).y / 2;
  gunHold.position.y = 0.75; gunHold.rotation.y = -Math.PI / 2; slots[0].add(gunHold);
  const gm = new AnimationMixer(gun); mixers.push(gm);
  const clip = n => M.revolver.animations.find(a => a.name === n);
  const twirl = gm.clipAction(clip('Twirl')), fire = gm.clipAction(clip('Fire'));
  fire.setLoop(LoopOnce, 1); fire.clampWhenFinished = false;
  const muzzle = new Mesh(new SphereGeometry(0.09, 8, 6), new MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  muzzle.visible = false; slots[0].add(muzzle);
  const gunLight = new PointLight(0xffb050, 0, 3); slots[0].add(gunLight);

  // 02 런닝머신 + 달리는 햄스터
  const tread = M.treadmill.scene; const treadHold = new Group(); treadHold.add(tread); normalizeMax(tread, 1.55); treadHold.rotation.y = -0.75; slots[1].add(treadHold);
  const tb = new Box3().setFromObject(tread);
  const hamR = SkeletonUtils.clone(M.hamster.scene); const hamHold = new Group(); hamHold.add(hamR); normalize(hamR, 0.42); hamR.rotation.y = Math.PI;
  treadHold.add(hamHold);
  const hm = new AnimationMixer(hamR); mixers.push(hm);
  hm.clipAction(M.hamster.animations.find(a => a.name === 'BipedRun') || M.hamster.animations[0]).play();

  // 03 모루 드론: 떠서 프로펠러가 돌고, 모루를 매단 채 흔들림
  const drone = M.drone.scene; const droneHold = new Group(); droneHold.add(drone); normalizeMax(drone, 1.45); droneHold.rotation.x = 0.18;
  const anvil = M.anvil.scene; const anvilHold = new Group(); anvilHold.add(anvil); normalizeMax(anvil, 0.6); anvilHold.rotation.y = 0.5;
  slots[2].add(droneHold, anvilHold);
  const props = []; drone.traverse(c => { if (c.isMesh && /^Prop/.test(c.name)) props.push(c); });

  const layout = () => {
    const gap = mobile ? 1.12 : 2.25;
    slots.forEach((s, i) => { s.position.set((i - 1) * gap, 0, 0); s.scale.setScalar(mobile ? 0.56 : 1); });
    if (mobile) { camera.fov = 36; camera.position.set(0, 1.25, 4.6); camera.lookAt(0, 0.42, 0); }
    else { camera.fov = 30; camera.position.set(0, 1.45, 5.6); camera.lookAt(0, 0.62, 0); }
    camera.updateProjectionMatrix();
    // 라벨을 3D 위치에 맞춤
    host.querySelectorAll('.tag').forEach((tag, i) => {
      const p = slots[i].position.clone().setY(-0.02).project(camera);
      tag.style.left = ((p.x * 0.5 + 0.5) * 100) + '%';
    });
  };
  new ResizeObserver(layout).observe(host); layout();

  // 햄스터를 벨트 위에 올림
  hamHold.position.set(0, (tb.max.y - tb.min.y) * 0.155, 0.12);

  let t = 0; const unlockAt = [0.35, 1.25, 2.15]; let nextFire = 3.2;
  const tags = host.querySelectorAll('.tag');
  const back = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  twirl.play();
  const tick = dt => {
    t += dt;
    slots.forEach((s, i) => {
      const k = MathUtils.clamp((t - unlockAt[i]) / 0.5, 0, 1);
      if (k > 0 && !s.visible) { s.visible = true; tags[i].classList.add('on'); }
      s.userData.k = k; const sc = (mobile ? 0.56 : 1) * Math.max(0.001, back(k));
      s.scale.setScalar(sc); s.rotation.y = (1 - k) * 1.6;
    });
    mixers.forEach(m => m.update(dt));
    // 리볼버
    gunHold.position.y = 0.75 + Math.sin(t * 1.6) * 0.05; gunHold.rotation.y = -Math.PI / 2 + Math.sin(t * 0.7) * 0.5;
    if (t > nextFire) {
      nextFire = t + 2.6; twirl.fadeOut(0.1); fire.reset().fadeIn(0.05).play();
      const tip = new Vector3(); gun.getWorldPosition(tip); const b = new Box3().setFromObject(gun);
      const dir = new Vector3(0, 0, 1).applyQuaternion(gunHold.quaternion);
      muzzle.position.copy(slots[0].worldToLocal(b.getCenter(new Vector3()).addScaledVector(dir, 0.36)));
      muzzle.visible = true; muzzle.scale.setScalar(1.6); gunLight.position.copy(muzzle.position); gunLight.intensity = 8;
      setTimeout(() => { twirl.reset().fadeIn(0.2).play(); }, 450);
    }
    muzzle.scale.multiplyScalar(Math.pow(0.002, dt)); if (muzzle.scale.x < 0.1) muzzle.visible = false;
    gunLight.intensity *= Math.pow(0.01, dt);
    // 드론
    droneHold.position.y = 0.98 + Math.sin(t * 2.1) * 0.06;
    props.forEach((p, i) => p.rotation.y += dt * (i % 2 ? -38 : 38));
    anvilHold.position.y = droneHold.position.y - 0.6 + Math.sin(t * 2.1 - 0.5) * 0.04;
    anvilHold.rotation.z = Math.sin(t * 1.7) * 0.1; anvilHold.rotation.y = 0.5 + Math.sin(t * 0.6) * 0.35;
    renderer.render(scene, camera);
  };
  const renderOnce = () => { t = 4; slots.forEach((s, i) => { s.visible = true; tags[i].classList.add('on'); }); tick(0); };
  runWhenVisible(host, tick, renderOnce);
}

export function mount(root = document) {
  root.querySelectorAll('.toy3d[data-toy]').forEach(host => {
    if (host.dataset.ready) return; host.dataset.ready = '1';
    Promise.resolve().then(() => (host.dataset.toy === 'break' ? initBreak : initToys)(host))
      .catch(e => { host.classList.add('fail'); console.warn('pk3d', e); });
  });
}
