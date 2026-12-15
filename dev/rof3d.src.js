// 원본 소스 — 빌드: npx esbuild dev/pk3d.src.js dev/cc3d.src.js dev/rof3d.src.js --bundle --splitting --format=esm --minify --outdir=js --chunk-names=chunk-[hash] (three@0.170.0)
// Roulette of Fables — 장치 1 왼쪽 여백의 슬롯머신 (데스크톱 가로화면 · 마우스일 때만)
//   게임의 슬롯머신 모델 · 텍스처 · 문양 9종 그대로. 누르면 한 턴:
//   레버 → 스핀 → 같은 문양 2개가 나오면 고정(리스핀 버튼이 켜짐)하고 나머지를 다시 굴림(최대 2번)
//   → 잭팟이면 커튼이 걷히며 한 칸 더 열림(3 → 4 → 5칸, 배율 ×3 · ×4 · ×5). 5칸 잭팟 뒤에는 다시 3칸으로
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, PointLight, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial,
  CylinderGeometry, PlaneGeometry, CanvasTexture, TextureLoader, SRGBColorSpace, RepeatWrapping, Vector3, Box3, BufferAttribute, MathUtils, Clock, Color
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const DESK = '(min-width: 1200px) and (orientation: landscape) and (hover: hover) and (pointer: fine)';
const clamp = MathUtils.clamp, TAU = Math.PI * 2, rnd = MathUtils.randFloat, pick = a => a[Math.random() * a.length | 0];
const spr = x => x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(10 * x);
const eo = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const ICONS = ['apple', 'crown', 'diamond', 'feather', 'joker', 'key', 'muchroom', 'rose', 'skeleton'], N = ICONS.length;
const BASE = new URL('../img/rof3d/', import.meta.url);

async function loadMachine() {
  const D = (await import(/* @vite-ignore */ new URL('./rof-glb.js', import.meta.url).href)).default;
  const s = atob(D), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
  const g = await L.parseAsync(u.buffer, '');
  const TL = new TextureLoader(), tex = async f => { const t = await TL.loadAsync(new URL(f, BASE).href); t.colorSpace = SRGBColorSpace; t.flipY = (window.__rofFlip ?? true); t.anisotropy = 4; return t; };
  const [tb, th, tc, tr, te] = await Promise.all(['t_body.webp', 't_handle.webp', 't_code.webp', 't_respin.webp', 't_body_e.webp'].map(tex));
  const icons = await Promise.all(ICONS.map(n => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = new URL('i_' + n + '.webp', BASE).href; })));
  return { scene: g.scene, T: { body: tb, handle: th, code: tc, respin: tr, bodyE: te }, icons };
}

/* 릴 문양 띠: 둘레를 따라 9칸, 각 칸에 문양을 하나씩 (화면에서 세로로 흐르도록 눕혀서 그림) */
function stripTex(icons) {
  const S = 160, c = document.createElement('canvas'); c.width = S * N; c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#efe6d2'; g.fillRect(0, 0, c.width, c.height);
  icons.forEach((im, k) => {
    g.save(); g.translate(k * S + S / 2, S / 2); g.rotate(Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(-S / 2, -S / 2 + 2, S, 2);
    if (im) g.drawImage(im, -S * 0.36, -S * 0.36, S * 0.72, S * 0.72);
    g.restore();
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.wrapS = RepeatWrapping; t.anisotropy = 4; return t;
}

function build(A) {
  const root = A.scene; root.updateMatrixWorld(true);
  const mat = (map, o = {}) => new MeshStandardMaterial(Object.assign({ map, roughness: 0.72, metalness: 0.05 }, o));
  const M = {
    body: mat(A.T.body, { emissive: new Color(0xfff1d5), emissiveMap: A.T.bodyE, emissiveIntensity: 0.5 }),
    handle: mat(A.T.handle), code: mat(A.T.code), respin: mat(A.T.respin, { emissive: new Color(0x000000) }), button: mat(null, { color: 0xb0352a })
  };
  const parts = {}, reels = [], respins = [];
  root.traverse(o => { if (o.isMesh) parts[o.name] = o; });
  Object.values(parts).forEach(o => {
    const n = o.name;
    o.material = n.startsWith('SLOT') || n === 'code' ? M.code : n.startsWith('respin') ? M.respin.clone() : n.startsWith('handle') ? M.handle : n === 'button' ? M.button : M.body;
    if (n.startsWith('respin')) respins.push(o);
  });
  const strip = stripTex(A.icons);
  const inv = root.matrixWorld.clone().invert(), v = new Vector3();
  // 릴 5개: 문양 띠를 원통 좌표로 다시 입히고, 릴 중심에 축을 두어 돌림 (모델 기준 y축이 릴 축, +x가 정면)
  for (let i = 1; i <= 5; i++) {
    const m = parts['SLOT' + i]; if (!m) continue;
    const rel = inv.clone().multiply(m.matrixWorld), p = m.geometry.attributes.position, bb = new Box3();
    const pts = []; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(rel); pts.push(v.clone()); bb.expandByPoint(v); }
    const c = bb.getCenter(new Vector3()), uv = new Float32Array(p.count * 2);
    pts.forEach((q, k) => { const a = Math.atan2(q.z - c.z, q.x - c.x); uv[k * 2] = ((a / TAU) % 1 + 1) % 1; uv[k * 2 + 1] = (q.y - bb.min.y) / (bb.max.y - bb.min.y); });
    m.geometry = m.geometry.clone(); m.geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    m.material = new MeshStandardMaterial({ map: strip, roughness: 0.6, emissive: new Color(0xffd36a), emissiveIntensity: 0 });
    const piv = new Group(); piv.position.copy(c); root.add(piv); piv.attach(m);
    reels.push({ piv, m, ang: 0, spd: 0, target: null, icon: 0, held: false, stopAt: 0 });
  }
  reels.sort((a, b) => a.piv.position.y - b.piv.position.y); // 화면 왼쪽 → 오른쪽
  // 레버(handle2): 아래 끝을 축으로 당김
  if (parts.handle) parts.handle.visible = false; // 번개 모양 크랭크는 빼고 빨간 손잡이 레버만
  const lever = parts.handle2; let leverPiv = null;
  if (lever) { // 레버 아래 끝(옆면 허브 중심)을 축으로, 모델의 옆 방향(y) 축을 따라 앞쪽으로 넘어감
    const rel = inv.clone().multiply(lever.matrixWorld), p = lever.geometry.attributes.position, pts = []; let zmin = Infinity;
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(rel); pts.push(v.clone()); zmin = Math.min(zmin, v.z); }
    const base = new Vector3(), low = pts.filter(q => q.z < zmin + 1.5); low.forEach(q => base.add(q)); base.divideScalar(low.length);
    leverPiv = new Group(); leverPiv.position.copy(base); root.add(leverPiv); leverPiv.attach(lever);
  }
  // 커튼: 바깥쪽 끝을 축으로 접어 걷음 (curtain = 오른쪽 5번 릴, curtain2 = 왼쪽 1번 릴)
  const curt = {};
  ['curtain', 'curtain2'].forEach(n => {
    const m = parts[n]; if (!m) return;
    const bb = new Box3().setFromObject(m); bb.applyMatrix4(inv);
    const edge = new Vector3(bb.getCenter(new Vector3()).x, n === 'curtain' ? bb.max.y : bb.min.y, bb.getCenter(new Vector3()).z);
    const piv = new Group(); piv.position.copy(edge); root.add(piv); piv.attach(m); curt[n] = { piv, open: 0, to: 0 };
  });
  return { root, reels, lever: leverPiv, curt, respins, M };
}

export async function mountSlot(view) {
  if (mountSlot.done) return; mountSlot.done = true;
  const mq = matchMedia(DESK);
  const sec = [...view.querySelectorAll('.sec')].find(s => s.querySelector('.story'));
  const story = sec && sec.querySelector('.story'); if (!story) return;
  const col = sec.children[0];
  const A = await loadMachine(), R0 = build(A);
  const canvas = document.createElement('canvas'); canvas.className = 'pk3d-layer'; canvas.setAttribute('aria-hidden', 'true'); document.body.appendChild(canvas);
  const fx = document.createElement('div'); fx.className = 'rof-fx'; fx.setAttribute('aria-hidden', 'true'); document.body.appendChild(fx);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); renderer.outputColorSpace = SRGBColorSpace; renderer.setClearColor(0, 0);
  const scene = new Scene();
  scene.add(new HemisphereLight(0xfff6e6, 0x6a5a48, 2.3));
  const key = new DirectionalLight(0xffffff, 2.2); key.position.set(1.5, 2.5, 3); scene.add(key);
  const flash = new PointLight(0xffc860, 0, 0, 1.4); scene.add(flash);
  const camera = new PerspectiveCamera(30, 1, 1, 20000);
  let W = 0, H = 0, camZ = 0;
  const resize = () => { W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H; camZ = (H / 2) / Math.tan(MathUtils.degToRad(15)); camera.position.set(0, 0, camZ); camera.far = camZ * 4; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  const px = (x, y, z = 0) => { const k = (camZ - z) / camZ; return new Vector3((x - W / 2) * k, (H / 2 - y) * k, z); };
  const toScreen = p => { const q = p.clone().project(camera); return [(q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H]; };

  // 모델은 z가 위, +x가 정면 → 세우고 살짝 비스듬히
  const holder = new Group(), turn = new Group(); holder.add(R0.root); R0.root.rotation.x = -Math.PI / 2; holder.rotation.y = -Math.PI / 2;
  turn.add(holder); scene.add(turn); turn.visible = false;
  turn.updateMatrixWorld(true); const bb0 = new Box3().setFromObject(holder), ctr = bb0.getCenter(new Vector3()), size0 = bb0.getSize(new Vector3());
  holder.position.sub(ctr.clone().applyAxisAngle(new Vector3(0, 1, 0), 0)); // 가운데 기준
  const { reels, lever, curt, respins } = R0;

  // ---- 게임 상태 ----
  let open = 3, busy = false, s0 = -1, t = 0, rect = null;
  const vis = () => open === 3 ? [1, 2, 3] : open === 4 ? [1, 2, 3, 4] : [0, 1, 2, 3, 4];
  const setIcon = (r, k) => { r.icon = k; r.target = null; r.ang = (k + 0.5) / N * TAU; r.piv.rotation.y = r.ang; };
  reels.forEach((r, i) => setIcon(r, [6, 1, 4, 7, 2][i]));
  const wait = ms => new Promise(res => setTimeout(res, ms));
  function pop(text, cls, dy = 0) {
    if (!rect) return; const d = document.createElement('span'); d.className = 'rof-pop ' + (cls || ''); d.textContent = text;
    d.style.left = (rect.l + rect.r) / 2 + 'px'; d.style.top = (rect.t + 4 + dy) + 'px'; fx.appendChild(d); setTimeout(() => d.remove(), 1500);
  }
  function coins() {
    if (!rect) return;
    for (let i = 0; i < 14; i++) { const c = document.createElement('i'); c.className = 'rof-coin'; c.style.left = (rect.l + rect.r) / 2 + 'px'; c.style.top = (rect.t + (rect.b - rect.t) * 0.45) + 'px';
      c.style.setProperty('--dx', rnd(-110, 110) + 'px'); c.style.setProperty('--dy', rnd(-150, -60) + 'px'); c.style.animationDelay = (i * 25) + 'ms'; fx.appendChild(c); setTimeout(() => c.remove(), 1400); }
  }
  async function spinReels(list, plan) { // list: 굴릴 릴 번호, plan: 각 릴이 멈출 문양
    const now = performance.now();
    list.forEach((i, n) => { const r = reels[i]; r.spd = 16; r.target = plan[i]; r.stopAt = now + 520 + n * 230; });
    while (list.some(i => reels[i].spd > 0)) await wait(40);
  }
  async function playTurn() {
    if (busy) return; busy = true;
    reels.forEach(r => { r.held = false; r.m.material.emissiveIntensity = 0; });
    leverPull = 1;
    const V = vis(), jack = Math.random() < (open === 3 ? 0.5 : open === 4 ? 0.42 : 0.34), T = Math.floor(Math.random() * N);
    // 첫 스핀: 대부분 두 칸이 같은 문양 (고정할 거리)
    const plan = {}; V.forEach(i => { plan[i] = Math.floor(Math.random() * N); });
    if (Math.random() < 0.8) { const a = pick(V), b = pick(V.filter(x => x !== a)); plan[a] = plan[b] = T; V.filter(x => x !== a && x !== b).forEach(i => { if (plan[i] === T) plan[i] = (T + 1 + i) % N; }); }
    await wait(190); await spinReels(V, plan); // 레버가 바닥에 닿을 때 릴이 돌기 시작
    for (let k = 0; k < 2; k++) {
      const ic = V.map(i => reels[i].icon); if (ic.every(x => x === ic[0])) break;
      // 가장 많이 나온 문양을 고정 (최대 2칸)
      const cnt = {}; ic.forEach(x => cnt[x] = (cnt[x] || 0) + 1); const best = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      if (cnt[best] < 2) break;
      const hold = V.filter(i => reels[i].icon === best).slice(0, 2); hold.forEach(i => { reels[i].held = true; });
      respins.forEach((m, j) => { m.userData.glow = performance.now() + 900 + j * 80; });
      pop('고정 · 리스핀', 'hold'); await wait(650);
      const last = k === 1, rest = V.filter(i => !reels[i].held), p2 = {};
      rest.forEach(i => { p2[i] = (jack && (last || Math.random() < 0.45)) ? best : (best + 1 + Math.floor(Math.random() * (N - 1))) % N; });
      await spinReels(rest, p2);
    }
    const ic = V.map(i => reels[i].icon), win = ic.every(x => x === ic[0]);
    if (win) {
      jackT = performance.now(); coins(); pop('JACKPOT ×' + open, 'jack');
      await wait(1100);
      if (open < 5) { // 받지 않고 한 칸 더 연다
        pop('한 칸 더 연다', 'open', 30); const c = open === 3 ? curt.curtain : curt.curtain2; if (c) c.to = 1; open++;
        await wait(700); const ni = open === 4 ? 4 : 0; setIcon(reels[ni], Math.floor(Math.random() * N));
      } else { pop('다시 3칸부터', 'open', 30); await wait(900); open = 3; Object.values(curt).forEach(c => c.to = 0); }
    } else pop('다음 기회에', 'miss');
    await wait(500); reels.forEach(r => { r.held = false; }); busy = false;
  }
  let leverPull = 0, leverT = -1, jackT = -1e9;

  // ---- 프레임 ----
  const colX = () => { const L = col.getBoundingClientRect(), tx = story.getBoundingClientRect().left, x0 = Math.max(16, L.left - 90), x1 = Math.min(tx - 28, L.right + 20); return { w: x1 - x0, cx: (x0 + x1) / 2 }; };
  let running = false, raf = 0; const clock = new Clock(false);
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 20) * (window.__pk3dTS || 1); t += dt; const now = performance.now();
    const r = story.getBoundingClientRect(), ok = mq.matches && !view.hidden && r.bottom > 0 && r.top < H;
    if (!ok) { stop(); return; }
    const { w, cx } = colX(), y = r.top + 330;
    if (s0 < 0 && y < H * 0.88 && y > 60) s0 = t; else if (s0 >= 0 && (y > H + 300 || y < -460)) { s0 = -1; }
    const tau = s0 < 0 ? 0 : t - s0, e = Math.max(spr(tau * 0.9), 0), width = Math.min(w * 0.8, 250);
    const sc = width / size0.x * e; turn.visible = e > 0.01;
    turn.position.copy(px(cx, y + (1 - eo(tau / 0.45)) * -50)); turn.scale.setScalar(Math.max(sc, 1e-4));
    turn.rotation.set(-0.02, 0.42 + Math.sin(t * 0.5) * 0.06, Math.sin(t * 1.3) * 0.015);
    // 릴
    reels.forEach(R => {
      if (R.spd > 0) {
        R.ang += R.spd * dt;
        if (now > R.stopAt && R.target != null) { // 목표 문양 앞에 감기며 멈춤 (살짝 튕김)
          const goal = (R.target + 0.5) / N * TAU; let d = ((goal - R.ang) % TAU + TAU) % TAU; if (d < 1.2) d += TAU;
          R.from = R.ang; R.to = R.ang + d; R.t0 = now; R.spd = -1; R.icon = R.target;
        }
      } else if (R.spd === -1) {
        const k = clamp((now - R.t0) / 520, 0, 1), b = 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2); // 살짝 넘쳤다 돌아옴
        R.ang = R.from + (R.to - R.from) * b; if (k >= 1) { R.ang = R.to; R.spd = 0; R.target = null; }
      }
      R.piv.rotation.y = R.ang;
      R.m.material.emissiveIntensity = R.held ? 0.35 + Math.sin(t * 8) * 0.15 : Math.max(0, R.m.material.emissiveIntensity - dt * 2);
    });
    // 레버: 당겼다 튕겨 돌아옴
    if (lever) { // 당김: 0.18초에 끝까지 → 잠깐 멈춤 → 스프링처럼 돌아오며 살짝 흔들리다 멈춤
      if (leverPull > 0) { leverT = 0; leverPull = 0; } if (leverT >= 0) leverT += dt;
      const A = 1.15, u = leverT; let a = 0;
      if (u < 0) a = 0; else if (u < 0.18) { const k = u / 0.18; a = A * k * k * (3 - 2 * k); }
      else if (u < 0.27) a = A * (1 + 0.03 * Math.sin((u - 0.18) * 60));
      else { const w = u - 0.27; a = A * Math.exp(-w * 7.5) * Math.cos(w * 15); if (w > 1.2) { a = 0; leverT = -1; } }
      lever.rotation.set(0, Math.max(a, -0.12), 0);
    }
    // 커튼
    Object.values(curt).forEach(c => { c.open += (c.to - c.open) * Math.min(1, dt * 5); c.piv.scale.y = 1 - 0.88 * c.open; });
    // 리스핀 버튼 불빛 · 잭팟 불빛
    respins.forEach(m => { const on = (m.userData.glow || 0) > now; m.material.emissive.setRGB(on ? 1 : 0, on ? 0.75 : 0, on ? 0.3 : 0); });
    const jk = Math.max(0, 1 - (now - jackT) / 1400); R0.M.body.emissiveIntensity = 0.5 + jk * (0.35 + Math.sin(t * 30) * 0.25); // 간판 전구가 깜빡이는 정도로만
    flash.intensity = jk * 60000 * (sc * sc / 4); flash.position.copy(turn.position).add(new Vector3(0, 0, width * 0.9));
    // 클릭 영역
    if (e > 0.8) { const B = new Box3().setFromObject(turn); let l = 1e9, rr = -1e9, tp = 1e9, bt = -1e9;
      for (const X of [B.min.x, B.max.x]) for (const Y of [B.min.y, B.max.y]) for (const Z of [B.min.z, B.max.z]) { const [sx, sy] = toScreen(new Vector3(X, Y, Z)); l = Math.min(l, sx); rr = Math.max(rr, sx); tp = Math.min(tp, sy); bt = Math.max(bt, sy); }
      rect = { l, r: rr, t: tp, b: bt }; } else rect = null;
    renderer.render(scene, camera);
  }
  const over = e => rect && e.clientX > rect.l && e.clientX < rect.r && e.clientY > rect.t && e.clientY < rect.b;
  addEventListener('pointermove', e => { if (running) document.documentElement.classList.toggle('cc-poke', !!over(e)); }, { passive: true });
  addEventListener('pointerdown', e => { if (running && e.button === 0 && over(e)) playTurn(); });
  function start() { if (running || !mq.matches || view.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return; running = true; canvas.style.display = ''; clock.start(); frame(); }
  function stop() { if (!running) return; running = false; cancelAnimationFrame(raf); clock.stop(); renderer.clear(); canvas.style.display = 'none'; s0 = -1; rect = null; document.documentElement.classList.remove('cc-poke'); }
  const wake = () => { const r = story.getBoundingClientRect(); if (mq.matches && !view.hidden && r.bottom > 0 && r.top < innerHeight) start(); else stop(); };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake); mq.addEventListener('change', wake); addEventListener('hashchange', () => setTimeout(wake, 60));
  canvas.style.display = 'none'; wake();
  window.__rof3d = { story, lever, jack: () => { jackT = performance.now(); coins(); pop("JACKPOT ×" + open, "jack"); }, play: playTurn, get rect() { return rect; }, get open() { return open; }, reels, curt };
}
