// 원본 소스 — 빌드: npx esbuild dev/pk3d.src.js --bundle --format=esm --minify --outfile=js/pk3d.js (three@0.170.0)
// No More Pickles in Hell — 포트폴리오 3D 연출
//  데스크톱(가로 넓은 화면 · 마우스): 페이지 왼쪽 여백에서 자연스럽게
//    장치 1 — 피클병이 화면으로 날아와 깨지고 돈이 튐 (섹션에 들어올 때마다 한 번)
//    장치 2 — 햄스터가 탄 모루 드론, 클릭하면 쏘는 리볼버, 피클병이 던져지는 런닝머신
//  모바일: "리볼버 쏴보기" 버튼 → 화면에 리볼버만, 터치하면 발사
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, PointLight, Group, Mesh,
  MeshStandardMaterial, MeshBasicMaterial, LatheGeometry, CylinderGeometry, CapsuleGeometry, SphereGeometry,
  ExtrudeGeometry, Shape, Vector2, Vector3, Box3, AnimationMixer, LoopOnce, TextureLoader, SRGBColorSpace,
  CanvasTexture, DoubleSide, AdditiveBlending, MathUtils, Clock
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const BASE = new URL('../img/3d/', import.meta.url).href;
const DESK = '(min-width: 1200px) and (orientation: landscape) and (hover: hover) and (pointer: fine)';
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = MathUtils.randFloat, spread = MathUtils.randFloatSpread, clamp = MathUtils.clamp;

/* ---------- 공용: 에셋 ---------- */
let assetsP = null;
function loadAssets() {
  if (assetsP) return assetsP;
  assetsP = (async () => {
    const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
    const tl = new TextureLoader();
    const tex = f => { const t = tl.load(BASE + f); t.colorSpace = SRGBColorSpace; return t; };
    const T = { gun: tex('t_gun.webp'), atlas: tex('t_hamster.webp'), drone: tex('t_drone.webp'), blur: tex('t_propblur.png'), anvil: tex('t_anvil.webp') };
    const D = (await import(/* @vite-ignore */ new URL('./pk3d-models.js', import.meta.url).href)).default;
    const ab = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
    const names = Object.keys(D);
    const g = await Promise.all(names.map(n => gl.parseAsync(ab(D[n]), BASE)));
    const M = Object.fromEntries(names.map((n, i) => [n, g[i]]));
    const each = (root, fn) => root.traverse(c => { if (c.isMesh) { const m = fn(c.material.name || '', c); if (m) c.material = m; } });
    const std = o => new MeshStandardMaterial(o);
    each(M.revolver.scene, () => std({ map: T.gun, roughness: 0.45, metalness: 0.4 }));
    if (M.treadmill) each(M.treadmill.scene, () => std({ map: T.atlas, roughness: 0.8 }));
    const ham = std({ map: T.atlas, roughness: 0.85, alphaTest: 0.16 });
    if (M.hamster_ride) each(M.hamster_ride.scene, () => ham);
    if (M.helmet) each(M.helmet.scene, () => std({ map: T.drone, roughness: 0.5, metalness: 0.25 }));
    if (M.anvil) each(M.anvil.scene, () => std({ map: T.anvil, roughness: 0.45, metalness: 0.25 }));
    if (M.drone) each(M.drone.scene, n => /PropBlur/.test(n) ? std({ map: T.blur, transparent: true, depthWrite: false })
      : /LED/.test(n) ? null : std({ map: T.drone, roughness: 0.45, metalness: 0.4 }));
    return M;
  })();
  return assetsP;
}
function lightUp(scene) {
  scene.add(new HemisphereLight(0xffffff, 0x8f8377, 1.9));
  const k = new DirectionalLight(0xfff3e2, 2.2); k.position.set(-1, 2, 2.2); scene.add(k);
  const r = new DirectionalLight(0xffffff, 0.9); r.position.set(1.5, 0.5, -1); scene.add(r);
}

/* ---------- 공용: 총소리 (WebAudio 합성) ---------- */
let actx = null;
function bang() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime, len = 0.35, buf = actx.createBuffer(1, actx.sampleRate * len, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    const src = actx.createBufferSource(); src.buffer = buf;
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(5200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.25);
    const g = actx.createGain(); g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    const o = actx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    const og = actx.createGain(); og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    src.connect(lp).connect(g).connect(actx.destination); o.connect(og).connect(actx.destination);
    src.start(t); o.start(t); o.stop(t + 0.22);
  } catch (e) { }
}

/* ---------- 공용: 리볼버 ---------- */
function makeRevolver(M, lengthPx) {
  const gun = M.revolver.scene.clone(true);
  const hold = new Group(), inner = new Group(); hold.add(inner); inner.add(gun);
  gun.rotation.y = Math.PI / 2; // 총구가 화면 오른쪽(+x)
  let b = new Box3().setFromObject(gun), s = b.getSize(new Vector3());
  gun.scale.setScalar(lengthPx / s.x); b = new Box3().setFromObject(gun); const c = b.getCenter(new Vector3());
  gun.position.sub(c); b = new Box3().setFromObject(gun); s = b.getSize(new Vector3());
  // 손잡이 쪽을 회전축으로 (반동이 손목에서 꺾이게)
  const pivot = new Vector3(b.min.x + s.x * 0.18, b.min.y + s.y * 0.35, 0);
  gun.position.sub(pivot); inner.position.copy(pivot);
  const muzzleAt = new Vector3(b.max.x - pivot.x + s.x * 0.03, b.max.y - pivot.y - s.y * 0.17, 0);
  const mixer = new AnimationMixer(gun);
  const clip = n => M.revolver.animations.find(a => a.name === n);
  const idle = clip('Idle') && mixer.clipAction(clip('Idle')); if (idle) idle.play();
  const fire = mixer.clipAction(clip('Fire')); fire.setLoop(LoopOnce, 1);
  const flash = new Mesh(new SphereGeometry(1, 12, 10), new MeshBasicMaterial({ color: 0xffe066, transparent: true, depthWrite: false }));
  flash.position.copy(muzzleAt); flash.visible = false; inner.add(flash);
  const cone = new Mesh(new CylinderGeometry(0.15, 1, 3, 12, 1), new MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: 0.9, depthWrite: false }));
  const smoke = new Mesh(new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ color: 0xb9b4ad, transparent: true, opacity: 0, depthWrite: false })); inner.add(smoke);
  cone.rotation.z = -Math.PI / 2; cone.visible = false; inner.add(cone);
  const light = new PointLight(0xffb050, 0, lengthPx * 4, 1.5); light.position.copy(muzzleAt); inner.add(light);
  let kick = 0, fl = 0, sm = 0;
  return {
    hold, muzzleAt,
    shoot() { fire.reset().play(); kick = 1; fl = 1; sm = 1; bang(); },
    update(dt) {
      mixer.update(dt);
      kick = Math.max(0, kick - dt * 4.5); inner.rotation.z = 0.42 * kick * kick;
      inner.position.x = pivot.x - kick * lengthPx * 0.06;
      fl = Math.max(0, fl - dt * 9);
      flash.visible = cone.visible = fl > 0.01;
      const k = lengthPx * 0.11 * (0.5 + fl); flash.scale.setScalar(k * 0.8); cone.scale.set(k * 0.6, k * 0.7, k * 0.6);
      cone.position.copy(muzzleAt).add(new Vector3(k * 1.15, 0, 0));
      flash.material.opacity = Math.min(1, fl * 1.6); cone.material.opacity = Math.min(0.95, fl * 1.4); light.intensity = fl * 6;
      sm = Math.max(0, sm - dt * 1.4); smoke.visible = sm > 0.01; const sk = lengthPx * 0.12 * (1.6 - sm);
      smoke.scale.setScalar(sk); smoke.position.copy(muzzleAt).add(new Vector3(lengthPx * 0.12 * (1.4 - sm), lengthPx * 0.15 * (1 - sm), 0)); smoke.material.opacity = sm * 0.35;
    }
  };
}

/* ---------- 공용: 피클병 ---------- */
let labelT = null;
function labelTex() {
  if (labelT) return labelT;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#efe3c4'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#b3261e'; g.fillRect(0, 0, 512, 14); g.fillRect(0, 114, 512, 14);
  g.fillStyle = '#2a1a12'; g.font = '900 54px Pretendard, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PICKLES', 256, 66);
  labelT = new CanvasTexture(c); labelT.colorSpace = SRGBColorSpace; return labelT;
}
const MAT = {
  glass: new MeshStandardMaterial({ color: 0xcfe8b8, transparent: true, opacity: 0.35, roughness: 0.08, metalness: 0.1, side: DoubleSide, depthWrite: false }),
  brine: new MeshStandardMaterial({ color: 0xb9c24a, transparent: true, opacity: 0.55, roughness: 0.3, depthWrite: false }),
  lid: new MeshStandardMaterial({ color: 0xc9a13a, metalness: 0.8, roughness: 0.32 }),
  pickle: new MeshStandardMaterial({ color: 0x5f7f22, roughness: 0.55 }),
  shard: new MeshStandardMaterial({ color: 0xd8f0c8, transparent: true, opacity: 0.6, roughness: 0.05, metalness: 0.2, side: DoubleSide }),
  drop: new MeshStandardMaterial({ color: 0xc6cf55, roughness: 0.25 }),
};
function makeJar() { // 높이 1.24, 바닥 y=-0.62
  const jar = new Group();
  const prof = [[0, -0.62], [0.33, -0.62], [0.37, -0.56], [0.38, -0.2], [0.38, 0.38], [0.33, 0.48], [0.29, 0.52], [0.29, 0.6]].map(([x, y]) => new Vector2(x, y));
  const brine = new Mesh(new CylinderGeometry(0.35, 0.35, 0.98, 20), MAT.brine); brine.position.y = -0.12;
  const lid = new Mesh(new CylinderGeometry(0.32, 0.32, 0.14, 24), MAT.lid); lid.position.y = 0.64;
  const label = new Mesh(new CylinderGeometry(0.385, 0.385, 0.34, 24, 1, true), new MeshStandardMaterial({ map: labelTex(), roughness: 0.7 })); label.position.y = -0.08;
  [[-0.14, -0.1, 0.06, 0.25], [0.13, -0.05, -0.08, -0.2], [0.02, -0.18, 0.14, 0.1]].forEach(([x, y, z, rz]) => {
    const p = new Mesh(new CapsuleGeometry(0.085, 0.42, 4, 8), MAT.pickle); p.position.set(x, y, z); p.rotation.z = rz; jar.add(p);
  });
  jar.add(brine, new Mesh(new LatheGeometry(prof, 24), MAT.glass), label, lid);
  return jar;
}
const SHARDS = Array.from({ length: 8 }, () => {
  const s = new Shape(), n = 3 + (Math.random() * 2 | 0), r = 0.06 + Math.random() * 0.12;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.random() * 0.6, rr = r * (0.5 + Math.random()); i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  return new ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false });
});
const SLICE = new CylinderGeometry(0.11, 0.11, 0.03, 10), DROP = new SphereGeometry(0.035, 6, 5);
function debris(parent) { // parent 공간 기준, unit = 병 크기 배율
  const list = [];
  return {
    burst(at, unit, power, { floorY = -Infinity, n = 1, gravity = 9 } = {}) {
      const add = (geo, mat, cnt, sp, life) => { for (let i = 0; i < Math.round(cnt * n); i++) {
        const m = new Mesh(geo, mat); m.scale.setScalar(unit * rnd(0.7, 1.4));
        m.position.copy(at).add(new Vector3(spread(0.3), spread(0.3), spread(0.2)).multiplyScalar(unit));
        const v = new Vector3(spread(1), rnd(-0.1, 1), rnd(-0.6, 0.6)).normalize().multiplyScalar(rnd(sp * 0.5, sp) * unit * power);
        m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        list.push({ m, v, w: new Vector3(spread(14), spread(14), spread(14)), life, age: 0, floorY, g: gravity * unit }); parent.add(m);
      } };
      SHARDS.forEach(g => add(g, MAT.shard, 2, 5, 1.4)); add(SLICE, MAT.pickle, 6, 4, 1.5); add(DROP, MAT.drop, 14, 5.5, 0.9);
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]; p.age += dt; p.v.y -= p.g * dt; p.m.position.addScaledVector(p.v, dt);
        p.m.rotation.x += p.w.x * dt; p.m.rotation.y += p.w.y * dt;
        if (p.m.position.y < p.floorY) { p.m.position.y = p.floorY; p.v.multiplyScalar(0.3); p.v.y = Math.abs(p.v.y) * 0.3; p.w.multiplyScalar(0.3); }
        const k = p.age / p.life; if (k > 0.7) p.m.scale.multiplyScalar(Math.pow(0.02, dt));
        if (k >= 1) { parent.remove(p.m); list.splice(i, 1); }
      }
    },
    get count() { return list.length; }
  };
}

/* ---------- 데스크톱: 페이지 위 3D 레이어 ---------- */
function buildDrone(M) {
  const root = new Group(); // 미터 단위, 드론 원점 그대로
  const drone = M.drone.scene; root.add(drone); root.updateMatrixWorld(true);
  // 프로펠러: 모서리마다 중심에 피벗을 두고 드론의 위쪽(y) 축으로 돌림
  const spins = [], byCorner = {};
  drone.traverse(c => { if (c.isMesh && /^(Prop|PropBlur)_(FL|FR|BL|BR)$/.test(c.name)) { const k = c.name.split('_')[1]; (byCorner[k] = byCorner[k] || []).push(c); } });
  Object.entries(byCorner).forEach(([k, meshes]) => {
    const box = new Box3(); meshes.forEach(m => box.expandByObject(m));
    const c = box.getCenter(new Vector3()); const pivot = new Group(); pivot.position.copy(c); root.add(pivot); pivot.updateMatrixWorld(true);
    meshes.forEach(m => pivot.attach(m));
    spins.push({ pivot, dir: (k === 'FL' || k === 'BR') ? 1 : -1 });
  });
  // 햄스터 조종사 + 헬멧 (같은 원점에 맞춰 만들어진 모델) — 좌석 위
  const ham = M.hamster_ride.scene, helmet = M.helmet.scene;
  const pilot = new Group(); pilot.add(ham, helmet); pilot.position.set(0, 0.905, -0.06); root.add(pilot);
  root.updateMatrixWorld(true);
  let head = null; ham.traverse(o => { if (!head && o.isBone && /head/i.test(o.name)) head = o; });
  if (head) head.attach(helmet); // 애니메이션 때 머리를 따라감
  const mixer = new AnimationMixer(ham); mixer.clipAction(M.hamster_ride.animations[0]).play();
  // 모루: 착륙 다리 아래에 붙임
  const anvil = M.anvil.scene; anvil.scale.setScalar(0.01); anvil.position.set(0, -0.075, 0); anvil.rotation.y = Math.PI / 2; root.add(anvil);
  const leds = []; drone.traverse(c => { if (c.isMesh && /^LED/.test(c.name)) leds.push(c); });
  return { root, spins, mixer, leds, head: !!head };
}

export async function mountDesktop(view) {
  if (mountDesktop.done) return; mountDesktop.done = true;
  const mq = matchMedia(DESK);
  const sec = [...view.querySelectorAll('.sec')].find(s => s.querySelector('.story'));
  const stories = sec ? [...sec.querySelectorAll('.story')] : [];
  if (stories.length < 2) return;
  const col = sec.children[0];
  const M = await loadAssets();

  const canvas = document.createElement('canvas'); canvas.className = 'pk3d-layer'; canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const fx = document.createElement('div'); fx.className = 'pk3d-fx'; fx.setAttribute('aria-hidden', 'true'); document.body.appendChild(fx);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); renderer.outputColorSpace = SRGBColorSpace; renderer.setClearColor(0, 0);
  const scene = new Scene(); lightUp(scene);
  const camera = new PerspectiveCamera(30, 1, 1, 20000);
  let W = 0, H = 0, camZ = 0;
  const resize = () => {
    W = innerWidth; H = innerHeight; renderer.setSize(W, H, false);
    camera.aspect = W / H; camZ = (H / 2) / Math.tan(MathUtils.degToRad(15)); camera.position.set(0, 0, camZ); camera.far = camZ * 4; camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();
  const px = (x, y, z = 0) => { const k = (camZ - z) / camZ; return new Vector3((x - W / 2) * k, (H / 2 - y) * k, z); }; // 화면 px → 월드 (깊이 보정)

  /* 장치 1: 날아와 깨지는 병 */
  const jarFly = makeJar(); jarFly.visible = false; scene.add(jarFly);
  const deb1 = debris(scene);
  let fly = null, s1in = false;
  function throwJar() {
    const L = col.getBoundingClientRect(), cx = (L.left + L.right) / 2;
    const hb = col.firstElementChild ? col.firstElementChild.getBoundingClientRect().top + 60 : 0; const ty = clamp(Math.max(H * rnd(0.55, 0.62), hb + 200), 0, H - 140);
    fly = { t: 0, from: px(cx - 160, H + 140, -900), to: px(cx + rnd(-10, 20), ty, camZ * 0.72) };
    jarFly.visible = true; jarFly.scale.setScalar(95);
  }
  function smash(p) {
    jarFly.visible = false;
    deb1.burst(p, 95 * 0.32, 1.7, { gravity: 9 * 4.5 });
    const sp = p.clone().project(camera), sx = (sp.x * 0.5 + 0.5) * W, sy = (-sp.y * 0.5 + 0.5) * H;
    const crack = document.createElement('i'); crack.className = 'crack'; crack.style.left = sx + 'px'; crack.style.top = sy + 'px'; fx.appendChild(crack);
    setTimeout(() => crack.remove(), 1400);
    [[-60, -10, 120], [55, -46, 85], [-10, -92, 240]].forEach(([dx, dy, v], i) => setTimeout(() => {
      const d = document.createElement('span'); d.className = 'pop'; d.textContent = '+' + v; d.style.left = (sx + dx) + 'px'; d.style.top = (sy + dy) + 'px';
      fx.appendChild(d); setTimeout(() => d.remove(), 1300);
    }, 60 + i * 120));
  }

  /* 장치 2: 드론 · 리볼버 · 런닝머신 */
  const D = buildDrone(M); const droneG = new Group(); droneG.add(D.root); scene.add(droneG);
  const R = makeRevolver(M, 150); scene.add(R.hold);
  const treadG = new Group(), TM = new Group(); TM.add(M.treadmill.scene); treadG.add(TM); scene.add(treadG);
  TM.rotation.y = -0.95; // 3/4 뷰
  const BELT = { y: 17.6, z1: 104 }; // cm: 벨트 윗면 높이, 뒤쪽 끝
  const deb2 = debris(TM);
  const beltJars = []; let nextJar = 0.6;
  const items = [droneG, R.hold, treadG]; items.forEach(o => o.visible = false);
  // 배치용 기준 상자(단위 배율 1, 기본 자세)
  const baseBox = o => { const b = new Box3().setFromObject(o); return { c: b.getCenter(new Vector3()), s: b.getSize(new Vector3()) }; };
  droneG.rotation.set(0.32, -0.5, 0); const DB = baseBox(droneG);
  treadG.rotation.set(0.28, 0, 0); const TB = baseBox(treadG);
  R.hold.rotation.set(0.12, -0.35, 0.04); const RB = baseBox(R.hold);
  function fitBand(o, B, cx, yTop, yBot, maxW, wob) { // 띠 안에서 최대 크기, 가운데 정렬
    const bandH = yBot - yTop, sc = Math.min(maxW / B.s.x, bandH / B.s.y);
    o.scale.setScalar(sc * wob.e);
    const p = px(cx, (yTop + yBot) / 2 + wob.dy, wob.z || 0);
    o.position.set(p.x - B.c.x * sc * wob.e, p.y - B.c.y * sc * wob.e, p.z);
  }
  let s2k = 0, t = 0, gunRect = null;

  function placeItems(rect, k) {
    const L = col.getBoundingClientRect();
    const x0 = Math.max(16, L.left - 40), x1 = L.right - 10, w = x1 - x0, cx = (x0 + x1) / 2;
    const y0 = Math.max(rect.top, 84), y1 = Math.min(rect.bottom, H - 24), h = y1 - y0;
    const e0 = clamp((h - 420) / 160, 0, 1) * k, e = 1 - Math.pow(1 - e0, 3);
    const ee = Math.max(e, 0.001), gap = 14;
    fitBand(droneG, DB, cx - (1 - e) * 120, y0, y0 + h * 0.43 - gap, Math.min(w * 0.95, 300), { e: ee, dy: Math.sin(t * 2) * 6 - (1 - e) * 80 });
    droneG.rotation.set(0.32 + Math.sin(t * 1.3) * 0.04, -0.5 + Math.sin(t * 0.5) * 0.2, Math.sin(t * 1.7) * 0.05);
    fitBand(R.hold, RB, cx, y0 + h * 0.45, y0 + h * 0.59, Math.min(w * 0.62, 170), { e: ee, dy: Math.sin(t * 1.6 + 1) * 4, z: 40 });
    R.hold.rotation.set(0.12, -0.35 + Math.sin(t * 0.7) * 0.1, 0.04);
    fitBand(treadG, TB, cx + 4, y0 + h * 0.6 + gap, y1 - 6, Math.min(w * 0.92, 290), { e: ee, dy: (1 - e) * 60, z: -40 });
    items.forEach(o => o.visible = e > 0.01);
    if (e > 0.5) { // 리볼버 클릭 영역 (화면 px)
      const b = new Box3().setFromObject(R.hold); let l = 1e9, r = -1e9, tp = 1e9, bt = -1e9;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const q = new Vector3(x, y, z).project(camera), sx = (q.x * 0.5 + 0.5) * W, sy = (-q.y * 0.5 + 0.5) * H;
        l = Math.min(l, sx); r = Math.max(r, sx); tp = Math.min(tp, sy); bt = Math.max(bt, sy);
      }
      gunRect = { l: l - 12, r: r + 12, t: tp - 12, b: bt + 12 };
    } else gunRect = null;
  }
  function beltTick(dt) {
    nextJar -= dt;
    if (nextJar <= 0 && beltJars.length < 4) {
      nextJar = rnd(1.4, 2.2);
      const j = makeJar(); j.scale.setScalar(19); TM.add(j);
      beltJars.push({ j, st: 'air', t: 0, from: new Vector3(rnd(150, 200), 200, rnd(-60, 20)), to: new Vector3(rnd(-12, 12), BELT.y + 0.62 * 19, rnd(-35, -5)), spin: rnd(4, 7) });
    }
    for (let i = beltJars.length - 1; i >= 0; i--) {
      const b = beltJars[i]; b.t += dt;
      if (b.st === 'air') {
        const k = Math.min(b.t / 0.75, 1);
        b.j.position.lerpVectors(b.from, b.to, k); b.j.position.y += Math.sin(k * Math.PI) * 80;
        b.j.rotation.set(k * b.spin, 0, k * b.spin * 0.6);
        if (k >= 1) { // 벨트에 착지: 서거나 눕거나
          b.st = 'belt'; const lie = Math.random() < 0.5;
          b.j.rotation.set(lie ? Math.PI / 2 : 0, 0, 0); if (lie) b.j.position.y = BELT.y + 0.38 * 19;
        }
      } else if (b.st === 'belt') {
        b.j.position.z += dt * 55; // 벨트가 뒤로 실어 나름
        if (b.j.position.z > BELT.z1) { b.st = 'fall'; b.v = new Vector3(0, 0, 55); }
      } else {
        b.v.y -= 980 * dt; b.j.position.addScaledVector(b.v, dt); b.j.rotation.x += dt * 4;
        if (b.j.position.y < 10) { TM.remove(b.j); deb2.burst(b.j.position.clone().setY(8), 19, 1.2, { floorY: 1, n: 0.6, gravity: 9 * 6 }); beltJars.splice(i, 1); }
      }
    }
  }

  // 리볼버: 클릭하면 발사
  let running = false, raf = 0; const clock = new Clock(false);
  const over = e => gunRect && s2k > 0.5 && e.clientX > gunRect.l && e.clientX < gunRect.r && e.clientY > gunRect.t && e.clientY < gunRect.b;
  addEventListener('pointermove', e => { if (running) document.documentElement.classList.toggle('pk3d-aim', !!over(e)); }, { passive: true });
  let shots = 0; addEventListener('pointerdown', e => { if (running && e.button === 0 && over(e)) { e.preventDefault(); shots++; R.shoot(); } });

  const vis = el => { const r = el.getBoundingClientRect(); return { r, a: Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0)) }; };
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 20) * (window.__pk3dTS || 1); t += dt;
    const ok = mq.matches && !view.hidden;
    const v1 = vis(stories[0]), v2 = vis(stories[1]);
    const in1 = ok && v1.r.top < H * 0.55 && v1.r.bottom > H * 0.45; // 장치 1이 화면 가운데에 오면 한 번
    if (in1 && !s1in && !fly) setTimeout(throwJar, 250);
    s1in = in1;
    if (fly) {
      fly.t += dt; const k = Math.min(fly.t / 0.6, 1), e = k * k;
      jarFly.position.lerpVectors(fly.from, fly.to, e); jarFly.position.y += Math.sin(k * Math.PI) * 220;
      jarFly.rotation.set(k * 5.5, k * 3.2, k * 1.4);
      if (k >= 1) { smash(jarFly.position.clone()); fly = null; }
    }
    deb1.update(dt);
    const in2 = ok && v2.a > 360;
    s2k = clamp(s2k + (in2 ? dt : -dt) * 2.2, 0, 1);
    if (s2k > 0) {
      placeItems(v2.r, s2k);
      D.mixer.update(dt); D.spins.forEach(s => s.pivot.rotation.y += dt * 42 * s.dir);
      D.leds.forEach((l, i) => l.visible = Math.sin(t * 6 + i * 1.7) > -0.3);
      R.update(dt); beltTick(dt); deb2.update(dt);
    } else { items.forEach(o => o.visible = false); gunRect = null; }
    renderer.render(scene, camera);
    if (!fly && deb1.count === 0 && s2k === 0 && !in1 && v1.a === 0) stop();
  }
  function start() { if (running || !mq.matches || view.hidden || REDUCED()) return; running = true; canvas.style.display = ''; clock.start(); frame(); }
  function stop() { if (!running) return; running = false; cancelAnimationFrame(raf); clock.stop(); renderer.clear(); canvas.style.display = 'none'; document.documentElement.classList.remove('pk3d-aim'); }
  const wake = () => {
    if (!mq.matches || view.hidden) { stop(); return; }
    if (vis(stories[0]).a > 0 || vis(stories[1]).a > 0) start();
  };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake); mq.addEventListener('change', wake);
  addEventListener('hashchange', () => setTimeout(wake, 60));
  canvas.style.display = 'none'; wake();
  window.__pk3d = { stories, get running() { return running; }, shoot: () => R.shoot(), get gunRect() { return gunRect; }, get shots() { return shots; }, head: D.head };
}

/* ---------- 모바일: 리볼버 쏴보기 ---------- */
let rvx = null;
export async function openRevolver() {
  if (!rvx) {
    const el = document.createElement('div'); el.className = 'rvx'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '리볼버 쏴보기');
    el.innerHTML = '<canvas></canvas><button class="x" type="button" aria-label="닫기">✕</button><p class="h">화면을 누르면 발사</p>';
    document.body.appendChild(el);
    const M = await loadAssets();
    const renderer = new WebGLRenderer({ canvas: el.querySelector('canvas'), antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = SRGBColorSpace; renderer.setClearColor(0, 0);
    const scene = new Scene(); lightUp(scene);
    const camera = new PerspectiveCamera(30, 1, 1, 20000);
    let gun = null;
    const fit = () => {
      const W = innerWidth, H = innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H;
      const z = (H / 2) / Math.tan(MathUtils.degToRad(15)); camera.position.set(0, 0, z); camera.far = z * 4; camera.updateProjectionMatrix();
      if (gun) scene.remove(gun.hold);
      const len = Math.min(W * 0.7, 480);
      gun = makeRevolver(M, len); gun.hold.rotation.set(0.1, -0.3, 0); scene.add(gun.hold);
      const b = new Box3().setFromObject(gun.hold), c = b.getCenter(new Vector3()); gun.baseX = -c.x - len * 0.05; gun.baseY = -c.y; gun.hold.position.set(gun.baseX, gun.baseY, 0);
    };
    fit(); addEventListener('resize', () => { if (rvx && rvx.open) fit(); });
    let raf = 0, t = 0; const clock = new Clock(false);
    const loop = () => { raf = requestAnimationFrame(loop); const dt = Math.min(clock.getDelta(), 1 / 20) * (window.__pk3dTS || 1); t += dt;
      gun.hold.position.y = gun.baseY + Math.sin(t * 1.4) * 6; gun.update(dt); renderer.render(scene, camera); };
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.x')) return; e.preventDefault(); gun.shoot();
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    });
    const close = () => { el.hidden = true; rvx.open = false; cancelAnimationFrame(raf); clock.stop(); document.documentElement.style.overflow = ''; };
    el.querySelector('.x').addEventListener('click', close);
    addEventListener('keydown', e => { if (e.key === 'Escape' && rvx && rvx.open) close(); });
    rvx = { el, show() { el.hidden = false; rvx.open = true; document.documentElement.style.overflow = 'hidden'; clock.start(); loop(); el.querySelector('.x').focus({ preventScroll: true }); }, shoot: () => gun.shoot() };
    window.__rvx = rvx;
  }
  rvx.show();
}
