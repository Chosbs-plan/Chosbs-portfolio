// 원본 소스 — 빌드: npx esbuild dev/pk3d.src.js --bundle --format=esm --minify --outfile=js/pk3d.js (three@0.170.0)
// No More Pickles in Hell — 포트폴리오 3D 연출
//  데스크톱(가로 넓은 화면 · 마우스): 페이지 왼쪽 여백에서 자연스럽게
//    장치 1 — 피클병이 화면으로 날아와 깨지고 돈이 튐 (섹션에 들어올 때마다 한 번)
//    장치 2 — 햄스터가 탄 모루 드론, 클릭하면 쏘는 리볼버, 피클병이 던져지는 런닝머신
//  모바일: "리볼버 쏴보기" 버튼 → 화면에 리볼버만, 터치하면 발사
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, PointLight, Group, Mesh,
  MeshStandardMaterial, MeshBasicMaterial, LatheGeometry, CylinderGeometry, CapsuleGeometry, SphereGeometry,
  Shape, Vector2, Vector3, Box3, AnimationMixer, LoopOnce, TextureLoader, SRGBColorSpace,
  CanvasTexture, DoubleSide, AdditiveBlending, MathUtils, Clock, Quaternion, BufferGeometry, Float32BufferAttribute,
  BufferAttribute, Euler, ShapeGeometry, PlaneGeometry, PMREMGenerator, RepeatWrapping
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
// 병 로컬 단위: 바닥 y=-0.5, 뚜껑 윗면 y=0.555, 몸통 반지름 0.425 (높이 : 지름 ≈ 1.24 : 1, 뭉툭한 광구병)
const JAR = { base: 0.5, top: 0.555, r: 0.425 };
const TAU = Math.PI * 2;
let labelT = null;
function labelTex() {
  if (labelT) return labelT;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 120; const g = c.getContext('2d');
  g.fillStyle = '#f0e4c2'; g.fillRect(0, 0, 1024, 120);
  g.fillStyle = '#3f6b1f'; g.fillRect(0, 0, 1024, 16); g.fillRect(0, 104, 1024, 16);
  g.fillStyle = '#8e1c14'; g.font = '900 52px Pretendard, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [0, 512, 1024].forEach(x => g.fillText('PICKLES', x, 62)); // 앞뒤 모두 글자가 보이게
  labelT = new CanvasTexture(c); labelT.colorSpace = SRGBColorSpace; labelT.anisotropy = 4; return labelT;
}
function glassMat(opacity) { // 가장자리가 진해지는 유리 (흰 페이지 위에서도 윤곽이 보이게)
  const m = new MeshStandardMaterial({ color: 0xb9cdb0, transparent: true, opacity, roughness: 0.03, metalness: 0, side: DoubleSide, depthWrite: false, envMapIntensity: 2.6 });
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0);
      float sl = dot(totalSpecular, vec3(0.3, 0.59, 0.11));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.22, 0.32, 0.2), fr * 0.6);
      gl_FragColor.a = clamp(gl_FragColor.a + smoothstep(0.12, 0.45, sl) * 0.85 + fr * 0.6, 0.0, 0.96);`);
  };
  m.customProgramCacheKey = () => 'pkglass';
  return m;
}
const MAT = {
  glass: glassMat(0.08),
  brine: new MeshStandardMaterial({ color: 0xb4ac2e, transparent: true, opacity: 0.28, roughness: 0.15, depthWrite: false }),
  lid: new MeshStandardMaterial({ color: 0x96692a, metalness: 0.7, roughness: 0.42 }),
  pickle: new MeshStandardMaterial({ color: 0x35540e, roughness: 0.38 }),
  wet: new MeshStandardMaterial({ color: 0x6c7418, transparent: true, opacity: 0.88, roughness: 0.05, envMapIntensity: 1.8 }),
  shard: glassMat(0.34),
};
let envTex = null;
const shardMat = () => { const m = glassMat(0.58); m.envMap = envTex; return m; };
function useEnv(renderer) { // 유리·물에 비칠 주변광 (이 렌더러 전용)
  if (!envTex) { const pm = new PMREMGenerator(renderer); envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  [MAT.glass, MAT.shard, MAT.brine, MAT.lid, MAT.wet, MAT.pickle].forEach(m => { m.envMap = envTex; m.needsUpdate = true; });
  MAT.pickle.envMapIntensity = 0.25;
}
const PICKLE = (() => { // 오돌토돌한 통오이
  const g = new CapsuleGeometry(0.075, 0.44, 6, 12), p = g.attributes.position, v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x);
    const n = 1 + 0.07 * Math.sin(v.y * 46 + a * 3) * Math.sin(a * 5 + v.y * 17);
    p.setXYZ(i, v.x * n + Math.sin(v.y * 4) * 0.02, v.y, v.z * n);
  }
  g.computeVertexNormals(); return g;
})();
const PICKLE_AT = [[-0.17, 0.05, 0.08], [0.15, -0.11, -0.1], [0.04, 0.19, 0.05], [-0.07, -0.19, -0.06], [0.21, 0.11, 0.12], [-0.21, -0.1, -0.12]];
const PROFILE = [[0, -0.5], [0.36, -0.5], [0.405, -0.475], [0.425, -0.42], [0.425, 0.25], [0.405, 0.33], [0.37, 0.37], [0.365, 0.44]];
const LABEL = { y0: -0.27, y1: 0.05 };
function makeJar() {
  const jar = new Group();
  const glass = new Mesh(new LatheGeometry(PROFILE.map(([x, y]) => new Vector2(x, y)), 40), MAT.glass); glass.renderOrder = 3;
  const brine = new Mesh(new CylinderGeometry(0.4, 0.4, 0.76, 32), MAT.brine); brine.position.y = -0.1; brine.renderOrder = 1;
  const lid = new Mesh(new CylinderGeometry(0.39, 0.39, 0.12, 40), MAT.lid); lid.position.y = 0.495;
  const label = new Mesh(new CylinderGeometry(0.428, 0.428, LABEL.y1 - LABEL.y0, 40, 1, true), new MeshStandardMaterial({ map: labelTex(), roughness: 0.75 }));
  label.position.y = (LABEL.y0 + LABEL.y1) / 2;
  const pickles = PICKLE_AT.map(([x, z, t]) => { const p = new Mesh(PICKLE, MAT.pickle); p.position.set(x, -0.16, z); p.rotation.set(t, x * 3, t * 0.6); jar.add(p); return p; });
  jar.add(brine, label, lid, glass);
  jar.userData = { pickles, lid, label };
  return jar;
}

// 깨진 유리 조각: 병 옆면의 휘어진 조각 (병 로컬 좌표, 무게중심 기준)
function curvedPiece(r, a0, h0, size, y0, y1) {
  const n = 3 + (Math.random() * 3 | 0), cs = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rnd(-0.5, 0.5) / n * TAU, d = size * rnd(0.55, 1);
    cs.push([a0 + Math.cos(a) * d / r, clamp(h0 + Math.sin(a) * d * 1.2, y0, y1)]);
  }
  const pts = [[a0, h0]]; // 중심 + 가장자리(변마다 나눠서 곡면 유지)
  for (let i = 0; i < n; i++) { const [aa, ha] = cs[i], [ab, hb] = cs[(i + 1) % n]; pts.push([aa, ha], [(aa * 2 + ab) / 3, (ha * 2 + hb) / 3], [(aa + ab * 2) / 3, (ha + hb * 2) / 3]); }
  const pos = [], nor = [], uv = [], idx = [];
  pts.forEach(([a, h]) => { pos.push(Math.sin(a) * r, h, Math.cos(a) * r); nor.push(Math.sin(a), 0, Math.cos(a)); uv.push(((a / TAU) % 1 + 1) % 1, (h - y0) / (y1 - y0)); });
  const m = pts.length - 1; for (let i = 0; i < m; i++) idx.push(0, 1 + i, 1 + (i + 1) % m);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const c = new Vector3(Math.sin(a0) * r, h0, Math.cos(a0) * r); g.translate(-c.x, -c.y, -c.z);
  return { g, c };
}

/* 병 깨짐: 병이 있던 자리·자세에서 조각이 갈라져 나감
   mode 'floor' — 바닥에 떨어져 깨짐 (조각이 튀고 미끄러지고, 물웅덩이가 번짐)
   mode 'screen' — 화면 유리에 부딪혀 깨짐 (조각이 화면을 따라 퍼지고 뒤로 떨어짐) */
function makeBreaker(parent) {
  const list = [], UP = new Vector3(0, 1, 0), tv = new Vector3();
  const SPH = new SphereGeometry(1, 10, 8);
  const spawn = (m, o) => { parent.add(m); list.push(Object.assign({ m, age: 0, w: new Vector3(spread(14), spread(14), spread(14)), r: 0 }, o)); };
  return {
    smash(jar, { unit, mode = 'floor', floorY = -Infinity, power = 1, slow = 1 }) {
      jar.updateMatrixWorld(true); parent.updateMatrixWorld(true);
      const rel = parent.matrixWorld.clone().invert().multiply(jar.matrixWorld), O = new Vector3(), q = new Quaternion(), s = new Vector3();
      rel.decompose(O, q, s); jar.visible = false;
      const g = 49 * unit * slow * slow, sp = unit * power * slow; // 병 1단위 ≈ 20cm
      const toP = c => c.clone().applyQuaternion(q).multiplyScalar(unit).add(O);
      const scr = mode === 'screen';
      const vel = (c, lo, hi, upLo, upHi) => { // 병 중심에서 바깥으로
        const d = c.clone().applyQuaternion(q); if (scr) d.z = 0; else d.y = 0;
        if (d.lengthSq() < 1e-6) d.set(spread(1), scr ? spread(1) : 0, scr ? 0 : spread(1));
        d.normalize().multiplyScalar(rnd(lo, hi));
        if (scr) d.z = -rnd(2, 7); d.y += rnd(upLo, upHi); return d.multiplyScalar(sp);
      };
      const common = { g, floorY, mode };
      // 유리 조각 (옆면 · 바닥 덩어리 · 라벨 붙은 조각)
      for (let i = 0; i < 16; i++) {
        const a0 = rnd(0, TAU), h0 = rnd(-0.42, 0.36), { g: geo, c } = curvedPiece(JAR.r, a0, h0, rnd(0.12, 0.24), -0.46, 0.42);
        const mat = shardMat(); const m = new Mesh(geo, mat); m.renderOrder = 3; m.position.copy(toP(c)); m.quaternion.copy(q); m.scale.setScalar(unit);
        spawn(m, Object.assign({ v: vel(c, 3, 9, scr ? -1 : 1.5, scr ? 3 : 5), life: rnd(1.6, 2.2), fade: mat, own: geo, r: 0.02 * unit }, common));
      }
      { // 바닥 덩어리: 병 바닥은 두꺼워서 큰 조각으로 남음
        const geo = new LatheGeometry(PROFILE.slice(0, 5).map(([x, y], i) => new Vector2(x, i === 4 ? -0.3 + rnd(-0.06, 0.06) : y)), 20, rnd(0, TAU), rnd(2.4, 4));
        const mat = shardMat(); const m = new Mesh(geo, mat); m.renderOrder = 3;
        const c = new Vector3(0, -0.42, 0); geo.translate(0, 0.42, 0); m.position.copy(toP(c)); m.quaternion.copy(q); m.scale.setScalar(unit);
        spawn(m, Object.assign({ v: vel(new Vector3(spread(1), 0, spread(1)), 0.5, 2, 0.5, 2), life: 2.2, fade: mat, own: geo, r: 0.05 * unit }, common));
      }
      for (let i = 0; i < 2; i++) { // 라벨 조각
        const lm = new MeshStandardMaterial({ map: labelTex(), roughness: 0.75, side: DoubleSide, transparent: true });
        const { g: geo, c } = curvedPiece(0.43, rnd(-0.6, 0.6) + i * Math.PI, (LABEL.y0 + LABEL.y1) / 2, rnd(0.16, 0.22), LABEL.y0, LABEL.y1);
        const m = new Mesh(geo, lm); m.position.copy(toP(c)); m.quaternion.copy(q); m.scale.setScalar(unit);
        spawn(m, Object.assign({ v: vel(c, 2, 6, 1, 4), life: 2.2, fade: lm, own: geo, r: 0.01 * unit }, common));
      }
      // 뚜껑 + 목 부분은 한 덩어리로 튐
      { const lid = new Mesh(jar.userData.lid.geometry, MAT.lid); const c = new Vector3(0, 0.495, 0); lid.position.copy(toP(c)); lid.quaternion.copy(q); lid.scale.setScalar(unit);
        spawn(lid, Object.assign({ v: vel(c, 1, 3, scr ? 0 : 4, scr ? 2 : 7), life: 2.2, shrink: true, r: 0.06 * unit, rest: new Quaternion().setFromEuler(new Euler(Math.random() < 0.5 ? 0 : Math.PI, rnd(0, TAU), 0)) }, common)); }
      // 피클은 통째로 굴러 나옴
      jar.userData.pickles.forEach(p => {
        const m = new Mesh(PICKLE, MAT.pickle); const c = p.position.clone(); m.position.copy(toP(c)); m.quaternion.copy(q).multiply(p.quaternion); m.scale.setScalar(unit);
        spawn(m, Object.assign({ v: vel(c.clone().setY(0), 2, 6, scr ? -1 : 2, scr ? 2 : 5), life: rnd(2, 2.4), shrink: true, r: 0.075 * unit, roll: true, rest: new Quaternion().setFromEuler(new Euler(Math.PI / 2, rnd(0, TAU), 0, 'YXZ')) }, common));
      });
      // 물: 터지는 물보라 + 길게 늘어나는 물방울
      if (!scr) { const mm = MAT.wet.clone(); mm.opacity = 0.3; const m = new Mesh(SPH, mm); m.position.copy(toP(new Vector3(0, -0.1, 0)));
        spawn(m, { v: new Vector3(), g: 0, floorY: -Infinity, life: 0.22, mist: unit * 0.42, fade: mm, flat: true, w: new Vector3() }); }
      for (let i = 0; i < 46; i++) {
        const c = new Vector3(spread(0.7), rnd(-0.45, 0.25), spread(0.7)).setLength(rnd(0.05, 0.38)); c.y = rnd(-0.45, 0.25);
        const m = new Mesh(SPH, MAT.wet); m.position.copy(toP(c));
        spawn(m, Object.assign({ v: vel(c, 4, 13, scr ? -2 : 2, scr ? 4 : 8), life: rnd(0.6, 1.1), drop: unit * rnd(0.012, 0.03), w: new Vector3() }, common));
      }
      if (!scr && isFinite(floorY)) { // 물웅덩이
        const n = 40, sh = new Shape(), ph = [rnd(0, 6), rnd(0, 6)];
        for (let i = 0; i <= n; i++) { const a = i / n * TAU, rr = 0.82 + 0.12 * Math.sin(a * 3 + ph[0]) + 0.07 * Math.sin(a * 7 + ph[1]); i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        const geo = new ShapeGeometry(sh, 2), mm = MAT.wet.clone(); mm.opacity = 0.62; mm.depthWrite = false;
        const m = new Mesh(geo, mm); m.rotation.x = -Math.PI / 2; m.position.set(O.x, floorY + 0.3, O.z); m.scale.setScalar(0.001);
        spawn(m, { v: new Vector3(), g: 0, floorY: -Infinity, life: 2.6, puddle: unit * 1.15, fade: mm, own: geo, w: new Vector3() });
      }
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i], m = p.m; p.age += dt; const k = p.age / p.life;
        if (p.mist) { const e = 1 - Math.pow(1 - Math.min(k, 1), 3); m.scale.set(p.mist * (0.4 + e), p.mist * (0.4 + e) * (p.flat ? 0.55 : 1), p.mist * (0.4 + e)); p.fade.opacity = 0.3 * (1 - k); }
        else if (p.puddle) { const e = 1 - Math.pow(1 - Math.min(p.age / 0.45, 1), 3); m.scale.setScalar(p.puddle * Math.max(e, 0.001)); p.fade.opacity = 0.62 * clamp((p.life - p.age) / 0.9, 0, 1); }
        else {
          p.v.y -= p.g * dt; m.position.addScaledVector(p.v, dt);
          if (p.drop) { // 진행 방향으로 늘어난 물방울
            const s = p.v.length(); tv.copy(p.v).divideScalar(s || 1); m.quaternion.setFromUnitVectors(UP, tv);
            const st = 1 + Math.min(s / (p.drop * 30), 3.5); m.scale.set(p.drop, p.drop * st, p.drop);
            if (m.position.y < p.floorY) p.age = p.life; // 바닥에 닿으면 웅덩이로 스며듦
          } else {
            if (p.down && p.rest) m.quaternion.slerp(p.rest, Math.min(1, dt * 9)); // 바닥에선 눕는 자세로
            else { m.rotation.x += p.w.x * dt; m.rotation.y += p.w.y * dt; m.rotation.z += p.w.z * dt; }
            if (m.position.y < p.floorY + p.r) { // 바닥: 튀었다가 미끄러져 멈춤
              m.position.y = p.floorY + p.r; p.down = true;
              if (p.v.y < 0) p.v.y = -p.v.y * 0.28; p.v.x *= 0.55; p.v.z *= 0.55; p.w.multiplyScalar(p.roll ? 0.8 : 0.35);
              if (Math.abs(p.v.y) < p.g * 0.02) p.v.y = 0;
            }
          }
          if (p.fade && k > 0.72) p.fade.opacity = p.fade.userData.o0 * (1 - (k - 0.72) / 0.28);
          if (p.shrink && k > 0.8) m.scale.multiplyScalar(Math.pow(0.002, dt));
          if (p.drop && k > 0.7) m.scale.multiplyScalar(1 - (k - 0.7) / 0.3);
        }
        if (p.fade && p.fade.userData.o0 === undefined) p.fade.userData.o0 = p.fade.opacity;
        if (k >= 1) { parent.remove(m); if (p.own) p.own.dispose(); if (p.fade) p.fade.dispose(); list.splice(i, 1); }
      }
    },
    get count() { return list.length; }
  };
}

/* 화면에 튄 피클 물: 2D 얼룩이 퍼지고 아래로 흘러내림 */
function splat(fx, sx, sy, R) {
  const pad = R * 2.5, cw = Math.ceil(pad * 2), ch = Math.ceil(pad * 2 + R * 2.6), dpr = Math.min(devicePixelRatio || 1, 2);
  const c = document.createElement('canvas'); c.className = 'splat'; c.width = cw * dpr; c.height = ch * dpr;
  c.style.cssText = `left:${sx - pad}px;top:${sy - pad}px;width:${cw}px;height:${ch}px`; fx.appendChild(c);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const N = 72, ph = [rnd(0, 6), rnd(0, 6), rnd(0, 6)], rr = [];
  for (let i = 0; i < N; i++) { const a = i / N * TAU; rr.push(0.8 + 0.11 * Math.sin(a * 3 + ph[0]) + 0.07 * Math.sin(a * 7 + ph[1]) + 0.04 * Math.sin(a * 15 + ph[2])); }
  const spikes = Array.from({ length: 10 }, () => ({ a: rnd(0, TAU), l: rnd(0.25, 0.8), w: rnd(0.05, 0.11) }));
  const dots = Array.from({ length: 30 }, () => { const a = rnd(0, TAU), d = rnd(1.05, 2.25); return { a, d, r: rnd(0.015, 0.06), e: rnd(1, 2.4) }; });
  const drips = Array.from({ length: 4 }, (_, i) => { const a = (0.18 + i * 0.2 + rnd(-0.06, 0.06)) * Math.PI; return { x: Math.cos(a) * 0.7, y: Math.sin(a) * 0.62, w: rnd(0.1, 0.17), L: rnd(0.6, 2.1), s: rnd(0.7, 1.3) }; });
  const t0 = performance.now();
  // 얼룩 하나 = 몸통 + 흘러내림 + 튄 방울. 윤곽은 합친 모양 바깥에만 생기게: 진한 색으로 두껍게 칠한 뒤 위에 본색을 칠함
  const shapes = (e, t) => {
    const R2 = R * e, out = [];
    out.push(g => { g.beginPath();
      for (let i = 0; i <= N; i++) {
        const a = i / N * TAU; let r = rr[i % N];
        spikes.forEach(s => { const d = Math.abs(((a - s.a + Math.PI) % TAU + TAU) % TAU - Math.PI); r += s.l * Math.max(0, 1 - d / s.w) ** 2; });
        const x = Math.cos(a) * r * R2, y = Math.sin(a) * r * R2; i ? g.lineTo(x, y) : g.moveTo(x, y);
      } g.closePath(); });
    drips.forEach(d => { // 처음엔 빠르게, 점점 느려지며 흘러내림 (위는 넓고 아래로 가늘어지다 끝에 방울)
      const L = d.L * R * (1 - Math.exp(-Math.max(t - 0.15, 0) * d.s * 1.1)), x = d.x * R2, y = d.y * R2, w = d.w * R;
      if (L < 2) return;
      out.push(g => { g.beginPath(); g.moveTo(x - w, y - w * 0.4);
        g.bezierCurveTo(x - w * 0.55, y + L * 0.35, x - w * 0.32, y + L * 0.7, x - w * 0.34, y + L);
        g.arc(x, y + L, w * 0.42, Math.PI, 0, true);
        g.bezierCurveTo(x + w * 0.32, y + L * 0.7, x + w * 0.55, y + L * 0.35, x + w, y - w * 0.4); g.closePath(); });
    });
    dots.forEach(d => { const x = Math.cos(d.a) * d.d * R2, y = Math.sin(d.a) * d.d * R2; out.push(g => { g.beginPath(); g.ellipse(x, y, d.r * R * d.e, d.r * R, d.a, 0, TAU); }); });
    return out;
  };
  const draw = now => {
    const t = Math.max(0, (now - t0) / 1000), e = 1 - Math.pow(1 - Math.min(t / 0.14, 1), 3);
    g.clearRect(0, 0, cw, ch); g.save(); g.translate(pad, pad);
    const sh = shapes(Math.max(e, 0.01), t);
    g.strokeStyle = '#7a8122'; g.lineWidth = 3; g.lineJoin = 'round'; sh.forEach(f => { f(g); g.stroke(); });
    const grd = g.createRadialGradient(-R * 0.2, -R * 0.25, R * 0.1, 0, R * 0.3, R * 2); grd.addColorStop(0, '#d7d585'); grd.addColorStop(0.5, '#bdbf47'); grd.addColorStop(1, '#a9ad34');
    g.fillStyle = grd; sh.forEach(f => { f(g); g.fill(); });
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineCap = 'round'; // 물 표면 반사
    g.lineWidth = R * 0.06; g.beginPath(); g.arc(-R * 0.08, -R * 0.06, R * 0.5 * e, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
    g.lineWidth = R * 0.035; g.beginPath(); g.arc(-R * 0.08, -R * 0.06, R * 0.5 * e, Math.PI * 1.5, Math.PI * 1.56); g.stroke();
    drips.forEach(d => { const L = d.L * R * (1 - Math.exp(-Math.max(t - 0.15, 0) * d.s * 1.1)); if (L < 8) return;
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(d.x * R * e - d.w * R * 0.14, d.y * R * e + L - d.w * R * 0.08, d.w * R * 0.09, d.w * R * 0.16, 0, 0, TAU); g.fill(); });
    g.restore();
    if (c.kill && !c.k0) c.k0 = t; // 스크롤로 벗어나면 빨리 사라짐
    const ko = c.k0 ? clamp(1 - (t - c.k0) / 0.25, 0, 1) : 1;
    c.style.opacity = String(0.7 * clamp((2.6 - t) / 0.9, 0, 1) * ko);
    if (t < 2.6 && ko > 0) requestAnimationFrame(draw); else c.remove();
  };
  requestAnimationFrame(draw);
}

/* 런닝머신: 벨트에 흐르는 줄무늬를 입혀 돌아가게 */
function setupBelt(TM) {
  TM.updateMatrixWorld(true); const inv = TM.matrixWorld.clone().invert();
  const find = n => { let r = null; TM.traverse(o => { if (!r && o.isMesh && o.name === n) r = o; }); return r; };
  const mesh = find('Object002'), bars = find('Object006');
  if (!mesh) return null;
  const rel = inv.clone().multiply(mesh.matrixWorld), p = mesh.geometry.attributes.position, v = new Vector3(), bb = new Box3();
  const pts = []; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(rel); pts.push(v.clone()); bb.expandByPoint(v); }
  const period = 9, wdt = bb.max.x - bb.min.x, uv = new Float32Array(p.count * 2);
  pts.forEach((q, i) => { uv[i * 2] = (q.x - bb.min.x) / wdt; uv[i * 2 + 1] = q.z / period; });
  mesh.geometry = mesh.geometry.clone(); mesh.geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#2d2e33'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < 0.5 ? '#25262a' : '#36383e'; g.fillRect(Math.random() * 64, Math.random() * 64, 1.5, 1.5); }
  g.fillStyle = '#5a5d66'; g.fillRect(0, 0, 64, 9); g.fillStyle = '#1b1c1f'; g.fillRect(0, 9, 64, 4);
  const tex = new CanvasTexture(c); tex.wrapS = tex.wrapT = RepeatWrapping; tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
  mesh.material = new MeshStandardMaterial({ map: tex, roughness: 0.9 });
  // 손잡이가 있는 쪽이 앞: 병은 앞에 떨어져 뒤로 실려 감
  let hz = bb.min.z; if (bars) { const hb = new Box3().setFromObject(bars); hb.applyMatrix4(inv); hz = (hb.min.z + hb.max.z) / 2; }
  const dir = hz < (bb.min.z + bb.max.z) / 2 ? 1 : -1;
  return { tex, period, y: bb.max.y, dir, zIn: dir > 0 ? bb.min.z : bb.max.z, zOut: dir > 0 ? bb.max.z : bb.min.z, box: bb };
}
function groundShadow(obj) { // 바닥에 닿아 있어 보이게 부드러운 그림자
  obj.updateMatrixWorld(true); const b = new Box3().setFromObject(obj); b.applyMatrix4(obj.matrixWorld.clone().invert());
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.4 }));
  m.rotation.x = -Math.PI / 2; m.position.set((b.min.x + b.max.x) / 2, b.min.y + 0.2, (b.min.z + b.max.z) / 2);
  m.scale.set((b.max.x - b.min.x) * 1.15, (b.max.z - b.min.z) * 1.05, 1); m.renderOrder = -1;
  return m;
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
  const scene = new Scene(); lightUp(scene); useEnv(renderer);
  const camera = new PerspectiveCamera(30, 1, 1, 20000);
  let W = 0, H = 0, camZ = 0;
  const resize = () => {
    W = innerWidth; H = innerHeight; renderer.setSize(W, H, false);
    camera.aspect = W / H; camZ = (H / 2) / Math.tan(MathUtils.degToRad(15)); camera.position.set(0, 0, camZ); camera.far = camZ * 4; camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();
  const px = (x, y, z = 0) => { const k = (camZ - z) / camZ; return new Vector3((x - W / 2) * k, (H / 2 - y) * k, z); }; // 화면 px → 월드 (깊이 보정)

  /* 장치 1: 날아와 화면에 부딪혀 깨지는 병 */
  const JS1 = 88; let jarFly = null, hitY = 0;
  const deb1 = makeBreaker(scene);
  let fly = null, s1in = false;
  const mid1 = () => { const r = stories[0].getBoundingClientRect(); return r.top < H * 0.55 && r.bottom > H * 0.45; };
  function throwJar() {
    if (!mid1() || fly) return; hitY = scrollY;
    const L = col.getBoundingClientRect(), cx = (L.left + L.right) / 2;
    const hb = col.firstElementChild ? col.firstElementChild.getBoundingClientRect().top + 60 : 0; const ty = clamp(Math.max(H * rnd(0.55, 0.62), hb + 200), 0, H - 140);
    if (jarFly) scene.remove(jarFly); jarFly = makeJar(); jarFly.scale.setScalar(JS1); scene.add(jarFly);
    fly = { t: 0, from: px(cx - 160, H + 140, -900), to: px(cx + rnd(-10, 20), ty, camZ * 0.72), spin: rnd(-0.6, 0.6) };
  }
  function smash() {
    const p = jarFly.position.clone();
    if (Math.abs(scrollY - hitY) > 140) { jarFly.visible = false; return; } // 이미 지나갔으면 깨지는 장면 생략
    deb1.smash(jarFly, { unit: JS1, mode: 'screen', power: 1, slow: 0.62 });
    const sp = p.clone().project(camera), sx = (sp.x * 0.5 + 0.5) * W, sy = (-sp.y * 0.5 + 0.5) * H;
    const crack = document.createElement('i'); crack.className = 'crack'; crack.style.left = sx + 'px'; crack.style.top = sy + 'px'; fx.appendChild(crack);
    setTimeout(() => crack.remove(), 1400);
    splat(fx, sx + rnd(-8, 8), sy + rnd(-6, 6), 78);
    [[-70, -30, 120], [62, -60, 85], [-6, -112, 240]].forEach(([dx, dy, v], i) => setTimeout(() => {
      const d = document.createElement('span'); d.className = 'pop'; d.textContent = '+' + v; d.style.left = (sx + dx) + 'px'; d.style.top = (sy + dy) + 'px';
      fx.appendChild(d); setTimeout(() => d.remove(), 1300);
    }, 60 + i * 120));
  }

  /* 장치 2: 드론 · 리볼버 · 런닝머신 */
  const D = buildDrone(M); const droneG = new Group(); droneG.add(D.root); scene.add(droneG);
  const R = makeRevolver(M, 150); scene.add(R.hold);
  const treadG = new Group(), TM = new Group(); TM.add(M.treadmill.scene); treadG.add(TM); scene.add(treadG);
  TM.rotation.y = -0.95; // 3/4 뷰
  const belt = setupBelt(TM); // 벨트 윗면 높이·앞뒤 끝(cm)·흐르는 줄무늬 텍스처
  const SPEED = 62, JS = 28; // 벨트 속도(cm/s), 병 크기 배율
  TM.add(groundShadow(TM));
  const deb2 = makeBreaker(TM);
  const beltJars = []; let nextJar = 0.4;
  const items = [droneG, R.hold, treadG]; items.forEach(o => o.visible = false);
  // 배치용 기준 상자(단위 배율 1, 기본 자세)
  const baseBox = o => { const b = new Box3().setFromObject(o); return { c: b.getCenter(new Vector3()), s: b.getSize(new Vector3()) }; };
  droneG.rotation.set(0.32, -0.5, 0); const DB = baseBox(droneG);
  treadG.rotation.set(0.42, 0, 0); const TB = baseBox(treadG);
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
    fitBand(droneG, DB, cx - (1 - e) * 120, y0, y0 + h * 0.38 - gap, Math.min(w * 0.95, 300), { e: ee, dy: Math.sin(t * 2) * 6 - (1 - e) * 80 });
    droneG.rotation.set(0.32 + Math.sin(t * 1.3) * 0.04, -0.5 + Math.sin(t * 0.5) * 0.2, Math.sin(t * 1.7) * 0.05);
    fitBand(R.hold, RB, cx, y0 + h * 0.39, y0 + h * 0.52, Math.min(w * 0.62, 170), { e: ee, dy: Math.sin(t * 1.6 + 1) * 4, z: 40 });
    R.hold.rotation.set(0.12, -0.35 + Math.sin(t * 0.7) * 0.1, 0.04);
    fitBand(treadG, TB, cx + 4, y0 + h * 0.53 + gap, y1 - 4, Math.min(w * 1.02, 380), { e: ee, dy: (1 - e) * 60, z: -40 });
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
    if (belt) belt.tex.offset.y -= dt * SPEED * DIR() / belt.period; // 벨트가 계속 돎
    nextJar -= dt;
    if (nextJar <= 0 && beltJars.length < 3) {
      nextJar = rnd(1.3, 2);
      const j = makeJar(); j.scale.setScalar(JS); TM.add(j);
      const bz = belt ? belt.zIn : -40;
      beltJars.push({ j, st: 'air', t: 0, from: new Vector3(rnd(150, 190), 190, bz + DIR() * rnd(10, 40)), to: new Vector3(rnd(-14, 14), BELT_Y() + JAR.base * JS, bz + DIR() * rnd(14, 34)), spin: TAU * (Math.random() < 0.5 ? 1 : -1) });
    }
    for (let i = beltJars.length - 1; i >= 0; i--) {
      const b = beltJars[i], j = b.j; b.t += dt;
      if (b.st === 'air') { // 한 바퀴 돌며 날아와서 똑바로 착지
        const k = Math.min(b.t / 0.7, 1);
        j.position.lerpVectors(b.from, b.to, k); j.position.y += Math.sin(k * Math.PI) * 60;
        j.rotation.set(0, 0, (1 - k) * b.spin);
        if (k >= 1) { b.st = 'belt'; b.t = 0; }
      } else if (b.st === 'belt') { // 벨트 위에서 통통 튀다가 실려 감
        j.position.z += dt * SPEED * DIR();
        j.position.y = BELT_Y() + JAR.base * JS + Math.abs(Math.sin(b.t * 13)) * 9 * Math.exp(-b.t * 6);
        j.rotation.set(Math.sin(b.t * 17) * 0.06 * Math.exp(-b.t * 4), 0, Math.sin(b.t * 15) * 0.2 * Math.exp(-b.t * 5));
        if ((j.position.z - BELT_END()) * DIR() > -JAR.r * JS * 0.2) { b.st = 'tip'; b.t = 0; b.v = new Vector3(0, 0, SPEED * DIR()); }
      } else { // 끝에서 뒤로 넘어지며 떨어짐
        b.v.y -= 980 * dt; j.position.addScaledVector(b.v, dt); j.rotation.x = clamp(j.rotation.x + dt * 6 * DIR(), -1.9, 1.9);
        if (j.position.y < JAR.r * JS * 0.9) { deb2.smash(j, { unit: JS, mode: 'floor', floorY: 0, power: 0.75 }); TM.remove(j); beltJars.splice(i, 1); }
      }
    }
  }
  const BELT_Y = () => belt ? belt.y : 17.6, BELT_END = () => belt ? belt.zOut : 104, DIR = () => belt ? belt.dir : 1;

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
      jarFly.rotation.set(0.35 + k * 0.5, fly.spin + k * 1.1, (1 - k) * 2.4);
      if (k >= 1) { smash(); fly = null; }
    }
    deb1.update(dt);
    if (fx.childElementCount && Math.abs(scrollY - hitY) > 140) fx.querySelectorAll('.splat').forEach(c => c.kill = true), fx.querySelectorAll('.crack,.pop').forEach(e => e.remove());
    const in2 = ok && v2.a > 360;
    s2k = clamp(s2k + (in2 ? dt : -dt) * 2.2, 0, 1);
    if (s2k > 0) {
      placeItems(v2.r, s2k);
      D.mixer.update(dt); D.spins.forEach(s => s.pivot.rotation.y += dt * 42 * s.dir);
      D.leds.forEach((l, i) => l.visible = Math.sin(t * 6 + i * 1.7) > -0.3);
      R.update(dt); beltTick(dt); deb2.update(dt);
    } else { items.forEach(o => o.visible = false); gunRect = null; }
    renderer.render(scene, camera);
    if (!fly && deb1.count === 0 && fx.childElementCount === 0 && s2k === 0 && !in1 && v1.a === 0) stop();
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

// 개발 확인용 (배포 페이지에서는 쓰지 않음)
export const __lab = { loadAssets, lightUp, useEnv, makeJar, makeBreaker, setupBelt, groundShadow, splat, JAR };
