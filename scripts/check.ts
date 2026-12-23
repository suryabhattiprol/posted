// Fails if a number written on the page or in the documents stops matching the data.  node scripts/check.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const FIPS: Record<string, string> = { barron: '55005', vernon: '55123', buffalo: '55011', trempealeau: '55121' };
import {
  buildGraph, delays, dijkstra, edgesOver, homeTimes, totals, truckFrom, type County,
} from '../src/engine.ts';

const load = (name: string) => {
  const county: County = JSON.parse(gunzipSync(readFileSync(new URL(`../public/data/${FIPS[name]}.json.gz`, import.meta.url))).toString());
  const g = buildGraph(county), none = new Set<number>();
  const base = homeTimes(g, dijkstra(g, none), none);
  return (gross: number, tandem = false, only?: string) => {
    const truck = truckFrom(gross, tandem);
    const blocked = only ? new Set([county.bridges.find((b) => b.id === only)!.edge]) : edgesOver(county, truck);
    return totals(delays(base, homeTimes(g, dijkstra(g, blocked), blocked)), g.units);
  };
};
const trucks: [number, boolean][] = [[20.4, false], [23.5, true], [25.3, true], [27.2, true], [30.1, true]];

const vernon = load('vernon'), barron = load('barron');
assert.equal(vernon(20.4).cut, 33, 'Vernon buildings with no route');
assert.equal(vernon(20.4, false, 'P620195').cut, 15, 'Lietke Lane');
assert.equal(vernon(20.4, false, 'P620709').cut, 10, 'Glass Road');
assert.equal(vernon(20.4, false, 'P620268').cut, 8, 'Sunrise Lane');
const cut = trucks.map(([w, t]) => vernon(w, t).cut), late = trucks.map(([w, t]) => barron(w, t).late);
assert.ok(Math.min(...cut) === 33 && Math.max(...cut) === 34, `Vernon cut across trucks: ${cut}`);
assert.ok(Math.min(...late) === 90 && Math.max(...late) === 94, `Barron late across trucks: ${late}`);
console.log('All written numbers match the data.');
