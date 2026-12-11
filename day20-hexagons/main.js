/* global mapboxgl */
// #30DayMapChallenge · Day 20 · Hexagons — "What AI Drinks"

// ---------------------------------------------------------------- classes
const STRESS = [
  { v: 4, label: 'Extremely high', range: '>80%', color: '#d6fcf2' },
  { v: 3, label: 'High', range: '40–80%', color: '#6fd3c1' },
  { v: 2, label: 'Medium–high', range: '20–40%', color: '#2a9893' },
  { v: 1, label: 'Low–medium', range: '10–20%', color: '#1a6371' },
  { v: 0, label: 'Low', range: '<10%', color: '#123d4f' },
  { v: -1, label: 'Arid, low water use', range: '', color: '#4b4338' },
];
const GROUNDWATER = [
  { v: 3, label: 'Dropping fast', range: '4–8 cm/yr', color: '#a99bff' },
  { v: 2, label: 'Dropping', range: '2–4 cm/yr', color: '#6a5bd0' },
  { v: 1, label: 'Dropping slowly', range: '0–2 cm/yr', color: '#3a3f7c' },
  { v: 0, label: 'Stable or rising', range: '<0 cm/yr', color: '#24345a' },
  { v: -9999, label: 'No significant trend', range: '', color: '#1a202c' },
];
const MODES = {
  bws: {
    prop: 'c', classes: STRESS,
    note: 'Share of available surface and groundwater already withdrawn each year (baseline water stress).',
  },
  gtd: {
    prop: 'g', classes: GROUNDWATER,
    note: 'How fast the groundwater table is falling, 1990–2014 trend (groundwater table decline).',
  },
};
const STATUS_COLOR = { Operating: '#ffc04d', Expanding: '#ff8a3d', 'Under construction': '#ff4f8b' };
const STATUS_LABEL = { Operating: 'Operating', Expanding: 'Operating & expanding', 'Under construction': 'Under construction' };
const L48 = [[-124.8, 24.4], [-66.9, 49.4]];
const SWITCH_ZOOM = 5.6; // 70 km hexes below, 35 km above

const byV = (list) => Object.fromEntries(list.map((c) => [c.v, c]));
const STRESS_BY = byV(STRESS);
const GW_BY = byV(GROUNDWATER);

// ---------------------------------------------------------------- state
const state = {
  mode: 'bws',
  hidden: { bws: new Set(), gtd: new Set() },
  list: 'stressed',
};

// ---------------------------------------------------------------- helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fmtGW = (mw) => (mw / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtMW = (mw) => `${Math.round(mw).toLocaleString('en-US')} MW`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isMobile = () => matchMedia('(max-width: 720px)').matches;
const fmtMonth = (ym) => (ym ? new Date(`${ym}-01T00:00:00`).toLocaleString('en-US', { month: 'short', year: 'numeric' }) : '');

// circle radius ∝ √power, so area ∝ power. Same scale drives the size legend.
const R_MIN = 2.5, R_MAX = 15, SQRT_MAX = 55; // sqrt(3000 MW) ≈ 55
const radiusAt = (mw, k = 1) => (R_MIN + ((R_MAX - R_MIN) * Math.sqrt(mw)) / SQRT_MAX) * k;
const R_ZOOM = [[2, 0.5], [3, 0.95], [6, 1.6], [10, 2.4]]; // zoom → radius multiplier
const radiusExpr = (k) => ['*', k, ['+', R_MIN, ['*', (R_MAX - R_MIN) / SQRT_MAX, ['sqrt', ['get', 'peak_mw']]]]];

// dashed ring image (64 logical px, ring radius RING_R)
const RING_R = 28, RING_GAP = 6;
function ringImage() {
  const px = 128, c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  g.strokeStyle = '#f2f5f7'; g.lineWidth = 4; g.setLineDash([9, 7]);
  g.beginPath(); g.arc(px / 2, px / 2, RING_R * 2, 0, Math.PI * 2); g.stroke();
  return g.getImageData(0, 0, px, px);
}

function viewPadding() {
  if (isMobile()) return { top: 30, right: 20, bottom: Math.round(innerHeight * 0.5) + 10, left: 20 };
  const w = $('#panel').getBoundingClientRect().width;
  return { top: 40, right: 60, bottom: 40, left: w + 50 };
}

// ---------------------------------------------------------------- map
mapboxgl.accessToken = window.MAPBOX_TOKEN;
const map = new mapboxgl.Map({
  container: 'map',
  style: 'mapbox://styles/mapbox/standard',
  config: {
    basemap: {
      lightPreset: 'night',
      theme: 'monochrome',
      showPointOfInterestLabels: false,
      showTransitLabels: false,
      showPedestrianRoads: false,
      show3dObjects: false,
    },
  },
  projection: { name: 'albers', center: [-96, 37.5], parallels: [29.5, 45.5] },
  bounds: L48,
  fitBoundsOptions: { padding: viewPadding() },
  minZoom: 2,
  maxZoom: 12,
  hash: 'map',
  attributionControl: false,
});
map.addControl(new mapboxgl.AttributionControl({ compact: true, customAttribution: 'WRI Aqueduct 4.0 · Epoch AI' }), 'bottom-right');
map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
map.addControl(
  {
    onAdd() {
      const el = document.createElement('div');
      el.className = 'mapboxgl-ctrl mapboxgl-ctrl-group';
      el.innerHTML = '<button class="ctrl-home" type="button" title="Back to the Lower 48" aria-label="Back to the Lower 48"><span class="mapboxgl-ctrl-icon"></span></button>';
      el.firstChild.onclick = () => map.fitBounds(L48, { padding: viewPadding() });
      return el;
    },
    onRemove() {},
  },
  'top-right',
);

const data = (name) => fetch(`data/${name}.geojson`).then((r) => {
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
});
const dataPromise = Promise.all(['hex70', 'hex35', 'campuses', 'datacenters'].map(data));

map.on('load', async () => {
  const [hex70, hex35, campuses, datacenters] = await dataPromise;

  map.addSource('hex70', { type: 'geojson', data: hex70 });
  map.addSource('hex35', { type: 'geojson', data: hex35 });
  map.addSource('campuses', { type: 'geojson', data: campuses });
    map.addSource('datacenters', { type: 'geojson', data: datacenters });

  for (const [src, range] of [['hex70', { maxzoom: SWITCH_ZOOM }], ['hex35', { minzoom: SWITCH_ZOOM }]]) {
    map.addLayer({
      id: `${src}-fill`, type: 'fill', source: src, slot: 'middle', ...range,
      paint: { 'fill-color': fillColor(), 'fill-opacity': fillOpacity(), 'fill-opacity-transition': { duration: 250 }, 'fill-emissive-strength': 1 },
    });
    map.addLayer({
      id: `${src}-edge`, type: 'line', source: src, slot: 'middle', ...range,
      paint: { 'line-color': '#04070b', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.5, 8, 1.2], 'line-opacity': 0.75, 'line-emissive-strength': 1 },
    });
    map.addLayer({
      id: `${src}-hover`, type: 'line', source: src, slot: 'middle', ...range,
      paint: {
        'line-color': '#ffffff', 'line-width': 1.6,
        'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.9, 0],
        'line-emissive-strength': 1,
      },
    });
  }

  map.addLayer({
    id: 'datacenters', type: 'circle', source: 'datacenters', slot: 'top',
    layout: { visibility: 'none' },
    paint: {
      'circle-color': '#c6d2db', 'circle-opacity': 0.6,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.3, 8, 3],
      'circle-stroke-color': '#04070b', 'circle-stroke-width': 0.5, 'circle-emissive-strength': 1,
    },
  });

  map.addLayer({
    id: 'campuses', type: 'circle', source: 'campuses',
    paint: {
      'circle-color': ['match', ['get', 'status'], ...Object.entries(STATUS_COLOR).flat(), '#ffffff'],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], ...R_ZOOM.flatMap(([z, k]) => [z, radiusExpr(k)])],
      'circle-opacity': 0.95,
      'circle-stroke-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#ffffff', '#04070b'],
      'circle-stroke-width': ['case', ['boolean', ['feature-state', 'hover'], false], 2, 1.2],
      'circle-emissive-strength': 1,
    },
  });

  // campus layers have no slot, so they draw above every basemap label
  // dashed ring around campuses over fast-dropping groundwater, sized to sit just outside each dot
  map.addImage('gw-ring', ringImage(), { pixelRatio: 2 });
  map.addLayer({
    id: 'rings', type: 'symbol', source: 'campuses', filter: ['==', ['get', 'gtd'], 3],
    layout: {
      'icon-image': 'gw-ring', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-size': ['interpolate', ['linear'], ['zoom'], ...R_ZOOM.flatMap(([z, k]) => [z, ['/', ['+', radiusExpr(k), RING_GAP * Math.min(k, 1)], RING_R]])],
    },
    paint: { 'icon-opacity': 0.95, 'icon-emissive-strength': 1 },
  });

  map.addLayer({
    id: 'campus-labels', type: 'symbol', source: 'campuses', minzoom: 5.2,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
      'text-size': 12,
      'text-anchor': 'left',
      'text-radial-offset': ['interpolate', ['linear'], ['zoom'], 5, 0.9, 10, 2.2],
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-optional': true,
    },
    paint: { 'text-color': '#e8eef2', 'text-halo-color': '#04070b', 'text-halo-width': 1.4, 'text-emissive-strength': 1 },
  });

  initPanel(campuses, datacenters);
  initInteractions(campuses);
});

map.on('error', (e) => console.error(e.error || e));

// ---------------------------------------------------------------- styling expressions
function fillColor() {
  const { prop, classes } = MODES[state.mode];
  return ['match', ['get', prop], ...classes.flatMap((c) => [c.v, c.color]), '#1a1f27'];
}
function fillOpacity() {
  const { prop } = MODES[state.mode];
  const hidden = [...state.hidden[state.mode]];
  const vis = (on) => (hidden.length ? ['case', ['in', ['get', prop], ['literal', hidden]], 0.06, on] : on);
  return ['interpolate', ['linear'], ['zoom'], 6, vis(0.9), 10, vis(0.55)];
}
function restyleHexes() {
  for (const src of ['hex70', 'hex35']) {
    map.setPaintProperty(`${src}-fill`, 'fill-color', fillColor());
    map.setPaintProperty(`${src}-fill`, 'fill-opacity', fillOpacity());
  }
}

// ---------------------------------------------------------------- panel
function initPanel(campuses, datacenters) {
  const all = campuses.features.map((f) => f.properties);
  const stressed = all.filter((p) => p.bws >= 3);
  const sum = (ps) => ps.reduce((a, p) => a + (p.peak_mw || 0), 0);
  const stats = {
    total: all.length,
    stressed: stressed.length,
    gw: fmtGW(sum(stressed)),
    gwshare: `${Math.round((100 * sum(stressed)) / sum(all))}%`,
    dropping: all.filter((p) => p.gtd === 3).length,
    others: datacenters.features.length.toLocaleString('en-US'),
  };
  for (const el of $$('[data-stat]')) el.textContent = stats[el.dataset.stat];
  $('[data-list="stressed"]').textContent = `Stressed basins (${stats.stressed})`;
  $('[data-list="all"]').textContent = `All ${stats.total}`;

  // size legend, drawn with the same radius scale as the map at zoom 3
  const sizes = [500, 1000, 3000];
  let x = 6;
  const svg = sizes.map((mw, i) => {
    const r = radiusAt(mw);
    x += r;
    const out = `<circle cx="${x}" cy="${42 - r}" r="${r}" /><text x="${x}" y="10">${mw / 1000}${i === sizes.length - 1 ? ' GW' : ''}</text>`;
    x += r + 14;
    return out;
  });
  $('.sizes svg').innerHTML = svg.join('');

  // mode switch
  for (const b of $$('[data-mode]')) {
    b.onclick = () => {
      state.mode = b.dataset.mode;
      $$('[data-mode]').forEach((o) => o.setAttribute('aria-checked', String(o === b)));
      renderLegend();
      restyleHexes();
    };
  }
  renderLegend();

  $('#toggle-dc').onchange = (e) => map.setLayoutProperty('datacenters', 'visibility', e.target.checked ? 'visible' : 'none');

  // campus list
  for (const b of $$('[data-list]')) {
    b.onclick = () => {
      state.list = b.dataset.list;
      $$('[data-list]').forEach((o) => o.setAttribute('aria-checked', String(o === b)));
      renderList(campuses);
    };
  }
  renderList(campuses);

  // mobile sheet
  const toggle = $('#sheet-toggle');
  toggle.onclick = () => {
    const collapsed = $('#panel').classList.toggle('collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
  };
}

function renderLegend() {
  const { classes, note } = MODES[state.mode];
  const hidden = state.hidden[state.mode];
  $('#mode-note').textContent = note;
  const ul = $('#legend');
  ul.innerHTML = classes
    .map(
      (c) => `<li><button type="button" data-v="${c.v}" aria-pressed="${!hidden.has(c.v)}">
        <span class="swatch" style="background:${c.color}"></span><span>${esc(c.label)}</span><span class="range">${esc(c.range)}</span>
      </button></li>`,
    )
    .join('');
  for (const b of $$('button', ul)) {
    b.onclick = () => {
      const v = Number(b.dataset.v);
      hidden.has(v) ? hidden.delete(v) : hidden.add(v);
      b.setAttribute('aria-pressed', String(!hidden.has(v)));
      restyleHexes();
    };
  }
}

function renderList(campuses) {
  const items = campuses.features
    .filter((f) => state.list === 'all' || f.properties.bws >= 3)
    .sort((a, b) => b.properties.peak_mw - a.properties.peak_mw);
  const ol = $('#campus-list');
  ol.innerHTML = items
    .map(({ id, properties: p }) => {
      const s = STRESS_BY[p.bws];
      return `<li><button type="button" data-id="${id}">
        <span><span class="nm">${esc(p.name)}</span>
          <span class="meta"><span class="sw" style="background:${STATUS_COLOR[p.status]}" title="${esc(STATUS_LABEL[p.status])}"></span>${esc(p.state_abb)} · ${s ? esc(s.label.toLowerCase()) + ' stress' : 'no stress data'}${p.gtd === 3 ? ' · groundwater ↓' : ''}</span></span>
        <span class="gw">${fmtGW(p.peak_mw)} GW</span>
      </button></li>`;
    })
    .join('');
  for (const b of $$('button', ol)) {
    b.onclick = () => {
      const f = campuses.features.find((x) => x.id === Number(b.dataset.id));
      flyToCampus(f);
      if (isMobile()) $('#panel').classList.add('collapsed');
    };
  }
}

// ---------------------------------------------------------------- interactions
const tip = $('#tip');
let hoverHex = null, hoverCampus = null;
const popup = new mapboxgl.Popup({ closeButton: true, maxWidth: '300px', offset: 12, focusAfterOpen: false });

function setHover(kind, next) {
  const cur = kind === 'hex' ? hoverHex : hoverCampus;
  if (cur && (!next || cur.source !== next.source || cur.id !== next.id)) map.setFeatureState(cur, { hover: false });
  if (next) map.setFeatureState(next, { hover: true });
  if (kind === 'hex') hoverHex = next; else hoverCampus = next;
}

function campusHTML(p) {
  const s = STRESS_BY[p.bws];
  const g = GW_BY[p.gtd];
  const power = p.peak_mw > (p.now_mw || 0)
    ? `${p.now_mw ? fmtMW(p.now_mw) + ' now → ' : ''}${fmtMW(p.peak_mw)}${p.peak_date ? ` by ${fmtMonth(p.peak_date)}` : ''}`
    : fmtMW(p.peak_mw);
  return `<div class="pop">
    <div class="pop-k"><span class="dot" style="--c:${STATUS_COLOR[p.status]};margin:0"></span>${esc(STATUS_LABEL[p.status])} · ${esc(p.state)}</div>
    <h3>${esc(p.name)}</h3>
    <dl>
      ${p.operator ? `<dt>Operator</dt><dd>${esc(p.operator)}</dd>` : ''}
      ${p.users ? `<dt>Used by</dt><dd>${esc(p.users)}</dd>` : ''}
      <dt>Power</dt><dd>${power}</dd>
      <dt>Water stress</dt><dd>${s ? `<span class="sw" style="background:${s.color}"></span>${esc(s.label)}${s.range ? ` <span style="color:var(--faint)">${esc(s.range)}</span>` : ''}` : 'No data'}</dd>
      <dt>Groundwater</dt><dd>${g ? `<span class="sw" style="background:${g.color}"></span>${esc(g.label)}` : 'No data'}</dd>
    </dl>
    ${p.gtd === 3 ? '<div class="flag">Sits over groundwater falling 4–8 cm a year.</div>' : ''}
    ${p.placement && p.placement !== 'address' ? `<div class="approx">Location approximate (${esc(p.placement.replace(/^approximate:\s*/, ''))}).</div>` : ''}
  </div>`;
}

function openCampus(f) {
  popup.setLngLat(f.geometry.coordinates).setHTML(campusHTML(f.properties)).addTo(map);
  $$('#campus-list button').forEach((b) => b.classList.toggle('active', Number(b.dataset.id) === f.id));
}

function flyToCampus(f) {
  map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 7), padding: viewPadding(), speed: 1.4, essential: true });
  map.once('moveend', () => openCampus(f));
}

function initInteractions(campuses) {
  popup.on('close', () => $$('#campus-list button.active').forEach((b) => b.classList.remove('active')));

  map.on('mousemove', (e) => {
    const feats = map.queryRenderedFeatures(e.point, { layers: ['campuses', 'hex70-fill', 'hex35-fill'] });
    const campus = feats.find((f) => f.layer.id === 'campuses');
    const hex = feats.find((f) => f.layer.id !== 'campuses');

    setHover('campus', campus ? { source: 'campuses', id: campus.id } : null);
    setHover('hex', !campus && hex ? { source: hex.source, id: hex.id } : null);
    map.getCanvas().style.cursor = campus ? 'pointer' : '';

    if (campus) {
      const p = campus.properties;
      showTip(e, `<b>${esc(p.name)}</b><br><span class="muted">${esc(STATUS_LABEL[p.status])} · ${fmtGW(p.peak_mw)} GW planned</span>`);
    } else if (hex) {
      showTip(e, hexHTML(hex.properties));
    } else hideTip();
  });
  map.getCanvas().addEventListener('mouseleave', () => {
    setHover('campus', null); setHover('hex', null); hideTip();
  });

  map.on('click', 'campuses', (e) => {
    const f = campuses.features.find((x) => x.id === e.features[0].id);
    hideTip();
    openCampus(f);
  });
  // tap on a hex on touch devices: show its readout in a popup
  map.on('click', (e) => {
    if (!isMobile()) return;
    if (map.queryRenderedFeatures(e.point, { layers: ['campuses'] }).length) return;
    const hex = map.queryRenderedFeatures(e.point, { layers: ['hex70-fill', 'hex35-fill'] })[0];
    if (hex) popup.setLngLat(e.lngLat).setHTML(`<div class="pop">${hexHTML(hex.properties)}</div>`).addTo(map);
  });
}

function hexHTML(p) {
  const s = STRESS_BY[p.c], g = GW_BY[p.g];
  const lines = [];
  if (state.mode === 'bws') {
    lines.push(`<b>${s ? `${esc(s.label)} water stress` : 'No stress data'}</b>${s?.range ? ` <span class="muted">${esc(s.range)}</span>` : ''}`);
    if (p.sh > 0 && p.sh < 100) lines.push(`<span class="muted">${p.sh}% of this hexagon is in high or extremely high stress basins</span>`);
  } else {
    lines.push(`<b>Groundwater: ${g ? esc(g.label.toLowerCase()) : 'no data'}</b>${g?.range ? ` <span class="muted">${esc(g.range)}</span>` : ''}`);
    if (s) lines.push(`<span class="muted">${esc(s.label)} water stress</span>`);
  }
  if (p.n) lines.push(`${p.n} AI campus${p.n > 1 ? 'es' : ''} · ${fmtGW(p.mw)} GW planned`);
  return lines.join('<br>');
}

function showTip(e, html) {
  if (isMobile()) return;
  tip.innerHTML = html;
  tip.hidden = false;
  const { clientX: x, clientY: y } = e.originalEvent;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(x + 14, innerWidth - w - 8)}px`;
  tip.style.top = `${y + 14 + h > innerHeight ? y - h - 10 : y + 14}px`;
}
function hideTip() { tip.hidden = true; }
