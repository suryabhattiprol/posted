import {
  Map as MapGL, NavigationControl, setWorkerUrl, type GeoJSONSource, type LngLatBoundsLike,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type * as GeoJSON from 'geojson';
import type { Bridge, County } from './engine.ts';
import { bridgeBadge } from './names.ts';

setWorkerUrl(workerUrl);

export type Place = { fips: string; name: string; label: string; state: string; lon: number; lat: number; results: Record<string, [number, number]> };

type FC = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[] = []): FC => ({ type: 'FeatureCollection', features });
const feature = (geometry: GeoJSON.Geometry, properties: Record<string, unknown> = {}): GeoJSON.Feature =>
  ({ type: 'Feature', geometry, properties });
const point = (lon: number, lat: number, properties?: Record<string, unknown>) =>
  feature({ type: 'Point', coordinates: [lon, lat] }, properties);

export function lineOf(c: County, e: number): [number, number][] {
  const d = c.geom[e], out: [number, number][] = [];
  let x = 0, y = 0;
  for (let i = 0; i < d.length; i += 2) {
    x += d[i];
    y += d[i + 1];
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
}

// Marker pictures, drawn once at twice the size for sharp screens.
function picture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  draw(ctx);
  return ctx.getImageData(0, 0, w * 2, h * 2);
}

const badge = (text: string) => picture(36, 36, (ctx) => {
  ctx.shadowColor = 'rgba(0,0,0,.28)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.beginPath();
  ctx.arc(18, 18, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#d02a20';
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.font = `700 ${text.length > 2 ? 11 : 13}px 'Inter Variable', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 18, 18.5);
});

const stationPicture = () => picture(22, 22, (ctx) => {
  ctx.beginPath();
  ctx.roundRect(2, 2, 18, 18, 6);
  ctx.fillStyle = '#17181c';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(9.5, 6, 3, 10);
  ctx.fillRect(6, 9.5, 10, 3);
});

export async function createMap(container: HTMLElement, onBridge: (id: string) => void, onPlace: (fips: string) => void) {
  const map = new MapGL({
    container,
    style: 'https://tiles.openfreemap.org/styles/positron',
    center: [-97, 38.5],
    zoom: 3.6,
    attributionControl: { compact: true },
  });
  map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
  // If the background map service is down, fall back to a plain sheet so the results still show.
  await new Promise<void>((done) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(giveUp);
      done();
    };
    const giveUp = setTimeout(() => {
      // Replace the slow style instead of waiting for it to finish.
      map.once('styledata', finish);
      map.setStyle({ version: 8, sources: {}, layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#f3f3f1' } }] }, { diff: false, transformStyle: undefined });
    }, 12000);
    map.once('load', finish);
  });
  const font = ['Noto Sans Bold'];
  const hasText = Boolean(map.getStyle().glyphs);

  for (const id of ['border', 'before', 'after', 'homes', 'bridges', 'focus', 'stations', 'places']) {
    map.addSource(id, { type: 'geojson', data: fc() });
  }
  map.addImage('station', stationPicture(), { pixelRatio: 2 });
  map.addLayer({ id: 'county-fill', type: 'fill', source: 'border', paint: { 'fill-color': '#3b6fd8', 'fill-opacity': 0.035 } });
  map.addLayer({ id: 'border', type: 'line', source: 'border', paint: { 'line-color': '#3c4048', 'line-width': 1.6, 'line-opacity': 0.55 } });
  map.addLayer({ id: 'before-case', type: 'line', source: 'before', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } });
  map.addLayer({ id: 'before', type: 'line', source: 'before', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f6fed', 'line-width': 5 } });
  map.addLayer({ id: 'after', type: 'line', source: 'after', layout: { 'line-join': 'round' }, paint: { 'line-color': '#17181c', 'line-width': 3.5, 'line-dasharray': [1.6, 1.2] } });
  const size = (k: number): any => ['*', k, ['+', 1, ['*', 0.22, ['sqrt', ['get', 'units']]]]];
  const colour: any = ['match', ['get', 'kind'], 'cut', '#d02a20', '#ee8a1c'];
  map.addLayer({ id: 'bridge-dots', type: 'circle', source: 'bridges', minzoom: 7, paint: { 'circle-color': '#fff', 'circle-stroke-color': '#d02a20', 'circle-stroke-width': 2, 'circle-radius': 3.5 } });
  map.addLayer({ id: 'focus', type: 'circle', source: 'focus', paint: { 'circle-color': '#2f6fed', 'circle-opacity': 0.14, 'circle-stroke-color': '#2f6fed', 'circle-stroke-width': 2, 'circle-radius': 28 } });
  // Further out, stations are only small grey dots so they do not compete with the results.
  map.addLayer({ id: 'station-dots', type: 'circle', source: 'stations', minzoom: 7.5, maxzoom: 11, paint: { 'circle-color': '#5d636e', 'circle-radius': 2.6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
  map.addLayer({
    id: 'stations', type: 'symbol', source: 'stations', minzoom: 11,
    layout: {
      'icon-image': 'station', 'icon-allow-overlap': true,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 13, 1],
      ...(hasText && { 'text-field': ['step', ['zoom'], '', 11.5, ['get', 'name']], 'text-font': font, 'text-size': 11.5, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }),
    },
    paint: hasText ? { 'text-halo-color': '#fff', 'text-halo-width': 1.6, 'text-color': '#17181c' } : {},
  });
  map.addLayer({
    id: 'bridges', type: 'symbol', source: 'bridges', minzoom: 7,
    layout: { 'icon-image': ['get', 'icon'], 'symbol-sort-key': ['get', 'order'], 'icon-padding': 0 },
  });
  map.addLayer({
    id: 'homes-halo', minzoom: 7, type: 'circle', source: 'homes', filter: ['==', ['get', 'kind'], 'cut'],
    paint: { 'circle-color': '#d02a20', 'circle-opacity': 0.18, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, size(8), 14, size(12)] },
  });
  map.addLayer({
    id: 'homes', minzoom: 7, type: 'circle', source: 'homes',
    paint: {
      'circle-color': colour, 'circle-stroke-color': '#fff',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 0, 12, 1],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, size(2.6), 14, size(5)],
    },
  });
  // The national view: one dot per county, coloured by how badly the chosen truck is stopped there.
  map.addLayer({
    id: 'places', type: 'circle', source: 'places', maxzoom: 6.8,
    paint: {
      'circle-color': ['case', ['>', ['get', 'cut'], 0], '#d02a20', ['>', ['get', 'late'], 0], '#ee8a1c', '#5d636e'],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 5.5, 6, 10],
      'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
    },
  });
  if (hasText) {
    map.addLayer({
      id: 'place-names', type: 'symbol', source: 'places', minzoom: 4.6, maxzoom: 6.8,
      layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top' },
      paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.6 },
    });
  }

  const set = (id: string, data: FC) => (map.getSource(id) as GeoJSONSource).setData(data);
  let county: County;
  for (const [layer, pick] of [['bridges', onBridge], ['bridge-dots', onBridge], ['places', onPlace]] as const) {
    map.on('click', layer, (e) => pick(e.features![0].properties[layer === 'places' ? 'fips' : 'id']));
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }

  // Keep the subject clear of the panels floating over the map.
  const padding = () => (innerWidth > 760
    ? { top: 130, bottom: 90, left: 440, right: 70 }
    : { top: 24, bottom: 24, left: 20, right: 20 });

  function boundsOf(c: County): LngLatBoundsLike {
    const pts = c.border.flat();
    return [
      [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))],
      [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
    ];
  }

  return {
    setCounty(c: County) {
      county = c;
      map.resize();
      map.fitBounds(boundsOf(c), { padding: padding(), duration: 1400 });
      set('border', fc(c.border.map((r) => feature({ type: 'Polygon', coordinates: [r] }))));
      for (const id of ['homes', 'bridges', 'before', 'after', 'focus']) set(id, fc());
      set('stations', fc(c.stations.map((s) => point(c.nodes[s.node * 2] / 1e5, c.nodes[s.node * 2 + 1] / 1e5, {
        name: s.name.replace(/\s*(Area |Volunteer |Community )?(Fire|EMS)\b.*$/i, '') || s.name,
      }))));
    },
    show(delay: Float32Array, over: string[]) {
      const homes: GeoJSON.Feature[] = [];
      delay.forEach((d, h) => {
        if (d < 1) return;
        const q = county.homes;
        homes.push(point(q[h * 5 + 2] / 1e5, q[h * 5 + 3] / 1e5, { kind: d === Infinity ? 'cut' : 'late', units: q[h * 5 + 4] }));
      });
      set('homes', fc(homes));
      const bad = new Set(over);
      set('bridges', fc(county.bridges.filter((b) => bad.has(b.id)).map((b, i) => {
        const text = bridgeBadge(b), icon = `badge-${text}`;
        if (!map.hasImage(icon)) map.addImage(icon, badge(text), { pixelRatio: 2 });
        return point(b.lon, b.lat, { id: b.id, icon, order: i });
      })));
    },
    places(list: Place[], truck: string) {
      set('places', fc(list.map((p) => point(p.lon, p.lat, { fips: p.fips, name: p.label, cut: p.results[truck][0], late: p.results[truck][1] }))));
    },
    fit() {
      map.fitBounds(boundsOf(county), { padding: padding(), duration: 900 });
    },
    nation() {
      map.flyTo({ center: [-97, 38.5], zoom: innerWidth > 760 ? 3.7 : 2.4, duration: 1400 });
    },
    focus(b: Bridge | null, before: number[] = [], after: number[] = []) {
      const lines = (edges: number[]) => fc(edges.map((e) => feature({ type: 'LineString', coordinates: lineOf(county, e) })));
      set('before', lines(before));
      set('after', lines(after));
      set('focus', b ? fc([point(b.lon, b.lat)]) : fc());
      if (!b) return;
      const pts = [...before, ...after].flatMap((e) => lineOf(county, e)).concat([[b.lon, b.lat]]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const room = 0.003;
      map.fitBounds([[Math.min(...xs) - room, Math.min(...ys) - room], [Math.max(...xs) + room, Math.max(...ys) + room]], { padding: padding(), maxZoom: 15, duration: 1000 });
    },
  };
}
