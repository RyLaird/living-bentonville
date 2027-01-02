import { Tours } from './live/tours.ts';
import { Future } from './live/future.ts';
import { PastMaps } from './live/pastmaps.ts';
import { Overlays } from './live/overlays.ts';
import { Trails, brief } from './live/trails.ts';
import { DayLine } from './live/day.ts';
import { Places } from './live/places.ts';
import { TrailRide } from './live/ride.ts';
import './style.css';
import * as THREE from 'three';
import { Engine, SoftwareOnly } from './engine/engine.ts';
import { isPhone } from './engine/device.ts';
import { U } from './engine/env.ts';
import { applySky, phenology } from './engine/sky.ts';
import { Weather } from './engine/weather.ts';
import { Live } from './live/store.ts';
import { Fleet } from './live/fleet.ts';
import { World } from './live/world.ts';
import { LAYERS, addLayer, layer, layerOfEntity } from './live/layers.ts';
import { App, VIEWS, type Poi } from './ui/app.ts';
import { Clock } from './ui/clock.ts';
import { Labels, type Place } from './ui/labels.ts';
import { toX, toZ, toLat, toLon } from '../../shared/geo.ts';
import { h, hourIn } from './ui/dom.ts';
import { CITY } from '../../shared/city.ts';
import { loadAgenda } from './live/agenda.ts';
import { DayPins } from './ui/daypins.ts';
import type { Fest } from './live/fest.ts';
import type { TownSquare } from './live/square.ts';
/** Test switch ?month=7: show the trees and grass as in that month (1 to 12), whatever today's date. */
// label test switches: ?streets=N shows street names out to N metres per pixel, ?trailnames=N names trails out to N
const QS = new URLSearchParams(location.search), STREET_HI = Number(QS.get('streets')) || CITY.labels?.streetZoom || 0.75, TRAIL_HI = QS.has('trailnames') ? Number(QS.get('trailnames')) || 1.5 : CITY.labels?.trailZoom ?? 0;
// font tests for those labels: ?tf=1..3 for trail names, ?sf=1..3 for street names (style.css .tf2, .sf2 ...)
for (const [k, c] of [['tf', 'tf'], ['sf', 'sf']]) { const v = QS.get(k); if (v && /^[1-3]$/.test(v)) document.documentElement.classList.add(c + v); }
const SEASON_MONTH = Math.min(12, Math.max(0, Math.round(Number(new URLSearchParams(location.search).get('month')) || 0)));
const SQUARES = CITY.labels?.squares ? new RegExp(CITY.labels.squares) : null;

const boot = document.querySelector('.boot') as HTMLElement, ink = boot.querySelector('.ink') as SVGPathElement;
const prog = (s: string, k: number) => { boot.querySelector('p')!.textContent = s; ink.style.strokeDashoffset = String(1 - Math.min(1, k)); };
prog('Laying out the streets', 0.06);
/** Shown when the city cannot run here: the film, and a way to try anyway. */
function fallback(why: string, retry: boolean): never {
  const f = h('div', { class: 'fall' }, h('video', { src: '/media/preview.mp4', poster: '/media/poster.jpg', autoplay: true, muted: true, loop: true, playsInline: true }), h('div', {}, h('h1', {}, CITY.title), h('p', {}, why), retry ? h('button', { onclick: () => { try { sessionStorage.setItem('lb.force', '1'); sessionStorage.removeItem('lb.lost'); } catch { /* ignore */ } location.reload(); } }, 'Try it anyway') : null));
  f.querySelector('video')!.muted = true; document.body.append(f); boot.remove(); (window as any).lb = { fallback: why }; throw new Error(why);
}
const sess = (k: string) => { try { return sessionStorage.getItem('lb.' + k); } catch { return null; } };
if (+(sess('lost') ?? 0) >= 2 && !sess('force')) fallback('This device ran out of graphics memory. Here is a short film of the city instead.', true);
const pref = (k: string, d: any) => { try { return JSON.parse(localStorage.getItem('lb.' + k) ?? 'null') ?? d; } catch { return d; } };
const canvas = document.getElementById('city') as HTMLCanvasElement;
let en!: Engine;
try { en = new Engine(canvas, !!sess('force')); } catch (e) { fallback(e instanceof SoftwareOnly ? 'This browser is drawing without a graphics card, so the live city would crawl. Here is a short film of it.' : 'The live city needs WebGL 2, which this browser does not offer. Here is a short film of it.', e instanceof SoftwareOnly); }
en.setQuality(sess('lost') ? 'mini' : pref('quality', 'auto')); en.post.dof = pref('dof', true) ? 1 : 0; U.uPlain.value = pref('plain', false) ? 1 : 0;
// first view: the city's own choice, with a wider one for a phone if it gives one
const OPENING = isPhone() ? CITY.view.openPhone ?? CITY.view.open : CITY.view.open, OPEN_FROM = { dist: OPENING.dist * 1.22, az: OPENING.az - 16, tilt: OPENING.tilt + 5 };
// shareable camera in the URL hash
const hash = /^#([-\d.]+),([-\d.]+),([\d.]+),([-\d.]+),([\d.]+)/.exec(location.hash); en.rig.snap(hash ? { x: +hash[1], z: +hash[2], dist: +hash[3], az: +hash[4], tilt: +hash[5] } : { ...OPENING, ...OPEN_FROM });
try { await en.city.init((s) => prog(s === 'terrain' ? 'Raising the land' : s, 0.3)); } catch (e) { prog('The city files could not be loaded. Retrying shortly.', 0.06); setTimeout(() => location.reload(), 12000); throw e; }
prog('Finding everyone', 0.5);
const live = new Live(), fleet = new Fleet(en), world = new World(en, live, fleet), weather = new Weather(en), labels = new Labels(en), clock = new Clock(live, fleet, world); world.time = () => clock.now();
document.body.insertBefore(labels.el, document.getElementById('ui')); labels.on = pref('labels', true);
// the two layers that are weather, not things: the clouds overhead and the radar drape
weather.cloudsOn = layer('clouds').on;
const radar = () => { weather.cloudsOn = layer('clouds').on; const on = layer('radar').on, r: any = live.get('radar'), m = weather.radar, u = r?.url, b = r?.bounds; m.visible = false; if (!on || !u || !b || u.includes('{')) return; const [w, s, e, n] = Array.isArray(b) ? b : [b.west, b.south, b.east, b.north]; new THREE.TextureLoader().load('/api/img?u=' + encodeURIComponent(u), (t) => { (m.material as THREE.ShaderMaterial).uniforms.t.value?.dispose?.(); (m.material as THREE.ShaderMaterial).uniforms.t.value = t; const x0 = toX(w), x1 = toX(e), z0 = toZ(n), z1 = toZ(s); m.position.set((x0 + x1) / 2, 900, (z0 + z1) / 2); m.scale.set(x1 - x0, 1, z1 - z0); m.visible = layer('radar').on; }); };
// neighbourhood outline
const hoodLine = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xe9c98c, transparent: true, opacity: 0.9, depthTest: false })); hoodLine.renderOrder = 46; hoodLine.frustumCulled = false; hoodLine.visible = false; en.scene.add(hoodLine);
const drawHood = (r: [number, number][] | null) => { hoodLine.visible = !!r; if (!r) return; const P: number[] = []; for (let i = 0; i + 1 < r.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]) / 40)); for (let k = 0; k < n; k++) for (const f of [k / n, (k + 1) / n]) { const x = r[i][0] + (r[i + 1][0] - r[i][0]) * f, z = -(r[i][1] + (r[i + 1][1] - r[i][1]) * f); P.push(x, en.city.height(x, z) + 3, z); } } hoodLine.geometry.dispose(); hoodLine.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); };
const future = new Future(en.scene); void future.load().then((any) => { if (any && app.wantsFuture()) void future.show(true); });
const tours = new Tours(en.scene, (x, z) => en.city.height(x, z)); void tours.load();
const past = new PastMaps(en.scene, (x, z) => en.city.height(x, z), () => ({ x: en.rig.pose.x, z: en.rig.pose.z, mpp: en.mpp })); void past.load(); setInterval(() => { if (past.current) past.update(); }, 400);
// ?lift=wall, ribbon or off: how a trail pointed at or selected rises off the ground (raised.ts)
const LIFT = QS.get('lift'), trails = new Trails(en.scene, (x, z) => en.city.height(x, z), LIFT === 'ribbon' || LIFT === 'off' ? LIFT : 'wall');
// trail names, softly, along each named trail whose layer is on; longer trails win a crowded spot
const trailNames = () => { if (!TRAIL_HI) return; labels.add(trails.list.flatMap((t, i) => { if (/^Unnamed /.test(t.n) || !trails.visible(t)) return []; const c = trails.center(i); return c ? [{ n: t.n, x: c[0], z: c[1], rank: 64 - Math.min(4, t.km), cls: 'trl', lo: 0, hi: TRAIL_HI }] : []; }), 'trails'); };
void trails.load().then(() => trailNames());
const ride = new TrailRide(en.scene, en.rig, (x, z) => en.city.height(x, z), trails); en.onFrame.push((dt) => { ride.frame(dt); trails.frame(dt, en.mpp, ride.active, en.night); });
// the trail under the pointer, if trails are baked: picked on the ground, within a few pixels of the line
const places = new Places(en.top, (x, z) => en.city.height(x, z), () => en.night); en.onFrame.push((dt) => places.frame(dt));
// names beside markers, only for places whose layer is on; made again whenever a layer is switched
const layerOn = (id?: string) => !id || (LAYERS.find((l) => l.overlay === id)?.on ?? true);
const placeNames = () => { const ns = places.style?.names; if (!ns) return; const F = places.focused, C = places.context; labels.add(places.list.filter((p, i) => p.named && !places.veiled.has(i) && layerOn(p.layer) && (!F || F.includes(p.layer ?? '') || C.includes(p.layer ?? ''))).map((p) => { const sign = places.shape(p.layer) === 'sign'; return { n: p.n, x: p.x, z: -p.north, rank: sign ? 50 : 60, cls: 'poi', lo: 0, hi: sign ? ns.trailheadZoom ?? 2 : ns.zoom ?? 1.2, dx: sign ? 20 : 16, dy: sign ? -28 : -22 }; }), 'places'); };
void places.load().then((any) => { if (any) placeNames(); });
// the place under the pointer: its marker as drawn when there are markers, else near the ground point
const placeAt = (e: PointerEvent | MouseEvent) => { if (!places.list.length) return null; const [x, y] = at(e), s = places.pickScreen(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight, FINGER.matches ? 12 : 0); if (s != null || places.style) return s; const g = en.city.ground(en.rig.ray(e.clientX, e.clientY)); return g ? places.pick(g.x, g.z, Math.min(250, Math.max(8, en.mpp * 12))) : null; };
const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; document.body.append(tip);
const trailAt = (e: PointerEvent | MouseEvent) => { if (!trails.list.length) return null; const g = en.city.ground(en.rig.ray(e.clientX, e.clientY)); return g ? trails.pick(g.x, g.z, FINGER.matches ? Math.min(300, Math.max(12, en.mpp * 22)) : Math.min(150, Math.max(6, en.mpp * 9))) : null; };
const overlays = new Overlays(en.scene, (x, z) => en.city.height(x, z), () => ({ dist: en.rig.pose.dist, night: en.night, fade: trails.fade })); // trail system names, while any trail layer is on
const systemNames = () => labels.add(LAYERS.some((l) => l.on && l.overlay && /^(mtb-|paved$)/.test(l.overlay)) || !overlays.labels.length ? overlays.labels.map((l) => ({ n: l.n, x: l.x, z: -l.north, rank: 14 - Math.min(6, (l.size ?? 0) / 10), cls: 'area', lo: 0.45, hi: 7 + Math.min(10, (l.size ?? 0) / 8) })) : [], 'overlays');
void overlays.load().then((any) => { if (!any) return; overlays.sync(); systemNames(); }); en.onFrame.push(() => overlays.frame());
const dayLine = new DayLine(en.top, (x, z) => en.city.height(x, z));
// rides and events: calendar pins while that card is open, and a festival's grounds in 3D, there all the time but quieter when it is closed
const dayPins = new DayPins(en, (id) => app.openAgenda(id)); document.body.insertBefore(dayPins.el, document.getElementById('ui')); en.onFrame.push(() => dayPins.frame());
let fest: Fest | null = null, festOf = '', festWanted = '', festQuiet = true, agendaOpen = false; en.onFrame.push((dt) => fest?.frame(dt, festQuiet, en.mpp, en.rig.focus.x, en.rig.focus.z, clock.lightHour(), weather.rain));
const showFest = async (id: string) => { festWanted = id; if (!id) { fest?.show(false); return; } const g = app.agendaFile?.grounds?.[app.agendaFile.events?.find((e) => e.id === id)?.grounds ?? '']; if (!g) return; if (!fest) { const { Fest } = await import('./live/fest.ts'); fest ??= new Fest(en.scene, en.casters, g, (x, z) => en.city.height(x, z)); } festOf = id; fest.show(!!festWanted); };
// the town square: a fountain and people about it, loaded once someone comes near
if (CITY.square) addLayer({ id: 'people', name: 'People downtown', group: 'Moving', on: true, icon: 'flag', color: '#c4512d', far: 99, note: 'simulated' });
let square: TownSquare | null = null, squareAsked = false; if (CITY.square) en.onFrame.push((dt) => { if (!squareAsked && en.mpp < 6) { squareAsked = true; void import('./live/square.ts').then((m) => { square = new m.TownSquare(en.scene, en.casters, CITY.square!, (x, z) => en.city.surface(x, z)); en.sDirty = true; }); } square?.frame(dt, en.mpp, clock.lightHour(), weather.rain, layer('people').on); });
// a water tower is a landmark: seen from much farther out than the people are
if (CITY.towers) { for (const t of CITY.towers) if (t.cut) en.city.cut(toX(t.lon), toZ(t.lat), t.cut); let asked = false; const ts: THREE.Object3D[] = []; en.onFrame.push(() => { const near = en.mpp < 14; if (near && !asked) { asked = true; void import('./live/tower.ts').then((m) => { for (const t of CITY.towers!) ts.push(new m.Tower(en.scene, en.casters, t, (x, z) => en.city.surface(x, z)).mesh); en.sDirty = true; }); } for (const t of ts) t.visible = near; }); }
const app = new App(en, live, fleet, world, clock, { radar, drawHood, plain: (v) => (U.uPlain.value = v ? 1 : 0), overlays: () => { overlays.sync(); placeNames(); systemNames(); trailNames(); }, past, future, tours, trails, ride, places, focus: (ls, ctx) => { places.focus(ls, ctx); placeNames(); }, veil: (ids) => { places.veil(ids); placeNames(); }, agenda: (items, pick, quiet) => { dayPins.show(items, quiet); dayPins.light(pick); festQuiet = quiet; if (agendaOpen || !quiet) { places.veil(new Set(quiet ? [] : places.list.keys())); placeNames(); } agendaOpen = !quiet; void showFest(items.find((i) => i.kind === 'event' && i.r.grounds)?.id ?? ''); }, day: (ids, way) => {
  // a dealt day: its places numbered, named and joined, every other place faded
  const ps = (ids ?? []).map((i) => places.list[i]); places.number(ids ?? []); dayLine.show(way ?? ps.slice(1).map((p, k) => ({ line: [ps[k].x, ps[k].north, p.x, p.north], arc: true, color: '' }))); labels.add(ps.map((p) => ({ n: p.n, x: p.x, z: -p.north, rank: 1, cls: 'poi', lo: 0, hi: 60, dx: 18, dy: -28 })), 'day');
} }); app.learnYears(); app.renderExplore(); if (CITY.explore?.some((x) => x.id === 'events' && !x.later)) void loadAgenda().then((f) => { if (f) app.setAgenda(f); }); app.hoods = en.city.meta.hoods; app.labelsOn = () => labels.on; app.setLabels = (v) => { labels.on = v; try { localStorage.setItem('lb.labels', JSON.stringify(v)); } catch { /* ignore */ } };
fetch('/api/sources', { priority: 'low' }).then((r) => r.json()).then((l) => app.setNames(l)).catch(() => {});
fetch('/city/places.json?v=' + en.city.version, { priority: 'low' }).then((r) => r.json()).then((d) => {
  const L: Place[] = [], K: Record<string, string> = { museum: 'Museum', attraction: 'Attraction', theatre: 'Theater', library: 'Library', university: 'University', college: 'College', hospital: 'Hospital', stadium: 'Stadium', park: 'Park', station: 'Station', lighthouse: 'Lighthouse', peak: 'Hill', bay: 'Water', monument: 'Monument', memorial: 'Memorial', fort: 'Fort', aerodrome: 'Airport', terminal: 'Airport terminal', place_of_worship: 'Place of worship', hotel: 'Hotel', artwork: 'Public art', townhall: 'City or town hall', courthouse: 'Courthouse' };
  app.poi = d.poi.map((p: any): Poi => ({ n: p.n, k: K[p.k.split('=')[1]] ?? p.k.split('=')[1].replace(/_/g, ' ').replace(/^./, (c: string) => c.toUpperCase()), x: p.x, z: -p.y, w: p.w })); for (const p of d.places) app.poi.push({ n: p.n, k: p.k[0].toUpperCase() + p.k.slice(1), x: p.x, z: -p.y, w: p.k === 'city' || p.k === 'town' ? 2 : 1 }); app.streets = d.streets.filter((s: any) => s[3] !== 2).map((s: any) => [s[0], s[1], -s[2]]);
  for (const q of en.city.meta.hoods) L.push({ n: q.n, x: q.x, z: -q.y, rank: 20 - Math.min(9, q.a / 1.2e6), cls: 'hood', lo: 0.9, hi: 13, pad: 20 });
  const names = new Set(en.city.meta.hoods.map((q) => q.n)); for (const p of d.places) { if (p.n === CITY.name) L.push({ n: CITY.name, x: p.x, z: -p.y, rank: 0, cls: 'city', lo: 13, hi: 400 }); else if (p.k === 'city' || p.k === 'town') L.push({ n: p.n, x: p.x, z: -p.y, rank: p.k === 'city' ? 4 : 8, cls: p.k === 'city' ? 'city' : 'town', lo: 3, hi: p.k === 'city' ? 90 : 46 }); else if (p.k === 'island' || p.k === 'islet') L.push({ n: p.n, x: p.x, z: -p.y, rank: 26, cls: 'isl', lo: 0.6, hi: 11 }); else if (!names.has(p.n) && (p.k !== 'square' || SQUARES?.test(p.n)) && ['suburb', 'neighbourhood', 'village', 'quarter', 'square'].includes(p.k)) L.push({ n: p.n, x: p.x, z: -p.y, rank: p.k === 'suburb' ? 24 : 34, cls: 'sub', lo: 0.6, hi: p.k === 'suburb' ? 9 : 4.2 }); }
  for (const [n, x, z, hi] of CITY.labels?.water ?? []) L.push({ n, x, z, rank: 12, cls: 'water', lo: 0.8, hi });
  const top = d.poi.filter((p: any) => p.w && /museum|attraction|stadium|university|library|monument|lighthouse|theatre|park|fort|ship|castle|terminal|zoo|aquarium|college/.test(p.k)).sort((a: any, b: any) => b.a - a.a); const seen = new Set<string>(); let i = 0; for (const p of top) { if (seen.has(p.n) || p.n.length > 34) continue; seen.add(p.n); L.push({ n: p.n, x: p.x, z: -p.y, rank: 40 + i++ * 0.01, cls: 'mark', lo: 0, hi: p.a > 60000 ? 4 : p.a > 6000 ? 2.2 : 1.1, pad: 14 }); if (i > 1400) break; }
  for (const s of d.streets) if (s[0].length < 26) L.push({ n: s[0], x: s[1], z: -s[2], rank: s[3] === 2 ? 71 : 70, cls: 'st', lo: 0, hi: s[3] === 2 ? STREET_HI * 0.4 : STREET_HI }); /* a repeat along the street shows only close in */ labels.set(L);
}).catch(() => {});
live.onEntity.push((e) => { if (clock.isLive) fleet.set(e); }); live.onDrop.push((id) => { if (clock.isLive) fleet.drop(id); }); live.onEnv.push((k) => { if (k === 'radar') radar(); });
fleet.show = (t) => { const l = layerOfEntity(t.e); return !l || l.on || t.e.id === fleet.selected; };
live.start(); void fleet.load().catch(() => {});

// -------------------------------------------------------------- the world follows the data
const S = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; const cur = { snow: 0, wet: 0, cloud: 0.3, precip: 0, snowf: 0, vis: 16000 };
const PREV: Record<string, any> = { snow: { wx: 'snow', snowMmH: 3, precipMmH: 2, cloud: 0.72, visibilityM: 11000, snowDepthM: 0.15, tempC: -3, windMps: 5 }, rain: { wx: 'rain', precipMmH: 5, rainMmH: 5, cloud: 1, visibilityM: 8000, tempC: 11, windMps: 7 }, fog: { wx: 'fog', visibilityM: 700, cloud: 1, tempC: 8, windMps: 1 }, spring: { cloud: 0.25 }, summer: { cloud: 0.2 }, autumn: { cloud: 0.2 } };
let typical = 0.5; const TRAFFIC = [0.10, 0.06, 0.05, 0.05, 0.08, 0.2, 0.46, 0.78, 0.84, 0.66, 0.58, 0.6, 0.64, 0.64, 0.7, 0.8, 0.9, 0.92, 0.76, 0.58, 0.46, 0.38, 0.28, 0.18];
let skyT = 0; function sky(dt: number) {
  const w: any = { ...(clock.weather() ?? {}), ...(clock.preview ? PREV[clock.preview] : {}) }, f: any = clock.env('forecast'), t = clock.lightTime(), k = 1 - Math.exp(-dt * 1.2); const ph = phenology(SEASON_MONTH ? new Date(t).setMonth(SEASON_MONTH - 1) : t), recent = (f?.historyDays ?? []).slice(-5).reduce((s: number, d: any) => s + (d.snowMm ?? d.snow ?? 0), 0); const depth = w.snowDepthM ?? 0, snowing = (w.snowMmH ?? 0) > 0 || w.wx === 'snow'; let snow = clock.preview && clock.preview !== 'snow' ? 0 : Math.max(S(0.0, 0.07, depth), snowing && (w.tempC ?? 5) < 1 ? 0.35 : 0, depth > 0 ? Math.min(0.5, recent / 80) : 0); const pr = w.precipMmH ?? 0, wet = snowing ? 0.25 : Math.min(1, pr > 0 ? 0.55 + pr * 0.15 : w.wx === 'rain' || w.wx === 'thunder' ? 0.5 : 0);
  cur.snow += (snow - cur.snow) * k; cur.wet += (wet - cur.wet) * (wet > cur.wet ? k : k * 0.15); cur.cloud += ((w.cloud ?? 0.3) - cur.cloud) * k; cur.vis += ((w.visibilityM ?? 16000) - cur.vis) * k; const season = clock.preview === 'spring' ? { leaf: 0.7, autumn: 0, spring: 1, grass: 0.9 } : clock.preview === 'summer' ? { leaf: 1, autumn: 0, spring: 0, grass: 1 } : clock.preview === 'autumn' ? { leaf: 0.95, autumn: 1, spring: 0, grass: 0.8 } : clock.preview === 'snow' ? { leaf: 0, autumn: 1, spring: 0, grass: 0.2 } : ph;
  const s = applySky(t, { ...w, cloud: cur.cloud, visibilityM: cur.vis }, { ...season, snow: cur.snow, wet: cur.wet }); en.night = s.night; en.soft = 1 - S(-1, 9, s.alt); en.exposure = 1.16 + 0.55 * (1 - S(2, 30, s.alt)) + 0.2 * S(0, -10, s.alt) + 0.3 * S(-6, 1, s.alt) * (1 - S(6, 18, s.alt)); U.uHour.value = hourIn(t); weather.rain = snowing ? 0 : Math.min(1, pr > 0 ? 0.25 + pr * 0.11 : w.wx === 'rain' || w.wx === 'thunder' ? 0.22 : 0); weather.snow = snowing ? Math.min(1, 0.25 + (w.snowMmH ?? 0.5) * 0.2) : 0; const lt: any = clock.env('lightning'); weather.lightning = clock.preview ? 0 : w.wx === 'thunder' || lt?.active ? 1 : 0; const tide: any = clock.env('tide'); U.uTide.value += ((tide?.levelMsl ?? 0) - U.uTide.value) * k; const sea: any = clock.env('sea'); if (sea?.waveM != null && !clock.preview) U.uWave.value = Math.min(1, U.uWave.value * 0.5 + sea.waveM * 0.2);
  // representative traffic volume: typical curve by hour, pulled toward observed road speeds when a feed provides them
  const hr = hourIn(clock.now()), i = Math.floor(hr), base = TRAFFIC[i % 24] + (TRAFFIC[(i + 1) % 24] - TRAFFIC[i % 24]) * (hr - i), dow = new Date(clock.now()).getDay(); typical += (base * (dow === 0 || dow === 6 ? 0.78 : 1) - typical) * k; let obs = 0, n = 0; for (const e of live.entities.values()) if (e.kind === 'roadsegment' && typeof e.props.ratio === 'number') { obs += e.props.ratio as number; n++; } U.uTraffic.value = n > 5 ? typical * 0.5 + (1.15 - obs / n) * 0.6 : typical; U.uTrafficOn.value = layer('traffic').on ? 1 : 0; U.uXray.value += (fleet.xray - U.uXray.value) * (1 - Math.exp(-dt * 4)); weather.update(dt, w);
}
en.onFrame.push((dt) => { const to = en.city.areaOn ? 1 : 0, u = U.uArea; u.value = Math.abs(to - u.value) < 0.004 ? to : u.value + (to - u.value) * (1 - Math.exp(-dt * 3)); });
en.onFrame.push((dt, now) => { clock.tick(dt); sky(dt); fleet.update(now, dt, live.skew); world.update(dt); labels.update(); app.tick(now); if ((en.city.loadedOnce || (now > 6500 && en.city.stats().tiles >= 45)) && !boot.classList.contains('out')) openUp(7); else if (!boot.classList.contains('out')) prog(live.connected ? 'Building the city' : 'Finding everyone', 0.5 + 0.5 * Math.min(1, en.city.stats().tiles / 70)); if (now - skyT > 1500) { skyT = now; const p = en.rig.goal, n = `#${p.x.toFixed(0)},${p.z.toFixed(0)},${p.dist.toFixed(0)},${(((p.az % 360) + 360) % 360).toFixed(0)},${p.tilt.toFixed(0)}`; if (n !== location.hash && !app.ambient && boot.classList.contains('out')) history.replaceState(null, '', n); } });
// Dismissing the loading screen and landing the opening view are one step. When tiles are slow, the 15 s
// fallback used to drop the screen alone, leaving the camera at its pulled-back start and the welcome unshown.
function openUp(flySeconds: number) {
  boot.classList.add('out'); setTimeout(() => boot.remove(), 1400);
  if (!hash) en.rig.flyTo(OPENING, flySeconds);
  setTimeout(() => app.welcome(), hash ? 2500 : 5200);
}
setTimeout(() => { if (!boot.classList.contains('out')) openUp(2.5); }, 15000);

// -------------------------------------------------------------- pointing at things
/** a fingertip covers more of the screen than a mouse pointer: taps reach further for a trail or a pin */
const FINGER = matchMedia('(pointer: coarse)');
const at = (e: PointerEvent | MouseEvent) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; }; let hov = 0;
canvas.addEventListener('pointermove', (e) => { if (e.buttons || performance.now() - hov < 40) return; hov = performance.now(); const [x, y] = at(e), m = world.pick(x, y), t = m ? null : fleet.pick(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight); world.hover = m?.id ?? null; fleet.hover = t?.e.id ?? null; const pl = m || t ? null : placeAt(e), tr = m || t || pl != null ? null : trailAt(e); trails.hover(tr); app.pointAt(pl); canvas.classList.toggle('hit', !!(m || t || pl != null || tr != null)); canvas.title = m ? (m.ev?.title ?? m.e?.label ?? '') : t ? t.e.label : ''; const pp = pl != null ? places.list[pl] : null, name = pp ? (labels.showing(pp.n, 'poi', pp.x) ? null : pp.named ? `${pp.n} · ${pp.k}` : pp.k) : tr != null ? trails.list[tr].n : null; tip.hidden = name == null; if (name != null) { tip.replaceChildren(name, ...(tr != null ? [h('em', {}, brief(trails.list[tr]))] : [])); tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; } });
canvas.addEventListener('pointerleave', () => { trails.hover(null); app.pointAt(null); tip.hidden = true; });
// Option-click (Alt-click): show the latitude and longitude of that spot, copied for pasting into places_local.json
let pinTip: HTMLElement | null = null, pinMark: THREE.Mesh | null = null;
function pinHere(e: MouseEvent) {
  const g = en.city.ground(en.rig.ray(e.clientX, e.clientY)); if (!g) return;
  const lat = toLat(g.z).toFixed(7), lon = toLon(g.x).toFixed(7), txt = `"lat": ${lat}, "lon": ${lon}`;
  navigator.clipboard?.writeText(txt).catch(() => {});
  if (!pinMark) { pinMark = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 40, 12), new THREE.MeshBasicMaterial({ color: 0xd9452b, depthTest: false })); pinMark.renderOrder = 60; en.scene.add(pinMark); }
  pinMark.position.set(g.x, g.y + 20, g.z); pinMark.scale.setScalar(Math.max(1, en.mpp));
  if (!pinTip) { pinTip = document.createElement('div'); pinTip.className = 'pintip'; document.body.append(pinTip); }
  pinTip.textContent = `${lat}, ${lon}  (copied)`; pinTip.style.left = e.clientX + 14 + 'px'; pinTip.style.top = e.clientY + 14 + 'px'; pinTip.hidden = false;
  clearTimeout((pinTip as any).t); (pinTip as any).t = setTimeout(() => { pinTip!.hidden = true; }, 6000);
}
canvas.addEventListener('click', (e) => { if (en.rig.wasDrag) return; if (e.altKey) { pinHere(e); return; } if (app.adding || e.shiftKey || e.metaKey) { const more = trailAt(e); if (more != null) app.addTrail(more); return; } /* several trails at once: only trails answer */ const [x, y] = at(e), m = world.pick(x, y); if (m) { app.select({ t: m.ev ? 'event' : 'entity', id: m.id }); return; } const t = fleet.pick(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight); if (t) { app.select({ t: 'entity', id: t.e.id }); return; } if (fest) { const g = en.city.ground(en.rig.ray(e.clientX, e.clientY)); if (g && fest.has(g.x, g.z)) { app.openAgenda(festOf); return; } } const pl = placeAt(e); if (pl != null) { const p = places.list[pl]; app.select({ t: 'place', name: p.n, kind: p.k, x: p.x, z: -p.north, text: p.text, more: p.web }); return; } const tr = trailAt(e); if (tr != null) { app.select({ t: 'trail', id: tr }); return; } const ray = en.mpp < 5 ? en.rig.ray(e.clientX, e.clientY) : null, b = ray ? en.city.pick(ray) : null, f = ray ? future.pick(ray) : null; if (f && (!b || f.dist <= ray!.origin.distanceTo(b.point))) app.select({ t: 'building', name: f.m.n, x: (f.m.b[0] + f.m.b[2]) / 2, z: (f.m.b[1] + f.m.b[3]) / 2, top: f.m.b[5], base: f.m.b[4], kick: f.m.s ? 'Under construction' : 'Approved, not yet built', prov: future.credit ? `Form: ${future.credit}` : undefined, rec: { d: f.m.p } }); else if (b) app.select({ t: 'building', id: b.id, name: b.name, x: b.x, z: b.z, top: b.top, base: b.base }); else app.select(null); });
canvas.addEventListener('dblclick', (e) => { const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)); const [x, y] = at(e), t = fleet.pick(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight); if (t) { app.select({ t: 'entity', id: t.e.id }); app.follow(); } else if (p) en.rig.flyTo({ x: p.x, z: p.z, dist: Math.max(400, en.rig.goal.dist * 0.5) }); });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); try { sessionStorage.setItem('lb.lost', String(+(sess('lost') ?? 0) + 1)); sessionStorage.removeItem('lb.force'); } catch { /* ignore */ } setTimeout(() => location.reload(), 1200); });
en.start(); (window as any).lb = { e: en, U, live, fleet, world, app, clock, labels, weather };
