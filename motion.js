(() => {
  const R = document.documentElement;
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const reduce = () => RM.matches;
  const SPRING = 'cubic-bezier(.34,1.56,.64,1)', OUT = 'cubic-bezier(.4,0,.2,1)';
  const gm = () => R.classList.contains('gm');
  const hd = document.getElementById('hd');
  const hdH = () => (hd ? hd.offsetHeight : 64);

  /* ---------- 01 · 메뉴 밑줄 ---------- */
  const nav = document.querySelector('.hd nav');
  const links = nav ? [...nav.querySelectorAll('a')] : [];
  const bar = document.createElement('i'); bar.className = 'mx-bar'; if (nav) nav.appendChild(bar);
  let curLink = null;
  const placeBar = (a) => {
    links.forEach(l => l.classList.toggle('cur', l === a));
    if (!a) { bar.classList.remove('on'); curLink = null; return; }
    const nr = nav.getBoundingClientRect(), r = a.getBoundingClientRect();
    bar.style.width = r.width + 'px';
    bar.style.transform = `translateX(${r.left - nr.left}px)`;
    if (!bar.classList.contains('on')) { bar.style.transition = 'none'; bar.offsetWidth; bar.style.transition = ''; }
    bar.classList.add('on'); curLink = a;
  };
  const views = ['pickles', 'se', 'fables', 'duel', 'site', 'archive'];
  const secIds = ['work', 'about', 'contact'];
  const pickByScroll = () => {
    const h = location.hash.slice(1);
    if (views.includes(h)) return links.find(l => l.getAttribute('href') === '#work');
    const y = hdH() + window.innerHeight * 0.35;
    let hit = null;
    secIds.forEach(id => { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= y) hit = id; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) hit = 'contact';
    return hit ? links.find(l => l.getAttribute('href') === '#' + hit) : null;
  };
  let raf = 0;
  const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const a = pickByScroll(); if (a !== curLink) placeBar(a); railUpdate(); }); };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { if (curLink) placeBar(curLink); evoAll(); });
  links.forEach(a => a.addEventListener('click', () => placeBar(a)));

  /* ---------- 01 · 게임이 바뀌어 온 길: 주황 구간 ---------- */
  const evos = [...document.querySelectorAll('.flow.evo')];
  const evoMove = (f, d) => {
    const seg = f._seg; if (!seg || !d) return;
    const fr = f.getBoundingClientRect(), r = d.getBoundingClientRect();
    const vertical = getComputedStyle(d).flexBasis === '100%' || r.width > fr.width * 0.9;
    if (vertical) { seg.style.display = 'none'; }
    else { seg.style.display = ''; seg.style.width = r.width + 'px'; seg.style.transform = `translateX(${r.left - fr.left}px)`; }
    [...f.children].forEach(c => c.classList && c.classList.toggle('mx-hot', c === d));
  };
  const evoAll = () => evos.forEach(f => evoMove(f, f._home));
  evos.forEach(f => {
    const stages = [...f.children].filter(c => c.tagName === 'DIV');
    stages.forEach((d, i) => {
      d.addEventListener('mouseenter', () => evoMove(f, d));
    });
    const seg = document.createElement('i'); seg.className = 'mx-seg'; f.appendChild(seg); f._seg = seg;
    f._home = stages.find(d => d.classList.contains('on')) || stages[stages.length - 1];
    f.addEventListener('mouseleave', () => evoMove(f, f._home));
  });

  /* ---------- 02 · 썸네일: 커서 지점 기준으로 부풀기 ---------- */
  document.querySelectorAll('.item .cover').forEach(c => {
    c.addEventListener('pointermove', e => {
      const r = c.getBoundingClientRect();
      c.style.transformOrigin = `${((e.clientX - r.left) / r.width * 100).toFixed(1)}% ${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`;
    });
  });

  /* ---------- 05 · 자세히 보기: 작품 이름 펼침 ---------- */
  document.querySelectorAll('.item').forEach(it => {
    const go = it.querySelector('.go'), h = it.querySelector('h3'); if (!go || !h) return;
    const label = go.textContent.trim();
    go.textContent = '';
    const a = document.createElement('span'); a.textContent = label;
    const gx = document.createElement('span'); gx.className = 'gx'; gx.textContent = '\u00a0· ' + h.textContent.trim();
    const ga = document.createElement('span'); ga.className = 'ga'; ga.textContent = '→';
    go.append(a, gx, ga);
  });

  /* ---------- 05 · 작품 페이지 섹션 레일 ---------- */
  const rail = document.createElement('ol'); rail.className = 'mx-rail'; rail.setAttribute('aria-label', '이 작품의 섹션'); document.body.appendChild(rail);
  let railSecs = [];
  const railBuild = () => {
    const h = location.hash.slice(1);
    rail.textContent = ''; railSecs = [];
    if (!views.includes(h) || gm()) { rail.classList.remove('on'); return; }
    const v = document.getElementById('v-' + h); if (!v) return;
    railSecs = [...v.querySelectorAll('section.sec')].filter(s => s.querySelector(':scope > h2'));
    railSecs.forEach((s, i) => {
      const li = document.createElement('li'), a = document.createElement('a');
      a.href = '#' + h; a.innerHTML = `<span class="ln"></span><span class="n">${String(i + 1).padStart(2, '0')}</span><span class="t"></span>`;
      a.querySelector('.t').textContent = s.querySelector(':scope > h2').textContent.trim();
      a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); window.scrollTo({ top: s.getBoundingClientRect().top + window.scrollY - hdH() - 12, behavior: reduce() ? 'auto' : 'smooth' }); });
      li.appendChild(a); rail.appendChild(li);
    });
    rail.classList.toggle('on', railSecs.length > 1);
    railUpdate();
  };
  const railUpdate = () => {
    if (!railSecs.length) return;
    const y = hdH() + window.innerHeight * 0.3; let k = 0;
    railSecs.forEach((s, i) => { if (s.getBoundingClientRect().top <= y) k = i; });
    [...rail.querySelectorAll('a')].forEach((a, i) => a.classList.toggle('cur', i === k));
  };

  /* ---------- 06 · 입자 ---------- */
  const burst = (x, y) => {
    if (reduce()) return;
    for (let i = 0; i < 9; i++) {
      const d = document.createElement('i'); d.className = 'mx-dot'; document.body.appendChild(d);
      const ang = (Math.PI * 2 * i) / 9 + (Math.random() - .5) * .5, dist = 22 + Math.random() * 20, s = .55 + Math.random() * .6;
      d.style.left = x - 3.5 + 'px'; d.style.top = y - 3.5 + 'px';
      d.animate([
        { transform: 'translate(0,0) scale(.2)', opacity: 1 },
        { transform: `translate(${Math.cos(ang) * dist * .7}px,${Math.sin(ang) * dist * .7 - 6}px) scale(${s})`, opacity: 1, offset: .55 },
        { transform: `translate(${Math.cos(ang) * dist}px,${Math.sin(ang) * dist - 14}px) scale(0)`, opacity: 0 }
      ], { duration: 560 + Math.random() * 160, easing: OUT }).onfinish = () => d.remove();
    }
  };
  document.querySelectorAll('.ft dd').forEach(dd => {
    const t = dd.textContent.trim(); if (!/^[^\s@]+@[^\s@]+$/.test(t)) return;
    dd.textContent = '';
    const mail = document.createElement('span'); mail.className = 'mx-mail'; mail.textContent = t;
    const toast = document.createElement('span'); toast.className = 'mx-toast'; toast.textContent = '복사했습니다';
    dd.append(mail, toast); dd.classList.add('mx-copy'); dd.title = '눌러서 복사';
    dd.addEventListener('click', () => {
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).catch(() => {});
      const r = mail.getBoundingClientRect(); burst(r.right + 4, r.top + r.height / 2);
      toast.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => toast.classList.remove('on'), 1400);
    });
  });
  const gbtn = document.getElementById('gbtn');
  if (gbtn) gbtn.addEventListener('click', () => { const r = gbtn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height * .3); });

  /* ---------- 03 · 문서 확대 (그 자리에서 떠오름) ---------- */
  const lb = document.getElementById('lb'), im = lb.querySelector('img'), cap = lb.querySelector('p'), x = lb.querySelector('.x');
  let last = null, busy = false;
  const flipFrom = (src, dst) => {
    const s = src.getBoundingClientRect(), d = dst.getBoundingClientRect();
    const k = s.width / d.width;
    return `translate(${s.left - d.left}px,${s.top - d.top}px) scale(${k})`;
  };
  const open = (b) => {
    if (busy) return; last = b; busy = true;
    im.src = b.dataset.full; im.alt = b.querySelector('img').alt;
    cap.textContent = (b.closest('.doc').querySelector('figcaption b') || {}).textContent || '';
    lb.classList.add('mx-pre', 'on'); R.classList.add('lb-on'); lb.scrollTop = 0;
    const go = () => {
      if (reduce() || gm()) { lb.classList.remove('mx-pre'); busy = false; x.focus({ preventScroll: true }); return; }
      const thumb = b.querySelector('img');
      im.style.transformOrigin = '0 0';
      im.style.clipPath = `inset(0 0 ${Math.max(0, 100 - (b.clientHeight / (im.getBoundingClientRect().height * (b.clientWidth / im.getBoundingClientRect().width))) * 100).toFixed(1)}% 0 round 10px)`;
      const from = flipFrom(thumb, im);
      b.classList.add('mx-lift');
      requestAnimationFrame(() => lb.classList.remove('mx-pre'));
      im.animate([{ transform: from, clipPath: im.style.clipPath }, { transform: 'none', clipPath: 'inset(0 0 0% 0 round 8px)' }],
        { duration: 460, easing: SPRING }).onfinish = () => { im.style.clipPath = ''; busy = false; };
      x.focus({ preventScroll: true });
    };
    if (im.complete && im.naturalWidth) go(); else im.onload = () => { im.onload = null; go(); };
  };
  const close = () => {
    if (!lb.classList.contains('on') || busy) return;
    const done = () => { lb.classList.remove('on', 'mx-pre'); R.classList.remove('lb-on'); im.removeAttribute('src'); im.style.transform = ''; if (last) { last.classList.remove('mx-lift'); last.focus({ preventScroll: true }); } busy = false; };
    if (reduce() || gm() || !last || lb.scrollTop > 40) { done(); return; }
    busy = true;
    const thumb = last.querySelector('img');
    last.classList.remove('mx-lift'); const to = flipFrom(thumb, im); last.classList.add('mx-lift');
    const r = im.getBoundingClientRect(), keep = Math.min(100, (last.clientHeight / (r.height * (last.clientWidth / r.width))) * 100);
    lb.classList.add('mx-pre');
    im.animate([{ transform: 'none', clipPath: 'inset(0 0 0% 0 round 8px)' }, { transform: to, clipPath: `inset(0 0 ${(100 - keep).toFixed(1)}% 0 round 10px)` }],
      { duration: 320, easing: OUT, fill: 'forwards' }).onfinish = (ev) => { done(); ev.target.cancel(); };
  };
  document.addEventListener('click', e => { const b = e.target.closest('.doc-shot'); if (!b) return; open(b); });
  lb.addEventListener('click', e => { if (e.target !== im) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  /* ---------- 공통: 페이지 전환 시 다시 계산 ---------- */
  const refresh = () => { if (lb.classList.contains('on')) { busy = false; close(); }
    setTimeout(() => { placeBar(pickByScroll()); evoAll(); railBuild(); }, 80); };
  addEventListener('hashchange', refresh);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh); else refresh();
  refresh();

})();

/* ---------- 30초 요약 → 장치로 이동 (해시 라우팅과 충돌하지 않게) ---------- */
(() => {
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-jump]'); if (!a) return;
    const t = document.getElementById(a.dataset.jump); if (!t) return;
    e.preventDefault();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    t.classList.remove('mx-flash'); void t.offsetWidth; t.classList.add('mx-flash');
  });
})();

/* ---------- 장치 옆 "트레일러 m:ss부터 보기": 페이지 안 플레이어를 그 시점부터 재생 ---------- */
(() => {
  document.addEventListener('click', e => {
    const b = e.target.closest('a.tsb'); if (!b || !window.ytCanEmbed) return;
    const art = b.closest('.pv'); const box = art && art.querySelector(':scope > .shot.yt'); if (!box) return;
    e.preventDefault();
    const t = parseInt(b.dataset.ts, 10) || 0, id = box.dataset.yt;
    let f = box.querySelector('iframe');
    if (!f) { const a = box.querySelector('a'); if (a) a.click(); f = box.querySelector('iframe'); }
    if (f) f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&playsinline=1&start=' + t;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  });
})();

/* ---------- 경력기술서 받기: Claude 아티팩트 안에서는 downloads 기능으로, 일반 사이트에서는 그냥 링크로 ---------- */
(() => {
  const inClaude = /claude|anthropic/.test(location.hostname);
  if (!inClaude || !window.claude || typeof window.claude.use !== 'function') return;
  let dl = null;
  window.claude.use('downloads').then(n => { dl = n; }).catch(() => {});
  document.addEventListener('click', async e => {
    const a = e.target.closest('a.cvdl'); if (!a || !dl) return;
    e.preventDefault();
    try {
      const r = await fetch(a.getAttribute('href')); const b = await r.blob();
      await dl.save({ filename: a.getAttribute('download') || 'resume.pdf', data: b });
    } catch (err) { if (!err || err.code !== 'declined') window.open(a.href, '_blank', 'noopener'); }
  });
})();
