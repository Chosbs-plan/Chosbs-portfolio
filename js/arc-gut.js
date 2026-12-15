// ARCHIVE — 장치 1·2 왼쪽 여백의 아스키 몬스터 (데스크톱 가로화면만, CSS가 .gut을 그때만 보여 줌)
//   게임의 스프라이트 데이터와 그리기 규칙(음영 · 색 · 블록/점자 글리프)을 그대로 쓰고,
//   어두운 게임 화면용 색을 흰 페이지에 맞게 밝기만 뒤집어 "종이에 찍은 활자"처럼 보이게 함
//   등장: 줄마다 타자 치듯 찍혀 나옴 · 평소: 게임의 'creep' 연출(글자가 가끔 붉은 기호로 깨짐) · 누르면 피격
import SPR from './arc-spr.js';

const CW = 6, CH = 14, FPX = 12, GLY = '#%&@$?!*+=~';
const BG = '#07080a', WHITE = '#fff6e2', RED = '#ff5a4e', GOLD = '#ffd65c';
const QUAD = { '▘': 1, '▝': 2, '▀': 3, '▖': 4, '▌': 5, '▞': 6, '▛': 7, '▗': 8, '▚': 9, '▐': 10, '▜': 11, '▄': 12, '▙': 13, '▟': 14, '█': 15 };
const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); t = Math.max(0, Math.min(1, t)); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const paperCache = {};
function paper(h) { // 게임 화면 색 → 흰 종이 위 잉크 색 (색상은 두고 밝기만 뒤집음)
  if (paperCache[h]) return paperCache[h];
  let [r, g, b] = rgb(h).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0, s = 0, l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh /= 6; }
  l = Math.min(0.97, 1.02 - l * 0.92); s = Math.min(1, s * 1.08);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return (paperCache[h] = '#' + [f(hh + 1 / 3), f(hh), f(hh - 1 / 3)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''));
}
const isBox = c => { const k = c.charCodeAt(0); return (k >= 0x2580 && k <= 0x259F) || (k >= 0x2800 && k <= 0x28FF) || c === '▪'; };
function box(g, c, px, py) { // 게임의 drawBoxGlyph와 같은 규칙: 블록 · 음영 · 사분면 · 점자를 글꼴 없이 직접 찍음
  if (c === '░' || c === '▒' || c === '▓') { const lv = c === '░' ? 1 : c === '▒' ? 2 : 3;
    for (let dy = 0; dy < CH; dy++) for (let dx = 0; dx < CW; dx++) { const on = lv === 2 ? (dx + dy) % 2 === 0 : lv === 1 ? (dx % 2 === 0 && dy % 2 === 0 && (dx + dy) % 4 === 0) : !(dx % 2 === 0 && dy % 2 === 0 && (dx + dy) % 4 === 0); if (on) g.fillRect(px + dx, py + dy, 1, 1); } return; }
  const qd = QUAD[c]; if (qd !== undefined) { const hw = CW / 2, hh = CH / 2; if (qd & 1) g.fillRect(px, py, hw, hh); if (qd & 2) g.fillRect(px + hw, py, hw, hh); if (qd & 4) g.fillRect(px, py + hh, hw, hh); if (qd & 8) g.fillRect(px + hw, py + hh, hw, hh); return; }
  const k = c.charCodeAt(0); if (k >= 0x2800 && k <= 0x28FF) { const bits = k - 0x2800, D = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]]; for (let i = 0; i < 8; i++) if (bits & (1 << i)) g.fillRect(px + 0.2 + D[i][0] * 3, py + 0.2 + D[i][1] * 3.5, 2.6, 3.1); return; }
  if (c === '▪') g.fillRect(px + 1, py + 4, CW - 2, CH - 8);
}
function cells(a) { // 글자마다 최종 색 (게임 그리기 규칙 그대로, 바탕만 어두운 화면)
  const out = [];
  a.lines.forEach((ln, r) => { for (let c = 0; c < ln.length; c++) {
    const ch = ln.charAt(c); if (ch === ' ') continue;
    let col = a.tint && a.pal && a.pal[a.tint[r].charAt(c)] ? a.pal[a.tint[r].charAt(c)] : mix(RED, WHITE, 0.25), ub = null;
    const uL = a.under ? a.under[r].charCodeAt(c) - 48 : 0;
    if (uL > 0) { ub = mix(BG, col, 0.4 + 0.6 * uL / 9); col = BG; }
    else if (a.under && a.shade && a.shade[r].charAt(c) === '9' && /[^▀-⣿]/.test(ch)) col = mix(col, WHITE, 0.25);
    else if (a.shade) col = mix(BG, col, 0.22 + 0.78 * (a.shade[r].charCodeAt(c) - 48) / 9);
    out.push({ ch, r, c, col: paper(col), ub: ub && paper(ub), raw: col });
  } });
  return out;
}

let fontP = null;
const loadFont = () => fontP || (fontP = (async () => { try { const f = new FontFace('GMM', `url(${new URL('../fonts/GalmuriMono11.full.woff2', import.meta.url)})`); await f.load(); document.fonts.add(f); } catch (e) { } })());

function make(fig) {
  const a = SPR[fig.dataset.spr]; if (!a) return null;
  const cv = fig.querySelector('canvas'), dpr = Math.min(devicePixelRatio || 1, 2), W = a.cols * CW, H = a.rows * CH;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = false;
  const C = cells(a), M = { fig, a, g, C, W, H, t0: -1, glitch: new Map(), flash: 0, hover: false, done: false };
  return M;
}
function draw(M, now) {
  const { g, C, W } = M; g.clearRect(0, 0, W, M.H); g.font = FPX + 'px GMM, monospace'; g.textBaseline = 'top';
  const rows = M.t0 < 0 ? -1 : Math.floor((now - M.t0) / 32); // 한 줄씩 찍힘
  const fl = M.flash > now;
  for (const k of C) {
    if (k.r > rows) continue;
    const gl = M.glitch.get(k.r * 999 + k.c); let ch = k.ch, col = k.col;
    if (gl && gl.until > now) { ch = gl.ch; col = paper(RED); } else if (gl) M.glitch.delete(k.r * 999 + k.c);
    if (fl) col = mix(col, '#e5482a', 0.75);
    const px = k.c * CW, py = k.r * CH;
    if (k.ub && !(gl && gl.until > now)) { g.fillStyle = fl ? mix(k.ub, '#e5482a', 0.6) : k.ub; g.fillRect(px, py, CW, CH); col = '#ffffff'; }
    g.fillStyle = col;
    if (isBox(ch)) box(g, ch, px, py); else g.fillText(ch, px, py + 1);
  }
  if (rows >= 0 && rows < M.a.rows) { g.fillStyle = '#111'; g.fillRect(0, (rows + 1) * CH, CW, CH - 2); } // 커서
  M.done = rows >= M.a.rows;
}
function hit(M, now) {
  M.flash = now + 140; const f = M.fig; f.classList.remove('hurt'); void f.offsetWidth; f.classList.add('hurt');
  const crit = Math.random() < 0.18, n = Math.round((crit ? 2 : 1) * (18 + Math.random() * 22));
  const s = document.createElement('span'); s.className = 'dmg' + (crit ? ' crit' : ''); s.textContent = (crit ? '치명 ' : '') + '-' + n;
  s.style.left = (30 + Math.random() * 40) + '%'; f.appendChild(s); setTimeout(() => s.remove(), 900);
  for (let i = 0; i < 14; i++) { const k = M.C[Math.random() * M.C.length | 0]; M.glitch.set(k.r * 999 + k.c, { ch: GLY.charAt(Math.random() * GLY.length | 0), until: now + 120 + Math.random() * 200 }); }
}

export async function mountArchive(view) {
  if (mountArchive.done) return; mountArchive.done = true;
  await loadFont();
  const figs = [...view.querySelectorAll('.gut .asc')], all = figs.map(make).filter(Boolean);
  const live = new Set(); let raf = 0;
  const loop = () => {
    raf = 0; const now = performance.now(); if (!live.size) return;
    for (const M of live) {
      const p = (M.hover ? 0.012 : 0.0016); // 평소엔 가끔, 마우스를 올리면 자주 깨짐 (게임의 creep 연출)
      for (const k of M.C) if (Math.random() < p) M.glitch.set(k.r * 999 + k.c, { ch: GLY.charAt(Math.random() * GLY.length | 0), until: now + 90 + Math.random() * 160 });
      draw(M, now);
    }
    raf = setTimeout(() => requestAnimationFrame(loop), 50); // 20fps면 충분
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const io = new IntersectionObserver(es => es.forEach(e => {
    const M = all.find(m => m.fig === e.target); if (!M) return;
    if (e.isIntersecting && e.intersectionRatio > 0.5) { if (M.t0 < 0) { M.t0 = performance.now() + (+M.fig.dataset.d || 0) * 1000; M.fig.classList.add('in'); } live.add(M); kick(); }
    else if (!e.isIntersecting) { live.delete(M); M.t0 = -1; M.fig.classList.remove('in'); draw(M, performance.now()); } // 완전히 벗어나면 다음에 다시 찍힘
  }), { threshold: [0, 0.5] });
  all.forEach(M => { draw(M, 0); io.observe(M.fig);
    M.fig.addEventListener('pointerenter', () => { M.hover = true; });
    M.fig.addEventListener('pointerleave', () => { M.hover = false; });
    M.fig.addEventListener('click', () => { if (M.done) hit(M, performance.now()); kick(); });
  });
}
