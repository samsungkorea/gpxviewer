{
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const calm = matchMedia('(prefers-reduced-motion:reduce)'), EASE = 'cubic-bezier(.22,1,.36,1)';
const ink = 'var(--ink)', GO = '#e8593b';
let files = [], file = null, T = null, cur = 0, lastLeg = 1;

/* 표기 */
const two = n => String(n).padStart(2, '0');
const clock = t => { const d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const day = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${'일월화수목금토'[d.getDay()]}`; };
const span = ms => { const m = Math.round(ms / 6e4); return m < 60 ? Math.max(1, m) + '분' : Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : ''); };
const dist = km => km < 1 ? Math.round(km * 1000) + 'm' : km.toFixed(km < 100 ? 2 : 1) + 'km';
const scopeOf = () => cur ? T.legs[cur - 1] : T.all;
const nameOf = (s, i) => s.name || `지점 ${i + 1}`;

/* 숫자가 이전 값에서 이어서 바뀐다. 도중에 바뀌어도 보이던 값에서 다시 출발 */
const roll = { v: 0, raf: 0 };
function count(to) {
  cancelAnimationFrame(roll.raf); const from = roll.v, t0 = performance.now(), D = calm.matches ? 1 : 600;
  const step = now => { const p = Math.min(1, Math.max(0, now - t0) / D); roll.v = from + (to - from) * (1 - (1 - p) ** 4);
    $('dist').textContent = to < 1 ? dist(Math.min(roll.v, .9994)) : roll.v.toFixed(to < 100 ? 2 : 1) + 'km'; if (p < 1) roll.raf = requestAnimationFrame(step); };
  step(t0);
}
function setSeg(el, v) {
  el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  const on = el.querySelector(`[data-v="${v}"]`), pill = el.querySelector('.pill');
  if (on && on.offsetWidth) { pill.style.transform = `translateX(${on.offsetLeft}px)`; pill.style.width = on.offsetWidth + 'px'; }
}

/* 목록 */
function allRows() {
  const t = T; let seen = t.T ? day(t.T[0]) : '';
  return t.stops.map((s, i) => {
    let h = '';
    if (i) {
      const r = t.legs[i - 1];
      h += `<li class="leg" data-leg="${i}" tabindex="0"><span>${dist(r.km)}${r.ms ? ` · ${span(r.ms)} · ${r.kmh.toFixed(1)}km/h` : ''}</span></li>`;
    }
    if (s.in && day(s.in) !== seen) { seen = day(s.in); h += `<li class="day">${seen}</li>`; }
    const stay = s.out - s.in, last = i === t.stops.length - 1;
    const time = i === 0 ? s.out : s.in;
    h += `<li class="stop" data-i="${i}" tabindex="0" aria-expanded="false"><div class="row">${t.T ? `<span class="tm">${clock(time)}</span>` : ''}<span class="mark">${i + 1}</span><span class="g">${esc(nameOf(s, i))}</span>${stay >= 6e4 && i && !last ? `<span class="sub">${span(stay)}</span>` : ''}</div>
      <div class="more"><div><dl>${stay >= 6e4 && i && !last ? `<dt>머문 시간</dt><dd>${clock(s.in)} – ${clock(s.out)}</dd>` : ''}${s.ele != null ? `<dt>고도</dt><dd>${Math.round(s.ele)}m</dd>` : ''}<dt>누적 거리</dt><dd>${dist(t.d[s.i] / 1000)}</dd><a href="https://www.google.com/maps/search/?api=1&query=${s.ll[1]},${s.ll[0]}" target="_blank" rel="noopener">Google 지도 ↗</a></dl></div></div></li>`;
    return h;
  }).join('');
}
let parts = [];
function legRows(r) {
  parts = Gpx.splits(T, r); const top = Math.max(...parts.map(s => s.kmh)) || 1;
  return parts.map((s, k) => {
    const full = s.km > s.step * .97, n = full ? `${s.from + s.step}km` : dist(s.km);
    return `<li class="split" data-k="${k}" tabindex="0"><div class="row"><span class="n">${n}</span>${T.T ? `<span class="pace"><i style="width:${(s.kmh / top * 100).toFixed(1)}%"></i></span><span class="g">${s.kmh.toFixed(1)}km/h</span>` : '<span class="pace"></span>'}${T.E ? `<span class="sub">↑${Math.round(s.up)}m</span>` : ''}</div></li>`;
  }).join('');
}
function drawUI(dir) {
  document.body.classList.toggle('none', !T); $('empty').hidden = !!T; $('mode').hidden = $('play').hidden = $('png').hidden = !T;
  $('scopeTxt').textContent = T ? (cur ? `구간 ${cur} · ${cur} → ${cur + 1}` : '전체 경로') : '내 경로';
  if (!T) { $('title').textContent = 'GPX 지도'; $('date').textContent = $('qnum').textContent = ''; document.title = 'GPX 지도'; return; }
  const N = T.legs.length, r = scopeOf();
  $('title').textContent = file.name; $('title').title = file.name; document.title = file.name;
  $('date').textContent = T.T ? day(T.T[0]) + (day(T.T[0]) !== day(T.T[T.T.length - 1]) ? ' – ' + day(T.T[T.T.length - 1]) : '') : '';
  setSeg($('mode'), cur ? 'leg' : 'all');
  $('qnum').innerHTML = cur ? `#${cur}<small>/ ${N}</small>` : '';
  $('prev').disabled = !cur; $('next').disabled = cur === N;
  count(r.km); $('bar').style.clipPath = `inset(0 ${100 - (cur ? T.d[r.b] / T.d[T.d.length - 1] : 1) * 100}% 0 0)`;
  $('stats').innerHTML = (r.ms ? `<b>${span(r.ms)}</b><span>${r.kmh.toFixed(1)}km/h</span>` : '') + (T.E ? `<span>상승 ${Math.round(r.up)}m</span><span>하강 ${Math.round(r.dn)}m</span>` : '') + (cur && T.T ? `<span>${clock(T.stops[cur - 1].out)} – ${clock(T.stops[cur].in)}</span>` : '');
  $('profile').hidden = !graphNow(); $('graph').hidden = !(T.E && T.V); setSeg($('graph'), graphNow() || 'ele');
  const L = $('list'); L.innerHTML = cur ? legRows(r) : allRows(); L.scrollTop = 0;
  if (!calm.matches) [...L.children].slice(0, 16).forEach((li, i) => li.animate([{ opacity: 0, transform: dir ? `translateX(${dir * 28}px)` : 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 14, easing: EASE, fill: 'backwards' }));
  chart();
}
function drawMap(instant) {
  if (!T) return TrackMap.show(null, null);
  const r = scopeOf(), S = T.stops.map((s, i) => ({ id: i, n: i + 1, ll: s.ll, name: s.name }));
  const kms = cur ? parts.slice(0, -1).map(s => ({ ll: [T.pts[s.b].lon, T.pts[s.b].lat], name: s.from + s.step + 'km' })) : [];
  TrackMap.show(T, { a: r.a, b: r.b, part: !!cur, stops: cur ? S.slice(cur - 1, cur + 1) : S, kms }, instant);
}
function go(n) {
  if (!T) return; n = Math.max(0, Math.min(T.legs.length, n)); if (n === cur) return;
  const dir = n > cur ? 1 : -1; cur = n; if (n) lastLeg = n; stopPlay(); drawUI(dir); drawMap();
}

/* 고도·속도 그래프 */
const SERIES = {
  ele: { has: t => t.E, unit: v => Math.round(v) + 'm', label: '고도 그래프', idle: (lo, hi) => `최저 ${Math.round(lo)}m · 최고 ${Math.round(hi)}m` },
  v: { has: t => t.V, unit: v => v.toFixed(1) + 'km/h', label: '속도 그래프', idle: (lo, hi) => `최고 ${hi.toFixed(1)}km/h` }
};
let geo = null, pos = null, graph = Store.ls.get('graph') === 'v' ? 'v' : 'ele', shape = [], morph = 0;
const graphNow = () => T && (SERIES[graph].has(T) ? graph : ['ele', 'v'].find(k => SERIES[k].has(T)));
function chart(from) {
  const svg = $('chart'), W = svg.clientWidth, H = svg.clientHeight, key = graphNow(); geo = null; cancelAnimationFrame(morph); if (!key || !W || !H) return;
  const r = scopeOf(), x0 = T.d[r.a], len = T.d[r.b] - x0 || 1, A = SERIES[key].has(T);
  let lo = Infinity, hi = -Infinity; for (let i = r.a; i <= r.b; i++) { lo = Math.min(lo, A[i]); hi = Math.max(hi, A[i]); }
  // 고도는 최소 20m 폭으로, 속도는 0부터
  const room = key === 'v' ? hi || 1 : Math.max(hi - lo, 20), low = key === 'v' ? 0 : (lo + hi - room) / 2;
  const y = v => H - 5 - (v - low) / room * (H - 12), n = Math.max(2, Math.round(W / 2)), goal = [];
  for (let i = 0; i <= n; i++) goal.push(y(Gpx.at(T, x0 + len * i / n)[key]));
  const ticks = cur ? '' : T.stops.slice(1, -1).map(s => { const x = (T.d[s.i] - x0) / len * W; return `<line x1="${x}" x2="${x}" y1="${H - 5}" y2="${H}" stroke="${ink}" stroke-width="1.5"/>`; }).join('');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-label', SERIES[key].label);
  svg.innerHTML = `<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="${ink}" stroke-width="2.4"/></pattern></defs>
    <path id="area" fill="url(#hatch)" opacity=".28"/><path id="edge" fill="none" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><path d="M0 ${H}H${W}" stroke="${ink}" stroke-width="1.5"/>${ticks}
    <g id="cur" visibility="hidden"><path d="M0 0V${H}" stroke="${GO}" stroke-width="1.5"/><circle r="4.5" fill="${GO}" stroke="var(--bg)" stroke-width="2"/></g>`;
  const paint = ys => { shape = ys; const p = ys.map((v, i) => (i ? 'L' : 'M') + (W * i / n).toFixed(1) + ' ' + v.toFixed(1)).join(''); $('edge').setAttribute('d', p); $('area').setAttribute('d', `${p}L${W} ${H}L0 ${H}Z`); };
  geo = { W, x0, len, y, lo, hi, key }; seek(pos);
  if (!from || from.length !== goal.length || calm.matches) return paint(goal);
  const t0 = performance.now();
  const step = now => { const k = Math.min(1, Math.max(0, now - t0) / 380), e = 1 - (1 - k) ** 4; paint(goal.map((g, i) => from[i] + (g - from[i]) * e)); if (k < 1) morph = requestAnimationFrame(step); };
  step(t0);
}
$('graph').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === graphNow()) return; graph = b.dataset.v; Store.ls.set('graph', graph); setSeg($('graph'), graph); chart(shape); };
function seek(x) {
  pos = x; const g = geo && $('cur');
  if (x == null) { TrackMap.cursor(null); if (g) { g.setAttribute('visibility', 'hidden'); $('readout').textContent = SERIES[geo.key].idle(geo.lo, geo.hi); } return; }
  const q = Gpx.at(T, x); TrackMap.cursor(q.ll); $('clock').textContent = q.t ? clock(q.t) : dist(x / 1000);
  if (!g) return;
  g.setAttribute('visibility', 'visible'); g.setAttribute('transform', `translate(${(x - geo.x0) / geo.len * geo.W} 0)`); g.querySelector('circle').setAttribute('cy', geo.y(q[geo.key]));
  $('readout').innerHTML = `${dist((x - geo.x0) / 1000)}${q.t ? ' · ' + clock(q.t) : ''} · <b>${SERIES[geo.key].unit(q[geo.key])}</b>`;
}
{
  const svg = $('chart'), to = e => { if (!geo) return; const b = svg.getBoundingClientRect(); seek(geo.x0 + Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * geo.len); };
  svg.addEventListener('pointerdown', to); svg.addEventListener('pointermove', to);
  ['pointerleave', 'pointercancel'].forEach(k => svg.addEventListener(k, () => { if (!playing && !$('play').classList.contains('wide')) seek(null); }));
  const chartSize = new ResizeObserver(() => chart()); chartSize.observe(svg);
}

/* 재생: 멈춤, 이어가기, 그래프를 짚어 옮기기 모두 가능 */
let playing = 0, prev = 0;
function setPlay(on) { $('play').classList.toggle('on', on); $('play').setAttribute('aria-label', on ? '멈춤' : '경로 재생'); }
function tick(now) {
  const r = scopeOf(), a = T.d[r.a], len = T.d[r.b] - a, D = Math.min(40, 10 + len / 700) * 1000;
  const x = pos + Math.min(100, now - prev) / D * len; prev = now;
  if (x >= a + len) { stopPlay(); return; }
  seek(x); playing = requestAnimationFrame(tick);
}
function stopPlay() { cancelAnimationFrame(playing); playing = 0; setPlay(false); $('play').classList.remove('wide'); seek(null); }
$('play').onclick = () => {
  if (!T) return;
  if (playing) { cancelAnimationFrame(playing); playing = 0; setPlay(false); return; }
  if (pos == null) seek(T.d[scopeOf().a]);
  $('play').style.setProperty('--w', $('clock').scrollWidth + 2 + 'px'); $('play').classList.add('wide'); setPlay(true); prev = performance.now(); playing = requestAnimationFrame(tick);
};

/* 지금 보이는 지도를 그대로 그림으로 */
$('png').onclick = async () => {
  const b = $('png'); b.disabled = true;
  try {
    const url = URL.createObjectURL(await TrackMap.image()), a = document.createElement('a');
    a.href = url; a.download = file.name.replace(/[\\/:*?"<>|]/g, '_') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  } catch (e) { toast('그림을 만들지 못했어요'); }
  b.disabled = false;
};

/* 파일 */
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function build(text, fname) {
  const t = Gpx.analyse(Gpx.parse(text));
  return { t, f: { id: newId(), name: t.name || fname.replace(/\.gpx$/i, ''), text, km: t.all.km, time: t.T ? t.T[0] : 0, order: files.length ? Math.max(...files.map(f => f.order)) + 1 : 0 } };
}
function show(f, t) {
  try { t = t || Gpx.analyse(Gpx.parse(f.text)); } catch (e) { toast(e.message); return; }
  stopPlay(); file = f; T = t; cur = 0; lastLeg = 1; Store.ls.set('last', f.id); drawUI(); drawMap(true);
}
async function take(list) {
  let last = null, bad = 0, msg = '';
  for (const x of list) {
    try { const text = await x.text(), same = files.find(f => f.text === text); if (same) { last = { f: same }; continue; }
      last = build(text, x.name); files.push(last.f); Store.put(last.f); } catch (e) { bad++; msg = e.message; }
  }
  if (bad) toast(bad === 1 ? msg : `${bad}개 파일을 읽을 수 없어요`);
  if (last) { closeSheet(); show(last.f, last.t); }
}
const choose = () => $('file').click();
$('file').onchange = e => { const l = [...e.target.files]; e.target.value = ''; take(l); };
$('open').onclick = $('add').onclick = $('empty').onclick = choose;
let depth = 0; const hasFile = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (hasFile(e)) { depth++; $('drop').classList.add('on'); } });
addEventListener('dragleave', e => { if (hasFile(e) && --depth <= 0) { depth = 0; $('drop').classList.remove('on'); } });
addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!hasFile(e)) return; e.preventDefault(); depth = 0; $('drop').classList.remove('on'); take([...e.dataTransfer.files]); });

/* 알림과 되돌리기 */
let toastT = 0, undo = null;
function toast(msg, back) { clearTimeout(toastT); $('toastTxt').textContent = msg; undo = back || null; $('undo').hidden = !back; $('toast').classList.add('on'); toastT = setTimeout(() => $('toast').classList.remove('on'), back ? 6000 : 3500); }
$('undo').onclick = () => { $('toast').classList.remove('on'); if (undo) undo(); undo = null; };

/* 내 경로 */
let sort = Store.ls.get('sort') || 'own';
const order = { own: (a, b) => a.order - b.order, date: (a, b) => b.time - a.time, dist: (a, b) => b.km - a.km, name: (a, b) => a.name.localeCompare(b.name, 'ko') };
const items = () => [...$('files').children];
// 자리 바꿈: 지금 보이는 위치에서 새 위치로 이어서 움직인다
function flip(change, skip) {
  const was = new Map(items().map(li => [li, li.getBoundingClientRect().top])); change();
  if (!calm.matches) items().forEach(li => { li !== skip && li.getAnimations().forEach(a => a.id === 'flip' && a.cancel()); const o = was.get(li); if (o == null || li === skip) return; const dy = o - li.getBoundingClientRect().top; if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: EASE, id: 'flip' }); });
}
function fileRow(f) {
  const li = document.createElement('li'); li.dataset.id = f.id; li.classList.toggle('on', f === file);
  li.innerHTML = `<button class="grip" aria-label="순서 옮기기 (위아래 화살표)"><svg viewBox="0 0 16 16"><path d="M3 5.5H13M3 10.5H13"/></svg></button><button class="pick"><b>${esc(f.name)}</b><span>${f.time ? day(f.time) + ' · ' : ''}${dist(f.km)}</span></button><button class="del" aria-label="지우기"><svg viewBox="0 0 16 16"><path d="M4 4L12 12M12 4L4 12"/></svg></button>`;
  return li;
}
function drawFiles() { files.sort(order[sort]); $('files').replaceChildren(...files.map(fileRow)); }
const keepOrder = () => { sort = 'own'; Store.ls.set('sort', sort); setSeg($('sort'), sort); items().forEach((li, i) => { const f = files.find(f => f.id === li.dataset.id); if (f.order !== i) { f.order = i; Store.put(f); } }); files.sort(order.own); };
$('sort').onclick = e => { const b = e.target.closest('button'); if (!b) return; sort = b.dataset.v; Store.ls.set('sort', sort); setSeg($('sort'), sort); files.sort(order[sort]); flip(() => files.forEach(f => { const li = items().find(l => l.dataset.id === f.id); if (li) $('files').append(li); })); };
const fold = (li, open) => { if (calm.matches) return Promise.resolve(); const h = li.offsetHeight + 'px', k = [{ height: h, opacity: 1 }, { height: 0, opacity: 0 }]; return li.animate(open ? k.reverse() : k, { duration: 240, easing: EASE }).finished.catch(() => {}); };
function remove(f, li) {
  const at = files.indexOf(f), was = f === file; files.splice(at, 1); Store.del(f.id);
  fold(li).then(() => li.remove());
  if (was) { const n = files[Math.min(at, files.length - 1)]; if (n) show(n); else { stopPlay(); file = T = null; cur = 0; drawUI(); drawMap(); } items().forEach(l => l.classList.toggle('on', file && l.dataset.id === file.id)); }
  toast('경로를 지웠어요', () => { files.push(f); files.sort(order[sort]); Store.put(f);
    const row = fileRow(f), live = items().filter(l => files.some(x => x.id === l.dataset.id) && l.dataset.id !== f.id); $('files').insertBefore(row, live[files.indexOf(f)] || null); fold(row, true); if (was) { show(f); items().forEach(l => l.classList.toggle('on', l === row)); } });
}
$('files').onclick = e => { const li = e.target.closest('li'); if (!li) return; const f = files.find(f => f.id === li.dataset.id); if (!f) return; if (e.target.closest('.del')) remove(f, li); else if (e.target.closest('.pick')) { closeSheet(); if (f !== file) show(f); } };
$('files').addEventListener('keydown', e => { const g = e.target.closest('.grip'); if (!g || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); const li = g.closest('li'), to = e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling; if (!to) return; flip(() => e.key === 'ArrowUp' ? to.before(li) : to.after(li)); keepOrder(); g.focus(); });
$('files').addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if (!g || e.button) return; e.preventDefault(); g.focus({ preventScroll: true });
  const li = g.closest('li'), grab = e.clientY - li.getBoundingClientRect().top; let dy = 0, changed = false; li.classList.add('lift'); g.setPointerCapture(e.pointerId);
  const home = () => li.getBoundingClientRect().top - dy;
  const put = y => { dy = y - grab - home(); li.style.transform = `translateY(${dy}px)`; };
  const move = v => {
    put(v.clientY); const mid = v.clientY - grab + li.offsetHeight / 2;
    const top = home(), h = li.offsetHeight, up = li.previousElementSibling, dn = li.nextElementSibling;
    if (up && mid < top) { flip(() => li.after(up), li); changed = true; } else if (dn && mid > top + h) { flip(() => li.before(dn), li); changed = true; } else return;
    put(v.clientY);
  };
  const end = () => { g.removeEventListener('pointermove', move); li.classList.remove('lift'); li.style.transform = ''; if (dy && !calm.matches) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: EASE }); if (changed) keepOrder(); };
  g.addEventListener('pointermove', move); g.addEventListener('lostpointercapture', end, { once: true });
});
function openSheet() { drawFiles(); $('scrim').inert = false; $('scrim').classList.add('open'); setSeg($('sort'), sort); $('sort').hidden = files.length < 2; if (files.length > 1) setSeg($('sort'), sort); $('close').focus({ preventScroll: true }); }
function closeSheet() { if ($('scrim').inert) return; $('scrim').classList.remove('open'); $('scrim').inert = true; $('scope').focus({ preventScroll: true }); }
$('scope').onclick = openSheet; $('close').onclick = closeSheet; $('scrim').addEventListener('click', e => { if (e.target === $('scrim')) closeSheet(); });

/* 화면 조작 */
$('mode').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.v === 'all' ? 0 : cur || Math.min(lastLeg, T.legs.length)); };
$('prev').onclick = () => go(cur - 1); $('next').onclick = () => go(cur + 1);
function toggleStop(li, on = !li.classList.contains('open')) { document.querySelectorAll('#list .open').forEach(x => { if (x !== li) { x.classList.remove('open'); x.setAttribute('aria-expanded', false); } }); li.classList.toggle('open', on); li.setAttribute('aria-expanded', on); }
function act(li) {
  if (li.dataset.leg) return go(+li.dataset.leg);
  if (li.dataset.k) { const on = !li.classList.contains('on'); document.querySelectorAll('#list .on').forEach(x => x.classList.remove('on')); if (on) { li.classList.add('on'); TrackMap.zoomTo(parts[li.dataset.k]); } else drawMap(); return; }
  if (li.dataset.i) { toggleStop(li); if (li.classList.contains('open')) TrackMap.fly(T.stops[li.dataset.i].ll); }
}
const L = $('list');
L.addEventListener('click', e => { const li = e.target.closest('li'); if (li && !e.target.closest('a')) act(li); });
L.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li')) { e.preventDefault(); act(e.target); } });
L.addEventListener('mouseover', e => { const li = e.target.closest('li'); TrackMap.mark(li && li.dataset.i ? +li.dataset.i : -1); const on = L.querySelector('.split.on'); TrackMap.hot(li && li.dataset.leg ? T.legs[li.dataset.leg - 1] : li && li.dataset.k ? parts[li.dataset.k] : on ? parts[on.dataset.k] : null); });
L.addEventListener('mouseleave', () => { TrackMap.mark(-1); const on = L.querySelector('.split.on'); TrackMap.hot(on ? parts[on.dataset.k] : null); L.style.setProperty('--lit', 0); });
TrackMap.onHover = id => { TrackMap.mark(id); if (cur) return; L.querySelectorAll('.stop').forEach(li => li.classList.toggle('on', +li.dataset.i === id)); };
TrackMap.onPick = id => { if (cur) return; const li = L.querySelector(`[data-i="${id}"]`); if (li) { toggleStop(li, true); li.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); } };

const cell = document.querySelector('.map-cell');
function setFull(on) {
  if (on === cell.classList.contains('full')) return; cell.classList.toggle('full', on); $('full').setAttribute('aria-label', on ? '전체화면 끝내기' : '전체화면');
  try { const q = on ? document.documentElement.requestFullscreen && document.documentElement.requestFullscreen() : document.fullscreenElement && document.exitFullscreen(); if (q) q.catch(() => {}); } catch (e) {}
}
$('full').onclick = () => setFull(!cell.classList.contains('full'));
let wasFs = false; document.addEventListener('fullscreenchange', () => { const fs = !!document.fullscreenElement; if (wasFs && !fs) setFull(false); wasFs = fs; });
document.addEventListener('keydown', e => {
  const open = !$('scrim').inert;
  if (e.key === 'Escape') return open ? closeSheet() : setFull(false);
  if (open || e.target.closest('#map')) return;
  if (e.key === 'ArrowLeft') go(cur - 1); if (e.key === 'ArrowRight') go(cur + 1);
});

/* 마우스: 아래 버튼은 살짝 끌려오고 목록은 은은하게 밝아진다 */
if (matchMedia('(hover:hover)').matches && !calm.matches) {
  document.querySelectorAll('.link,.scope').forEach(b => {
    b.addEventListener('pointermove', e => { if (b.disabled) return; const r = b.getBoundingClientRect(); b.style.translate = `${(e.clientX - r.left - r.width / 2) * .08}px ${(e.clientY - r.top - r.height / 2) * .14}px`; });
    b.addEventListener('pointerleave', () => { if (b.style.translate) { b.animate([{ translate: b.style.translate }, { translate: '0 0' }], { duration: 300, easing: EASE }); b.style.translate = ''; } });
  });
  L.addEventListener('pointermove', e => { const r = L.getBoundingClientRect(); L.style.setProperty('--mx', e.clientX - r.left + 'px'); L.style.setProperty('--my', e.clientY - r.top + 'px'); L.style.setProperty('--lit', 1); });
}
const relayout = () => { if (T) { setSeg($('mode'), cur ? 'leg' : 'all'); setSeg($('graph'), graphNow() || 'ele'); } if (!$('scrim').inert) setSeg($('sort'), sort); };
addEventListener('resize', relayout); document.fonts.ready.then(relayout);

TrackMap.base.catch(() => toast('바탕 지도를 불러오지 못했어요'));
(async () => {
  files = await Store.all();
  files.sort(order[sort]); const f = files.find(f => f.id === Store.ls.get('last')) || files[0];
  if (f) show(f); else drawUI();
})();
}
