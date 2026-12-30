// GPX 읽기와 구간 나누기. 화면과 무관한 계산만 둔다.
const Gpx = (() => {
  const R = 6371008.8, rad = Math.PI / 180;
  function dist(a, b) {
    const s = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function parse(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('GPX 파일을 읽을 수 없어요');
    const all = (el, tag) => [...el.getElementsByTagNameNS('*', tag)];
    const child = (el, tag) => { const c = [...el.children].find(x => x.localName === tag); return c ? c.textContent.trim() : ''; };
    const point = el => {
      const e = child(el, 'ele'), t = Date.parse(child(el, 'time'));
      return { lat: parseFloat(el.getAttribute('lat')), lon: parseFloat(el.getAttribute('lon')),
        ele: e !== '' && isFinite(e) ? +e : null, t: isNaN(t) ? null : t };
    };
    const valid = p => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
    let parts = all(doc, 'trkseg').map(s => all(s, 'trkpt').map(point).filter(valid)).filter(s => s.length);
    if (!parts.length) parts = all(doc, 'rte').map(s => all(s, 'rtept').map(point).filter(valid)).filter(s => s.length);
    if (parts.reduce((n, s) => n + s.length, 0) < 2) throw new Error('경로가 없는 파일이에요');
    const pts = [];
    parts.forEach((s, k) => s.forEach((p, i) => { p.brk = k > 0 && i === 0; pts.push(p); }));
    const holder = all(doc, 'trk')[0] || all(doc, 'rte')[0], meta = all(doc, 'metadata')[0];
    return { name: (holder && child(holder, 'name')) || (meta && child(meta, 'name')) || '', pts,
      wpts: all(doc, 'wpt').map(w => ({ ...point(w), name: child(w, 'name') })).filter(valid) };
  }

  // 빠진 값은 이웃 값으로 채운다. 아예 없으면 null
  function fill(v) {
    if (v.every(x => x == null)) return null;
    let last = v.find(x => x != null);
    return v.map(x => x == null ? last : (last = x));
  }

  // 반경 RAD 안에 minMs 이상 머문 곳
  const RAD = 30;
  function findStays(p, T, d, minMs) {
    const out = [], n = p.length;
    for (let i = 0; i < n - 1;) {
      let j = i;
      while (j + 1 < n && dist(p[i], p[j + 1]) <= RAD) j++;
      if (j > i && T[j] - T[i] >= minMs) {
        const q = out[out.length - 1];
        if (q && d[i] - d[q.b] < 60 && dist(p[q.b], p[i]) < 60) q.b = j; else out.push({ a: i, b: j });
        i = j;
      } else i++;
    }
    return out;
  }

  function analyse(track) {
    const p = track.pts, n = p.length;
    const d = new Array(n).fill(0);
    for (let i = 1; i < n; i++) d[i] = d[i - 1] + (p[i].brk ? 0 : dist(p[i - 1], p[i]));
    const known = p.filter(q => q.t != null).length;
    let T = known > n * .5 ? fill(p.map(q => q.t)) : null;
    if (T) { T = T.slice(); for (let i = 1; i < n; i++) if (T[i] < T[i - 1]) T[i] = T[i - 1]; if (T[n - 1] === T[0]) T = null; }
    const E = fill(p.map(q => q.ele));

    let stays = [];
    if (T) for (let min = 3; ; min *= 1.6) { stays = findStays(p, T, d, min * 6e4); if (stays.length <= 18 || min > 600) break; }

    // 머문 곳 안에서도 실제로 멈춘 순간만 멈춤으로 보고, 앞뒤로 움직인 부분은 잘라낸다
    const still = new Uint8Array(n);
    stays.forEach(s => {
      let first = -1, last = -1;
      for (let k = s.a + 1; k <= s.b; k++) if ((d[k] - d[k - 1]) / Math.max(1, T[k] - T[k - 1]) * 1000 < .3) { still[k] = 1; if (first < 0) first = k; last = k; }
      if (first > 0) { s.a = first - 1; s.b = last; }
    });

    // 지점: 출발, 머문 곳(파일 안 끊긴 곳 포함), 도착
    const stops = [{ a: 0, b: 0, i: 0 }];
    let endStay = null;
    stays.forEach(s => {
      if (d[s.a] < 40) { stops[0].b = s.b; return; }
      if (d[n - 1] - d[s.b] < 40) { if (!endStay) endStay = s; return; }
      let i = s.a, g = -1;
      for (let k = s.a + 1; k <= s.b; k++) if (T[k] - T[k - 1] > g) { g = T[k] - T[k - 1]; i = k; }
      stops.push({ a: s.a, b: s.b, i });
    });
    const end = endStay ? { a: endStay.a, b: n - 1, i: n - 1 } : { a: n - 1, b: n - 1, i: n - 1 };
    p.forEach((q, k) => { if (q.brk && k > 1 && k < n - 1 && !stops.concat(end).some(s => k >= s.a - 1 && k <= s.b + 1)) stops.push({ a: k - 1, b: k, i: k }); });
    stops.sort((x, y) => x.i - y.i);
    stops.push(end);

    // 이동 시간과 고도 합은 멈춘 동안의 값을 뺀다 (기압 고도가 흘러가기 때문)
    const mt = new Array(n).fill(0), up = new Array(n).fill(0), dn = new Array(n).fill(0);
    let ref = E ? E[0] : 0;
    for (let k = 1; k < n; k++) {
      mt[k] = mt[k - 1] + (T && !still[k] && !p[k].brk ? T[k] - T[k - 1] : 0);
      up[k] = up[k - 1]; dn[k] = dn[k - 1];
      if (!E) continue;
      if (still[k] || p[k].brk) { ref += E[k] - E[k - 1]; continue; }
      const h = E[k] - ref;
      if (h >= 3) { up[k] += h; ref = E[k]; } else if (h <= -3) { dn[k] -= h; ref = E[k]; }
    }

    // 1분 평균 속도가 시속 8km를 넘으면 빠른 길. 150m가 안 되는 토막은 앞에 붙인다
    const kind = new Uint8Array(n);
    if (T) {
      let a = 0, b = 0;
      for (let k = 0; k < n; k++) {
        while (mt[k] - mt[a] > 3e4) a++;
        while (b < n - 1 && mt[b] - mt[k] < 3e4) b++;
        const dt = mt[b] - mt[a];
        kind[k] = dt > 0 && (d[b] - d[a]) / dt * 3600 > 8 ? 1 : 0;
      }
      let runs = [];
      for (let k = 0; k < n; k++) { const r = runs[runs.length - 1]; if (r && r.k === kind[k]) r.b = k; else runs.push({ k: kind[k], a: k, b: k }); }
      runs.forEach((r, x) => { if (x && d[r.b] - d[r.a] < 150) r.k = runs[x - 1].k; });
      runs.forEach(r => kind.fill(r.k, r.a, r.b + 1));
    }

    stops.forEach((s, k) => {
      s.ll = [p[s.i].lon, p[s.i].lat]; s.ele = E ? E[s.a] : null;
      s.in = T ? T[s.a] : null; s.out = T ? T[s.b] : null;
      const w = track.wpts.filter(w => w.name).map(w => [dist(w, p[s.i]), w.name]).sort((x, y) => x[0] - y[0])[0];
      s.name = w && w[0] < 60 ? w[1] : k === 0 ? '출발' : k === stops.length - 1 ? '도착' : '';
    });
    const t = { ...track, d, T, E, mt, up, dn, kind, stops };
    t.legs = stops.slice(1).map((s, k) => range(t, stops[k].i, s.i));
    t.all = range(t, 0, n - 1);
    return t;
  }

  function range(t, a, b) {
    const km = (t.d[b] - t.d[a]) / 1000, ms = t.mt[b] - t.mt[a];
    return { a, b, km, ms, up: t.up[b] - t.up[a], dn: t.dn[b] - t.dn[a], kmh: ms > 0 ? km / (ms / 36e5) : 0 };
  }

  // 거리 x(m)가 놓인 곳. 점 사이는 이어서 계산
  function at(t, x) {
    let lo = 0, hi = t.d.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t.d[m] <= x) lo = m; else hi = m; }
    const w = t.d[hi] > t.d[lo] ? Math.max(0, Math.min(1, (x - t.d[lo]) / (t.d[hi] - t.d[lo]))) : 0;
    const mix = (u, v) => u + (v - u) * w, p = t.pts[lo], q = t.pts[hi];
    return { i: lo, x, ll: [mix(p.lon, q.lon), mix(p.lat, q.lat)], ele: t.E && mix(t.E[lo], t.E[hi]), t: t.T && mix(t.T[lo], t.T[hi]) };
  }

  // 1km(긴 길은 5, 10km…)마다 끊은 기록
  function splits(t, r) {
    const step = [1, 5, 10, 25, 50, 100, 500].find(s => r.km / s <= 40) || 1000, out = [];
    let a = r.a;
    for (let k = 1; a < r.b; k++) {
      const goal = t.d[r.a] + k * step * 1000;
      let b = a + 1;
      while (b < r.b && t.d[b] < goal) b++;
      if (b === r.b && out.length && t.d[b] - t.d[a] < 50) { const q = out[out.length - 1]; Object.assign(q, range(t, q.a, b)); break; }
      out.push({ ...range(t, a, b), from: (k - 1) * step, step });
      a = b;
    }
    return out;
  }
  return { parse, analyse, splits, at, dist };
})();
