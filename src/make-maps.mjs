// Builds maps.json for the Double Down round: every country's outline (Natural Earth 1:110m, public domain, via the
// world-atlas package) as a compact SVG path, a window for each continent, and the countries large enough to pick out.
// Run by hand when the data changes:  node make-maps.mjs <folder holding node_modules with world-atlas, topojson-client, world-countries>
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const dir = path.resolve(process.argv[2] || '.'), require = createRequire(path.join(dir, 'x.js'));
const topo = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules/world-atlas/countries-110m.json'), 'utf8'));
const { feature } = require('topojson-client'), wc = require('world-countries');
const countries = JSON.parse(fs.readFileSync('countries.json', 'utf8')), byA2 = Object.fromEntries(countries.map(c => [c.a2, c]));
const num2a2 = Object.fromEntries(wc.filter(c => c.ccn3).map(c => [c.ccn3, c.cca2]));
// The maps, each a window in degrees: west, east, south, north. The first six are the game's continents in order; after
// them come closer views of crowded parts. KIND says which continent each belongs to, NAMES what the game calls it.
const WIN = [[-20, 53, -36, 38], [25, 150, -11, 56], [-25, 45, 34, 72], [-170, -50, 5, 84], [-82, -34, -56, 13], [110, 180, -48, 0], [-119, -59, 6, 33]];
const KIND = [0, 1, 2, 3, 4, 5, 3], NAMES = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Central America'];
const X = lon => Math.round((lon + 180) * 10), Y = lat => Math.round((90 - lat) * 10);
const feats = feature(topo, topo.objects.countries).features;
const shapes = [], eligible = WIN.map(() => []);
for (const f of feats) {
  const a2 = num2a2[String(f.id).padStart(3, '0')] || '';
  if (a2 === 'AQ') continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '';
  for (const poly of polys) for (const ring of poly) {
    let px = 0, py = 0, first = true;
    for (const [lon, lat] of ring) {
      const x = X(lon), y = Y(lat);
      if (first || Math.abs(x - px) > 1800) { d += `M${x} ${y}`; first = false; }        // a jump across the date line starts a new stroke, not a line across the map
      else if (x !== px || y !== py) d += `l${x - px} ${y - py}`;
      px = x; py = y;
    }
    d += 'z';
  }
  shapes.push([byA2[a2] ? a2 : '', d]);
  // can it be the question? In the game, with a land border, and on a map of its continent where it is big enough to see
  const c = byA2[a2]; if (!c || !c.borders.length || a2 === 'RU') continue;
  WIN.forEach(([w, e, s, n], wi) => {
    if (KIND[wi] !== c.cont) return;
    const mid = (s + n) / 2 * Math.PI / 180, k = 340 / ((e - w) * Math.cos(mid));       // pixels per degree of latitude on a 340-pixel-wide map
    let area = 0, inside = 0, total = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const poly of polys) { const ring = poly[0]; let a = 0;
      for (let i = 0; i < ring.length - 1; i++) { const [ax, ay] = ring[i], [bx, by] = ring[i + 1]; a += (ax * by - bx * ay) * Math.cos(mid);
        total++; if (ax >= w && ax <= e && ay >= s && ay <= n) { inside++; x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); y0 = Math.min(y0, ay); y1 = Math.max(y1, ay); } }
      area += Math.abs(a) / 2; }
    const px = area * k * k, wide = (x1 - x0) * Math.cos(mid) * k, tall = (y1 - y0) * k;
    if (inside / total >= 0.85 && px >= 70 && Math.min(wide, tall) >= 6) eligible[wi].push(a2);
  });
}
// a country shown on a closer map is asked there, not on the wider one
for (let wi = 6; wi < WIN.length; wi++) eligible[KIND[wi]] = eligible[KIND[wi]].filter(a => !eligible[wi].includes(a));
fs.writeFileSync('maps.json', JSON.stringify({ w: WIN, k: KIND, n: NAMES, s: shapes, e: eligible }));
console.log('maps.json', (fs.statSync('maps.json').size / 1024).toFixed(0) + ' KB', '| shapes', shapes.length, '| eligible', eligible.map((l, i) => `${i}:${l.length}`).join(' '));
console.log(eligible.map(l => l.join(' ')).join('\n'));
