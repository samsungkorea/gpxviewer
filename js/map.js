// 지도 그리기. 바탕은 OpenFreeMap 벡터 타일
const TrackMap = (() => {
  const NAVY = '#1b2f45', GO = '#e8593b', FC = f => ({ type: 'FeatureCollection', features: f }), empty = FC([]);
  const line = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
  const dot = (coordinates, properties = {}, id) => ({ type: 'Feature', id, properties, geometry: { type: 'Point', coordinates } });
  const box = document.getElementById('map');
  const calm = matchMedia('(prefers-reduced-motion:reduce)');

  function baseLayers() {
    const s = { source: 'base' }, W = (a, ...z) => ['interpolate', ['exponential', 1.4], ['zoom'], ...z];
    const cls = (k, ...v) => ['in', ['get', k], ['literal', v]], round = { 'line-cap': 'round', 'line-join': 'round' };
    const name = ['coalesce', ['get', 'name:ko'], ['get', 'name']];
    const road = (id, minzoom, filter, w) => ({ id, type: 'line', ...s, 'source-layer': 'transportation', minzoom, filter, layout: round, paint: { 'line-color': '#fff', 'line-width': w } });
    const area = (id, layer, filter, color) => ({ id, type: 'fill', ...s, 'source-layer': layer, ...(filter && { filter }), paint: { 'fill-color': color } });
    return [
      area('urban', 'landuse', cls('class', 'residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail', 'railway', 'school', 'university', 'hospital', 'cemetery', 'quarter'), '#f8f9f9'),
      { ...area('park', 'park', null, '#cfdcc6'), maxzoom: 12 },
      area('wood', 'landcover', cls('class', 'wood'), '#dbe5d4'),
      area('landuse-park', 'landuse', cls('class', 'park', 'garden', 'playground', 'pitch', 'stadium'), '#cfdcc6'),
      area('landcover-park', 'landcover', cls('subclass', 'park', 'garden', 'recreation_ground', 'village_green'), '#cfdcc6'),
      area('water', 'water', null, '#b3ccd6'),
      { id: 'waterway', type: 'line', ...s, 'source-layer': 'waterway', paint: { 'line-color': '#b3ccd6', 'line-width': W(0, 8, .5, 14, 3) } },
      // 줌 13 타일에는 작은 건물이 빠져 있어, 넓은 화면에서도 줌 14 타일을 쓴다
      { id: 'building', type: 'fill', source: 'bld', 'source-layer': 'building', minzoom: 12, paint: { 'fill-color': '#c7cfd4', 'fill-outline-color': ['interpolate', ['linear'], ['zoom'], 12.5, '#c7cfd4', 14, '#95a2ab'] } },
      { ...road('path', 13.5, cls('class', 'path'), W(0, 13.5, .5, 17, 3)), paint: { 'line-color': '#fff', 'line-opacity': .8, 'line-width': W(0, 13.5, .5, 17, 3) } },
      road('road-local', 12, cls('class', 'minor', 'service', 'street', 'residential', 'track'), W(0, 12, .6, 14, 2.2, 17, 9)),
      road('road-arterial', 8, cls('class', 'secondary', 'tertiary'), W(0, 8, .5, 12, 1.6, 14, 4, 17, 14)),
      road('road-major', 4, cls('class', 'motorway', 'trunk', 'primary'), W(0, 5, .6, 10, 2, 14, 6, 17, 18)),
      { id: 'place', type: 'symbol', ...s, 'source-layer': 'place', filter: cls('class', 'city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood'),
        layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': ['match', ['get', 'class'], 'city', 15, 'town', 13.5, 12], 'text-padding': 12, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
        paint: { 'text-color': '#74828d', 'text-halo-color': '#f8f9f9', 'text-halo-width': 1.6 } },
      { id: 'station', type: 'symbol', ...s, 'source-layer': 'poi', minzoom: 13, filter: ['all', ['==', ['get', 'class'], 'railway'], cls('subclass', 'station', 'subway')],
        layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-padding': 8 },
        paint: { 'text-color': '#74828d', 'text-halo-color': '#f8f9f9', 'text-halo-width': 1.6 } }
    ];
  }

  const map = new maplibregl.Map({ container: 'map', center: [127.8, 36.2], zoom: 5.6, maxZoom: 18, attributionControl: false,
    style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f1f3f3' } }] },
    localIdeographFontFamily: "TripMap,'Apple SD Gothic Neo','Malgun Gothic',sans-serif" });
  map.touchZoomRotate.disableRotation(); map.dragRotate.disable();
  // 라틴 글자와 숫자도 화면 글꼴로 그린다
  if (map.style && map.style.glyphManager) map.style.glyphManager._doesCharSupportLocalGlyph = () => true;
  map.on('error', e => console.warn('map', e.error && e.error.message));

  let api, track = null, view = null, moved = false, ready = false, stopPts = [];
  map.on('movestart', e => { if (e.originalEvent) moved = true; });

  const width = (a, b, c, d) => ['interpolate', ['linear'], ['zoom'], 8, a, 11, b, 14, c, 17, d];
  const fontReady = Promise.race([document.fonts.load('650 24px TripMap', '가A1'), document.fonts.load('700 12px TripSans', '1'), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
  const loaded = new Promise(r => map.once('load', r)).then(() => fontReady).then(() => document.fonts.load('700 12px TripSans', '1')).catch(() => {}).then(() => {
    ['route', 'rest', 'hot', 'lead', 'stops', 'kms', 'cursor'].forEach(id => map.addSource(id, { type: 'geojson', data: empty, ...(id === 'route' && { tolerance: .05 }) }));
    const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.scale(2, 2);
    x.strokeStyle = '#fff'; x.lineWidth = 2.6; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(8, 6); x.lineTo(12.5, 10); x.lineTo(8, 14); x.stroke();
    map.addImage('chev', x.getImageData(0, 0, 40, 40), { pixelRatio: 4 });
    const layout = { 'line-cap': 'round', 'line-join': 'round' }, solid = ['!=', ['get', 'k'], 2];
    const label = (size, extra) => ({ 'text-font': ['Noto Sans Bold'], 'text-size': size, ...extra });
    [
      { id: 'rest', type: 'line', source: 'rest', layout, paint: { 'line-color': NAVY, 'line-opacity': .28, 'line-width': width(1.4, 2, 3, 5) } },
      { id: 'route-casing', type: 'line', source: 'route', filter: solid, layout, paint: { 'line-color': '#fff', 'line-width': width(4, 5.6, 7.6, 11) } },
      { id: 'route', type: 'line', source: 'route', filter: solid, layout, paint: { 'line-color': NAVY, 'line-width': width(2, 3, 4.4, 7) } },
      { id: 'route-gap', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 2], paint: { 'line-color': NAVY, 'line-width': 1.6, 'line-dasharray': [2, 2.4], 'line-opacity': .7 } },
      { id: 'hot', type: 'line', source: 'hot', layout, paint: { 'line-color': '#f2b632', 'line-width': width(3.4, 4.6, 6.4, 9) } },
      { id: 'route-dir', type: 'symbol', source: 'route', minzoom: 12.5, filter: solid, layout: { 'symbol-placement': 'line', 'symbol-spacing': 115, 'icon-image': 'chev', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, .85, 17, 1.4], 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      { id: 'kms', type: 'circle', source: 'kms', paint: { 'circle-radius': 3.6, 'circle-color': '#fff', 'circle-stroke-color': NAVY, 'circle-stroke-width': 1.8 } },
      { id: 'kms-lab', type: 'symbol', source: 'kms', layout: label(12, { 'text-field': ['get', 'name'], 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': .7 }), paint: { 'text-color': '#14202b', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
      { id: 'lead', type: 'line', source: 'lead', paint: { 'line-color': NAVY, 'line-width': 1.2, 'line-opacity': .55 } },
      { id: 'stops-lab', type: 'symbol', source: 'stops', layout: label(13, { 'text-field': ['get', 'name'], 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1, 'text-justify': 'auto', 'text-padding': 3 }), paint: { 'text-color': '#14202b', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } },
      { id: 'stops', type: 'symbol', source: 'stops', layout: { 'icon-image': ['get', 'b'], 'icon-allow-overlap': true, 'icon-padding': 1 } },
      { id: 'stops-hl', type: 'symbol', source: 'stops', filter: ['==', ['id'], -1], layout: { 'icon-image': ['get', 'b'], 'icon-size': 1.45, 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      { id: 'stops-hit', type: 'circle', source: 'stops', paint: { 'circle-radius': 16, 'circle-opacity': 0 } },
      { id: 'cursor', type: 'circle', source: 'cursor', paint: { 'circle-radius': 7, 'circle-color': GO, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } }
    ].forEach(l => map.addLayer(l));
    map.on('zoomend', spread); map.on('moveend', spread);
    map.on('mouseenter', 'stops-hit', e => { map.getCanvas().style.cursor = 'pointer'; api.onHover && api.onHover(e.features[0].id); });
    map.on('mouseleave', 'stops-hit', () => { map.getCanvas().style.cursor = ''; api.onHover && api.onHover(-1); });
    map.on('click', 'stops-hit', e => api.onPick && api.onPick(e.features[0].id));
    ready = true; if (view) draw(true);
  });

  // 타일 주소는 배포 때마다 바뀌므로 먼저 받아온다. 실패해도 경로는 보인다
  const base = Promise.all([fetch('https://tiles.openfreemap.org/planet').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }), loaded]).then(([j]) => {
    map.addSource('base', { type: 'vector', tiles: j.tiles, minzoom: j.minzoom || 0, maxzoom: j.maxzoom || 14 });
    map.addSource('bld', { type: 'vector', tiles: j.tiles, minzoom: 14, maxzoom: 14 }); map.getSource('bld').tileSize = 128;
    baseLayers().forEach(l => map.addLayer(l, 'rest'));
  });

  const BH = 16;
  function badge(n) {
    const id = 'b' + n; if (map.hasImage(id)) return id;
    const Z = 4, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = BH * Z; x.scale(Z, Z);
    const disc = (r, f) => { x.beginPath(); x.arc(BH / 2, BH / 2, r, 0, 7); x.fillStyle = f; x.fill(); };
    disc(BH / 2, '#fff'); disc(BH / 2 - 1.2, NAVY);
    x.font = '700 10px TripSans,sans-serif'; x.textAlign = 'center'; const m = x.measureText(n);
    x.fillStyle = '#fff'; x.fillText(n, BH / 2, BH / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    map.addImage(id, x.getImageData(0, 0, c.width, c.height), { pixelRatio: Z }); return id;
  }
  // 겹친 번호를 서로 밀어낸다
  function spread() {
    if (!ready || !view) return;
    const p = stopPts.map(s => { const q = map.project(s.ll); return { x: q.x, y: q.y, ox: q.x, oy: q.y }; }), need = BH + 1.5, lead = [];
    for (let k = 0, mv = true; k < 80 && mv; k++) {
      mv = false;
      for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
        const a = p[i], b = p[j], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); if (l >= need) continue;
        const ux = l < .01 ? 0 : dx / l, uy = l < .01 ? 1 : dy / l, m = (need - l) / 2 + .1;
        a.x -= ux * m; a.y -= uy * m; b.x += ux * m; b.y += uy * m; mv = true;
      }
    }
    map.getSource('stops').setData(FC(stopPts.map((s, i) => {
      const q = p[i], off = Math.hypot(q.x - q.ox, q.y - q.oy), at = off > 1 ? map.unproject([q.x, q.y]).toArray() : s.ll;
      if (off > 7) lead.push(line([s.ll, at]));
      return dot(at, { b: badge(String(s.n)), name: s.name }, s.id);
    })));
    map.getSource('lead').setData(FC(lead));
  }

  const coords = (a, b) => track.pts.slice(a, b + 1).map(p => [p.lon, p.lat]);
  function lines(a, b) {
    const out = []; let s = a;
    const cut = e => { if (e > s) out.push(line(coords(s, e), { k: 0 })); s = e; };
    for (let i = a + 1; i <= b; i++) {
      if (track.pts[i].brk) { cut(i - 1); out.push(line(coords(i - 1, i), { k: 2 })); s = i; }
    }
    cut(b); return out;
  }
  const pad = () => { const w = box.clientWidth, h = box.clientHeight, p = Math.round(Math.min(w, h) * .09); return { top: p + 8, bottom: p + 20, left: p + 4, right: p + 24 }; };
  function fit(a, b, opt = {}) {
    const q = new maplibregl.LngLatBounds(); coords(a, b).forEach(c => q.extend(c));
    map.fitBounds(q, { padding: pad(), maxZoom: 16.5, duration: calm.matches ? 0 : 1000, ...opt });
  }
  function draw(instant) {
    if (!ready) return; moved = false; hot(null); mark(-1);
    if (!view) { ['route', 'rest', 'lead', 'stops', 'kms'].forEach(s => map.getSource(s).setData(empty)); return; }
    const { a, b, part } = view;
    map.getSource('rest').setData(part ? FC([line(coords(0, track.pts.length - 1))]) : empty);
    map.getSource('route').setData(FC(lines(a, b)));
    map.getSource('kms').setData(FC(view.kms.map(k => dot(k.ll, { name: k.name }))));
    stopPts = view.stops; spread();
    fit(a, b, instant ? { duration: 0 } : {});
  }
  function hot(r) { if (ready) map.getSource('hot').setData(r ? FC([line(coords(r.a, r.b))]) : empty); }
  function mark(id) { if (ready) map.setFilter('stops-hl', ['==', ['id'], id]); }
  new ResizeObserver(() => { map.resize(); if (view && !moved) draw(true); }).observe(box);

  // 화면 구도는 그대로 두고 해상도만 잠시 올려 찍는다
  async function image() {
    await loaded; const w = box.clientWidth, h = box.clientHeight, was = map.getPixelRatio();
    const k = Math.max(was, Math.min(6, 2400 / Math.min(w, h), 4096 / Math.max(w, h)));
    const wait = (ev, ms) => new Promise(r => { const t = setTimeout(r, ms); map.once(ev, () => { clearTimeout(t); r(); }); });
    try {
      map.setPixelRatio(k); map.triggerRepaint(); await wait('idle', 12000);
      const c = document.createElement('canvas'), x = c.getContext('2d');
      await new Promise(r => { map.once('render', () => { const g = map.getCanvas(); c.width = g.width; c.height = g.height; x.drawImage(g, 0, 0); r(); }); map.triggerRepaint(); });
      const z = c.width / w, text = 'OpenFreeMap © OpenMapTiles © OpenStreetMap'; x.scale(z, z); x.font = '400 10.5px TripSans,sans-serif';
      const tw = x.measureText(text).width; x.fillStyle = 'rgba(248,250,251,.8)'; x.fillRect(w - tw - 14, h - 19, tw + 14, 19); x.fillStyle = '#4a5863'; x.fillText(text, w - tw - 7, h - 6);
      return await new Promise((r, no) => c.toBlob(b => b ? r(b) : no(new Error('png')), 'image/png'));
    } finally { map.setPixelRatio(was); }
  }

  return api = { map, base,
    show(t, v, instant) { track = t; view = v; draw(instant); },
    cursor(ll) { if (ready) map.getSource('cursor').setData(ll ? FC([dot(ll)]) : empty); },
    zoomTo(r) { moved = true; hot(r); fit(r.a, r.b); },
    fly(ll) { moved = true; map.flyTo({ center: ll, zoom: Math.max(map.getZoom(), 16), duration: calm.matches ? 0 : 900 }); },
    hot, mark, image };
})();
