import '@fontsource-variable/inter';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './style.css';
import { truckFrom, type Bridge, type County, type Repair, type Totals, type Truck } from './engine.ts';
import { applyTheme, createGarage } from './garage.ts';
import { createMap, type Place } from './map.ts';
import { bridgeBadge, bridgeLimit, bridgeName, title } from './names.ts';
import { TRUCKS, type TruckSpec } from './trucks.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const STATES: Record<string, string> = {
  AL: 'Alabama', AZ: 'Arizona', CA: 'California', CO: 'Colorado', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KY: 'Kentucky', LA: 'Louisiana', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', NE: 'Nebraska', NV: 'Nevada', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', TN: 'Tennessee',
  TX: 'Texas', UT: 'Utah', VA: 'Virginia', WA: 'Washington', WI: 'Wisconsin',
};
const num = (n: number) => n.toLocaleString('en-US');
const homes = (n: number) => `${num(n)} ${n === 1 ? 'home' : 'homes'}`;
const fullName = (p: { label: string; state: string }) => (p.state === 'DC' ? p.label : `${p.label}, ${p.state}`);
// People search by city as often as by county.
const CITIES: Record<string, string> = {
  '48453': 'austin', '48491': 'round rock georgetown', '48209': 'san marcos kyle', '48201': 'houston', '48113': 'dallas', '48439': 'fort worth',
  '48029': 'san antonio', '48085': 'plano frisco', '36061': 'new york city nyc manhattan', '36047': 'new york city nyc brooklyn',
  '36081': 'new york city nyc queens', '06037': 'los angeles', '06073': 'san diego', '06059': 'anaheim irvine', '06085': 'san jose',
  '06001': 'oakland', '06067': 'sacramento', '17031': 'chicago', '04013': 'phoenix', '53033': 'seattle', '12086': 'miami',
  '12011': 'fort lauderdale', '12057': 'tampa', '12095': 'orlando', '13121': 'atlanta', '37119': 'charlotte', '37183': 'raleigh',
  '42101': 'philadelphia', '42003': 'pittsburgh', '39049': 'columbus', '39035': 'cleveland', '39061': 'cincinnati', '26163': 'detroit',
  '27053': 'minneapolis', '08031': 'denver', '32003': 'las vegas', '41051': 'portland', '49035': 'salt lake city', '47037': 'nashville',
  '47157': 'memphis', '18097': 'indianapolis', '29095': 'kansas city', '29189': 'st louis', '55079': 'milwaukee', '55025': 'madison',
  '25025': 'boston', '25017': 'cambridge', '22071': 'new orleans', '21111': 'louisville', '01073': 'birmingham', '40109': 'oklahoma city',
  '40143': 'tulsa', '35001': 'albuquerque', '31055': 'omaha', '19153': 'des moines',
};

let spec: TruckSpec = TRUCKS[0];
let truck: Truck = truckFrom(spec.tons, spec.rear === 2);
let county: County;
let wanted = '';
let seq = 0;
let selected: string | null = null;
let ranked: Repair[] = [];
let shown = 5;
let places: Place[] = [];
const cache = new Map<string, County>();

const map = await createMap($('map'), select, setCounty);

function close() {
  selected = null;
  map.focus(null);
  $('detail').hidden = true;
  $('overview').hidden = false;
}

function run() {
  close();
  $('overview').setAttribute('aria-busy', 'true');
  worker.postMessage({ kind: 'truck', seq: ++seq, truck });
}

function useTruck(t: TruckSpec) {
  spec = t;
  truck = truckFrom(t.tons, t.rear === 2);
  applyTheme(document.documentElement, t);
  $('pick-name').textContent = t.name;
  $('pick-tons').textContent = `${t.tons} tons`;
  $<HTMLImageElement>('pick-img').src = garage.thumb(t);
  map.places(places, t.id);
  if (county) run();
}

async function read(fips: string): Promise<County> {
  const res = await fetch(`./data/${fips}.json.gz`);
  if (!res.ok) throw new Error(`error ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Some hosts unpack .gz files on the way and some do not.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

async function setCounty(fips: string) {
  wanted = fips;
  const place = places.find((p) => p.fips === fips)!;
  let data = cache.get(fips);
  if (!data) {
    $('status').textContent = `Loading ${fullName(place)}…`;
    $('overview').setAttribute('aria-busy', 'true');
    try {
      data = await read(fips);
    } catch (err) {
      if (wanted !== fips) return;
      $('status').textContent = `${fullName(place)} did not load (${(err as Error).message}). Still showing the county before it.`;
      $('overview').setAttribute('aria-busy', 'false');
      return;
    }
    cache.set(fips, data);
  }
  if (wanted !== fips) return; // another county was picked while this one loaded
  county = data;
  $('place-name').textContent = fullName(place);
  $('status').textContent = '';
  $('source').textContent = county.source === 'wisdot'
    ? 'Limits from Wisconsin’s posted bridge list'
    : 'Limits estimated from federal bridge records';
  map.setCounty(county);
  worker.postMessage({ kind: 'county', county });
  run();
}

function select(id: string) {
  selected = id;
  worker.postMessage({ kind: 'bridge', seq, truck, id });
}

const find = (id: string) => county.bridges.find((b) => b.id === id)!;
const satellite = (b: Bridge) => `https://www.google.com/maps/@?api=1&map_action=map&center=${b.lat},${b.lon}&zoom=18&basemap=satellite`;

function detail(msg: any) {
  const b = find(msg.id);
  map.focus(b, msg.before, msg.after);
  let story = `This bridge is too weak for the ${spec.name} truck, but fixing it alone would change nothing: the truck has another way just as quick, or other weak bridges are also in the way.`;
  if (msg.count && !isFinite(msg.afterMin)) {
    story = `${homes(msg.count)} can only be reached over this bridge, so the truck cannot get to them. If the bridge could take it, ${msg.stationBefore} would be about ${Math.max(1, Math.round(msg.baseMin))} minutes away.`;
  } else if (msg.count) {
    story = `This bridge slows the drive to ${homes(msg.count)}. In the worst case it goes from ${msg.baseMin.toFixed(1)} to ${msg.afterMin.toFixed(1)} minutes.`;
  }
  $('detail-name').textContent = bridgeName(b);
  const over = title(b.under) || 'water';
  $('detail-limit').textContent = `${bridgeLimit(b)}. Crosses ${over}${b.town ? `, ${b.town}` : ''}.`;
  $('detail-story').textContent = story;
  $('detail-key').hidden = !msg.count;
  $('detail-key').lastElementChild!.toggleAttribute('hidden', !msg.after?.length);
  $<HTMLAnchorElement>('detail-sat').href = satellite(b);
  $('overview').hidden = true;
  $('detail').hidden = false;
  $('back').focus();
}

function results(t: Totals, over: number, unmapped: number) {
  const where = county.label ?? county.name;
  $('headline').textContent = t.cut ? `The ${spec.name} truck can’t reach ${homes(t.cut)} in ${where}.`
    : t.late ? `Weak bridges slow the ${spec.name} truck to ${homes(t.late)} in ${where}.`
      : `Weak bridges don’t cut off or seriously delay any home in ${where} for the ${spec.name} truck.`;
  $('subline').textContent = over
    ? `${num(over)} ${over === 1 ? 'bridge' : 'bridges'} in and around the county ${over === 1 ? 'is' : 'are'} too weak for its ${spec.tons} tons.`
    : county.bridges.length
      ? `${num(county.bridges.length)} bridges in and around the county have weight limits, all high enough for its ${spec.tons} tons. Try a heavier truck.`
      : 'There are no weight-limited bridges on record in or around this county.';
  $('unmapped').textContent = unmapped ? `${homes(unmapped)} could not be matched to a drivable road and are not counted.` : '';
  $('n-cut').textContent = num(t.cut);
  $('n-late').textContent = num(t.late);
  $('list').hidden = over === 0;
  ranked = [];
  shown = 5;
  $('repairs').replaceChildren();
  $('more').hidden = $('repair-empty').hidden = true;
  $('list-title').textContent = 'Comparing bridges…';
}

function list() {
  $('list-title').textContent = 'Bridges that matter most';
  $('repair-empty').hidden = ranked.length > 0;
  $('more').hidden = ranked.length <= shown;
  $('repairs').replaceChildren(...ranked.slice(0, shown).map((r) => {
    const b = find(r.id);
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const sign = document.createElement('i');
    sign.textContent = bridgeBadge(b);
    const name = document.createElement('strong');
    name.textContent = bridgeName(b);
    const effect = document.createElement('span');
    effect.textContent = r.reconnected > 0 ? `Fixing it reaches ${homes(r.reconnected)} again`
      : r.fewerLate > 0 ? `Fixing it speeds up ${homes(r.fewerLate)}`
        : 'Fixing it saves a little driving time';
    button.append(sign, name, effect);
    button.addEventListener('click', () => select(b.id));
    item.append(button);
    return item;
  }));
}

worker.onmessage = (e) => {
  const msg = e.data;
  if (msg.seq !== seq) return;
  if (msg.kind === 'result') {
    map.show(msg.delay, msg.over);
    results(msg.totals, msg.over.length, msg.unmapped);
    $('overview').setAttribute('aria-busy', 'false');
  } else if (msg.kind === 'repairs') {
    ranked = msg.repairs;
    list();
  } else if (msg.id === selected) detail(msg);
};

// County picker
const dialog = $<HTMLDialogElement>('places');
const search = $<HTMLInputElement>('search');

function placeList() {
  const words = search.value.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  const found = places.filter((p) => {
    const text = `${p.label} ${p.state} ${STATES[p.state]} ${CITIES[p.fips] ?? ''}`.toLowerCase().replace(/[.,]/g, ' ');
    return words.every((w) => text.includes(w));
  });
  const out: HTMLElement[] = [];
  let state = '';
  for (const p of found.sort((a, b) => STATES[a.state].localeCompare(STATES[b.state]) || a.name.localeCompare(b.name))) {
    if (p.state !== state) {
      state = p.state;
      const h = document.createElement('h3');
      h.textContent = STATES[state];
      out.push(h);
    }
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('strong');
    name.textContent = p.label;
    const [cut, late] = p.results[spec.id];
    const note = document.createElement('span');
    note.textContent = cut ? `${homes(cut)} with no way in` : late ? `${homes(late)} slower` : 'No effect';
    note.className = cut ? 'bad' : late ? 'warn' : '';
    button.append(name, note);
    button.addEventListener('click', () => {
      dialog.close();
      setCounty(p.fips);
    });
    out.push(button);
  }
  if (!out.length) {
    const none = document.createElement('p');
    none.textContent = 'That county is not included yet.';
    out.push(none);
  }
  $('place-list').replaceChildren(...out);
}

$('place').addEventListener('click', () => {
  search.value = '';
  placeList();
  dialog.showModal();
});
search.addEventListener('input', placeList);
$('places-close').addEventListener('click', () => dialog.close());
$('nation').addEventListener('click', () => {
  dialog.close();
  map.nation();
});
$('back').addEventListener('click', () => {
  close();
  map.fit();
  $('repairs').querySelector('button')?.focus();
});
$('more').addEventListener('click', () => {
  shown += 10;
  list();
});
$('pick').addEventListener('click', () => garage.open(spec));

const garage = await createGarage(useTruck);
try {
  places = await (await fetch('./data/index.json')).json();
} catch {
  $('headline').textContent = 'The county list did not load. Reload the page.';
  throw new Error('county list missing');
}
useTruck(spec);
garage.open(spec);
await setCounty(places.find((p) => p.fips === '55123')?.fips ?? places[0].fips); // Vernon County shows the problem clearly
