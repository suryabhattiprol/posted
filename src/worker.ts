// Routing off the main thread so the map stays responsive.
import {
  buildGraph, delays, dijkstra, edgesOver, homeTimes, isOver, rankRepairs, routeTo, totals,
  type County, type Graph, type Truck,
} from './engine.ts';

export type Ask =
  | { kind: 'county'; county: County }
  | { kind: 'truck'; seq: number; truck: Truck }
  | { kind: 'bridge'; seq: number; truck: Truck; id: string };

let g: Graph, base: Float64Array;
const none = new Set<number>();

self.onmessage = (event: MessageEvent<Ask>) => {
  const ask = event.data;
  if (ask.kind === 'county') {
    g = buildGraph(ask.county);
    base = homeTimes(g, dijkstra(g, none), none);
    return;
  }
  const blocked = edgesOver(g.county, ask.truck);
  const after = homeTimes(g, dijkstra(g, blocked), blocked);
  const delay = delays(base, after);
  if (ask.kind === 'truck') {
    const over = g.county.bridges.filter((b) => blocked.has(b.edge)).map((b) => b.id);
    const unmapped = base.reduce((sum, t, h) => (t === Infinity ? sum + g.units[h] : sum), 0);
    self.postMessage({ kind: 'result', seq: ask.seq, delay, totals: totals(delay, g.units), over, unmapped });
    self.postMessage({ kind: 'repairs', seq: ask.seq, repairs: rankRepairs(g, ask.truck, base) });
    return;
  }
  // The building this one bridge costs the most.
  const bridge = g.county.bridges.find((b) => b.id === ask.id)!;
  const without = new Set(blocked);
  // Another weak bridge on the same stretch of road keeps it shut.
  if (!g.county.bridges.some((o) => o !== bridge && o.edge === bridge.edge && isOver(o, ask.truck))) without.delete(bridge.edge);
  const free = delays(base, homeTimes(g, dijkstra(g, without), without));
  let worst = -1, most = 0.05, count = 0;
  for (let h = 0; h < delay.length; h++) {
    const due = delay[h] === Infinity ? (free[h] === Infinity ? 0 : 1e6) : delay[h] - free[h];
    if (due > 0.05) count += g.units[h];
    if (due > most) {
      most = due;
      worst = h;
    }
  }
  if (worst < 0) {
    self.postMessage({ kind: 'route', seq: ask.seq, id: ask.id, count: 0 });
    return;
  }
  const open = dijkstra(g, none), shut = dijkstra(g, blocked);
  const before = routeTo(g, open, worst, none), now = routeTo(g, shut, worst, blocked);
  self.postMessage({
    kind: 'route', seq: ask.seq, id: ask.id, count,
    before: before.edges, after: now.edges, stationBefore: before.station, stationAfter: now.station,
    baseMin: base[worst] / 1000, afterMin: after[worst] / 1000,
    home: [g.county.homes[worst * 5 + 2] / 1e5, g.county.homes[worst * 5 + 3] / 1e5],
  });
};
