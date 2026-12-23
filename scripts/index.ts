// Lists every baked county with its results for each truck, for the county picker.  node scripts/index.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  buildGraph, delays, dijkstra, edgesOver, homeTimes, totals, truckFrom, type County,
} from '../src/engine.ts';
import { TRUCKS } from '../src/trucks.ts';

const dir = new URL('../public/data/', import.meta.url);
const out = readdirSync(dir).filter((f) => f.endsWith('.json.gz')).map((file) => {
  const county: County = JSON.parse(gunzipSync(readFileSync(new URL(file, dir))).toString());
  const g = buildGraph(county), none = new Set<number>();
  const base = homeTimes(g, dijkstra(g, none), none);
  const pts = county.border.flat();
  const mid = (i: number) => +((Math.min(...pts.map((p) => p[i])) + Math.max(...pts.map((p) => p[i]))) / 2).toFixed(3);
  const results = Object.fromEntries(TRUCKS.map((t) => {
    const blocked = edgesOver(county, truckFrom(t.tons, t.rear === 2));
    const s = totals(delays(base, homeTimes(g, dijkstra(g, blocked), blocked)), g.units);
    return [t.id, [s.cut, s.late]];
  }));
  const label = county.fips === '11001' ? 'Washington, DC' : county.label ?? `${county.name} County`;
  return { fips: county.fips, label, name: county.name, state: county.state, lon: mid(0), lat: mid(1), results };
});
out.sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));
writeFileSync(new URL('index.json', dir), JSON.stringify(out));
console.log(`${out.length} counties`);
