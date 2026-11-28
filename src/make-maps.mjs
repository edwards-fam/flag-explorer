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
const WIN = [[-20, 53, -36, 38], [25, 150, -11, 56], [-25, 45, 34, 72], [-170, -50, 5, 84], [-82, -34, -56, 13], [110, 180, -48, 0], [-119, -59, 6, 33],
  [-6, 17, 42, 55], [12, 30, 35, 48], [25, 60, 12, 40], [-19, 6, 3, 18], [-86, -58, 9, 28], [-70, -58.5, 9.5, 19.5]];
const KIND = [0, 1, 2, 3, 4, 5, 3, 2, 2, 1, 0, 3, 3];
const NAMES = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Central America', 'Western Europe', 'The Balkans', 'The Middle East', 'West Africa', 'The Caribbean', 'The Eastern Caribbean'];
const CARIB = [11, 12];  // on the two Caribbean maps the island nations are asked too: the one exception to "no islands". The second is a closer view for the small eastern islands
const X = lon => Math.round((lon + 180) * 10), Y = lat => Math.round((90 - lat) * 10);
const feats = feature(topo, topo.objects.countries).features;
// the small Caribbean island nations are missing from the 1:110m data: take just those from the 1:50m data
{ const t50 = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules/world-atlas/countries-50m.json'), 'utf8')), have = new Set(feats.map(f => num2a2[String(f.id).padStart(3, '0')]));
  for (const f of feature(t50, t50.objects.countries).features) { const a2 = num2a2[String(f.id).padStart(3, '0')], c = byA2[a2]; if (c && c.sub === 'Caribbean' && !have.has(a2)) feats.push(f); } }
const rings = {}, scale = {};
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
  // can it be the question? In the game, with a land border (or on the Caribbean map), on a map of its continent where it can be seen
  const c = byA2[a2]; if (!c || a2 === 'RU' || a2 === 'LK') continue;        // Sri Lanka is an island, whatever its border list says
  const ringArea = r => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a); };
  const main = polys.map(p => p[0]).sort((a, b) => ringArea(b) - ringArea(a))[0];        // the mainland decides whether a country is on a map (France without French Guiana)
  WIN.forEach(([w, e, s, n], wi) => {
    if (KIND[wi] !== c.cont) return;
    const carib = CARIB.includes(wi) && c.sub === 'Caribbean';
    if (!c.borders.length && !carib) return;
    const mid = (s + n) / 2 * Math.PI / 180, k = 340 / ((e - w) * Math.cos(mid));       // pixels per degree of latitude on a 340-pixel-wide map
    let area = 0, inside = 0, total = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const ring of (carib ? polys.map(p => p[0]) : [main])) { let a = 0;
      for (let i = 0; i < ring.length - 1; i++) { const [ax, ay] = ring[i], [bx, by] = ring[i + 1]; a += (ax * by - bx * ay) * Math.cos(mid);
        total++; if (ax >= w && ax <= e && ay >= s && ay <= n) { inside++; x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); y0 = Math.min(y0, ay); y1 = Math.max(y1, ay); } }
      area += Math.abs(a) / 2; }
    const px = area * k * k, wide = (x1 - x0) * Math.cos(mid) * k, tall = (y1 - y0) * k, small = Math.min(wide, tall) < 13 || px < 220;
    const ok = inside / total >= 0.85 && (carib || (px >= 30 && Math.min(wide, tall) >= 3.2));
    // asked on the closest map it qualifies for; a small one gets a ring round it so it can be found
    if (ok && (!scale[a2] || k > scale[a2][1])) { scale[a2] = [wi, k]; if (small) rings[a2] = [X((x0 + x1) / 2), Y((y0 + y1) / 2)]; else delete rings[a2]; }
  });
}
for (const [a2, [wi]] of Object.entries(scale)) eligible[wi].push(a2);
fs.writeFileSync('maps.json', JSON.stringify({ w: WIN, k: KIND, n: NAMES, s: shapes, e: eligible, r: rings }));
console.log('maps.json', (fs.statSync('maps.json').size / 1024).toFixed(0) + ' KB', '| shapes', shapes.length, '| eligible', eligible.map((l, i) => `${i}:${l.length}`).join(' '));
console.log(eligible.map((l, i) => NAMES[i] + ': ' + l.join(' ')).join('\n')); console.log('ringed:', Object.keys(rings).join(' '));
