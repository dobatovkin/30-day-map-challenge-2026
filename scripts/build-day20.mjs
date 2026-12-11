// Day 20 · Hexagons — "What AI Drinks"
//
// Builds the web-ready GeoJSON for day20-hexagons/ from the source files in data/source/day20.
// Zero dependencies: plain Node (>= 18).
//
// Method (follows the original notebook by gautamik01):
//   * Lay an equal-area hexagon grid over the Lower 48 in a USA Albers projection
//     (two sizes: 70 km across for the national view, 35 km for zoomed-in views).
//   * Each hexagon takes the WRI Aqueduct 4.0 baseline-water-stress category of the
//     basin covering most of it (estimated from a dense lattice of sample points).
//     The same is done for the groundwater-table-decline category.
//   * AI campuses (Epoch AI Frontier Data Centers) are counted into the hexagons and
//     keep the stress category of their own full-detail basin, as in the source data.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = `${ROOT}data/source/day20/`;
const OUT = `${ROOT}day20-hexagons/data/`;

// ---------------------------------------------------------------------------
// USA Contiguous Albers Equal Area (spherical form). Units: km.
// Matches the projection the page renders with, so the hexagons draw as regular hexagons.
const R = 6371.0088;
const D2R = Math.PI / 180;
const PHI1 = 29.5 * D2R, PHI2 = 45.5 * D2R, PHI0 = 37.5 * D2R, LAM0 = -96 * D2R;
const N = (Math.sin(PHI1) + Math.sin(PHI2)) / 2;
const C = Math.cos(PHI1) ** 2 + 2 * N * Math.sin(PHI1);
const RHO0 = (R * Math.sqrt(C - 2 * N * Math.sin(PHI0))) / N;

function project([lon, lat]) {
  const rho = (R * Math.sqrt(C - 2 * N * Math.sin(lat * D2R))) / N;
  const theta = N * (lon * D2R - LAM0);
  return [rho * Math.sin(theta), RHO0 - rho * Math.cos(theta)];
}
function unproject([x, y]) {
  const dy = RHO0 - y;
  const rho = Math.sqrt(x * x + dy * dy);
  const theta = Math.atan2(x, dy);
  const lat = Math.asin((C - ((rho * N) / R) ** 2) / (2 * N));
  return [(LAM0 + theta / N) / D2R, lat / D2R];
}

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

// ---------------------------------------------------------------------------
// Load sources
const basinsFC = JSON.parse(await readFile(`${SRC}aqueduct_us_basins.geojson`, 'utf8'));
const master = JSON.parse(await readFile(`${SRC}datacenters_master.geojson`, 'utf8'));

const L48 = { w: -125.5, s: 24, e: -66, n: 50 };
const inL48 = ([lon, lat]) => lon >= L48.w && lon <= L48.e && lat >= L48.s && lat <= L48.n;

// Project basins (Lower 48 only) and precompute bounding boxes.
const basins = [];
for (const f of basinsFC.features) {
  const g = f.geometry;
  if (!g) continue;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  // keep basins whose first vertex is in the Lower 48 (drops AK, HI, PR)
  if (!inL48(polys[0][0][0])) continue;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const pp = polys.map((rings) =>
    rings.map((ring) =>
      ring.map((pt) => {
        const [x, y] = project(pt);
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        return [x, y];
      }),
    ),
  );
  basins.push({
    polys: pp,
    bbox: [minx, miny, maxx, maxy],
    bws: num(f.properties.bws_cat),
    gtd: num(f.properties.gtd_cat),
  });
}

// Bucket index over projected space.
const CELL = 100; // km
const index = new Map();
const key = (i, j) => `${i},${j}`;
for (const b of basins) {
  const [x0, y0, x1, y1] = b.bbox;
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
    for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
      const k = key(i, j);
      if (!index.has(k)) index.set(k, []);
      index.get(k).push(b);
    }
}

function inRings(x, y, rings) {
  // even-odd rule across outer ring + holes
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}
function basinAt(x, y) {
  const cands = index.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
  if (!cands) return null;
  for (const b of cands) {
    const [x0, y0, x1, y1] = b.bbox;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    for (const rings of b.polys) if (inRings(x, y, rings)) return b;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Campuses
const aiFeatures = master.features.filter((f) => f.properties.kind === 'ai_campus');
const campuses = aiFeatures.map((f) => {
  const p = f.properties;
  const [lon, lat] = f.geometry.coordinates;
  return {
    type: 'Feature',
    id: undefined,
    geometry: { type: 'Point', coordinates: [round(lon, 5), round(lat, 5)] },
    properties: {
      id: p.uid,
      name: p.name,
      operator: p.operator && p.operator !== 'Unknown' ? p.operator : null,
      users: p.users || null,
      status: p.status,
      now_mw: num(p.power_now_mw),
      peak_mw: num(p.power_peak_mw),
      peak_date: p.peak_date ? p.peak_date.slice(0, 7) : null,
      state: p.state,
      state_abb: p.state_abb,
      placement: p.placement,
      bws: num(p.bws_cat) ?? -9999,
      gtd: num(p.gtd_cat) ?? -9999,
    },
  };
});
campuses.sort((a, b) => b.properties.peak_mw - a.properties.peak_mw); // big circles drawn first
campuses.forEach((f, i) => { f.id = i; });

// ---------------------------------------------------------------------------
// Hex grid (pointy-top), width across flats = `width` km.
function buildGrid(width) {
  const s = width / Math.sqrt(3); // circumradius
  const rowStep = 1.5 * s;
  // projected extent of the Lower 48 basins
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const b of basins) {
    minx = Math.min(minx, b.bbox[0]); miny = Math.min(miny, b.bbox[1]);
    maxx = Math.max(maxx, b.bbox[2]); maxy = Math.max(maxy, b.bbox[3]);
  }
  // sample lattice inside a unit pointy hexagon centred at 0,0
  const step = s / 5;
  const lattice = [];
  for (let dx = -s; dx <= s; dx += step)
    for (let dy = -s; dy <= s; dy += step) {
      const ax = Math.abs(dx), ay = Math.abs(dy);
      if (ax <= width / 2 && ay <= s - ax / Math.sqrt(3)) lattice.push([dx, dy]);
    }

  const hexes = [];
  const r0 = Math.floor(miny / rowStep) - 1, r1 = Math.ceil(maxy / rowStep) + 1;
  const c0 = Math.floor(minx / width) - 1, c1 = Math.ceil(maxx / width) + 1;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cx = width * (c + (r & 1 ? 0.5 : 0));
      const cy = r * rowStep;
      const bws = new Map(), gtd = new Map();
      let hits = 0, valid = 0, high = 0;
      for (const [dx, dy] of lattice) {
        const b = basinAt(cx + dx, cy + dy);
        if (!b) continue;
        hits++;
        bws.set(b.bws, (bws.get(b.bws) || 0) + 1);
        gtd.set(b.gtd, (gtd.get(b.gtd) || 0) + 1);
        if (b.bws !== -9999) { valid++; if (b.bws >= 3) high++; }
      }
      if (hits / lattice.length < 0.2) continue; // mostly ocean / Canada / Mexico
      const majority = (m, skip) => {
        let best = null, bestN = -1;
        for (const [k, n] of m) if (k !== skip && n > bestN) { best = k; bestN = n; }
        return best;
      };
      const corners = [];
      for (let k = 0; k < 6; k++) {
        const a = ((60 * k + 30) * Math.PI) / 180;
        corners.push(unproject([cx + s * Math.cos(a), cy + s * Math.sin(a)]).map((v) => round(v, 3)));
      }
      corners.push(corners[0]);
      hexes.push({
        cx, cy, s,
        feature: {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [corners] },
          properties: {
            c: majority(bws, -9999) ?? -9999, // basin water stress class of the majority basin
            g: majority(gtd, null) ?? -9999, // groundwater table decline class of the majority basin
            sh: valid ? Math.round((100 * high) / valid) : 0, // % of hex in high / extremely high stress
            n: 0, // AI campuses in hex
            mw: 0, // planned peak MW in hex
          },
        },
      });
    }
  }
  // assign campuses: nearest hex centre is the containing hex
  for (const f of campuses) {
    const [x, y] = project(f.geometry.coordinates);
    let best = null, bd = Infinity;
    for (const h of hexes) {
      const d = (h.cx - x) ** 2 + (h.cy - y) ** 2;
      if (d < bd) { bd = d; best = h; }
    }
    if (best && bd <= best.s ** 2) {
      best.feature.properties.n++;
      best.feature.properties.mw += f.properties.peak_mw || 0;
    }
  }
  return hexes.map((h, i) => ({ ...h.feature, id: i }));
}

// ---------------------------------------------------------------------------
// All other US data centers (IM3 Data Center Atlas) for context.
const others = master.features
  .filter((f) => f.properties.kind === 'existing' && f.geometry)
  .map((f) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: f.geometry.coordinates.map((v) => round(v, 4)) },
    properties: {
      name: f.properties.name,
      operator: f.properties.operator && f.properties.operator !== 'Unknown' ? f.properties.operator : null,
      state_abb: f.properties.state_abb,
      bws: num(f.properties.bws_cat) ?? -9999,
    },
  }));

// ---------------------------------------------------------------------------
const fc = (features) => ({ type: 'FeatureCollection', features });
await mkdir(OUT, { recursive: true });
const hex70 = buildGrid(70);
const hex35 = buildGrid(35);
const files = {
  'hex70.geojson': fc(hex70),
  'hex35.geojson': fc(hex35),
  'campuses.geojson': fc(campuses),
  'datacenters.geojson': fc(others),
};
for (const [name, data] of Object.entries(files)) {
  const s = JSON.stringify(data);
  await writeFile(`${OUT}${name}`, s);
  console.log(`${name.padEnd(26)} ${String(data.features.length).padStart(6)} features  ${(s.length / 1024).toFixed(0).padStart(6)} KB`);
}

// sanity check against the published headline numbers
const hi = campuses.filter((f) => f.properties.bws >= 3);
const mw = (fs) => fs.reduce((a, f) => a + (f.properties.peak_mw || 0), 0);
console.log(
  `\n${hi.length} of ${campuses.length} campuses in high / extremely high stress · ` +
    `${(mw(hi) / 1000).toFixed(1)} GW of ${(mw(campuses) / 1000).toFixed(1)} GW · ` +
    `${campuses.filter((f) => f.properties.gtd === 3).length} over fast-dropping groundwater`,
);
