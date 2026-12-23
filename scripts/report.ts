// Prints the numbers behind the site for each county and truck.  node scripts/report.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const FIPS: Record<string, string> = { barron: '55005', vernon: '55123', buffalo: '55011', trempealeau: '55121' };
import {
  buildGraph, delays, dijkstra, edgesOver, homeTimes, rankRepairs, totals, truckFrom, type County,
} from '../src/engine.ts';

const trucks: [string, number, boolean][] = [
  ['18 t', 18, false], ['Brule 20.4', 20.4, false], ['21 t', 21, false], ['Boscobel 23.5', 23.5, true],
  ['Superior 25.3', 25.3, true], ['Sharon 27.2', 27.2, true], ['New Glarus 30.1', 30.1, true], ['43 t', 43, true],
];
for (const name of ['barron', 'vernon', 'buffalo', 'trempealeau']) {
  const county: County = JSON.parse(gunzipSync(readFileSync(new URL(`../public/data/${FIPS[name]}.json.gz`, import.meta.url))).toString());
  const g = buildGraph(county);
  const none = new Set<number>();
  const base = homeTimes(g, dijkstra(g, none), none);
  const unreachable = base.filter((t) => t === Infinity).length;
  console.log(`\n${county.name}: ${g.homeCount} buildings, ${unreachable} unreachable before any limit`);
  for (const [label, gross, tandem] of trucks) {
    const truck = truckFrom(gross, tandem);
    const blocked = edgesOver(county, truck);
    const t = totals(delays(base, homeTimes(g, dijkstra(g, blocked), blocked)), g.units);
    console.log(`  ${label.padEnd(16)} bridges ${String(blocked.size).padStart(3)}  cut ${String(t.cut).padStart(3)}` +
      `  3+ min ${String(t.late).padStart(4)}  1+ min ${String(t.over1).padStart(4)}  worst ${t.worst.toFixed(1)}`);
  }
  const started = performance.now();
  const top = rankRepairs(g, truckFrom(20.4, false), base).slice(0, 4);
  console.log(`  repairs (Brule), ${Math.round(performance.now() - started)} ms:`, top.map((r) => {
    const b = county.bridges.find((x) => x.id === r.id)!;
    return `${b.on} [${b.posting ?? 'EV'}] +${r.reconnected} reconnected, ${r.fewerLate} fewer late, ${Math.round(r.minutes)} min`;
  }));
}
