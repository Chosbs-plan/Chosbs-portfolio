// 원본 소스 — 빌드: npx esbuild dev/pk3d.src.js dev/cc3d.src.js dev/rof3d.src.js --bundle --splitting --format=esm --minify --outdir=js --chunk-names=chunk-[hash] (three@0.170.0)
// 우당탕 건설단 — 포트폴리오 3D 연출 (데스크톱 가로화면 · 마우스일 때만)
//   장치 1 — 너구리와 개구리의 술래잡기: 술래(빨간 표시)가 쫓다가 잡으면, 잡힌 쪽이 멀리 밀쳐지며 새 술래가 됨. 술래만 높이 뜀
//   장치 2 — 공사장 대난투: 너구리가 망치로 연타, 개구리는 맞을수록 경직이 줄고(막대) 마지막엔 대쉬로 빠져나감. 누르면 너구리가 휘두름
//   캐릭터는 게임에서 내보낸 glb(애니메이션 10종 포함), 망치는 게임 코드(cc-models.js)를 그대로 씀
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Group, Mesh, MeshBasicMaterial,
  ConeGeometry, BoxGeometry, PlaneGeometry, CanvasTexture, SRGBColorSpace, Vector3, MathUtils, Clock,
  AnimationMixer, AnimationClip, LoopOnce, MeshToonMaterial, DataTexture, RGBAFormat, NearestFilter
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mallet } from './cc-models.src.js';

/* 캐릭터: glb를 읽어 게임과 같은 계단식 툰 재질로 바꿈. 외곽선(무광 검정 껍데기)은 그대로 */
let charsP = null;
function loadChars() {
  if (charsP) return charsP;
  charsP = (async () => {
    const D = (await import(/* @vite-ignore */ new URL('./cc-glb.js', import.meta.url).href)).default;
    const ab = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
    const grad = new DataTexture(new Uint8Array([60, 60, 60, 255, 140, 140, 140, 255, 255, 255, 255, 255]), 3, 1, RGBAFormat);
    grad.minFilter = grad.magFilter = NearestFilter; grad.generateMipmaps = false; grad.needsUpdate = true;
    const L = new GLTFLoader(), out = {};
    for (const k of Object.keys(D)) {
      const g = await L.parseAsync(ab(D[k]), '');
      g.scene.traverse(o => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) { const m = o.material; o.material = new MeshToonMaterial({ color: m.color, map: m.map, gradientMap: grad, transparent: m.transparent, alphaTest: m.alphaTest }); } });
      out[k] = g;
    }
    return out;
  })();
  return charsP;
}
function actor(G, kind) { // 같은 모델을 여러 번 쓰도록 복제 + 애니메이션
  const g = G[kind], root = g.scene.clone(true), mixer = new AnimationMixer(root), act = {};
  g.animations.forEach(c => { act[c.name] = mixer.clipAction(c); });
  ['Jump', 'Swing'].forEach(n => { if (act[n]) { act[n].setLoop(LoopOnce, 1); act[n].clampWhenFinished = true; } });
  const A = { root, mixer, act, cur: null, arm: root.getObjectByName('armR'),
    play(n, fade = 0.15, ts = 1) { const a = act[n]; if (!a) return; a.timeScale = ts; if (A.cur === n && !(n === 'Swing' || n === 'Jump')) return;
      const prev = A.cur && act[A.cur]; a.reset().setEffectiveWeight(1).fadeIn(fade).play(); if (prev && prev !== a) prev.fadeOut(fade); A.cur = n; } };
  A.play('Idle', 0); return A;
}

const DESK = '(min-width: 1200px) and (orientation: landscape) and (hover: hover) and (pointer: fine)';
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = MathUtils.clamp, TAU = Math.PI * 2, rnd = MathUtils.randFloat;
const spr = x => x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(10 * x); // 살짝 넘쳤다 돌아오는 스프링
const eo = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

let shadowTex = null;
function blob(r) { // 발밑 그림자
  if (!shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); shadowTex = new CanvasTexture(c);
  }
  const m = new Mesh(new PlaneGeometry(r * 2, r * 2), new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.01; m.renderOrder = -1; return m;
}

/* 장치 1: 술래잡기 — 타원 트랙 위를 둘이 달림 */
function makeChase(G) {
  const stage = new Group(), RX = 1.35, RZ = 0.7;
  const ppl = ['raccoon', 'frog'].map((k, i) => {
    const A = actor(G, k), holder = new Group(); holder.add(A.root); stage.add(holder);
    const sh = blob(0.34); stage.add(sh); A.play('Run', 0);
    return { A, holder, sh, th: i * Math.PI + 0.4, lane: [0, 0.08][i], y: 0, vy: 0, push: null };
  });
  const mark = new Mesh(new ConeGeometry(0.11, 0.22, 4), new MeshBasicMaterial({ color: 0xe5482a })); mark.rotation.x = Math.PI; stage.add(mark);
  let it = 0, cool = 1;
  const pos = (th, lane) => new Vector3(Math.cos(th) * (RX + lane), 0, Math.sin(th) * (RZ + lane * 0.6));
  function update(dt, t) {
    cool -= dt;
    ppl.forEach((p, i) => {
      const tag = i === it;
      if (p.push) { // 밀쳐져 날아가는 중
        p.push.t += dt; p.vy -= 14 * dt; p.y = Math.max(0, p.y + p.vy * dt);
        if (p.push.t < 0.6) p.holder.position.addScaledVector(p.push.v, dt);
        else { const back = pos(p.th, p.lane); p.holder.position.x = MathUtils.lerp(p.holder.position.x, back.x, clamp(dt * 5, 0, 1)); p.holder.position.z = MathUtils.lerp(p.holder.position.z, back.z, clamp(dt * 5, 0, 1)); }
        if (p.push.t > 1.2) { p.push = null; p.A.play('Run'); }
      } else {
        const w = tag ? 1.25 + Math.sin(t * 0.9) * 0.1 : 0.98 + Math.sin(t * 1.3) * 0.1;
        p.th += w * dt; const q = pos(p.th, p.lane), dir = pos(p.th + 0.05, p.lane).sub(q);
        p.holder.position.set(q.x, 0, q.z); p.holder.rotation.y = Math.atan2(dir.x, dir.z);
        if (p.y <= 0 && Math.random() < dt * (tag ? 0.8 : 0.3)) { p.vy = tag ? 5.4 : 3.4; p.A.play('Jump', 0.08); } // 술래만 높이 뜀
        p.vy -= 14 * dt; p.y = Math.max(0, p.y + p.vy * dt);
        if (p.y === 0 && p.vy < 0) { p.vy = 0; if (p.A.cur === 'Jump') p.A.play('Run', 0.12); }
        if (p.A.cur === 'Run') p.A.act.Run.timeScale = 0.75 * w;
      }
      p.holder.position.y = p.y; p.A.mixer.update(dt);
      p.sh.position.set(p.holder.position.x, 0.01, p.holder.position.z); p.sh.scale.setScalar(1 - Math.min(p.y, 1.2) * 0.4);
    });
    // 술래가 따라잡으면 태그: 잡힌 쪽이 밀쳐지며 새 술래
    const T = ppl[it];
    if (cool <= 0 && !T.push) ppl.forEach((p, i) => {
      if (i === it || p.push) return;
      const gap = ((p.th - T.th) % TAU + TAU) % TAU;
      if (gap < 0.22) {
        const out = p.holder.position.clone().setY(0).normalize();
        p.push = { t: 0, v: out.multiplyScalar(2.4) }; p.vy = 4.8; p.th -= 1.3; p.A.play('Fall', 0.06);
        it = i; cool = 1.6;
      }
    });
    const Hh = ppl[it].holder.position; mark.position.set(Hh.x, Hh.y + 1.55 + Math.sin(t * 6) * 0.05, Hh.z); mark.rotation.y = t * 3;
  }
  return { stage, update, box: { w: (RX + 0.5) * 2, h: 2.4 } };
}

/* 장치 2: 대난투 — 너구리 연타, 개구리는 맞을수록 경직이 짧아지다 대쉬로 탈출 */
function makeBrawl(G) {
  const stage = new Group();
  const A = actor(G, 'raccoon'), B = actor(G, 'frog');
  const a = new Group(), b = new Group(); a.add(A.root); b.add(B.root); stage.add(a, b);
  const sa = blob(0.36), sb = blob(0.36); stage.add(sa, sb);
  if (A.arm) { const w = mallet(A.arm); w.rotation.x = Math.PI / 2; w.position.set(0, -0.3, 0.04); }
  a.position.set(-0.66, 0, 0); a.rotation.y = Math.PI / 2; b.position.set(0.44, 0, 0); b.rotation.y = -Math.PI / 2;
  // 경직 막대: 1타 경직 대비 남은 경직
  const barBg = new Mesh(new PlaneGeometry(0.62, 0.07), new MeshBasicMaterial({ color: 0xe2e2e2 })), bar = new Mesh(new PlaneGeometry(0.62, 0.07), new MeshBasicMaterial({ color: 0x111111 }));
  const barG = new Group(); barG.rotation.y = Math.PI / 2; barG.position.y = 1.45; b.add(barG); // 개구리가 옆으로 돌아 있어서, 막대는 화면 쪽으로
  bar.position.z = 0.002; barG.add(barBg, bar); barBg.visible = bar.visible = false;
  const bits = Array.from({ length: 8 }, () => { const m = new Mesh(new BoxGeometry(0.07, 0.07, 0.07), new MeshBasicMaterial({ color: 0xffd23f })); m.visible = false; stage.add(m); return { m, v: new Vector3(), life: 0 }; });
  const MAXS = 0.75; // 1타 경직(초)
  let st = { k: 0, next: 0.9, stun: 0, stunMax: MAXS, swing: 0, dash: 0, home: 0.44, hitAt: 0 }, hitQ = 0;
  function burst(at) { bits.forEach(p => { p.m.visible = true; p.m.position.copy(at); p.v.set(rnd(-1.5, 1.5), rnd(1, 3), rnd(-1, 1)); p.life = 0.45; }); }
  function update(dt, t) {
    st.next -= dt; if (st.swing > 0) st.swing -= dt;
    if (st.hitAt > 0 && (st.hitAt -= dt) <= 0) { // 휘두르는 동작 중간에 맞음
      const s = MAXS * Math.max(0, 1 - (st.k - 1) / 5); st.stun = st.stunMax = Math.max(s, 0.0001); b.position.x += 0.09;
      burst(new Vector3(b.position.x - 0.12, 0.8, 0.05)); B.play('Stunned', 0.05);
    }
    if (st.dash > 0) { // 대쉬로 빠져나감 → 잠시 후 걸어서 제자리로
      st.dash -= dt; const k = 1 - st.dash / 1.8;
      if (k < 0.3) { b.rotation.y = Math.PI / 2; b.position.x = Math.min(b.position.x + dt * 4.5, 0.82); B.play('Slide', 0.06); } // 돌아서 미끄러지듯 빠져나감 (여백 안에서만)
      else { b.rotation.y = -Math.PI / 2; b.position.x = MathUtils.lerp(b.position.x, st.home, clamp(dt * 2.2, 0, 1)); B.play('Walk', 0.15); }
      if (st.dash <= 0) { st.k = 0; st.next = 1.1; b.position.x = st.home; B.play('Idle', 0.2); }
    } else {
      if ((st.next <= 0 || hitQ > 0) && st.swing <= 0 && st.hitAt <= 0) {
        if (st.k >= 5) { st.dash = 1.8; st.stun = 0; barBg.visible = bar.visible = false; } // 경직 0% → 대쉬 탈출
        else { st.k++; st.swing = 0.42; st.hitAt = 0.17; A.play('Swing', 0.05); hitQ = Math.max(0, hitQ - 1); st.next = 0.62; }
      }
      const was = st.stun > 0; st.stun = Math.max(0, st.stun - dt); const stunned = st.stun > 0;
      if (was && !stunned) B.play('Idle', 0.12);
      barBg.visible = bar.visible = st.k > 0 && st.dash <= 0;
      const r = st.k ? st.stunMax / MAXS : 0; bar.scale.x = Math.max(r * (stunned ? st.stun / st.stunMax : 1), 0.001); bar.position.x = -0.31 * (1 - bar.scale.x);
      b.position.x = MathUtils.lerp(b.position.x, st.home, clamp(dt * 2.5, 0, 1));
    }
    if (st.swing <= 0 && A.cur === 'Swing') A.play('Idle', 0.15);
    A.mixer.update(dt); B.mixer.update(dt);
    bits.forEach(p => { if (p.life <= 0) return; p.life -= dt; p.v.y -= 9 * dt; p.m.position.addScaledVector(p.v, dt); p.m.rotation.x += dt * 9; p.m.visible = p.life > 0; });
    sa.position.set(a.position.x, 0.01, 0); sb.position.set(b.position.x, 0.01, 0);
  }
  return { stage, update, swing: () => { hitQ = Math.min(hitQ + 1, 2); }, box: { w: 2.3, h: 1.8 } };
}

export async function mountSite(view) {
  if (mountSite.done) return; mountSite.done = true;
  const mq = matchMedia(DESK);
  const sec = [...view.querySelectorAll('.sec')].find(s => s.querySelector('.story'));
  const stories = sec ? [...sec.querySelectorAll('.story')] : [];
  if (stories.length < 2) return;
  const col = sec.children[0];
  const canvas = document.createElement('canvas'); canvas.className = 'pk3d-layer'; canvas.setAttribute('aria-hidden', 'true'); document.body.appendChild(canvas);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); renderer.outputColorSpace = SRGBColorSpace; renderer.setClearColor(0, 0);
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x9a9184, 2.4));
  const key = new DirectionalLight(0xfff1de, 2.6); key.position.set(-1, 2.2, 2); scene.add(key);
  const camera = new PerspectiveCamera(30, 1, 1, 20000);
  let W = 0, H = 0, camZ = 0;
  const resize = () => { W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H; camZ = (H / 2) / Math.tan(MathUtils.degToRad(15)); camera.position.set(0, 0, camZ); camera.far = camZ * 4; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  const px = (x, y, z = 0) => { const k = (camZ - z) / camZ; return new Vector3((x - W / 2) * k, (H / 2 - y) * k, z); };
  const colX = st => { const L = col.getBoundingClientRect(), tx = st.getBoundingClientRect().left, x0 = Math.max(16, L.left - 90), x1 = Math.min(tx - 28, L.right + 20); return { w: x1 - x0, cx: (x0 + x1) / 2 }; };

  const G = await loadChars();
  const S = [
    Object.assign(makeChase(G), { tilt: 0.5, at: 290, wmax: 290, s: -1 }),
    Object.assign(makeBrawl(G), { tilt: 0.22, yaw: -0.45, at: 230, wmax: 230, s: -1, delay: 0.1 }),
  ];
  S.forEach(o => { o.root = new Group(); o.root.add(o.stage); o.root.visible = false; scene.add(o.root); });
  let t = 0, brawlRect = null;
  function place(o, r, st) {
    const { w, cx } = colX(st), y = r.top + o.at;
    if (o.s < 0 && y < H * 0.86 && y > 90) o.s = t + (o.delay || 0);
    else if (o.s >= 0 && (y > H + 260 || y < -420)) o.s = -1;
    const tau = o.s < 0 ? 0 : Math.max(0, t - o.s), e = Math.max(spr(tau * 0.9), 0);
    const width = Math.min(w * 0.9, o.wmax), sc = width / o.box.w * e;
    const p = px(cx, y + (1 - eo(tau / 0.45)) * -40);
    o.root.position.copy(p); o.root.scale.setScalar(Math.max(sc, 0.0001)); o.root.rotation.set(o.tilt, (o.yaw || 0) + Math.sin(t * 0.4) * 0.08, 0);
    o.root.visible = e > 0.01; return { e, width, cx, y };
  }
  let running = false, raf = 0; const clock = new Clock(false);
  const vis = el => { const r = el.getBoundingClientRect(); return { r, a: Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0)) }; };
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 20) * (window.__pk3dTS || 1); t += dt;
    const ok = mq.matches && !view.hidden; let any = false;
    S.forEach((o, i) => {
      const v = vis(stories[i]);
      if (ok && v.a > 0) { any = true; const q = place(o, v.r, stories[i]); o.update(dt, t);
        if (i === 1) brawlRect = q.e > 0.8 ? { l: q.cx - q.width / 2, r: q.cx + q.width / 2, t: q.y - q.width * 0.55, b: q.y + q.width * 0.3 } : null;
      } else { o.root.visible = false; o.s = -1; if (i === 1) brawlRect = null; }
    });
    renderer.render(scene, camera);
    if (!any) stop();
  }
  const over = e => brawlRect && e.clientX > brawlRect.l && e.clientX < brawlRect.r && e.clientY > brawlRect.t && e.clientY < brawlRect.b;
  addEventListener('pointermove', e => { if (running) document.documentElement.classList.toggle('cc-poke', !!over(e)); }, { passive: true });
  addEventListener('pointerdown', e => { if (running && e.button === 0 && over(e)) S[1].swing(); });
  function start() { if (running || !mq.matches || view.hidden || REDUCED()) return; running = true; canvas.style.display = ''; clock.start(); frame(); }
  function stop() { if (!running) return; running = false; cancelAnimationFrame(raf); clock.stop(); renderer.clear(); canvas.style.display = 'none'; document.documentElement.classList.remove('cc-poke'); }
  const wake = () => { if (!mq.matches || view.hidden) { stop(); return; } if (vis(stories[0]).a > 0 || vis(stories[1]).a > 0) start(); };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake); mq.addEventListener('change', wake);
  addEventListener('hashchange', () => setTimeout(wake, 60));
  canvas.style.display = 'none'; wake();
  window.__cc3d = { stories, get running() { return running; }, get rect() { return brawlRect; } };
}
