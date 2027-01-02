import * as THREE from 'three';
import type { CityEvent, Entity, Observation, SourceHealth, SourceRecord } from '../../../shared/model.ts';
import { MOVING } from '../../../shared/model.ts';
import { toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import type { Engine } from '../engine/engine.ts';
import type { Live } from '../live/store.ts';
import type { Fleet, Track } from '../live/fleet.ts';
import type { World } from '../live/world.ts';
import { iconPath } from '../live/world.ts';
import { LAYERS, layer, layerOfEntity, layerOfEvent, saveLayers } from '../live/layers.ts';
import { airSpeed, altitude, areaSqFt, boatSpeed, height, HM, LOCALE, METRIC, speed, temp } from '../../../shared/units.ts';
import { ago, dayKey, fDay, fTime, fWhen, h, hourIn, safeUrl, svg } from './dom.ts';
import type { Clock } from './clock.ts';
import type { Pose } from '../engine/camera.ts';
import { DisplayOptions } from './options.ts';
import { CITY, ENGINE } from '../../../shared/city.ts';
import { recordOf, type BuildingRecord, type RecordsMeta } from '../live/records.ts';
import type { PastMaps } from '../live/pastmaps.ts';
import type { Future } from '../live/future.ts';
import type { Tours } from '../live/tours.ts';
import { brief, DIFFICULTY, isDirt, type Trails } from '../live/trails.ts';
import type { TrailRide } from '../live/ride.ts';
import type { MapPlace, Places } from '../live/places.ts';
import { rankOf, SIFTS, sifted, openFor, type Sift } from '../live/sift.ts';
import { tagIcon, tagRow, tags, verdict } from './tags.ts';
import { PACE, STAY, times, WayFinder, type DayWay } from '../live/dayway.ts'; import { legRow, RIDES } from './daylegs.ts';
import { choices, deal, fromTrails, linked, STOPS, type Choice, type DayStretch, TASTES, tastesOf } from '../live/day.ts';
import { agenda, DAY_NAMES, MONTHS, season, span, type AgendaFile, type Item } from '../live/agenda.ts';
const TEXT = CITY.text ?? {};
/** The signup belongs to the city's own address: a copy published somewhere else does not show it. */
const AT_HOME = (() => { if (!CITY.home) return true; try { return [new URL(CITY.home).hostname, 'localhost', '127.0.0.1'].includes(location.hostname); } catch { return false; } })();

const I = { search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500', layers: 'M12 4l8 4.500-8 4.500-8-4.500zM4 13l8 4.500 8-4.500', places: 'M12 21c-4-5-6-8-6-11a6 6 0 1 1 12 0c0 3-2 6-6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4', film: 'M4 6h16v12H4zM8 6v12M16 6v12M4 12h16', pulse: 'M3 12h4l3-7 4 14 3-7h4', x: 'M6 6l12 12M18 6L6 18', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', follow: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 3v4M12 17v4M3 12h4M17 12h4', feed: 'M4 6h16M4 12h16M4 18h10', moon: 'M19 14a8 8 0 1 1-9-9 6.500 6.500 0 0 0 9 9z', bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15zM10 20.500h4', info: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 11v5M12 8v.1', cog: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5' };
export interface Poi { n: string; k: string; x: number; z: number; w: number }
type Sel = { t: 'entity'; id: string } | { t: 'event'; id: string } | { t: 'building'; id?: string; name: string; x: number; z: number; top: number; base: number; rec?: BuildingRecord; recMeta?: RecordsMeta; /** said above the name in place of the neighbourhood */ kick?: string; /** where this shape comes from, when it is not the city's own model */ prov?: string } | { t: 'place'; name: string; kind: string; x: number; z: number; /** a tour stop's telling: text, the way on, picture (address, description, credit), a page to read, whose it is */ text?: string; next?: string | null; img?: [string, string, string] | null; more?: string | null; credit?: string; /** the last stop of a tour */ end?: boolean } | { t: 'obs'; id: string } | { t: 'trail'; id: number; /** every trail picked, when there is more than one */ ids?: number[] } | { t: 'intent'; id: string } | { /** a group ride or a bike event */ t: 'agenda'; id: string };
const BASIS: Record<string, string> = { observed: 'Observed', estimated: 'Estimated', scheduled: 'Scheduled, not confirmed', historical: 'Historical record', simulated: 'Simulated' };
const STAT: Record<string, string> = { IN_TRANSIT_TO: 'Next stop', STOPPED_AT: 'Stopped at', INCOMING_AT: 'Arriving at' };
const OCC: Record<string, string> = { EMPTY: 'empty', MANY_SEATS_AVAILABLE: 'many seats', FEW_SEATS_AVAILABLE: 'few seats', STANDING_ROOM_ONLY: 'standing room', CRUSHED_STANDING_ROOM_ONLY: 'packed', FULL: 'full', NOT_ACCEPTING_PASSENGERS: 'not boarding' };
const COMP = (d: number) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round((((d % 360) + 360) % 360) / 45) % 8];
/** a touch screen, and the phone layout (narrow, or a phone on its side): style.css uses the same query */
const TOUCH = matchMedia('(pointer: coarse)'), COMPACT = matchMedia('(max-width: 760px), (max-height: 500px)');
const get = (k: string, d: any) => { try { return JSON.parse(localStorage.getItem('lb.' + k) ?? 'null') ?? d; } catch { return d; } }, put = (k: string, v: any) => { try { localStorage.setItem('lb.' + k, JSON.stringify(v)); } catch { /* private mode */ } };

const pairs = (l: number[]) => { const o: [number, number][] = []; for (let k = 0; k + 1 < l.length; k += 2) o.push([l[k], l[k + 1]]); return o; };

export class App {
  root = document.getElementById('ui')!; sel: Sel | null = null; private panel = h('aside', { class: 'panel', hidden: true, 'aria-label': 'Details' }); private drawer = h('section', { class: 'drawer', hidden: true }); private open = ''; private feedEl = h('ol', { class: 'feed' }); private clockEl = h('span', { class: 'clock' }); private dateEl = h('span', { class: 'date' }); private wxEl = h('span', { class: 'wx' }); private status = h('button', { class: 'status', title: 'Data sources', onclick: () => this.toggle('sources') }); /** how many trails are selected, in the status line's place, so a selection is not forgotten while panning */ private picked = h('div', { class: 'picked', role: 'status', hidden: true }); private bar = h('div', { class: 'tbar' }); private toast = h('div', { class: 'toast', role: 'status' }); poi: Poi[] = []; streets: [string, number, number][] = []; hoods: { n: string; x: number; y: number; a: number; r: [number, number][] }[] = []; ambient = false; private feedOpen: boolean = get('feed', innerWidth > 760 && innerHeight > 520); private panelT = 0; private lastPanel = ''; notify: boolean = get('notify', false); hood: string | null = null;
  constructor(private en: Engine, private live: Live, private fleet: Fleet, private world: World, private clock: Clock, private hooks: { radar: () => void; drawHood: (r: [number, number][] | null) => void; plain: (on: boolean) => void; overlays?: () => void; past?: PastMaps; future?: Future; tours?: Tours; trails?: Trails; ride?: TrailRide; places?: Places; focus?: (layers: string[] | null, context?: string[]) => void; /** take these places off the map, by index */ veil?: (ids: ReadonlySet<number>) => void; day?: (ids: number[] | null, way?: DayStretch[] | null) => void; /** rides and events on the map, with the one picked; `quiet` while their card is closed, when only a festival with grounds stands there */ agenda?: (items: Item[], pick: string | null, quiet: boolean) => void }) {
    this.opts = new DisplayOptions(en, this.panel); this.listLinks();
    const btn = (id: string, icon: string, label: string, fn?: () => void) => h('button', { class: 'ib', id: 'b-' + id, title: label, 'aria-label': label, onclick: fn ?? (() => this.toggle(id)) }, svg(icon));
    this.root.append(h('header', { class: 'mast' }, h('h1', {}, CITY.title), this.byline(), h('p', {}, this.clockEl, this.dateEl), h('p', {}, this.wxEl)),
      this.compass,
      // the data credit OpenStreetMap's licence asks for, always on the map (About has the full list)
      h('p', { class: 'attrib' }, ...(TEXT.corner ?? ['© ', ['OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright']]).map((c) => (typeof c === 'string' ? c : this.a(c[0], c[1]))), ' · ', h('button', { class: 'lk', onclick: () => this.toggle('about') }, 'Credits')),
      h('nav', { class: 'rail', 'aria-label': 'Tools' }, btn('search', I.search, 'Search  /'), btn('layers', I.layers, 'Layers  L'), btn('places', I.places, 'Places & saved views  P'), btn('time', I.moon, 'Time of day & playback  T'), btn('ambient', I.film, 'Ambient mode  M', () => this.setAmbient(!this.ambient)), btn('settings', I.cog, 'Settings'), btn('about', I.info, 'About  ?')),
      h('section', { class: 'feedbox', 'aria-label': 'City activity', hidden: CITY.feed === false }, h('button', { class: 'feedhead', 'aria-expanded': String(this.feedOpen), onclick: (e: Event) => { this.feedOpen = !this.feedOpen; put('feed', this.feedOpen); (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(this.feedOpen)); this.feedEl.hidden = !this.feedOpen; } }, 'City activity', h('i')), this.feedEl), this.drawer, this.panel, this.bar, this.status, this.picked, this.toast);
    this.feedEl.hidden = !this.feedOpen; live.onObs.push(() => this.renderFeed()); live.onEvents.push((a, snap) => { this.renderFeed(); if (!snap && this.notify) this.pushNotes(a); }); live.onState.push(() => this.renderStatus()); setInterval(() => { this.renderStatus(); this.renderFeed(); if (this.open === 'sources' || this.open === 'places') return; }, 15000); setInterval(() => this.renderMast(), 1000); clock.onChange.push(() => { this.renderMast(); this.renderBar(); if (this.open === 'time') this.renderTime(); }); live.onEnv.push(() => this.renderMast());
    en.rig.onFollowLost = () => this.refreshPanel(true); addEventListener('keydown', (e) => this.key(e)); let idle: any; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); if (this.ambient) idle = setTimeout(() => document.body.classList.add('idle'), 3500); }; addEventListener('pointermove', wake); addEventListener('keydown', wake); addEventListener('pointerdown', wake);
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && this.ambient) this.setAmbient(false); }); en.rig.onUser = () => { if (this.ambient) this.cineHold = performance.now() + 25000; }; this.renderMast(); this.renderBar(); this.renderStatus();
  }
  private cineHold = 0; private opts: DisplayOptions;
  say(s: string) { this.toast.textContent = s; this.toast.classList.add('on'); clearTimeout((this.toast as any).t); (this.toast as any).t = setTimeout(() => this.toast.classList.remove('on'), 2800); }
  private key(e: KeyboardEvent) { if ((e.target as HTMLElement).closest('input,textarea')) { if (e.key === 'Escape') this.close(); return; } if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'Escape' && this.opts.back()) return; const k = e.key.toLowerCase(); if (k === '/') { e.preventDefault(); this.toggle('search'); } else if (k === '?') this.toggle('about'); else if (k === 'l') this.toggle('layers'); else if (k === 'p') this.toggle('places'); else if (k === 't') this.toggle('time'); else if (k === 'm') this.setAmbient(!this.ambient); else if (k === 'h') document.body.classList.toggle('bare'); else if (k === 'u') this.underground(!this.fleet.xray); else if (k === 'n') this.en.rig.flyTo({ az: 0 }, 0.8); else if (k === 'escape') { if (this.ambient) this.setAmbient(false); else if (this.open) this.close(); else this.select(null); } }
  underground(on: boolean) { this.fleet.xray = on ? 1 : 0; this.say(on ? 'Underground view' : 'Surface view'); }
  // ------------------------------------------------------------ masthead
  private renderMast() {
    const t = this.clock.now(); this.clockEl.textContent = fTime(t); this.dateEl.textContent = new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: 'long', month: 'long', day: 'numeric' }); const w = this.clock.weather(), tide = this.live.get('tide'), p: string[] = []; if (w?.tempC != null) p.push(temp(w.tempC)); if (w?.text) p.push(String(w.text)); else if (w?.wx) p.push(w.wx); if (w?.windMps > 5) p.push(`${COMP(w.windDir ?? 0)} wind ${speed(w.windMps)}`); if (tide?.trend && this.clock.isLive) p.push(`tide ${tide.trend}`); this.wxEl.textContent = p.join(' · ').replace(/^(-?\d+°) · (.)/, (_m, a, b) => `${a} · ${b.toUpperCase()}`);
  }
  private renderStatus() { const hs = [...this.live.health.values()].filter((x) => x.state !== 'dormant'), bad = hs.filter((x) => x.state === 'error' || x.state === 'stale').length, s = this.status; s.className = 'status ' + (!this.live.connected ? 'off' : bad > hs.length * 0.25 ? 'warn' : 'ok'); const mv = [...this.fleet.tracks.values()].length; s.replaceChildren(h('i'), !this.live.connected ? 'Reconnecting…' : `${mv.toLocaleString()} moving · ${hs.filter((x) => x.state === 'ok').length} sources live${layer('traffic').on ? ' · street cars simulated' : ''}`); }
  // ------------------------------------------------------------ feed
  private feedItems() {
    const now = this.clock.now(), out: { t: number; id: string; text: string; sub: string; w: number; act: () => void; c: string; icon: string }[] = []; const list = this.clock.isLive ? [...this.live.obs.values()] : this.clock.pastObs;
    for (const o of list) if (!this.hood || (o.lat != null && this.inHood(o.lon!, o.lat))) out.push({ t: o.t, id: o.id, text: o.text, sub: o.certainty === 'observed' ? '' : o.certainty === 'correlation' ? 'Coincidence in the data' : 'Inferred', w: o.weight, act: () => this.select({ t: 'obs', id: o.id }, true), c: 'o-' + o.certainty, icon: o.kind });
    for (const e of this.live.events.values()) { if (e.t > now + 60e3) continue; if (e.severity < 1 && !(this.world.isLive(e, now) && (!e.end || !e.start || e.end - e.start < 5 * 3600e3) && ['sports', 'concert', 'theater', 'festival', 'fireworks', 'parade', 'market', 'satellite-pass'].includes(e.kind))) continue; if (e.basis === 'historical' || (e.start && e.start > now + 3 * 3600e3) || (e.end && e.end < now)) continue; if (now - Math.max(e.t, e.start ?? 0) > 36 * 3600e3 && e.severity < 2) continue; const l = layerOfEvent(e); if (!l || (!l.on && e.severity < 2)) continue; if (this.hood && (e.lat == null || !this.inHood(e.lon!, e.lat))) continue; out.push({ t: Math.min(now, Math.max(e.t, e.start && e.start <= now ? e.start : 0)), id: e.id, text: e.title, sub: e.place && !e.title.includes(e.place) ? e.place : '', w: 0.3 + e.severity * 0.18 + (this.world.isLive(e, now) ? 0.1 : 0), act: () => this.select({ t: 'event', id: e.id }, true), c: 'sev' + e.severity, icon: l.icon }); }
    const seen = new Set<string>(); return out.sort((a, b) => b.w * 2.4 - (now - b.t) / 7.2e6 - (a.w * 2.4 - (now - a.t) / 7.2e6)).filter((x) => { const k = x.text.slice(0, 46); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 24).sort((a, b) => b.t - a.t);
  }
  private feedKey = '';
  renderFeed() { if (this.feedEl.hidden) return; const items = this.feedItems(), now = this.clock.now(), key = items.map((i) => i.id + i.text).join('|') + this.hood; if (key !== this.feedKey) { const had = new Set([...this.feedEl.children].map((c) => (c as any).k)); this.feedKey = key; this.feedEl.replaceChildren(...items.map((i) => { const li = h('li', { class: i.c + (had.size && !had.has(i.id) ? ' new' : '') }, h('button', { onclick: i.act }, h('time', {}, ago(now - i.t)), h('span', {}, i.text, i.sub ? h('em', {}, i.sub) : null))); (li as any).k = i.id; (li as any).ts = i.t; return li; })); if (!items.length) this.feedEl.append(h('li', { class: 'quiet' }, 'Nothing notable right now.')); } else for (const li of this.feedEl.children) { const tm = li.querySelector('time'); if (tm) tm.textContent = ago(now - (li as any).ts); } }
  // ------------------------------------------------------------ selection
  private renderPicked(n: number) {
    this.picked.hidden = !n; this.status.hidden = n > 0;
    this.picked.replaceChildren(...(n ? [h('span', {}, `${n} trail${n > 1 ? 's' : ''} selected`), h('button', { title: 'Clear the selection', 'aria-label': 'Clear the selection', onclick: () => this.select(null) }, svg(I.x, 11))] : []));
  }
  select(s: Sel | null, fly = false) {
    if (!(s?.t === 'intent' && s.id === 'see')) this.setArea(null);
    const trails = s?.t === 'trail' ? s.ids ?? [s.id] : []; this.renderPicked(trails.length); this.hooks.trails?.highlight(trails); if (s?.t !== 'trail') this.adding = false; this.hooks.trails?.mark(null); if (!(s?.t === 'intent' && (s.id === 'trails' || (s.id === 'see' && this.area))) && !(this.focusOf === 'eat' && this.eatMode === 'day' && (s?.t === 'place' || (s?.t === 'intent' && s.id === 'eat')))) { this.hooks.trails?.light(null); this.showDay(null); } if (!s || s.t === 'trail' || (s.t === 'intent' && s.id !== this.focusOf)) this.setFocus(null); this.showAgenda(s?.t === 'agenda' ? s.id : null, s?.t === 'agenda' || (s?.t === 'intent' && s.id === 'events')); if (s !== this.sel) this.panel.classList.remove('peek'); this.sel = s; this.fleet.selected = s?.t === 'entity' ? s.id : null; this.world.selected = s && (s.t === 'entity' || s.t === 'event') ? s.id : null; this.world.invalidate(); this.lastPanel = ''; if (!s) { this.panel.hidden = true; if (this.en.rig.follow) this.en.rig.follow = null; return; } const p = this.where(s); if (fly && p) { const d = this.en.rig.goal.dist; this.en.rig.flyTo({ x: p[0], z: p[1], dist: Math.min(d, s.t === 'entity' && MOVING.has((this.live.entities.get(s.id)?.kind ?? 'other') as any) ? 1800 : 2600) }); if (s.t === 'entity' && this.fleet.tracks.has(s.id)) setTimeout(() => this.follow(), 60); } this.refreshPanel(true);
  }
  /** While on, each trail clicked or tapped joins the selection (Shift-click or Cmd-click does the same at any time). */
  adding = false;
  /** Add a trail to those selected, or take it out if it is among them. */
  addTrail(i: number) {
    const s = this.sel?.t === 'trail' ? this.sel : null, had = s ? s.ids ?? [s.id] : [], ids = had.includes(i) ? had.filter((x) => x !== i) : [...had, i], on = this.adding;
    this.select(ids.length ? { t: 'trail', id: ids[0], ids: ids.length > 1 ? ids : undefined } : null); this.adding = on && ids.length > 0; if (ids.length) this.refreshPanel(true);
  }
  private addButton() { return h('button', { 'aria-pressed': String(this.adding), title: TOUCH.matches ? '' : 'Or Shift-click trails on the map', onclick: () => { this.adding = !this.adding; this.refreshPanel(true); } }, this.adding ? 'Done adding' : 'Add trails'); }
  /** The card for several trails: what they come to together, then each one, to open or take out. */
  private trailSet(ids: number[]): (Node | null)[] {
    const T = this.hooks.trails!, ts = ids.map((i) => ({ i, t: T.list[i], st: T.stats(i) })).filter((x) => x.t), sum = (f: (x: (typeof ts)[number]) => number) => ts.reduce((a, x) => a + f(x), 0), km = sum((x) => x.t.km);
    return [h('p', { class: 'kick' }, `${ts.length} trails selected`), h('h2', {}, METRIC ? `${km.toFixed(1)} km in all` : `${(km * 0.621371).toFixed(1)} mi in all`),
      h('dl', {}, this.row('Climb', `${height(sum((x) => x.st.climb))} up, ${height(sum((x) => x.st.descent))} down`)!),
      h('div', { class: 'tset' }, ...ts.map(({ i, t }) => h('div', {}, h('button', { onclick: () => this.select({ t: 'trail', id: i }, true) }, h('i', { style: `background:${T.color(i)}` }), h('span', {}, t.n, h('em', {}, brief(t)))), h('button', { class: 'rm', 'aria-label': `Take out ${t.n}`, onclick: () => this.addTrail(i) }, svg(I.x, 12))))),
      h('div', { class: 'acts' }, this.addButton(), h('button', { onclick: () => this.select(null) }, 'Clear')),
      h('p', { class: 'quiet' }, this.adding ? 'Pick trails on the map to add them; pick one again to take it out.' : 'Each trail ridden once, one way. The way between them is not counted.')];
  }
  private where(s: Sel): [number, number] | null { if (s.t === 'entity') { const t = this.fleet.tracks.get(s.id); if (t) return [t.x, t.z]; const e = this.live.entities.get(s.id); return e ? [toX(e.lon), toZ(e.lat)] : null; } if (s.t === 'event') { const e = this.live.events.get(s.id); if (!e) return null; const v = e.props.venue ? this.world.venues.get(String(e.props.venue)) : null; return e.lat != null ? [toX(e.lon!), toZ(e.lat)] : v ? [toX(v.lon), toZ(v.lat)] : null; } if (s.t === 'obs') { const o = this.live.obs.get(s.id) ?? this.clock.pastObs.find((x) => x.id === s.id); return o?.lat != null ? [toX(o.lon!), toZ(o.lat)] : null; } if (s.t === 'trail') return this.hooks.trails?.center(s.id) ?? null; if (s.t === 'intent') return null; if (s.t === 'agenda') { const r = this.agendaNow().find((i) => i.id === s.id)?.r; return r?.lat != null && r.lon != null ? [toX(r.lon), toZ(r.lat)] : null; } return [s.x, s.z]; }
  // ---- ride along: the camera sits low behind a vehicle and turns as it turns, until the visitor takes the camera back
  private riding: string | null = null; private rideTimer: ReturnType<typeof setInterval> | null = null; private rideOpened = false;
  ride() {
    if (this.sel?.t !== 'entity') return; const id = this.sel.id, rig = this.en.rig, t0 = this.fleet.tracks.get(id); if (!t0) return;
    // high enough to see over the roofs beside a street; a plane or a ferry has open air and wants more room
    const air = t0.kind === 'aircraft' || t0.kind === 'helicopter', sea = t0.kind === 'ferry' || t0.kind === 'vessel';
    rig.startFollow(() => this.fleet.pos(id)); rig.goal.dist = air ? 420 : sea ? 260 : 240; rig.goal.tilt = air ? 18 : sea ? 24 : 38; this.riding = id;
    if (!this.rideTimer) { this.en.r.domElement.addEventListener('pointerdown', () => { this.riding = null; }); this.rideTimer = setInterval(() => {
      const t = this.riding ? this.fleet.tracks.get(this.riding) : null; if (!t || !rig.follow) { if (this.riding) { this.riding = null; this.refreshPanel(true); } if (this.rideOpened) { this.rideOpened = false; this.underground(false); } return; }
      rig.goal.az = rig.pose.az + ((((t.hd - rig.pose.az) % 360) + 540) % 360) - 180;         // the short way round
      // while the vehicle is in a tunnel the ground is opened up so it can be seen, and closed again when it comes out
      const under = t.u === 1; if (under && !this.fleet.xray) { this.underground(true); this.rideOpened = true; } else if (!under && this.rideOpened) { this.rideOpened = false; this.underground(false); }
    }, 120); }
    this.refreshPanel(true);
  }
  follow() { if (this.sel?.t !== 'entity') return; const id = this.sel.id; this.en.rig.startFollow(() => this.fleet.pos(id)); if (this.en.rig.goal.dist > 5200) this.en.rig.goal.dist = 1900; this.refreshPanel(true); }
  /** A small compass under the tools: it turns with the map, and a click turns the map north up. */
  private needle = (() => { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '-20 -20 40 40'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<circle r="18.5" class="cr"/><g class="nd"><path d="M0,-14 L4.2,0 L-4.2,0 Z" class="nn"/><path d="M0,14 L4.2,0 L-4.2,0 Z" class="ns"/><circle r="1.8" class="hub"/><text y="-15.5" class="nl">N</text></g>'; return s; })();
  private compass = h('button', { class: 'compass', title: 'Compass: click to turn north up', 'aria-label': 'Turn the map north up', onclick: () => this.en.rig.flyTo({ az: 0 }) }, this.needle);
  private compassAz = NaN;
  tick(now: number) { { const az = Math.round(this.en.rig.pose.az * 2) / 2; if (az !== this.compassAz) { this.compassAz = az; (this.needle.querySelector('.nd') as SVGGElement).setAttribute('transform', `rotate(${-az})`); } } if (now - this.panelT > 900) { this.panelT = now; this.refreshPanel(false); } if (this.ambient && now > this.cineHold && now > this.cineNext) this.cinematic(now); }
  private row(k: string, v: any) { return v == null || v === '' ? null : h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, v)); }
  private refreshPanel(force: boolean) {
    const s = this.sel; if (!s) return; let body: (Node | null)[] = []; if (s.t === 'entity') { const e = this.live.entities.get(s.id) ?? this.fleet.tracks.get(s.id)?.e; if (!e) { this.panel.replaceChildren(this.xbtn(), h('p', { class: 'gone' }, 'No longer reporting.')); return; } body = this.entity(e); } else if (s.t === 'event') { const e = this.live.events.get(s.id); if (!e) { this.select(null); return; } body = this.event(e); } else if (s.t === 'obs') { const o = this.live.obs.get(s.id) ?? this.clock.pastObs.find((x) => x.id === s.id); if (!o) { this.select(null); return; } body = this.obs(o); } else if (s.t === 'trail') body = s.ids ? this.trailSet(s.ids) : this.trail(s.id); else if (s.t === 'intent') body = this.intent(s.id); else if (s.t === 'agenda') body = this.agendaCard(s.id); else body = this.place(s);
    this.panel.classList.toggle('wide', s.t === 'intent' && s.id === 'weather'); this.panel.classList.toggle('intent', s.t === 'intent'); const keep = this.panel.querySelector('.async'); const key = body.map((b) => b?.textContent ?? '').join('¦') + (this.en.rig.follow ? 1 : 0); if (!force && key === this.lastPanel) return; this.lastPanel = key; this.panel.hidden = false; const y = this.panel.scrollTop; this.panel.replaceChildren(this.grip, this.xbtn(), ...(body.filter(Boolean) as Node[])); if (keep && !force) this.panel.append(keep); else if (s.t === 'entity' || s.t === 'event' || s.t === 'place' || s.t === 'building') this.extra(s); this.panel.scrollTop = force ? 0 : y;
    if (s.t === 'building') this.opts.offer(s.id, () => this.sel === s);
  }
  /** On a phone the card is a sheet at the foot of the screen: its handle folds it down to the title (swipe or tap) to show the map. */
  private grip = (() => { let y0 = 0; const b = h('button', { class: 'grip', 'aria-label': 'Fold or unfold the card' });
    b.addEventListener('pointerdown', (e) => { y0 = e.clientY; b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointerup', (e) => { const dy = e.clientY - y0; this.peek(Math.abs(dy) < 12 ? !this.panel.classList.contains('peek') : dy > 0); });
    this.panel.addEventListener('click', (e) => { if (this.panel.classList.contains('peek') && !(e.target as HTMLElement).closest('.x,.grip')) this.peek(false); });
    return b; })();
  private peek(on: boolean) { this.panel.classList.toggle('peek', on); if (on) this.panel.scrollTop = 0; }
  private xbtn() { return h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.select(null) }, svg(I.x, 14)); }
  private prov(source: string, t: number, basis: string) { const now = this.clock.now(), a = now - t, hs = this.live.health.get(source); return h('p', { class: 'prov' + (basis !== 'observed' ? ' soft' : '') }, h('b', {}, BASIS[basis] ?? basis), a > -60e3 && a < 400 * 86400e3 ? ` · ${ago(a)} ago` : '', ` · ${this.srcName(source)}`, hs?.state === 'stale' || hs?.state === 'error' ? h('em', {}, ' · source not responding') : ''); }
  private names = new Map<string, string>(); private srcName(id: string) { return this.names.get(id) ?? id; } setNames(l: SourceRecord[]) { for (const r of l) this.names.set(r.id, r.name); }
  private entity(e: Entity): (Node | null)[] {
    const p = e.props as any, air = e.kind === 'aircraft' || e.kind === 'helicopter', mv = MOVING.has(e.kind), rows: (Node | null)[] = []; let title = e.label, kick = layerOfEntity(e)?.name ?? e.kind; const tr = this.fleet.tracks.get(e.id);
    if (air) { kick = p.typeName ?? p.type ?? (e.kind === 'helicopter' ? 'Helicopter' : 'Aircraft'); rows.push(p.from || p.to ? this.row('Route', [p.from, p.to].filter(Boolean).join(' → ')) : null, this.row('Altitude', p.onGround ? 'On the ground' : e.alt != null ? `${altitude(e.alt)}${p.vr > 1.5 ? ', climbing' : p.vr < -1.5 ? ', descending' : ''}` : null), this.row('Speed', e.speed ? airSpeed(e.speed) : null), this.row('Heading', e.heading != null ? COMP(e.heading) : null), this.row('Callsign', p.callsign !== title ? p.callsign : null)); }
    else if (e.kind === 'vessel') { kick = p.class ? `${p.class[0].toUpperCase()}${p.class.slice(1)} vessel` : 'Vessel'; rows.push(this.row('Status', p.status), this.row('Destination', p.dest), this.row('Speed', e.speed != null ? boatSpeed(e.speed) : null), this.row('Length', p.length ? `${Math.round(p.length)} m` : null)); }
    else if (mv) { kick = ({ subway: 'Subway', lightrail: 'Trolley', commuter: 'Commuter rail', bus: 'Bus', silverline: 'Silver Line', ferry: 'Ferry', shuttle: 'Shuttle', amtrak: 'Amtrak' } as any)[e.kind]; title = ['Red', 'Orange', 'Blue'].includes(p.route) ? `${p.route} Line` : /^Green/.test(p.route) ? `Green Line ${p.route.slice(-1)}` : p.route === 'Mattapan' ? 'Mattapan trolley' : e.label; rows.push(this.row('Toward', p.to), this.row(STAT[p.status] ?? 'Stop', p.stop), this.row('Crowding', OCC[p.occupancy]), this.row('Car', p.vehicle), this.row('Train', p.train), this.row('Speed', e.speed ? speed(e.speed) : null), tr?.u === 1 ? this.row('Position', 'Underground') : null); }
    else if (e.kind === 'bikeshare') { kick = TEXT.bikeshare ?? 'Bike share'; rows.push(this.row('Bikes', `${p.bikes ?? 0}${p.ebikes ? `, ${p.ebikes} electric` : ''}`), this.row('Open docks', p.docks), this.row('Status', p.status)); }
    else if (e.kind === 'station') { kick = 'Station'; rows.push(h('div', { class: 'lines' }, ...(p.names ?? p.lines ?? []).map((n: string, i: number) => h('span', { style: `--c:${/^#[0-9a-f]{3,8}$/i.test(p.colors?.[i] ?? '') ? p.colors[i] : '#777'}` }, n))), this.row('Accessible', p.accessible == null ? null : p.accessible ? 'Yes' : 'No')); }
    else { for (const r of (p.readings ?? []).slice(0, 10)) rows.push(this.row(r.name, `${r.value}${r.unit ? ' ' + r.unit : ''}`)); for (const [k, v] of Object.entries(p)) if (!['readings', 'color', 'image', 'url', 'layer', 'venue', 'colors', 'lines', 'names', 'modes', 'stopId', 'path', 'attribution', 'lat', 'lon'].includes(k) && (typeof v === 'string' || typeof v === 'number') && rows.length < 10) rows.push(this.row(k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), String(v))); if (e.kind === 'venue') kick = 'Venue'; }
    const img = safeUrl(p.image), url = safeUrl(p.url);
    return [h('p', { class: 'kick' }, kick), h('h2', {}, title), img ? h('figure', {}, h('img', { src: '/api/img?u=' + encodeURIComponent(img) + '&t=' + Math.floor(Date.now() / 60000), alt: e.label, loading: 'lazy' }), p.attribution ? h('figcaption', {}, p.attribution) : null) : null, h('dl', {}, ...rows.filter(Boolean) as Node[]), mv ? h('div', { class: 'acts' }, this.en.rig.follow ? h('button', { onclick: () => { this.en.rig.follow = null; this.refreshPanel(true); } }, 'Stop following') : h('button', { class: 'pri', onclick: () => this.follow() }, 'Follow'), h('button', { onclick: () => this.ride(), title: 'Follow from just behind, turning as it turns' }, this.riding === e.id ? 'Riding' : 'Ride along'), url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'More') : null) : h('div', { class: 'acts' }, h('button', { onclick: () => this.fly(e.lon, e.lat) }, 'Go there'), url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'More') : null), this.prov(e.source, e.t, e.basis), air ? h('p', { class: 'note' }, (METRIC ? 'Altitude is compressed in the scene above 250 m.' : 'Altitude is compressed in the scene above 800 ft.') + ' Routes are community schedules and can be wrong.') : null];
  }
  private event(e: CityEvent): (Node | null)[] {
    const p = e.props as any, now = this.clock.now(), url = safeUrl(e.url), when = e.start ? (p.allDay ? fDay(e.start) : fWhen(e.start, now)) + (e.end && e.end > e.start + 60e3 && e.end - e.start < 40 * 86400e3 && !p.allDay ? ` – ${dayKey(e.end) === dayKey(e.start) ? fTime(e.end) : fWhen(e.end, now)}` : '') : null; const skip = ['venue', 'path', 'polygon', 'state', 'color', 'layer', 'home', 'away', 'score', 'allDay', 'league', 'period', 'url', 'image', 'approx']; const kick = e.kind === '311' ? '311 request' : (e.kind[0].toUpperCase() + e.kind.slice(1)).replace(/-/g, ' ');
    return [h('p', { class: 'kick' }, p.league ?? kick, this.world.isLive(e, now) ? h('b', { class: 'live' }, 'now') : null), h('h2', {}, e.title), p.home && p.away && p.score ? h('p', { class: 'score' }, String(p.score), p.period ? h('em', {}, String(p.period)) : null) : null, e.detail ? h('p', { class: 'detail' }, e.detail) : null, h('dl', {}, ...([this.row('When', when), this.row('Where', e.place), ...Object.entries(p).filter(([k, v]) => !skip.includes(k) && (typeof v === 'string' || typeof v === 'number')).slice(0, 5).map(([k, v]) => this.row(k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), String(v))), p.approx ? this.row('Location', 'Approximate by design') : null].filter(Boolean) as Node[])), h('div', { class: 'acts' }, this.where({ t: 'event', id: e.id }) ? h('button', { onclick: () => this.select({ t: 'event', id: e.id }, true) }, 'Go there') : null, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Source') : null), this.prov(e.source, e.t, e.basis), e.kind === 'crime-report' || e.kind === 'fire-report' || e.kind === 'crash' ? h('p', { class: 'note' }, 'A published record of the past, delayed and generalized. It is not an active emergency.') : null];
  }
  private obs(o: Observation): (Node | null)[] { const C = { observed: 'Observed fact', correlation: 'Correlation: these happened together. One may not have caused the other', inferred: 'Inferred explanation: a plausible guess, not a reported fact' } as const; const ev = o.evidence.map((id) => this.live.events.get(id) ?? this.live.entities.get(id)).filter(Boolean) as (CityEvent | Entity)[]; return [h('p', { class: 'kick' }, 'City activity'), h('h2', { class: 'obs' }, o.text), h('p', { class: 'cert ' + o.certainty }, C[o.certainty]), ev.length ? h('div', { class: 'ev' }, h('h3', {}, 'Based on'), ...ev.slice(0, 8).map((e) => h('button', { onclick: () => this.select('title' in e ? { t: 'event', id: e.id } : { t: 'entity', id: e.id }, true) }, 'title' in e ? e.title : e.label))) : null, h('p', { class: 'prov' }, `${fWhen(o.t, this.clock.now())} · ${o.sources.map((s) => this.srcName(s)).join(', ')}`)]; }
  // ---- "I want to...": ways in by intent (city.json explore). Each sets the map up and opens a card in the panel.
  private finder = { diff: 'any', len: 'any', sys: '' }; private focusOf: string | null = null;
  /** the kinds of place each intent brings forward */
  private static FOCUS: Record<string, string[]> = { rent: ['bike-shops'], eat: ['coffee', 'drinks', 'food'] };
  /** kinds of place kept as they are (not faded) while an intent has the focus: what its card refers to */
  private static CONTEXT: Record<string, string[]> = { rent: ['trailheads'] };
  private setFocus(id: string | null) { this.focusOf = id; this.sieve(new Set()); this.hooks.focus?.(id ? App.FOCUS[id] ?? null : null, id ? App.CONTEXT[id] ?? [] : []); }
  /** A test for "on screen now" (in front of the camera, inside the frame, not past the horizon) and the view's middle. */
  private view() {
    const cam = this.en.rig.cam, P = this.en.rig.pose, v = new THREE.Vector3(), far = P.dist * 2.1; cam.updateMatrixWorld();
    const sees = (x: number, z: number) => { v.set(x, this.en.city.height(x, z), z); if (v.distanceTo(cam.position) > far) return false; v.project(cam); return v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1; };
    return { sees, cx: P.x, cz: P.z };
  }
  /** Fly to fit these places in view. */
  private fit(ps: { x: number; north: number }[]) {
    if (!ps.length) return; const xs = ps.map((p) => p.x), ns = ps.map((p) => p.north), x0 = Math.min(...xs), x1 = Math.max(...xs), n0 = Math.min(...ns), n1 = Math.max(...ns);
    this.en.rig.flyTo({ x: (x0 + x1) / 2, z: -(n0 + n1) / 2, dist: Math.min(14000, Math.max(1600, Math.max(x1 - x0, n1 - n0) * 1.5)), tilt: 45 });
  }
  renderExplore() {
    const list = CITY.explore ?? []; if (!list.length || document.querySelector('.explore')) return;
    // on a phone the list folds into one button, opens on a tap and folds again once something is picked or the map is touched
    const fold = () => { if (COMPACT.matches) { el.classList.remove('open'); head.setAttribute('aria-expanded', 'false'); } };
    const head = h('button', { class: 'xk', 'aria-expanded': 'false', onclick: () => { if (!COMPACT.matches) return; const o = el.classList.toggle('open'); head.setAttribute('aria-expanded', String(o)); if (o) { this.close(); this.select(null); } } }, 'I want to…');
    const el = h('nav', { class: 'explore', 'aria-label': 'I want to' }, head,
      ...list.map((x) => h('button', { class: x.later ? 'later' : '', onclick: () => { fold(); this.go(x.id); } }, x.label, x.later ? h('em', {}, 'coming soon') : null)),
      h('button', { class: 'lk', onclick: () => { fold(); this.toggle('layers'); } }, 'All layers'));
    this.en.r.domElement.addEventListener('pointerdown', fold);
    this.root.append(el);
  }
  private go(id: string) {
    const x = (CITY.explore ?? []).find((e) => e.id === id); if (!x) return;
    if (!x.later && id === 'rent') { for (const l of LAYERS) if (l.overlay && ['bike-shops', 'trailheads'].includes(l.overlay)) l.on = true; this.layerChange(); }
    if (!x.later && id === 'eat') { for (const l of LAYERS) if (l.overlay && ['coffee', 'drinks', 'food'].includes(l.overlay)) l.on = true; this.layerChange(); this.eatKind = 'any'; this.dealDay(true); }
    this.select({ t: 'intent', id }); if (id === 'events' && !x.later) this.frameAgenda();
    if (!x.later && App.FOCUS[id]) { this.setFocus(id); if (id === 'rent') this.fit((this.hooks.places?.list ?? []).filter((p) => p.layer === 'bike-shops')); }
  }
  private intent(id: string): (Node | null)[] {
    const x = (CITY.explore ?? []).find((e) => e.id === id), title = x?.label ?? '';
    if (!x || x.later) return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), h('p', { class: 'quiet' }, 'Coming soon.'), ...(TEXT.soon?.length ? [h('p', { class: 'quiet' }, h('button', { class: 'lk', onclick: () => this.toggle('about') }, 'See what else is coming'))] : [])];
    if (id === 'weather') return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), ...this.outlook()];
    if (id === 'trails') return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), ...this.finderCard()];
    if (id === 'eat') return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), ...(this.day ? [this.eatTabs()] : []), ...(this.day && this.eatMode === 'day' ? this.dayCard() : this.eatCard())];
    if (id === 'rent') return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), ...this.rentCard()];
    if (id === 'events') return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), ...this.agendaList()];
    if (id === 'see') return [h('p', { class: 'kick' }, 'I want to…'), h('h2', {}, title), ...this.areasCard()];
    return [h('h2', {}, title)];
  }
  // ---- rides and events: what is on by day, from the city's own list (static/events.json)
  agendaFile: AgendaFile | null = null; private agendaKey = '';
  /** Test switch ?date=2027-09-24: rides and events as they stand at 9 in the morning of that day. */
  private static DATE = /^\d{4}-\d\d-\d\d$/.exec(new URLSearchParams(location.search).get('date') ?? '')?.[0];
  private agendaNow() { const now = Date.now(); return agenda(this.agendaFile ?? {}, App.DATE ?? dayKey(now), App.DATE ? 540 : Math.floor(hourIn(now) * 60)); }
  setAgenda(f: AgendaFile | null) { this.agendaFile = f; if (this.sel) this.select(this.sel); else this.showAgenda(null, false); }
  private showAgenda(pick: string | null, on: boolean) {
    const items = this.agendaNow().filter((i) => on || (i.kind === 'event' && i.r.grounds)), key = items.map((i) => i.id + i.days + i.today + i.rest).join() + '|' + pick + on; if (key === this.agendaKey) return; this.agendaKey = key; this.hooks.agenda?.(items, pick, !on);
    const T = this.hooks.trails, name = items.find((i) => i.id === pick)?.r.trail; if (T && name) T.light(T.list.flatMap((t, i) => (t.n === name ? [i] : [])));
  }
  /** The part of the screen left free by the menu and the card, as fractions: left, right, top, bottom. */
  private free() { const W = innerWidth, H = innerHeight; return COMPACT.matches ? (W > H ? [0.04, 0.5, 0.2, 0.95] : [0.08, 0.92, 0.2, 0.42]) : [260 / W, 1 - 350 / W, 0.12, 0.92]; }
  /** Fly to a view with its middle in the free part of the screen. */
  private flyClear(p: Pose, s?: number) {
    const [l, r, t, b] = this.free(), a = (p.az * Math.PI) / 180, k = 2 * p.dist * Math.tan((this.en.rig.cam.fov * Math.PI) / 360), rt = (0.5 - (l + r) / 2) * k * this.en.rig.cam.aspect, fw = ((t + b) / 2 - 0.5) * (k / Math.sin((p.tilt * Math.PI) / 180));
    this.en.rig.flyTo({ ...p, x: p.x + Math.cos(a) * rt + Math.sin(a) * fw, z: p.z + Math.sin(a) * rt - Math.cos(a) * fw }, s);
  }
  /** Opening the list leaves the map alone when most of its pins can be seen already, and else fits them all in view. */
  private frameAgenda() {
    const ps = this.agendaNow().flatMap(({ r, rest }) => (r.lat != null && r.lon != null && !rest ? [[toX(r.lon), toZ(r.lat)]] : [])); if (!ps.length) return; const rig = this.en.rig, [l, r, t, b] = this.free(), v = new THREE.Vector3(); rig.cam.updateMatrixWorld();
    if (ps.filter(([x, z]) => { v.set(x, this.en.city.height(x, z), z).project(rig.cam); const u = (v.x + 1) / 2, w = (1 - v.y) / 2; return v.z < 1 && u > l && u < r && w > t && w < b; }).length > ps.length * 0.6) return;
    const az = rig.goal.az, tilt = 58, a = (az * Math.PI) / 180, U = ps.map(([x, z]) => x * Math.cos(a) + z * Math.sin(a)), F = ps.map(([x, z]) => x * Math.sin(a) - z * Math.cos(a)), mid = (q: number[]) => (Math.min(...q) + Math.max(...q)) / 2, wide = (q: number[]) => Math.max(...q) - Math.min(...q), k = 2 * Math.tan((rig.cam.fov * Math.PI) / 360), u = mid(U), f = mid(F);
    this.flyClear({ x: u * Math.cos(a) + f * Math.sin(a), z: u * Math.sin(a) - f * Math.cos(a), az, tilt, dist: Math.min(42000, Math.max(1600, 1.2 * Math.max(wide(U) / (k * rig.cam.aspect * (r - l)), (wide(F) * Math.sin((tilt * Math.PI) / 180)) / (k * (b - t))))) }, 1.6);
  }
  openAgenda(id: string) { const it = this.agendaNow().find((i) => i.id === id); if (!it) return; this.select({ t: 'agenda', id }); this.goAgenda(id); }
  private goAgenda(id: string) { const r = this.agendaNow().find((i) => i.id === id)?.r, p = this.where({ t: 'agenda', id }), v = r && 'view' in r ? r.view : null, g = this.en.rig.goal; if (v) this.flyClear(COMPACT.matches ? { ...v, dist: v.dist * 1.7 } : v, 1.6); else if (p) this.flyClear({ ...g, x: p[0], z: p[1], dist: Math.min(g.dist, 2600) }, 1.2); }
  private at(t?: string) { if (!t) return null; const [a, b] = t.split(':').map(Number); return this.hhmm(a * 60 + b); }
  private agendaList(): (Node | null)[] {
    const all = this.agendaNow(); if (!all.length) return [h('p', { class: 'quiet' }, 'Nothing listed right now.')]; this.showAgenda(null, true);
    const row = (i: Item) => h('button', { class: 'rv' + (i.today ? ' now' : '') + (i.rest ? ' rest' : ''), onclick: () => this.openAgenda(i.id) }, h('span', { class: 'cal' }, ...i.tag.map((t) => h('b', {}, t))), h('span', {}, i.r.n, h('small', {}, (i.kind === 'ride' ? [this.at(i.r.time), i.r.where ?? 'Start varies', i.r.level, i.r.ask && i.r.where ? 'check first' : null] : [span(i.r), i.r.where]).filter(Boolean).join(' · '))));
    const part = (title: string, l: Item[]) => (l.length ? [h('h3', {}, title), h('div', { class: 'xlist' }, ...l.map(row))] : []), rides = all.filter((i) => i.kind === 'ride' && !i.rest), rest = all.filter((i) => i.rest);
    const today = all.filter((i) => i.today), wd = DAY_NAMES[new Date((App.DATE ?? dayKey(Date.now())) + 'T00:00:00Z').getUTCDay()];
    return [...(today.length ? part(`Today, ${wd}`, today) : [h('p', { class: 'quiet' }, `No rides listed for the rest of today, ${wd}.`)]), ...part('This week', rides.filter((i) => !i.today)), ...part('Big events', all.filter((i) => i.kind === 'event' && !i.today)), ...part('Back in season', rest),
      h('p', { class: 'quiet' }, 'Rides change with weather and holidays. Check with the organizer before you go.')];
  }
  private agendaCard(id: string): (Node | null)[] {
    const i = this.agendaNow().find((x) => x.id === id), back = h('button', { class: 'back', onclick: () => this.select({ t: 'intent', id: 'events' }) }, `‹ ${(CITY.explore ?? []).find((e) => e.id === 'events')?.label ?? 'Rides and events'}`); if (!i) return [back, h('p', { class: 'quiet' }, 'This is over.')]; this.showAgenda(id, true);
    const r = i.r, url = safeUrl(r.url), ck = r.checked?.split('-').map(Number), p = this.where({ t: 'agenda', id });
    const when = i.kind === 'event' ? `${span(i.r)}, ${i.r.from.slice(0, 4)}` : [`${DAY_NAMES[['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(i.r.day)]}s`, this.at(i.r.time)].filter(Boolean).join(', ');
    return [back, h('p', { class: 'kick' }, i.kind === 'event' ? 'Bike event' : 'Group ride', i.today ? h('b', { class: 'live' }, 'today') : null), h('h2', {}, r.n), r.what ? h('p', { class: 'detail' }, r.what) : null,
      h('dl', {}, ...([this.row('When', when), i.kind === 'ride' && i.r.months ? this.row('Season', season(i.r.months)) : null, this.row(i.kind === 'ride' ? 'Meet at' : 'Where', r.where), i.kind === 'ride' ? this.row('Level', i.r.level) : null, this.row('Run by', r.by)].filter(Boolean) as Node[])), r.ask ? h('p', { class: 'note' }, r.ask) : null,
      h('div', { class: 'acts' }, url ? h('a', { class: 'pri', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Details') : null, p ? h('button', { onclick: () => this.goAgenda(id) }, 'Go there') : null),
      h('p', { class: 'quiet' }, ck ? `Checked ${MONTHS[ck[1] - 1]} ${ck[2]}, ${ck[0]}. Confirm before you go.` : 'Confirm before you go.')];
  }
  /** The area picked under Explore areas, lit up on the map until another is picked, it is picked again, or the card closes. */
  private area: string | null = null;
  private areasCard(): Node[] {
    return [h('div', { class: 'xlist' }, ...(CITY.places ?? []).map(([n, p]) => h('button', { class: n === this.area ? 'lit' : '', 'aria-pressed': String(n === this.area), onclick: () => { const on = n !== this.area; this.setArea(on ? n : null); if (on) this.en.rig.flyTo(p); this.refreshPanel(true); } }, n)))];
  }
  private setArea(n: string | null) {
    if (n === this.area) return; this.area = n; const a = CITY.places?.find((p) => p[0] === n)?.[2], T = this.hooks.trails;
    void this.en.city.pickArea(a && 'r' in a ? a : null);
    T?.light(a && 'trails' in a ? T.list.flatMap((t, i) => (t.sys === a.trails && T.visible(t) ? [i] : [])) : null);
  }
  /** Seven days of riding weather, the weekend marked, with the best day said in words. */
  private outlook(): (Node | null)[] {
    const f = this.live.env.get('forecast')?.value as { days?: any[]; source?: string } | undefined, days = (f?.days ?? []).filter((d) => typeof d.t === 'number');
    if (!days.length) return [h('p', { class: 'quiet' }, 'The forecast has not arrived yet. It comes from Open-Meteo every hour.')];
    const tz = CITY.tz, wd = (t: number) => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: tz }).format(t), long = (t: number) => new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: tz }).format(t);
    const word = (c: number) => (c >= 95 ? 'Storms' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'Snow' : (c >= 51 && c <= 67) || (c >= 80 && c <= 82) ? 'Rain' : c === 45 || c === 48 ? 'Fog' : c >= 3 ? 'Cloudy' : c >= 1 ? 'Partly cloudy' : 'Clear');
    const rain = (mm: number) => (mm < 0.3 ? 'dry' : METRIC ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(2)} in`);
    // lower is better for riding: rain chance and amount, wind, and distance from a comfortable high (about 18 °C)
    const score = (d: any) => (d.rainPct ?? 0) * 0.6 + Math.min(d.rainMm ?? 0, 20) * 3 + Math.max(0, (d.windMps ?? 0) - 6) * 4 + Math.abs((d.hiC ?? 18) - 18) * 1.2;
    // a good riding day: little chance of rain and little of it, wind under about 20 mph, a high neither freezing nor sweltering
    const good = (d: any) => (d.rainPct ?? 0) < 35 && (d.rainMm ?? 0) < 1 && (d.windMps ?? 0) < 9 && (d.hiC ?? 18) >= 4 && (d.hiC ?? 18) <= 32;
    const best = (ds: any[]) => ds.reduce((a, b) => (score(b) < score(a) ? b : a), ds[0]), wkd = days.filter((d) => ['Sat', 'Sun'].includes(wd(d.t))), wet = days.filter((d) => (d.rainMm ?? 0) >= 2.5);
    const b = best(days), bw = wkd.length ? best(wkd) : null, goods = days.filter(good), name = (d: any) => (d === days[0] ? 'today' : wd(d.t));
    const said = [wet.length ? `Rain ${wet.map(name).join(', ')}.` : 'No real rain in the next week.',
      goods.length ? `Good riding days: ${goods.map(name).join(', ')}. Best: ${b === days[0] ? 'today' : long(b.t)}${bw && bw !== b && good(bw) ? `; at the weekend, ${long(bw.t)}` : ''}.` : `No ideal days ahead; the best of them: ${b === days[0] ? 'today' : long(b.t)}.`].join(' ');
    return [
      h('div', { class: 'wk' }, ...days.map((d, i) => h('div', { class: 'wd' + (['Sat', 'Sun'].includes(wd(d.t)) ? ' we' : '') + (good(d) ? ' good' : '') + (d === b ? ' best' : '') },
        h('b', {}, i === 0 ? 'Today' : wd(d.t)), h('span', {}, word(d.code ?? 0)), h('span', {}, `${d.hiC != null ? temp(d.hiC) : '–'} / ${d.loC != null ? temp(d.loC) : '–'}`),
        h('span', { class: (d.rainMm ?? 0) >= 0.3 ? 'rain' : '' }, rain(d.rainMm ?? 0) + (d.rainPct != null && (d.rainMm ?? 0) >= 0.3 ? ` · ${Math.round(d.rainPct)}%` : '')), h('span', {}, d.windMps != null ? speed(d.windMps) : '')))),
      h('p', {}, said),
      h('p', { class: 'quiet' }, `Weekend days are outlined, good riding days tinted, the best filled. ${f?.source ?? 'Open-Meteo forecast'}, a model for the centre of town: the woods can be cooler and stay wet longer. Trail dryness by system is coming soon.`)];
  }
  /** Trails by difficulty, length and system; the list picks one and flies to it. */
  private finderCard(): (Node | null)[] {
    const T = this.hooks.trails; if (!T?.list.length) return [h('p', { class: 'quiet' }, 'No trails on this map yet.')];
    const F = this.finder, mi = (km: number) => km * 0.621371, len = (km: number) => (METRIC ? `${km.toFixed(1)} km` : `${mi(km).toFixed(1)} mi`);
    const DIFF: [string, string, (t: any) => boolean][] = [['any', 'Any', () => true], ['easy', 'Easy', (t) => ['0', '1'].includes(t.imba)], ['mid', 'Intermediate', (t) => t.imba === '2'], ['hard', 'Difficult', (t) => ['3', '4'].includes(t.imba)], ['paved', 'Paved', (t) => /paved/.test(t.kind)]];
    const LEN: [string, string, (km: number) => boolean][] = [['any', 'Any length', () => true], ['short', METRIC ? 'Under 3 km' : 'Under 2 mi', (k) => (METRIC ? k < 3 : mi(k) < 2)], ['mid', METRIC ? '3 to 8 km' : '2 to 5 mi', (k) => (METRIC ? k >= 3 && k <= 8 : mi(k) >= 2 && mi(k) <= 5)], ['long', METRIC ? 'Over 8 km' : 'Over 5 mi', (k) => (METRIC ? k > 8 : mi(k) > 5)]];
    const chips = <K extends string>(opts: [K, string, unknown][], cur: string, set: (v: K) => void) => h('div', { class: 'chips' }, ...opts.map(([v, n]) => h('button', { class: v === cur ? 'on' : '', onclick: () => { set(v); this.refreshPanel(true); } }, n)));
    const systems = [...new Set(T.list.filter((t) => t.sys).map((t) => t.sys!))].sort();
    const d = DIFF.find((x) => x[0] === F.diff)![2], l = LEN.find((x) => x[0] === F.len)![2];
    const V = this.view(), onScreen = (i: number) => { const c = T.center(i); if (c && V.sees(c[0], c[1])) return true; const s = T.list[i].lines[0]; return !!s && (V.sees(s[0], -s[1]) || V.sees(s[s.length - 2], -s[s.length - 1])); };
    const match = T.list.map((t, i) => ({ t, i })).filter(({ t }) => !/^Unnamed /.test(t.n) && (F.diff === 'paved' || t.kind === 'mtb' || t.kind === 'natural surface') && d(t) && l(t.km) && (!F.sys || t.sys === F.sys));
    const hits = match.filter(({ i }) => onScreen(i)).sort((a, b) => b.t.km - a.t.km);
    T.light(this.sel?.t === 'intent' && this.sel.id === 'trails' && (F.diff !== 'any' || F.len !== 'any' || !!F.sys) ? match.filter(({ t }) => T.visible(t)).map(({ i }) => i) : null); // with a filter chosen, the matches light up while this card is open
    const sel = h('select', { 'aria-label': 'Trail system', onchange: (e: Event) => { F.sys = (e.target as HTMLSelectElement).value; this.refreshPanel(true); } }, h('option', { value: '' }, 'Any trail system'), ...systems.map((s) => h('option', { value: s, selected: s === F.sys }, s)));
    return [chips(DIFF, F.diff, (v) => (F.diff = v)), chips(LEN, F.len, (v) => (F.len = v)), sel,
      h('p', { class: 'quiet' }, hits.length ? `${hits.length} matching trail${hits.length === 1 ? '' : 's'} in view${match.length > hits.length ? ` (${match.length} in all: zoom out or pan for the rest)` : ''}${hits.length > 20 ? ', longest first' : ''}.` : match.length ? `None in view; ${match.length} elsewhere: zoom out or pan.` : 'No trails match.'),
      h('div', { class: 'xlist' }, ...hits.slice(0, 20).map(({ t, i }) => h('button', { onclick: () => this.select({ t: 'trail', id: i }, true) }, h('span', {}, t.n), h('em', {}, [t.sys, len(t.km)].filter(Boolean).join(' · ')))))];
  }
  /** Places that rent bikes, then other bike shops (which may rent: call ahead), each with its nearest trailhead. */
  private rentCard(): (Node | null)[] {
    const P = this.hooks.places?.list ?? [], heads = P.filter((p) => p.layer === 'trailheads'), shops = P.filter((p) => p.layer === 'bike-shops' && (p.named || p.rent));
    if (!shops.length) return [h('p', { class: 'quiet' }, 'No bike shops on this map yet.')];
    const dist = (m: number) => (METRIC ? `${(m / 1000).toFixed(1)} km` : `${(m / 1609).toFixed(1)} mi`);
    const nearest = (p: { x: number; north: number }) => heads.reduce<{ n: string; d: number } | null>((b, t) => { const d = Math.hypot(t.x - p.x, t.north - p.north); return !b || d < b.d ? { n: t.named ? t.n : 'a trailhead', d } : b; }, null);
    const row = (p: (typeof P)[number]) => { const t = nearest(p), i = P.indexOf(p); return h('button', { 'data-p': i, class: i === this.hooks.places?.lit ? 'lit' : '', onclick: () => this.openPlace(i) }, h('span', {}, p.n), h('em', {}, t ? `${dist(t.d)} from ${t.n}` : p.k)); };
    const V = this.view(), seen = shops.filter((p) => V.sees(p.x, -p.north)), mid = (p: (typeof P)[number]) => Math.hypot(p.x - V.cx, -p.north - V.cz);
    const rent = seen.filter((p) => p.rent).sort((a, b) => mid(a) - mid(b)), other = seen.filter((p) => !p.rent).sort((a, b) => mid(a) - mid(b)), out = shops.length - seen.length;
    return [
      h('p', { class: 'quiet' }, seen.length ? `${seen.length} in view${out ? `, ${out} more outside it: zoom out or pan to see them` : ''}. Nearest the middle of the map first.` : 'None in view: zoom out or pan to find bike shops.'),
      h('h3', {}, `Known to rent bikes (${rent.length})`),
      rent.length ? h('div', { class: 'xlist' }, ...rent.map(row)) : h('p', { class: 'quiet' }, seen.length ? 'None in view marked as renting.' : ''),
      other.length ? h('h3', {}, `Other bike shops (${other.length})`) : null,
      other.length ? h('p', { class: 'quiet' }, 'Many shops rent bikes without saying so on the map: call ahead.') : null,
      other.length ? h('div', { class: 'xlist' }, ...other.map(row)) : null,
      h('p', { class: 'quiet' }, 'From OpenStreetMap. Distances are straight-line to the nearest trailhead. Know a shop that rents? Mark it in OpenStreetMap ("rents bicycles") and it shows here after the next bake.')];
  }

  /** Coffee, breweries and food around the middle of the view, wherever that is; when the view holds none, the closest beyond it. */
  private eatCard(): (Node | null)[] {
    const P = this.hooks.places?.list ?? [], V = this.view(), KINDS: [string, string][] = [['any', 'All'], ['coffee', 'Coffee'], ['drinks', 'Drinks'], ['food', 'Food']];
    const kind = P.map((p, i) => ({ p, i, d: Math.hypot(p.x - V.cx, -p.north - V.cz) })).filter(({ p }) => p.named && (this.eatKind === 'any' ? App.FOCUS.eat.includes(p.layer ?? '') : p.layer === this.eatKind)).sort((a, b) => a.d - b.d);
    const [wd, min] = this.nowIn(), all = kind.filter(({ p }) => sifted(p, this.sift, wd, min)), eat = P.filter((p) => p.named && App.FOCUS.eat.includes(p.layer ?? ''));
    const chips = h('div', { class: 'chips wish' }, ...KINDS.map(([v, n]) => h('button', { class: v === this.eatKind ? 'on' : '', onclick: () => { this.eatKind = v; this.hooks.focus?.(v === 'any' ? App.FOCUS.eat : [v]); this.refreshPanel(true); } }, n)));
    const flip = (id: Sift) => { const on = new Set(this.sift); if (!on.delete(id)) on.add(id); this.sieve(on); this.refreshPanel(true); };
    // a filter no place could ever answer to is not offered; "Open now" only needs hours to be listed somewhere
    const sifts = h('div', { class: 'chips sift' }, ...SIFTS.filter((f) => this.sift.has(f.id) || eat.some((p) => (f.id === 'open' ? openFor(p, wd, min).state !== 'unknown' : sifted(p, new Set([f.id]), wd, min)))).map((f) => h('button', { class: this.sift.has(f.id) ? 'on' : '', 'aria-pressed': String(this.sift.has(f.id)), onclick: () => flip(f.id) }, tagIcon(f.icon, 15), f.name)));
    const others = new Set([...this.sift].filter((id) => id !== 'open')), unsaid = this.sift.has('open') ? kind.filter(({ p }) => sifted(p, others, wd, min) && openFor(p, wd, min).state === 'unknown').length : 0;
    const note = unsaid ? h('p', { class: 'quiet' }, `${unsaid} more ${unsaid === 1 ? 'has' : 'have'} no hours listed, so we can't say if ${unsaid === 1 ? "it's" : "they're"} open.`) : null;
    if (!all.length) return [chips, sifts, h('p', { class: 'quiet' }, kind.length ? 'Nothing fits all of these. Turn a filter off to see more.' : 'None on this map yet.'), note];
    const seen = all.filter(({ p }) => V.sees(p.x, -p.north)), near = seen.length ? seen.sort((a, b) => rankOf(a.p) - rankOf(b.p) || a.d - b.d).slice(0, 30) : all.sort((a, b) => +(rankOf(a.p) > 1) - +(rankOf(b.p) > 1) || a.d - b.d).slice(0, 6);
    const when = (p: MapPlace) => { const o = openFor(p, wd, min); return o.state === 'open' ? (o.to! - o.from! >= 1440 ? 'open all day' : `open until ${this.hhmm(o.to!)}`) : o.state === 'closed' ? 'closed now' : null; };
    return [chips, sifts, h('p', { class: 'quiet' }, seen.length ? `${seen.length} in view${seen.length > near.length ? `, ${near.length} shown` : ''}. Local picks first, chains last.` : 'None in view. The closest from here:'), note,
      h('div', { class: 'xlist two' }, ...near.map(({ p, i, d }) => h('button', { 'data-p': i, class: i === this.hooks.places?.lit ? 'lit' : '', onclick: () => this.openPlace(i) }, h('span', {}, p.n, h('small', {}, [p.k, when(p), this.byTrail(i)].filter(Boolean).join(' · ')), tagRow(p)), h('em', {}, this.far(d)))))];
  }
  private sift: ReadonlySet<Sift> = new Set();
  /** Narrow Everything nearby, and take the pins that don't fit off the map with it. */
  private sieve(on: ReadonlySet<Sift>) {
    if (!on.size && !this.sift.size) return; this.sift = on; const [wd, min] = this.nowIn();
    this.hooks.veil?.(new Set(on.size ? (this.hooks.places?.list ?? []).flatMap((p, i) => (App.FOCUS.eat.includes(p.layer ?? '') && !sifted(p, on, wd, min) ? [i] : [])) : []));
  }
  /** The weekday (0 Monday) and the minute of the day it is now in the city. */
  private nowIn(): [number, number] { const now = Date.now(); return [['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: CITY.tz }).format(now)), Math.floor(hourIn(now) * 60)]; }
  /** On a place opened while a list such as Eat and drink has the map's focus: the way back to that list. */
  private backTo(): Node | null { const id = this.focusOf, x = id ? (CITY.explore ?? []).find((e) => e.id === id) : null; return x ? h('button', { class: 'back', onclick: () => this.select({ t: 'intent', id: x.id }) }, `‹ ${x.label}`) : null; }
  private eatKind = 'any';
  // ---- Deal me a day: coffee, a stop partway and somewhere for after, dealt around one trail system and joined on the map
  private eatMode: 'day' | 'near' = 'day'; private dayKey = '';
  private day: { sys: string; systems: { n: string; km: number; ids: number[] }[]; start: number; all: Choice[][]; ids: (number | null)[] } | null = null;
  private eatTabs() {
    return h('div', { class: 'chips' }, ...([['day', 'Deal me a day'], ['near', 'Everything nearby']] as const).map(([v, n]) => h('button', { class: v === this.eatMode ? 'on' : '', 'aria-pressed': String(v === this.eatMode), onclick: () => {
      if (v === this.eatMode) return; this.eatMode = v; if (v === 'near') { this.hooks.trails?.light(null); this.showDay(null); this.eatKind = 'any'; this.setFocus('eat'); } else this.sieve(new Set()); this.refreshPanel(true);
    } }, n)));
  }
  /** The day a start time falls on: today while that hour is still ahead, else tomorrow. */
  private dayOf(start: number) { const now = Date.now(), t = hourIn(now) * 60 <= start ? now : now + 864e5, wd = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: CITY.tz }).format(t); return { wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd), said: `${t === now ? 'Today' : 'Tomorrow'}, ${new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: 'long' })}` }; }
  private hhmm(m: number) { return new Date(Date.UTC(2026, 0, 1, 0, m % 1440)).toLocaleTimeString(LOCALE, { timeZone: 'UTC', ...HM }); }
  /** Deal the three stops: the best of each at first, then a shuffle of the better ones. `sys` picks the trail system (the one nearest the view when none is set). */
  private wants: { drive: boolean; tastes: string[]; /** to ride in all, in the city's own unit, and the hardest trail */ far: number; max: number } = { drive: false, tastes: [], far: METRIC ? 30 : 18, max: 2, ...get('day', {}) }; private pathBy: number[] | null = null; private viaBy: Record<string, ReturnType<typeof linked>> = {}; private tasting = false;
  private want(w: Partial<App['wants']>) { this.wants = { ...this.wants, ...w }; put('day', this.wants); this.dealDay(true); this.refreshPanel(true); }
  /** How the rider gets about, and what they feel like: both sway what is dealt. */
  private wishes(): Node[] {
    const W = this.wants, P = this.hooks.places!.list, eat = P.filter((p) => p.named && App.FOCUS.eat.includes(p.layer ?? '')), has = new Set(eat.flatMap(tastesOf)), list = [...TASTES.filter((t) => has.has(t.id)), { id: 'dry', name: 'No alcohol' }], on = list.filter((t) => W.tastes.includes(t.id));
    const flip = (id: string) => { const was = W.tastes.includes(id), drink = (t: string) => TASTES.find((q) => q.id === t)?.for === 'drink'; this.want({ tastes: was ? W.tastes.filter((t) => t !== id) : [...W.tastes.filter((t) => (id === 'dry' ? !drink(t) : !(drink(id) && t === 'dry'))), id] }); };
    const pick = (label: string, now: number, all: [number, string][], set: (v: number) => void) => h('select', { 'aria-label': label, onchange: (e: Event) => set(+(e.target as HTMLSelectElement).value) }, ...all.map(([v, n]) => h('option', { value: String(v), selected: v === now }, n))), unit = METRIC ? 'km' : 'miles';
    return [h('div', { class: 'dayset even' }, pick('How far to ride', W.far, (METRIC ? [8, 14, 20, 30, 40, 60] : [5, 8, 12, 18, 25, 35]).map((v) => [v, `About ${v} ${unit}`]), (far) => this.want({ far })), pick('Hardest trail', W.max, [[1, 'Easy trails'], [2, 'To intermediate'], [3, 'To difficult'], [4, 'Any trail']], (max) => this.want({ max }))),
      h('div', { class: 'chips wish' }, ...([[false, 'On the bike all day'], [true, 'Driving to the trail']] as const).map(([v, n]) => h('button', { class: v === W.drive ? 'on' : '', 'aria-pressed': String(v === W.drive), onclick: () => this.want({ drive: v }) }, n))),
      h('button', { class: 'mood', 'aria-expanded': String(this.tasting), onclick: () => { this.tasting = !this.tasting; this.refreshPanel(true); } }, `In the mood for: ${on.length ? on.map((t) => t.name.toLowerCase()).join(', ') : 'anything'}`, h('i', {}, this.tasting ? 'Done' : 'Change')),
      ...(this.tasting ? [h('div', { class: 'chips wish' }, ...list.map((t) => h('button', { class: W.tastes.includes(t.id) ? 'on' : '', 'aria-pressed': String(W.tastes.includes(t.id)), onclick: () => flip(t.id) }, t.name)))] : [])];
  }
  private dealDay(best: boolean, sys?: string, start?: number) {
    const T = this.hooks.trails, P = this.hooks.places?.list ?? []; if (!T?.list.length || !P.length) return;
    if (!this.day) {
      const by = new Map<string, { n: string; km: number; ids: number[] }>(); T.list.forEach((t, i) => { if (!t.sys || !isDirt(t)) return; const s = by.get(t.sys) ?? { n: t.sys, km: 0, ids: [] }; s.km += t.km; s.ids.push(i); by.set(t.sys, s); });
      const systems = [...by.values()].filter((s) => s.km >= 3).sort((a, b) => b.km - a.km); if (!systems.length) return; this.day = { sys: '', systems, start: 480, all: [], ids: [] };
    }
    const D = this.day; if (start !== undefined) D.start = start;
    if (sys) D.sys = sys; else if (!D.sys) { const c = this.en.rig.goal, at = [{ x: c.x, north: -c.z }] as any; D.sys = D.systems.reduce((b, s) => { const d = fromTrails(at, s.ids.map((i) => T.list[i]))[0]; return d < b.d ? { n: s.n, d } : b; }, { n: '', d: Infinity }).n; }
    const dist = fromTrails(P, D.systems.find((s) => s.n === D.sys)!.ids.map((i) => T.list[i])), wd = this.dayOf(D.start).wd;
    this.pathBy ??= fromTrails(P, T.list.filter((t) => t.kind === 'paved bike trail'));
    D.all = STOPS.map((_, k) => choices(P, dist, k, wd, D.start, { ...this.wants, after: [0, STAY[0] + (this.metres() * 0.6) / PACE, STAY[0] + STAY[1] + this.metres() / PACE], path: this.pathBy!, via: (this.viaBy[D.sys] ??= linked(P, CITY.rides?.links ?? [], T.list, D.sys, D.systems.find((s) => s.n === D.sys)!.ids.map((i) => T.list[i]), dist)) })); const was = D.ids.join();
    for (let k = 0; k < 6; k++) { D.ids = deal(D.all, (n) => (best ? 0 : Math.floor(Math.random() * n))); if (best || D.ids.join() !== was) break; }
  }
  /** Swap one stop for the next that suits it. */
  private another(k: number) { const D = this.day!, l = D.all[k].filter((c) => c.i === D.ids[k] || !D.ids.includes(c.i)); if (l.length < 2) return; D.ids[k] = l[(l.findIndex((c) => c.i === D.ids[k]) + 1) % l.length].i; this.refreshPanel(true); }
  private showDay(ids: number[] | null, way: DayStretch[] | null = null) { const key = (ids?.join() ?? '') + (way ? '|' + this.wayKey : ''); if (key === this.dayKey) return; this.dayKey = key; this.hooks.day?.(ids, way); }
  private metres() { return this.wants.far * (METRIC ? 1000 : 1609.344); }
  private wayfinder = new WayFinder(); private ways = new Map<string, DayWay | null | 'busy'>(); private wayKey = ''; private legOpen = -1;
  /** Where to leave the car: the trailhead nearest the system, or failing one the end of a trail of it nearest town. */
  private head(sys: string, ids: number[]): { n: string; x: number; north: number } | null {
    const T = this.hooks.trails!.list, own = ids.map((i) => T[i]), H = this.hooks.places!.list.filter((p) => p.layer === 'trailheads'), d = fromTrails(H, own), j = d.reduce((b, v, i) => (v < 400 && (b < 0 || v < d[b]) ? i : b), -1);
    if (j >= 0) return { n: H[j].named ? H[j].n : `the ${sys} trailhead`, x: H[j].x, north: H[j].north }; let best: [number, number] | null = null; for (const t of own) for (const l of t.lines) if (!best || Math.hypot(l[0], l[1]) < Math.hypot(...best)) best = [l[0], l[1]]; return best && { n: sys, x: best[0], north: best[1] };
  }
  /** The way between the stops now dealt, asked for once; null while it is being worked out, or where the map has no ride network. */
  private way(): DayWay | null {
    const D = this.day!, W = this.wants, P = this.hooks.places!.list, key = (this.wayKey = [D.sys, W.drive, W.far, W.max, ...D.ids.map((i) => i ?? '-')].join('|')), had = this.ways.get(key); if (had !== undefined) return had === 'busy' ? null : had;
    const at = (i: number | null) => (i == null ? null : { x: P[i].x, n: P[i].north }), hd = this.head(D.sys, D.systems.find((s) => s.n === D.sys)!.ids), favor = (CITY.rides?.links ?? []).flatMap((l) => [...(l.ways ?? []), ...(l.trail ? [l.trail] : [])]);
    if (this.ways.size > 40) this.ways.clear(); this.ways.set(key, 'busy'); this.legOpen = -1;
    const done = (w: DayWay | null) => { this.ways.set(key, w); if (key === this.wayKey && this.sel?.t === 'intent' && this.sel.id === 'eat') this.refreshPanel(true); };
    void this.wayfinder.find({ stops: D.ids.map(at), sys: D.sys, m: this.metres(), max: W.max, favor, drive: W.drive, head: hd ? { x: hd.x, n: hd.north } : undefined }).then(done, (e) => { console.warn(e); done(null); });
    return null;
  }
  /** The day's stretches as the map draws them. */
  private stretches(w: DayWay): DayStretch[] {
    const D = this.day!, P = this.hooks.places!.list, hd = w.parts.some((p) => p.car) ? this.head(D.sys, D.systems.find((s) => s.n === D.sys)!.ids) : null, at = (k: number) => { const p = k < 0 ? hd! : P[D.ids[k]!]; return [p.x, p.north]; }; let n = 0;
    return w.parts.map((p) => (p.car ? { line: [...at(p.from), ...at(p.to)], arc: true, color: '' } : { line: p.legs.flatMap((l) => l.line), arc: false, color: RIDES[n++ % RIDES.length] }));
  }
  private dayCard(): (Node | null)[] {
    const D = this.day!, T = this.hooks.trails!, P = this.hooks.places!.list, S = D.systems.find((s) => s.n === D.sys)!, got = D.ids.filter((i): i is number => i != null), again = () => { this.dealDay(false); this.refreshPanel(true); };
    const w = this.way(), when = w ? times(w) : [null, null, null], busy = this.ways.get(this.wayKey) === 'busy';
    if (this.sel?.t === 'intent' && this.sel.id === 'eat') { if (this.hooks.places!.focused?.[0] !== 'day') this.hooks.focus?.(['day'], ['trailheads']); /* no kind is called this: the dealt places stand out on their own */ const via = new Set(D.ids.map((i, k) => D.all[k].find((c) => c.i === i)?.via?.trail)), on = w ? [] : T.list.flatMap((t, i) => (via.has(t.n) || t.sys === D.sys ? [i] : [])); // once the way is known it stands alone, and every trail steps back
      T.light(on.filter((i) => T.visible(T.list[i]))); this.showDay(got, w && this.stretches(w)); }
    const len = METRIC ? `${S.km.toFixed(0)} km` : `${(S.km * 0.621371).toFixed(0)} mi`, stop = (k: number) => {
      const i = D.ids[k], c = D.all[k].find((q) => q.i === i), p = i == null ? null : P[i], min = D.start + (when[k] ?? STAY[0] * +(k > 0) + STAY[1] * +(k > 1) + (this.metres() * (k === 1 ? 0.6 : +(k > 1))) / PACE), at = this.hhmm(Math.round(min / 5) * 5), shuts = c?.open.state === 'open' && min % 1440 > c.open.to! && c.open.to! > c.open.from!; if (!p || !c) return h('div', { class: 'stop' }, h('b', { class: 'none' }, '–'), h('div', {}, h('em', {}, `${STOPS[k].title} · about ${at}`), h('span', {}, this.wants.drive && k !== 1 ? 'Nothing good nearby' : 'Nothing good to ride to'), h('small', {}, this.wants.drive ? 'Bring something along: nothing we know of is close and open then.' : k === 1 ? 'Bring a snack for this one.' : 'Try "Driving to the trail" for places farther off.')));
      return h('div', { class: 'stop' }, h('b', {}, String(got.indexOf(i!) + 1)), h('button', { 'data-p': i, onclick: () => this.openPlace(i!) }, h('em', {}, `${STOPS[k].title} · about ${at}`), h('span', {}, p.n), h('small', {}, [p.k, w ? null : c.d < 160 ? 'right by the trails' : `${this.far(c.d)} from the trails${c.via ? `, ${c.via.n}` : c.path ? ', by a paved path' : ''}`, c.open.state === 'open' ? (c.open.to! - c.open.from! >= 1440 ? 'open all day' : `${shuts ? 'closes before you get there, at' : 'open until'} ${this.hhmm(c.open.to!)}`) : 'hours not listed'].filter(Boolean).join(' · ')), tagRow(p, TASTES.filter((t) => this.wants.tastes.includes(t.id) && tastesOf(p).includes(t.id)))),
        D.all[k].length > 1 ? h('button', { class: 'swap', title: 'Another', 'aria-label': `Another place for: ${STOPS[k].title}`, onclick: () => this.another(k) }, svg('M4 9h13l-3.500-3.500M20 15H7l3.500 3.500', 17)) : null);
    };
    return [
      h('div', { class: 'dayset' }, h('select', { 'aria-label': 'Where to ride', onchange: (e: Event) => { this.dealDay(true, (e.target as HTMLSelectElement).value); this.refreshPanel(true); this.fitDay(); } }, ...D.systems.map((s) => h('option', { value: s.n, selected: s.n === D.sys }, `Ride ${s.n}`))),
        h('select', { 'aria-label': 'Setting out at', onchange: (e: Event) => { this.dealDay(true, undefined, +(e.target as HTMLSelectElement).value); this.refreshPanel(true); } }, ...[360, 420, 480, 540, 600, 720, 840].map((m) => h('option', { value: String(m), selected: m === D.start }, this.hhmm(m))))),
      ...this.wishes(),
      h('p', { class: 'quiet' }, `${this.dayOf(D.start).said}. ${S.ids.length} trails, ${len}.`),
      h('div', { class: 'day' }, ...this.dayRows(w, busy, stop)),
      h('div', { class: 'acts' }, h('button', { class: 'pri', onclick: again }, 'Deal again'), h('button', { onclick: () => this.fitDay() }, 'Show it all')),
      CITY.rides?.notes?.[S.n] ? h('p', { class: 'says' }, CITY.rides.notes[S.n]) : null,
      h('p', { class: 'quiet' }, w ? `${w.longer ? 'Longer than you asked: these trails are farther off. ' : ''}The way follows trails, paths and streets in OpenStreetMap. Check signs, closures and hours before you go.` : 'Distances are in a straight line, not a route. Check hours before you go.')];
  }
  /** The stops with the stretches ridden between them. */
  private dayRows(w: DayWay | null, busy: boolean, stop: (k: number) => HTMLElement): HTMLElement[] {
    if (!w) return [stop(0), ...(busy ? [h('p', { class: 'quiet finding' }, 'Finding the way between them…')] : []), stop(1), stop(2)];
    const D = this.day!, hd = w.parts.some((p) => p.car) ? this.head(D.sys, D.systems.find((s) => s.n === D.sys)!.ids) : null, lines = this.stretches(w), out: HTMLElement[] = []; let next = 0;
    const upto = (k: number) => { while (next <= k) out.push(stop(next++)); };
    w.parts.forEach((p, i) => { if (p.from >= 0) upto(p.from); out.push(legRow(p, { color: lines[i].color, open: this.legOpen === i, toggle: () => { this.legOpen = this.legOpen === i ? -1 : i; this.refreshPanel(true); }, see: () => this.fitTo(pairs(lines[i].line)), car: p.to < 0 ? `Drive to ${hd!.n}` : 'Drive on from the trail' })); if (p.to >= 0) upto(p.to); }); upto(2); return out;
  }
  /** Bring the whole day into view, its trails and its stops, in the part of the map no panel covers. */
  private fitDay() {
    const D = this.day, P = this.hooks.places?.list ?? [], T = this.hooks.trails; if (!D || !T) return;
    const ps: [number, number][] = D.ids.flatMap((i) => (i == null ? [] : [[P[i].x, P[i].north] as [number, number]])), w = this.way(); if (w) { this.fitTo([...ps, ...this.stretches(w).flatMap((s) => pairs(s.line))]); return; }
    for (const i of D.systems.find((s) => s.n === D.sys)?.ids ?? []) for (const l of T.list[i].lines) for (let k = 0; k + 1 < l.length; k += 8) ps.push([l[k], l[k + 1]]);
    this.fitTo(ps);
  }
  private fitTo(ps: [number, number][]) {
    if (!ps.length) return;
    const el = this.en.r.domElement.getBoundingClientRect(), pan = this.panel.getBoundingClientRect(), menu = document.querySelector('.explore')?.getBoundingClientRect(), phone = COMPACT.matches;
    const L = phone || !menu ? 24 : menu.right + 30, R = phone ? el.width - 24 : pan.left - 30, U = phone ? 190 : 110, B = phone ? Math.max(U + 80, pan.top - 24) : el.height - 60;
    const tilt = 52, up = Math.sin((tilt * Math.PI) / 180), az = (this.en.rig.goal.az * Math.PI) / 180, c = Math.cos(az), s = Math.sin(az);
    let r0 = Infinity, r1 = -Infinity, f0 = Infinity, f1 = -Infinity; for (const [x, n] of ps) { const r = x * c - n * s, f = x * s + n * c; r0 = Math.min(r0, r); r1 = Math.max(r1, r); f0 = Math.min(f0, f); f1 = Math.max(f1, f); }
    const lens = 2 * Math.tan((this.en.rig.cam.fov * Math.PI) / 360), per = 1.1 * Math.max((r1 - r0) / Math.max(120, R - L), ((f1 - f0) * up) / Math.max(80, B - U)), dist = Math.min(30000, Math.max(1600, (per * el.height) / lens)), m = (dist * lens) / el.height;
    const r = (r0 + r1) / 2 - ((L + R) / 2 - el.width / 2) * m, f = (f0 + f1) / 2 + (((U + B) / 2 - el.height / 2) * m) / up;
    this.en.rig.flyTo({ x: r * c + f * s, z: -(f * c - r * s), dist, tilt });
  }
  private far(m: number) { return METRIC ? `${(m / 1000).toFixed(1)} km` : `${(m / 1609.34).toFixed(1)} mi`; }
  /** The named trail a place is close to, in words, as a rider would want to know; nothing beyond half a mile. Straight-line. */
  private byTrail(i: number): string | null {
    const T = this.hooks.trails, p = this.hooks.places?.list[i]; if (!T?.list.length || !p) return null; const had = this.trailBy.get(i); if (had !== undefined) return had;
    const t = T.near(p.x, -p.north, 800, true), s = t ? (t.d < 60 ? `right by ${T.list[t.i].n}` : `${this.far(Math.max(t.d, 161))} from ${T.list[t.i].n}`) : null; this.trailBy.set(i, s); return s;
  }
  private trailBy = new Map<number, string | null>();
  /** Open a place from a list. The map stays put unless the place is off the screen or under a panel. */
  private openPlace(i: number) {
    const p = this.hooks.places?.list[i]; if (!p) return; const v = new THREE.Vector3(p.x, this.en.city.height(p.x, -p.north), -p.north), el = this.en.r.domElement, R = el.getBoundingClientRect(), on = this.view().sees(p.x, -p.north); v.project(this.en.rig.cam);
    const clear = on && document.elementFromPoint(R.left + ((v.x + 1) / 2) * R.width, R.top + ((1 - v.y) / 2) * R.height) === el;
    this.select({ t: 'place', name: p.n, kind: p.k, x: p.x, z: -p.north, text: p.text, more: p.web }, !clear);
  }
  /** The place under the pointer on the map, or none: its marker grows and its row in an open list lights up. */
  pointAt(i: number | null) {
    const P = this.hooks.places; if (!P || P.lit === i) return; P.light(i); for (const b of this.panel.querySelectorAll<HTMLElement>('[data-p]')) { const on = b.dataset.p === String(i); b.classList.toggle('lit', on); if (on) b.scrollIntoView({ block: 'nearest' }); }
  }
  /** And the other way round: a row pointed at, or reached with the keyboard, grows its marker on the map. */
  private listLinks() {
    const at = (e: Event) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]'); this.pointAt(b ? Number(b.dataset.p) : null); };
    this.panel.addEventListener('pointerover', at); this.panel.addEventListener('focusin', at); this.panel.addEventListener('pointerleave', () => this.pointAt(null));
  }

  /** The trail's height along its main line: an area chart with a hover readout that also marks the spot on the map. */
  private profileChart(id: number): Node | null {
    const T = this.hooks.trails, P = T?.profile(id); if (!T || !P) return null;
    const NS = 'http://www.w3.org/2000/svg', W = 300, H = 92, L = 4, R = 4, TOP = 8, B = 18, D = P.d[P.d.length - 1];
    let lo = Math.min(...P.y), hi = Math.max(...P.y); const pad = Math.max(4, (hi - lo) * 0.12); if (hi - lo < 12) { const m = (hi + lo) / 2; lo = m - 6; hi = m + 6; }
    const X = (d: number) => L + ((W - L - R) * d) / D, Y = (y: number) => TOP + (H - TOP - B) * (1 - (y - (lo - pad)) / (hi + pad - (lo - pad)));
    const el = (tag: string, at: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); return e; };
    const line = P.d.map((d, k) => `${k ? 'L' : 'M'}${X(d).toFixed(1)},${Y(P.y[k]).toFixed(1)}`).join('');
    const sv = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'prof', role: 'img', 'aria-label': `Height along the trail: from ${height(P.y[0])} to ${height(P.y[P.y.length - 1])}, highest ${height(Math.max(...P.y))}, lowest ${height(Math.min(...P.y))}` });
    const base = H - B;
    sv.append(el('line', { x1: L, x2: W - R, y1: base, y2: base, class: 'ax' }), el('path', { d: `${line}L${X(D)},${base}L${X(0)},${base}Z`, class: 'ar' }), el('path', { d: line, class: 'ln' }));
    const tx = (x: number, y: number, s: string, anchor = 'start') => { const t = el('text', { x, y, 'text-anchor': anchor }); t.textContent = s; return t; };
    const km = (m: number) => (METRIC ? `${(m / 1000).toFixed(1)} km` : `${(m / 1609.34).toFixed(1)} mi`);
    sv.append(tx(L, H - 4, '0'), tx(W - R, H - 4, km(D), 'end'));
    // steepest 100 m, both ways
    let up = 0, dn = 0; for (let a = 0, b = 0; a < P.d.length; a++) { while (b < P.d.length - 1 && P.d[b] - P.d[a] < 100) b++; if (P.d[b] - P.d[a] >= 80) { const g = (P.y[b] - P.y[a]) / (P.d[b] - P.d[a]); up = Math.max(up, g); dn = Math.min(dn, g); } }
    const cross = el('line', { y1: TOP, y2: base, class: 'cx', visibility: 'hidden' }), pt = el('circle', { r: 4, class: 'pt', visibility: 'hidden' }); sv.append(cross, pt);
    const read = h('p', { class: 'quiet prof-read' }, `Steepest 100 m: ${Math.round(up * 100)}% up, ${Math.round(-dn * 100)}% down. Hover the chart to find a spot on the map; click to fly there.`), idle = read.textContent;
    const at = (e: PointerEvent) => { const r = sv.getBoundingClientRect(), d = Math.max(0, Math.min(D, ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * D)); let k = 0; while (k < P.d.length - 1 && P.d[k + 1] < d) k++;
      const x = X(P.d[k]), y = Y(P.y[k]); for (const a of [cross, pt]) a.setAttribute('visibility', 'visible'); cross.setAttribute('x1', String(x)); cross.setAttribute('x2', String(x)); pt.setAttribute('cx', String(x)); pt.setAttribute('cy', String(y));
      read.textContent = `${km(P.d[k])} in, ${height(P.y[k])} up`; T.mark([P.x[k], P.n[k]]); };
    // a click flies to that spot and leaves the marker there
    let pin: number | null = null; const kAt = (e: PointerEvent) => { const r = sv.getBoundingClientRect(), d = Math.max(0, Math.min(D, ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * D)); let k = 0; while (k < P.d.length - 1 && P.d[k + 1] < d) k++; return k; };
    sv.addEventListener('pointermove', at);
    sv.addEventListener('click', (e) => { const k = kAt(e as PointerEvent); pin = k; T.mark([P.x[k], P.n[k]]); this.en.rig.flyTo({ x: P.x[k], z: -P.n[k], dist: Math.min(this.en.rig.goal.dist, 900) }); });
    sv.addEventListener('pointerleave', () => { for (const a of [cross, pt]) a.setAttribute('visibility', 'hidden'); read.textContent = idle; T.mark(pin == null ? null : [P.x[pin], P.n[pin]]); });
    return h('div', { class: 'profbox' }, h('p', { class: 'prof-cap' }, h('span', {}, 'Height along the trail'), h('span', {}, `${height(Math.min(...P.y))} to ${height(Math.max(...P.y))}`)), sv, read);
  }
  /** A trail's card: what a rider wants to know first, and where the facts come from. */
  private trail(id: number): (Node | null)[] {
    const T = this.hooks.trails, t = T?.list[id]; if (!T || !t) return [h('p', { class: 'gone' }, 'This trail is not on the map.')];
    const KIND: Record<string, string> = { mtb: 'Mountain bike trail', 'natural surface': 'Natural surface trail', 'paved bike trail': 'Paved trail', 'paved path': 'Paved path', track: 'Track', 'path, surface unknown': 'Path' };
    const dirt = isDirt(t), st = T.stats(id), cap = (v?: string) => (v ? v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : null);
    const len = METRIC ? `${t.km.toFixed(1)} km` : `${(t.km * 0.621371).toFixed(1)} mi`;
    return [h('p', { class: 'kick' }, t.sys || KIND[t.kind] || 'Trail'), h('h2', {}, t.n),
      h('dl', {}, ...([this.row('Difficulty', dirt ? (t.imba ? DIFFICULTY[t.imba] ?? t.imba : 'Not yet rated') : null), this.row('Length', len), this.row('Climb', `${height(st.climb)} up, ${height(st.descent)} down`),
        this.row('Surface', cap(t.surf)), this.row('Kind', KIND[t.kind] ?? cap(t.kind)), this.row('One way', T.oneWay(id))].filter(Boolean) as Node[])),
      this.profileChart(id),
      h('div', { class: 'acts' }, this.hooks.ride ? h('button', { onclick: () => this.hooks.ride!.start(id) }, 'Ride this trail') : null, this.addButton()),
      this.adding ? h('p', { class: 'quiet' }, 'Pick more trails on the map to add them.') : null,
      t.osm ? h('p', {}, h('a', { href: `https://www.openstreetmap.org/way/${t.osm}`, target: '_blank', rel: 'noopener' }, 'This trail on OpenStreetMap')) : null,
      h('p', { class: 'quiet' }, st.measured ? 'Trail data © OpenStreetMap contributors. Climb from the USGS LiDAR survey, counted like a GPS app.' : 'Trail data © OpenStreetMap contributors. Climb is estimated from the terrain model.')];
  }
  /** Opening hours as people write them: "Mo-Fr 07:00-17:00" is "Mon–Fri 7:00 AM–5:00 PM". */
  private hoursSaid(t: string) { return t.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (d) => ({ Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun' })[d]!).replace(/\b(\d{1,2}):(\d{2})\b/g, (_, a, b) => this.hhmm(+a * 60 + +b)).replace(/\boff\b/g, 'closed').replace(/\s*-\s*/g, '\u2013').replace(/,(?=\S)/g, ', '); }
  /** One of the map's own places: its name and the verdict, what a local says, how it fits a ride, then the plain facts. */
  private placeCard(p: MapPlace): (Node | null)[] {
    const a = p.about!, o = openFor(p, ...this.nowIn());
    const open = o.state === 'open' ? h('span', { class: 'open' }, o.to! - o.from! >= 1440 ? 'Open all day' : `Open until ${this.hhmm(o.to!)}`) : o.state === 'closed' ? h('span', { class: 'shut' }, 'Closed now') : null, i = this.hooks.places!.list.indexOf(p), by = this.byTrail(i);
    return [this.backTo(), h('div', { class: 'pc' }, h('p', { class: 'kick' }, [p.k, a.food && a.food !== p.k ? a.food : null].filter(Boolean).join(', ')), h('h2', {}, p.n),
      h('div', { class: 'pcline' }, verdict(p), open), a.note ? h('p', { class: 'said' }, a.note) : null, ...tags(p),
      h('dl', {}, ...([['Trails', by && by[0].toUpperCase() + by.slice(1)], ['Address', a.addr], ['Hours', a.hours && this.hoursSaid(a.hours)]] as const).filter(([, v]) => v).map(([k, v]) => this.row(k, v!))),
      p.web && safeUrl(p.web) ? h('p', { class: 'credits' }, h('a', { href: p.web, target: '_blank', rel: 'noopener noreferrer' }, 'Visit their website')) : null, h('p', { class: 'prov soft' }, a.src))];
  }
  private place(s: Extract<Sel, { t: 'building' | 'place' }>): (Node | null)[] {
    const mine = s.t === 'place' ? this.hooks.places?.list.find((p) => p.x === s.x && p.north === -s.z && p.n === s.name) : null; if (mine?.about) return this.placeCard(mine);
    if (s.t === 'place') return [this.backTo(), h('p', { class: 'kick' }, s.kind), h('h2', {}, s.name),
      s.img ? h('img', { class: 'stopimg', src: s.img[0], alt: s.img[1] || '', loading: 'lazy', onerror: (e: Event) => (e.target as HTMLElement).remove() }) : null,
      ...(s.text ? s.text.split(/\n\n+/).map((t) => h('p', { class: 'stoptext' }, t)) : []),
      s.next ? h('p', { class: 'prov soft' }, 'On to the next stop: ', s.next) : null,
      s.more && safeUrl(s.more) ? h('p', { class: 'credits' }, h('a', { href: s.more, target: '_blank', rel: 'noopener noreferrer' }, 'More about this place')) : null,
      s.credit ? h('p', { class: 'prov soft' }, `Text${s.img ? ', picture' : ''} and narration: ${s.credit}${s.img?.[2] ? ` (picture: ${s.img[2]})` : ''}`) : null,
      ...(s.end ? this.tourEnd() : [])];
    // some models are named by their address in capitals: the record's spelling of it reads better
    const r = s.rec, hood = this.hoodAt(s.x, s.z), plain = /^\d/.test(s.name) && s.name === s.name.toUpperCase() ? '' : s.name, title = plain || r?.l?.[0] || r?.h?.[0] || r?.a || s.name || 'Building', n = (v: number) => Math.round(v).toLocaleString(LOCALE);
    const link = (text: string, url?: string | null) => (url && safeUrl(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text) : text);
    const rows: (Node | null)[] = [this.row('Height', height(s.top - s.base)), s.base > -2 ? this.row('Ground', `${height(s.base)} above sea level`) : null];
    // a full record is long, so it is told in parts: the building, who holds it, its past, its energy and what is planned
    const parts: [string, (Node | null)[]][] = [];
    if (r) {
      const hid = r.h?.[4], hurl = hid && s.recMeta?.links?.h ? s.recMeta.links.h.replace('{id}', encodeURIComponent(hid)) : null, e = r.e, d = r.d, yr = s.recMeta?.year ? ` (${s.recMeta.year})` : '';
      rows.unshift(
        r.a && r.a !== title ? this.row('Address', r.a) : null,
        this.row('Built', r.y ? `${r.c ? 'c. ' : ''}${r.y}${r.m ? `, remodelled ${r.m}` : ''}` : r.h?.[1] ? `${r.h[1]}` : null),
        this.row('Use', r.u ? `${r.u}${r.n ? `, ${n(r.n)} home${r.n === 1 ? '' : 's'}` : ''}` : null),
        this.row('Type', r.t), this.row('Floors', r.f), this.row('Floor area', r.s ? areaSqFt(r.s) : null),
        r.r ? this.row('Rooms', [r.r[0] ? `${r.r[0]} bedroom${r.r[0] === 1 ? '' : 's'}` : null, r.r[1] || r.r[2] ? `${r.r[1] + r.r[2] / 2} bath${r.r[1] + r.r[2] / 2 === 1 ? '' : 's'}` : null].filter(Boolean).join(', ')) : null,
        this.row('Walls', r.w), this.row('Heating', r.q));
      parts.push(['Ownership', [
        this.row('Owner', r.o),
        r.v ? this.row(`Assessed${yr}`, `$${n(r.v[0])}${r.v[1] && r.v[2] ? ` · land $${n(r.v[1])}, building $${n(r.v[2])}` : ''}`) : null,
        r.x ? this.row(`Tax${yr}`, `$${n(r.x)}`) : null]]);
      parts.push(['History', [
        r.l ? this.row('Landmark', h('span', {}, link(r.l[0], r.l[3]), `${/pending/i.test(r.l[1]) ? ', pending' : ''}${r.l[2] ? `, designated ${r.l[2]}` : ''}`)) : null,
        r.h && (r.h[0] || r.h[2] || r.h[3]) ? this.row('Inventory', h('span', {}, link([r.h[0] && r.h[0] !== title ? r.h[0] : null, r.h[2], r.h[1] && r.h[1] !== r.y ? `built ${r.h[1]}` : null].filter(Boolean).join(' · ') || 'Inventory record', hurl))) : null,
        r.h?.[3] ? this.row('By', r.h[3]) : null,
        r.h?.[5] ? this.row('Listed', r.h[5]) : null]]);
      parts.push([e ? 'Energy and plans' : 'Plans', [
        e && (e[3] != null || e[2] != null) ? this.row('Energy', [e[3] != null ? `${n(e[3])} t CO₂e${e[0] ? ` in ${e[0]}` : ''}` : null, e[2] != null ? `${e[2]} kBtu per sq ft` : null, e[4] ? `Energy Star ${e[4]}` : null].filter(Boolean).join(' · ')) : null,
        d ? this.row(/complete/i.test(d[1]) ? 'Project' : 'Planned', h('span', {}, link(d[0], d[2]), [d[1] ? `, ${d[1].toLowerCase()}` : '', d[3] ? `, ${n(d[3])} homes` : '', d[4] ? `, ${areaSqFt(d[4])}` : ''].join(''))) : null]]);
    }
    const src = r && s.recMeta?.sources ? [...new Set((['y', 'e', 'l', 'd', 'h'] as const).filter((k) => (k === 'y' ? true : r[k])).map((k) => s.recMeta!.sources![k]).filter(Boolean))] : [];
    return [h('p', { class: 'kick' }, s.kick ?? hood ?? 'Building'), h('h2', {}, title), h('dl', {}, ...(rows.filter(Boolean) as Node[])),
      ...parts.filter(([, l]) => l.some(Boolean)).flatMap(([name, l]) => [h('h3', { class: 'part' }, name), h('dl', {}, ...(l.filter(Boolean) as Node[]))]),
      src.length ? h('p', { class: 'prov soft' }, `Record: ${src.join('; ')}.${s.recMeta?.by === 'parcel' ? ' Kept by lot, so every building on the lot shows the same record.' : ''}`) : null,
      s.prov ? h('p', { class: 'prov soft' }, s.prov) : TEXT.buildingCore && hood ? h('p', { class: 'prov soft' }, TEXT.buildingCore) : h('p', { class: 'prov soft' }, TEXT.buildingRest ?? 'Footprint: OpenStreetMap and Overture. Height: recorded where known, otherwise estimated from the kind of building')];
  }
  /** What Wikipedia says about the building on a card, with its picture, each credited as their licences ask. */
  private async wiki(w: NonNullable<BuildingRecord['wk']>, box: HTMLElement, still: () => boolean) {
    try {
      const r = await fetch(`/city/wiki/${w[0]}.json`); if (!r.ok || !still() || !box.isConnected) return;
      const d = (await r.json()) as { name: string | null; text: string | null; about: string | null; url: string | null; picture: boolean; by: string | null; licence: string | null; page: string | null };
      const a = (text: string, href: string | null) => (href && safeUrl(href) ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text) : text);
      box.prepend(h('div', { class: 'wiki' }, h('h3', {}, d.text ? 'From Wikipedia' : 'On Wikimedia Commons'),
        d.picture ? h('figure', {}, h('img', { src: `/city/wiki/${w[0]}.jpg`, alt: d.name ?? w[1], loading: 'lazy', onerror: (e: Event) => (e.target as HTMLElement).closest('figure')?.remove() }), h('figcaption', {}, a(['Picture', d.by ? `: ${d.by}` : '', d.licence ? `, ${d.licence}` : ''].join(''), d.page))) : null,
        d.text ? h('p', { class: 'stoptext' }, d.text) : null,
        d.url ? h('p', { class: 'credits' }, a(`Read “${d.name ?? w[1]}” on Wikipedia`, d.url), ' · text under CC BY-SA 4.0') : null));
    } catch { /* the card stands without it */ }
  }
  private async extra(s: Sel) {
    const p = this.where(s); if (!p || s.t === 'obs') return; const box = h('div', { class: 'async' }); this.panel.append(box);
    if (s.t === 'building' && s.id && !s.rec) void recordOf(s.id).then((r) => { if (r && this.sel === s) { s.rec = r.rec; s.recMeta = r.meta; this.refreshPanel(false); if (r.rec.wk) void this.wiki(r.rec.wk, box, () => this.sel === s); } }); const e = s.t === 'entity' ? this.live.entities.get(s.id) : null;
    if (e?.kind === 'station' && e.props.stopId) { const draw = async () => { if (!box.isConnected) return; try { const r = await fetch('/api/predictions?stop=' + encodeURIComponent(String(e.props.stopId))); if (r.ok) { const l = (await r.json()) as any[]; box.replaceChildren(h('h3', {}, 'Departures'), ...(l.length ? l.slice(0, 9).map((x) => h('div', { class: 'dep' }, h('i', { style: `--c:${/^#[0-9a-f]{3,8}$/i.test(x.color ?? '') ? x.color : '#888'}` }), h('span', {}, x.headsign ?? x.route), h('b', { class: x.basis === 'scheduled' ? 'sch' : '', title: x.basis === 'scheduled' ? 'Timetable only' : 'Predicted' }, x.status ? h('em', {}, x.status) : null, x.minutes == null ? '' : x.minutes <= 0 ? 'now' : x.minutes < 60 ? `${x.minutes} min` : fTime(x.t ?? Date.now() + x.minutes * 60000)))) : [h('p', { class: 'quiet' }, 'No departures predicted.')])); } } catch { /* shown on next refresh */ } setTimeout(draw, 30000); }; void draw(); return; }
    if (e && MOVING.has(e.kind)) return; const vk = e?.kind === 'venue' ? String(e.props.venue) : null, now = this.clock.now(), evs = [...this.live.events.values()].filter((x) => (vk ? x.props.venue === vk : false)).sort((a, b) => (a.start ?? a.t) - (b.start ?? b.t)).slice(0, 8); if (evs.length) box.append(h('h3', {}, 'On here'), ...evs.map((x) => h('button', { class: 'near', onclick: () => this.select({ t: 'event', id: x.id }) }, h('span', {}, x.title), h('em', {}, x.start ? (x.props.allDay ? fDay(x.start) : fWhen(x.start, now)) : ''))));
    if (!vk && this.clock.isLive) { try { const r = await (await fetch(`/api/near?lat=${toLat(p[1]).toFixed(5)}&lon=${toLon(p[0]).toFixed(5)}&r=320`)).json(), self = 'id' in s ? s.id : ''; const l = [...r.entities.filter((x: Entity) => !MOVING.has(x.kind) && x.id !== self && ['station', 'venue', 'camera', 'gauge', 'bikeshare', 'art'].includes(x.kind)).slice(0, 4), ...r.events.filter((x: CityEvent) => x.id !== self && !['311', 'permit', 'construction', 'crash'].includes(x.kind) && (!x.end || x.end > now)).slice(0, 5)]; if (l.length && box.isConnected) box.append(h('h3', {}, 'Nearby'), ...l.map((x: any) => h('button', { class: 'near', onclick: () => this.select({ t: x.title ? 'event' : 'entity', id: x.id }, true) }, h('span', {}, x.title ?? x.label), h('em', {}, `${x.d} m`)))); } catch { /* optional */ } }
  }
  fly(lon: number, lat: number, dist = 1500) { this.en.rig.flyTo({ x: toX(lon), z: toZ(lat), dist: Math.min(this.en.rig.goal.dist, dist) }); }
  // ------------------------------------------------------------ drawers
  toggle(id: string) { if (this.open === id) this.close(); else { this.close(); this.open = id; this.drawer.hidden = false; this.drawer.className = 'drawer d-' + id; document.getElementById('b-' + id)?.classList.add('on'); ({ search: () => this.renderSearch(), layers: () => this.renderLayers(), places: () => this.renderPlaces(), time: () => this.renderTime(), sources: () => void this.renderSources(), settings: () => this.renderSettings(), about: () => this.renderAbout() } as any)[id]?.(); } }
  close() { this.open = ''; this.drawer.hidden = true; this.drawer.replaceChildren(); document.querySelectorAll('.ib.on').forEach((b) => b.classList.remove('on')); (document.activeElement as HTMLElement)?.blur?.(); }
  private renderLayers() { const shown = LAYERS.filter((l) => !l.hidden), gs = [...new Set(shown.map((l) => l.group))]; const cnt = new Map<string, number>(); for (const e of this.live.entities.values()) { const l = layerOfEntity(e); if (l) cnt.set(l.id, (cnt.get(l.id) ?? 0) + 1); } for (const e of this.live.events.values()) { const l = layerOfEvent(e); if (l) cnt.set(l.id, (cnt.get(l.id) ?? 0) + 1); }
    this.drawer.replaceChildren(h('div', { class: 'dh' }, h('h2', {}, 'Layers'), h('button', { onclick: () => { const any = LAYERS.some((l) => l.on); for (const l of LAYERS) if (!l.hidden) l.on = !any; this.layerChange(); this.renderLayers(); } }, LAYERS.some((l) => l.on) ? 'Clear' : 'All')), ...gs.map((g) => h('fieldset', {}, h('legend', {}, CITY.layers?.groups?.[g] ?? g), ...shown.filter((l) => l.group === g).map((l) => { const c = cnt.get(l.id) ?? 0, dis = !c && !['traffic', 'people', 'clouds', 'radar'].includes(l.id); return h('label', { class: 'ly' + (dis ? ' none' : '') }, h('input', { type: 'checkbox', checked: l.on, onchange: (e: Event) => { l.on = (e.target as HTMLInputElement).checked; this.layerChange(); } }), l.overlay ? h('i', { class: 'sw' + (l.icon === 'pin' || l.icon === 'sign' ? ' ' + l.icon : ''), style: `--c:${l.color}` }) : svg(iconPath(l.icon), 17), h('span', {}, l.name, l.note ? h('em', {}, l.note) : null), h('b', {}, c ? c.toLocaleString() : '')); }))), h('fieldset', {}, h('legend', {}, 'View'), this.sw('Underground', !!this.fleet.xray, (v) => this.underground(v)), this.sw('Names', this.labelsOn(), (v) => this.setLabels(v)), this.sw('Trails', this.fleet.trails, (v) => (this.fleet.trails = v)), this.sw('Plain model', !!get('plain', false), (v) => { put('plain', v); this.hooks.plain(v); }))); }
  labelsOn: () => boolean = () => true; setLabels: (v: boolean) => void = () => {}; private layerChange() { saveLayers(); this.world.invalidate(); this.hooks.radar(); this.hooks.overlays?.(); this.renderFeed(); }
  private sw(name: string, v: boolean, fn: (v: boolean) => void) { return h('label', { class: 'ly' }, h('input', { type: 'checkbox', checked: v, onchange: (e: Event) => fn((e.target as HTMLInputElement).checked) }), h('i'), h('span', {}, CITY.layers?.views?.[name] ?? name), h('b')); }
  private renderSearch() {
    const inp = h('input', { type: 'search', placeholder: TEXT.searchPlaceholder ?? 'A place, route, flight, vessel or event', 'aria-label': 'Search', autocomplete: 'off', spellcheck: false }), out = h('ul', { class: 'res' }); let first: (() => void) | null = null; const run = () => {
      const q = inp.value.trim().toLowerCase(), hits: { n: string; s: string; w: number; f: () => void }[] = []; if (q.length < 1) { out.replaceChildren(h('li', { class: 'hint' }, TEXT.searchHint ?? 'Try a street, a place, a flight or a route.')); first = null; return; } const sc = (s: string) => { const t = s.toLowerCase(); return t === q ? 5 : t.startsWith(q) ? 3 : t.includes(' ' + q) ? 2 : t.includes(q) ? 1 : 0; };
      for (const e of this.live.entities.values()) { const p = e.props as any, mv = MOVING.has(e.kind), nm = mv && e.kind !== 'aircraft' && e.kind !== 'vessel' ? `${['Red', 'Orange', 'Blue'].includes(p.route) ? p.route + ' Line' : /^Green/.test(p.route ?? '') ? 'Green Line ' + p.route.slice(-1) : e.label}${p.to ? ' to ' + p.to : ''}` : e.label, w = Math.max(sc(nm), sc(String(p.callsign ?? '')), sc(String(p.typeName ?? '')) * 0.7, e.kind === 'station' ? sc(e.label) * 1.3 : 0, e.kind === 'venue' ? sc(e.label) * 1.5 : 0); if (w > 0) hits.push({ n: nm, s: p.typeName ?? (mv ? (p.stop ? `near ${p.stop}` : e.kind) : (layerOfEntity(e)?.name ?? e.kind)), w: w * (mv ? 0.95 : 1), f: () => this.select({ t: 'entity', id: e.id }, true) }); }
      for (const e of this.live.events.values()) { const w = Math.max(sc(e.title), sc(e.place ?? '') * 0.6); if (w > 0) hits.push({ n: e.title, s: [e.place, e.start ? fWhen(e.start) : ''].filter(Boolean).join(' · '), w: w * 0.85, f: () => this.select({ t: 'event', id: e.id }, true) }); }
      // a city's own trails, trail systems and places, when it bakes them
      const T = this.hooks.trails, len = (km: number) => (METRIC ? `${km.toFixed(1)} km` : `${(km * 0.621371).toFixed(1)} mi`), sys = new Map<string, number[]>();
      T?.list.forEach((t, i) => { if (t.sys) sys.set(t.sys, [...(sys.get(t.sys) ?? []), i]); if (/^Unnamed /.test(t.n)) return; const w = sc(t.n); if (w > 0) hits.push({ n: t.n, s: [t.sys, len(t.km)].filter(Boolean).join(' · '), w: w * 1.6, f: () => this.select({ t: 'trail', id: i }, true) }); });
      for (const [n, ids] of sys) { const w = sc(n); if (w > 0 && T) { const c = ids.map((i) => T.center(i)).filter(Boolean) as [number, number][], x = c.reduce((a, b) => a + b[0], 0) / c.length, z = c.reduce((a, b) => a + b[1], 0) / c.length; hits.push({ n, s: `Trail system · ${ids.length} trails`, w: w * 1.8, f: () => this.en.rig.flyTo({ x, z, dist: 3200, tilt: 40 }) }); } }
      for (const p of this.hooks.places?.list ?? []) { if (!p.named) continue; const w = sc(p.n); if (w > 0) hits.push({ n: p.n, s: p.k, w: w * 1.4, f: () => this.select({ t: 'place', name: p.n, kind: p.k, x: p.x, z: -p.north, text: p.text, more: p.web }, true) }); }
      for (const p of this.poi) { const w = sc(p.n); if (w > 0) hits.push({ n: p.n, s: p.k, w: w * (1 + p.w * 0.4), f: () => { this.select({ t: 'place', name: p.n, kind: p.k, x: p.x, z: p.z }, true); } }); } for (const s of this.streets) { const w = sc(s[0]); if (w > 0) hits.push({ n: s[0], s: this.hoodAt(s[1], s[2]) ?? 'Street', w: w * 0.8, f: () => { this.select({ t: 'place', name: s[0], kind: 'Street', x: s[1], z: s[2] }, true); } }); } for (const d of this.hoods) { const w = sc(d.n); if (w > 0) hits.push({ n: d.n, s: 'Neighborhood', w: w * 1.8, f: () => this.explore(d.n) }); }
      const seen = new Map<string, number>(); hits.sort((a, b) => b.w - a.w); const l = hits.filter((x) => { const k = x.n + x.s, n = seen.get(x.n) ?? 0; seen.set(x.n, n + 1); return n < 2 && !seen.has('#' + k) && seen.set('#' + k, 1); }).slice(0, 14); first = l[0]?.f ?? null; out.replaceChildren(...l.map((x) => h('li', {}, h('button', { onclick: () => { this.close(); x.f(); } }, h('span', {}, x.n), h('em', {}, x.s))))); if (!l.length) out.append(h('li', { class: 'hint' }, 'No match.'));
    }; inp.addEventListener('input', run); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && first) { const f = first; this.close(); f(); } if (e.key === 'ArrowDown') { e.preventDefault(); out.querySelector('button')?.focus(); } }); this.drawer.replaceChildren(inp, out); run(); inp.focus();
  }
  // ------------------------------------------------------------ places
  private renderPlaces() { this.renderViews(); this.renderTours(); }
  private renderTours() {
    const T = this.hooks.tours; if (!T?.tours.length) return;
    this.drawer.append(h('div', { class: 'dh' }, h('h2', {}, 'Tours')), ...T.tours.map((t) => h('button', { class: 'near tour' + (T.current === t ? ' on' : ''), onclick: () => { this.close(); this.tour(t.id, 0); } }, h('span', {}, t.title), h('em', {}, `${t.stops.length} stops${t.stops.some((q) => q.a) ? ' · narrated' : ''}`))), h('p', { class: 'quiet' }, [...new Set(T.tours.map((t) => t.credit))].join(', ') + '.'));
  }
  /** Go to a stop of a tour: fly there, show what there is to know, and play its narration. A null id ends the tour. */
  tour(id: string | null, i: number) {
    const T = this.hooks.tours; if (!T) return; const old = document.getElementById('tourbar');
    if (id == null) { T.start(null); if (old) document.body.removeChild(old); if (this.sel?.t === 'place' && this.sel.text) this.select(null); return; }
    if (T.current?.id !== id) T.start(id); const t = T.current; if (!t) return; i = Math.max(0, Math.min(t.stops.length - 1, i)); T.at = i; const s = t.stops[i];
    this.en.rig.flyTo({ x: s.x, z: s.z, dist: 520, tilt: 52 });
    this.select({ t: 'place', name: s.n, kind: `${t.title} · stop ${i + 1} of ${t.stops.length}`, x: s.x, z: s.z, text: s.t, next: i + 1 < t.stops.length ? s.d : null, img: s.i ? [T.image(t, i)!, s.i[1], s.i[2]] : null, more: s.u, credit: t.credit, end: i + 1 >= t.stops.length }, true);
    const bar = old ?? h('div', { id: 'tourbar', role: 'region', 'aria-label': 'Tour' }); if (!old) document.body.append(bar);
    const src = T.audio(t, i), au = src ? (h('audio', { src, controls: true, autoplay: true, preload: 'auto' }) as HTMLAudioElement) : null;
    // when a stop's narration ends, move on by itself after a breath, unless the visitor has taken over
    if (au) au.addEventListener('ended', () => { if (T.current === t && T.at === i && i + 1 < t.stops.length && this.tourAuto) setTimeout(() => { if (T.current === t && T.at === i) this.tour(id, i + 1); }, 2500); });
    bar.replaceChildren(h('div', { class: 'tt' }, h('b', {}, t.title), h('span', {}, `${i + 1} of ${t.stops.length} · ${s.n}`)),
      h('button', { disabled: i === 0, onclick: () => this.tour(id, i - 1) }, 'Back'), au ?? h('span', { class: 'quiet' }, 'No narration for this stop'),
      h('button', { disabled: i + 1 >= t.stops.length, onclick: () => this.tour(id, i + 1) }, 'Next'),
      h('label', { class: 'auto', title: 'Move on when the narration ends' }, h('input', { type: 'checkbox', checked: this.tourAuto, onchange: (e: Event) => { this.tourAuto = (e.target as HTMLInputElement).checked; } }), 'Auto'),
      h('button', { onclick: () => this.tour(null, 0) }, 'End'));
  }
  private tourAuto = true;
  /** Under the last stop of a tour: who made the site, and its signup. */
  private tourEnd(): Node[] { const by = CITY.by, f = this.signup('bd-email-tour'); return by && f ? [h('p', { class: 'credits end' }, 'That was the last stop. ', CITY.title, ' is by ', by.url ? this.a(by.name, by.url) : by.name, '.'), f] : []; }
  private renderViews() { const saved: { n: string; p: Pose }[] = get('views', []); const go = (p: Partial<Pose>) => this.en.rig.flyTo(p); this.drawer.replaceChildren(h('div', { class: 'dh' }, h('h2', {}, 'Views')), h('div', { class: 'chips' }, ...VIEWS.map(([n, p]) => h('button', { onclick: () => go(p) }, n))), h('div', { class: 'dh' }, h('h2', {}, 'Saved'), h('button', { onclick: () => { const n = this.nearName(); saved.push({ n, p: { ...this.en.rig.goal } }); put('views', saved.slice(-24)); this.renderPlaces(); } }, 'Save this view'), h('button', { title: 'Copies this view as numbers, to send for a viewpoint in city.json', onclick: (e: Event) => { const g = this.en.rig.goal, v = JSON.stringify({ x: Math.round(g.x), z: Math.round(g.z), dist: Math.round(g.dist), az: Math.round(g.az), tilt: Math.round(g.tilt) }); void navigator.clipboard?.writeText(v); (e.target as HTMLElement).textContent = 'Copied'; } }, 'Copy view')), saved.length ? h('ul', { class: 'res' }, ...saved.map((s, i) => h('li', { class: 'sv' }, h('button', { onclick: () => go(s.p) }, h('span', {}, s.n)), h('button', { class: 'del', 'aria-label': 'Remove ' + s.n, onclick: () => { saved.splice(i, 1); put('views', saved); this.renderPlaces(); } }, svg(I.x, 12))))) : h('p', { class: 'quiet' }, 'None yet.'), h('div', { class: 'dh' }, h('h2', {}, 'Neighborhoods'), this.hood ? h('button', { onclick: () => this.explore(null) }, 'Leave ' + this.hood) : null), h('div', { class: 'chips' }, ...this.hoods.map((d) => d.n).sort().map((n) => h('button', { class: this.hood === n ? 'on' : '', onclick: () => this.explore(n) }, n)))); }
  explore(n: string | null) { const d = this.hoods.find((x) => x.n === n); this.hood = d ? d.n : null; this.hooks.drawHood(d ? d.r : null); if (d) { this.en.rig.flyTo({ x: d.x, z: -d.y, dist: Math.min(14000, Math.max(2200, Math.sqrt(d.a) * 2.6)), tilt: 44 }); this.say(d.n); } this.renderFeed(); if (this.open === 'places') this.renderPlaces(); this.feedKey = ''; }
  private poly(r: [number, number][], x: number, n: number) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > n !== r[j][1] > n && x < ((r[j][0] - r[i][0]) * (n - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }
  hoodAt(x: number, z: number) { return this.hoods.find((d) => this.poly(d.r, x, -z))?.n ?? null; } private inHood(lon: number, lat: number) { const d = this.hoods.find((q) => q.n === this.hood); return !!d && this.poly(d.r, toX(lon), -toZ(lat)); }
  private nearName() { const p = this.en.rig.goal; let b = 'View', bd = 1e9; for (const q of this.poi) if (q.w) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q.n; } } return this.hoodAt(p.x, p.z) && bd > 500 ? this.hoodAt(p.x, p.z)! : b; }
  // ------------------------------------------------------------ time
  private renderTime() { this.renderClock(); this.renderYear(); this.renderPast(); this.renderFuture(); }
  // ---- one control for the city in a year: what stood then, on the map of the time; past today, what is to come
  /** null is now; a number is a past year; Infinity is what is approved or rising. */
  private year: number | null = null; private span: { from: number; to: number } | null = null; private playing: ReturnType<typeof setInterval> | null = null; private yearEls: { inp: HTMLInputElement; label: HTMLElement } | null = null;
  private yearText(y: number | null) { return y == null ? 'Today' : y === Infinity ? 'To come' : String(y); }
  private renderYear() {
    const s = this.span; if (!s) return; const FROM = 1800, now = s.to, v = this.year == null ? now : this.year === Infinity ? now + 1 : this.year;
    const label = h('b', {}, this.yearText(this.year)), inp = h('input', { type: 'range', min: String(FROM), max: String(now + 1), step: '1', value: String(v), 'aria-label': 'Year', oninput: (e: Event) => this.setYear(+(e.target as HTMLInputElement).value, false), onchange: (e: Event) => this.setYear(+(e.target as HTMLInputElement).value, true) }) as HTMLInputElement;
    this.yearEls = { inp, label };
    this.drawer.append(h('div', { class: 'dh' }, h('h2', {}, 'The city in a year'), h('button', { onclick: () => { this.playYears(FROM); this.renderTime(); } }, this.playing ? 'Stop' : `Play from ${FROM}`)), h('div', { class: 'yearrow' }, inp, label),
      h('p', { class: 'quiet' }, 'Buildings appear in the year they were built, on the map of that time. Buildings whose age is not recorded always show. One step past today shows what is approved or rising.'));
  }
  /** Show a year. While the slider is being dragged only the buildings change; the map under them is chosen when it settles. */
  private setYear(v: number, settle: boolean) {
    const s = this.span; if (!s) return; this.year = v > s.to ? Infinity : v >= s.to ? null : v; const y = this.year, past = y != null && y !== Infinity;
    void this.en.city.showYear(past ? y : null); if (this.yearEls?.label.isConnected) { this.yearEls.label.textContent = this.yearText(y); if (+this.yearEls.inp.value !== v) this.yearEls.inp.value = String(v); }
    if (!settle) return;
    const p = this.hooks.past; if (p && !past) p.show(null); else if (p) void p.best(this.en.rig.pose.x, this.en.rig.pose.z, y as number).then((m) => { if (this.year === y) { p.show(m?.id ?? null); this.pastNote(); } });
    void this.hooks.future?.show(y === Infinity || (y == null && this.wantsFuture())); this.pastNote();
  }
  private playYears(from: number) {
    if (this.playing) { clearInterval(this.playing); this.playing = null; return; } const s = this.span; if (!s) return; let y = from; this.setYear(y, true);
    this.playing = setInterval(() => { y++; if (y >= s.to) { clearInterval(this.playing!); this.playing = null; this.setYear(s.to, true); if (this.open === 'time') this.renderTime(); return; } this.setYear(y, y % 5 === 0); }, 110);
  }
  /** Whether the visitor asked to see the city to come, kept between visits. */
  wantsFuture() { return get('future', false) === true; }
  /** Called once the engine is up: learn whether this city can show itself in a year. */
  learnYears() { void this.en.city.yearSpan().then((s) => { this.span = s; }); }
  private renderFuture() {
    const f = this.hooks.future; if (!f?.models.length) return; const rising = f.models.filter((m) => m.s).length;
    this.drawer.append(h('div', { class: 'dh' }, h('h2', {}, 'The city to come')),
      this.sw('Show buildings that are approved or rising', f.on, (v) => { put('future', v); void f.show(v); }),
      h('p', { class: 'quiet' }, `${f.models.length} buildings: ${f.models.length - rising} approved in blue, ${rising} under construction in amber. They stand among today's buildings, including any they will replace. ${f.credit}.`));
  }
  /** While a map of the past is on the ground, say which and whose it is, with a way back. */
  private pastNote() {
    const p = this.hooks.past, m = p?.current, y = this.year, old = document.getElementById('pastnote');
    if (!m && y == null) { if (old) document.body.removeChild(old); return; }
    const el = old ?? h('div', { id: 'pastnote', role: 'status' }); if (!old) document.body.append(el);
    const text = y === Infinity ? ` Buildings approved or rising · ${this.hooks.future?.credit ?? ''}` : m ? ` ${m.photo ? 'Air photograph' : m.name.replace(/\s*\([^)]*\)\s*$/, '')}${y != null && m.year !== y ? ` (${m.year})` : ''} · ${m.credit}` : ' No map of that time for the place in view';
    const today = () => { if (this.playing) { clearInterval(this.playing); this.playing = null; } this.year = null; void this.en.city.showYear(null); p?.show(null); void this.hooks.future?.show(this.wantsFuture()); this.pastNote(); if (this.open === 'time') this.renderTime(); };
    el.replaceChildren(h('b', {}, y != null ? this.yearText(y) : String(m!.year)), h('span', {}, text), h('button', { title: 'Back to today', 'aria-label': 'Back to today', onclick: today }, 'Today'));
  }

  /** The ground as it was mapped or photographed in an earlier year, for the place in view. */
  private renderPast() {
    const p = this.hooks.past; if (!p?.maps.length) return; const here = p.at(this.en.rig.pose.x, this.en.rig.pose.z), cur = p.current, l = cur && !here.includes(cur) ? [...here, cur] : here;
    const sel = h('select', { 'aria-label': 'A map of an earlier year', onchange: (e: Event) => { p.show((e.target as HTMLSelectElement).value || null); this.pastNote(); this.renderTime(); } }, h('option', { value: '' }, 'Today'), ...l.map((m) => h('option', { value: m.id, selected: m === cur }, `${m.year} · ${m.photo ? 'Air photograph' : m.name.replace(/\s*\([^)]*\)\s*$/, '')}`.slice(0, 70))));
    this.drawer.append(h('div', { class: 'dh' }, h('h2', {}, 'The ground in the past')), h('div', { class: 'past' }, sel), h('p', { class: 'quiet' }, cur ? `${cur.name}. ${cur.credit}.` : here.length ? `${here.length} maps and air photographs cover the place in view, from ${here[0].year}. Move the view for other places.` : 'No earlier maps cover the place in view.'));
  }
  private renderClock() { const c = this.clock, hr = c.lightHour(); this.drawer.replaceChildren(h('div', { class: 'dh' }, h('h2', {}, 'Light'), h('button', { class: c.lightOffset == null ? 'on' : '', onclick: () => { c.setLight(null); this.renderTime(); } }, 'Real time')), h('input', { type: 'range', min: 0, max: 24, step: 0.05, value: String(hr), 'aria-label': 'Time of day for lighting', oninput: (e: Event) => { c.setLight(+(e.target as HTMLInputElement).value); (this.drawer.querySelector('.lt') as HTMLElement).textContent = 'Preview: lighting only. Vehicles and events stay live.'; } }), h('p', { class: 'quiet lt' }, c.lightOffset == null ? `Following the real sun over ${CITY.name}.` : 'Preview: lighting only. Vehicles and events stay live.'), h('div', { class: 'dh' }, h('h2', {}, 'Season & weather preview')), h('div', { class: 'chips' }, ...([['Actual', null], ['Spring', 'spring'], ['Summer', 'summer'], ['Autumn', 'autumn'], ['Snow', 'snow'], ['Rain', 'rain'], ['Fog', 'fog']] as const).map(([n, k]) => h('button', { class: c.preview === k ? 'on' : '', onclick: () => { c.preview = k; c.fire(); this.renderTime(); } }, n))), h('div', { class: 'dh' }, h('h2', {}, 'Playback')), c.range.frames ? h('p', { class: 'quiet' }, `Recorded since ${fWhen(c.range.from)}.`) : h('p', { class: 'quiet' }, 'History is recording; check back in a few minutes.'), h('div', { class: 'chips' }, ...([['Live', 0], ['30 min ago', 30], ['2 h ago', 120], ['12 h ago', 720], ['Start', -1]] as const).filter(([, m]) => m <= 0 || Date.now() - m * 60e3 > c.range.from - 5 * 60e3).map(([n, m]) => h('button', { class: (m === 0) === c.isLive && m === 0 ? 'on' : '', disabled: !c.range.frames && m !== 0, onclick: () => (m === 0 ? c.goLive() : c.seek(m < 0 ? c.range.from : Date.now() - m * 60e3)) }, n)))); void c.refreshRange(); }
  private renderBar() { const c = this.clock; this.bar.hidden = c.isLive && !c.preview && c.lightOffset == null; if (this.bar.hidden) return; if (c.isLive) { this.bar.className = 'tbar mini'; this.bar.replaceChildren(h('span', {}, 'Previewing ' + [c.preview, c.lightOffset != null ? 'light at ' + fTime(c.lightTime()) : ''].filter(Boolean).join(', ')), h('button', { onclick: () => { c.preview = null; c.setLight(null); c.fire(); } }, 'Back to now')); return; } if (this.bar.dataset.m !== 'pb' || !this.bar.querySelector('input')) { this.bar.dataset.m = 'pb'; this.bar.className = 'tbar'; const rng = h('input', { type: 'range', min: String(c.range.from), max: String(c.range.to), step: '1000', 'aria-label': 'Playback position', oninput: (e: Event) => c.seek(+(e.target as HTMLInputElement).value) }); this.bar.replaceChildren(h('button', { class: 'pp', 'aria-label': 'Play or pause', onclick: () => { c.paused = !c.paused; c.fire(); } }), rng, h('span', { class: 'pt' }), ...[1, 10, 60].map((s) => h('button', { class: 'sp', 'data-s': String(s), onclick: () => { c.speed = s; c.fire(); } }, s + '×')), h('button', { class: 'pri', onclick: () => c.goLive() }, 'Live')); } const q = (s: string) => this.bar.querySelector(s) as any; q('.pp').replaceChildren(svg(c.paused ? I.play : I.pause, 16)); q('input').value = String(c.now()); q('.pt').textContent = fWhen(c.now(), Date.now()); this.bar.querySelectorAll('.sp').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.s === String(c.speed))); }
  // ------------------------------------------------------------ sources
  private srcQ = '';
  private async renderSources() {
    this.drawer.replaceChildren(h('div', { class: 'dh' }, h('h2', {}, 'Data sources'))); let l: (SourceRecord & { health: SourceHealth | null; lastSuccess: number | null; reliability: number | null })[]; try { l = await (await fetch('/api/sources')).json(); } catch { this.drawer.append(h('p', { class: 'quiet' }, 'The source registry could not be loaded.')); return; } if (this.open !== 'sources') return; const now = Date.now(), st = (r: (typeof l)[0]) => r.health?.state ?? (r.status === 'baked' ? 'baked' : 'none'), ord: Record<string, number> = { error: 0, stale: 1, starting: 2, ok: 3, dormant: 4, baked: 5, none: 6 }; l.sort((a, b) => ord[st(a)] - ord[st(b)] || a.name.localeCompare(b.name)); const c = (f: (r: (typeof l)[0]) => boolean) => l.filter(f).length;
    const list = h('div', { class: 'src' }), draw = () => list.replaceChildren(...l.filter((r) => !this.srcQ || `${r.name} ${r.provider} ${r.category} ${r.status} ${r.class}`.toLowerCase().includes(this.srcQ)).slice(0, 400).map((r) => h('details', { class: 's-' + st(r) }, h('summary', {}, h('i'), h('span', {}, r.name), h('em', {}, r.health?.lastSuccess ? ago(now - r.health.lastSuccess) : st(r) === 'dormant' ? 'needs key' : r.status === 'integrated' ? '–' : r.status)), h('dl', {}, ...([this.row('Provider', r.provider), this.row('Class', r.class), this.row('Status', r.health?.error ? `${st(r)}: ${r.health.error}` : st(r) === 'none' ? r.status : st(r)), this.row('Newest data', r.health?.newestObservation ? `${ago(now - r.health.newestObservation)} old` : null), this.row('Response', r.health?.latencyMs ? `${r.health.latencyMs} ms` : r.observedLatency), this.row('Reliability', r.reliability != null ? `${(r.reliability * 100).toFixed(0)}% of polls` : null), this.row('Updates', r.updateFrequency), this.row('Access', [r.auth, r.pricing].filter(Boolean).join('; ')), this.row('Limits', r.rateLimit), this.row('License', r.license), this.row('Tested', r.tested ? `${r.tested.at}: ${r.tested.result}` : null), this.row('Caveats', r.limitations), this.row('To activate', r.activation)].filter(Boolean) as Node[])), safeUrl(r.docs) ? h('a', { href: safeUrl(r.docs), target: '_blank', rel: 'noopener noreferrer' }, 'Documentation') : null)));
    this.drawer.append(h('p', { class: 'quiet' }, `${c((r) => st(r) === 'ok')} live, ${c((r) => st(r) === 'stale' || st(r) === 'error')} failing, ${c((r) => st(r) === 'dormant')} waiting for a key, ${c((r) => r.status === 'baked')} baked into the city. ${l.length} investigated in all.`), h('input', { type: 'search', placeholder: 'Filter sources', 'aria-label': 'Filter sources', value: this.srcQ, oninput: (e: Event) => { this.srcQ = (e.target as HTMLInputElement).value.toLowerCase(); draw(); } }), list); draw();
  }
  private renderSettings() { const q = get('quality', 'auto'); this.drawer.replaceChildren(h('div', { class: 'dh' }, h('h2', {}, 'Rendering')), h('div', { class: 'chips' }, ...(['auto', 'high', 'medium', 'low', 'mini'] as const).map((k) => h('button', { class: q === k ? 'on' : '', onclick: () => { put('quality', k); this.en.setQuality(k); this.renderSettings(); } }, k === 'mini' ? 'Lightest' : k[0].toUpperCase() + k.slice(1) + (k === 'auto' ? ` (${this.en.tier})` : '')))), this.sw('Miniature focus', this.en.post.dof > 0, (v) => { this.en.post.dof = v ? 1 : 0; put('dof', v); }), this.sw('Notifications', this.notify, async (v) => { if (v && 'Notification' in window && Notification.permission !== 'granted') v = (await Notification.requestPermission()) === 'granted'; this.notify = v; put('notify', v); if (this.open === 'settings') this.renderSettings(); }), h('p', { class: 'quiet diag', title: 'Graphics in use' }, this.en.diag()), h('p', { class: 'quiet' }, 'Notifications cover severe weather, emergency alerts and major disruptions while this tab is open.'), h('div', { class: 'dh' }, h('h2', {}, 'Controls')), h('dl', { class: 'keys' }, ...([['Drag', 'Pan'], ['Right-drag', 'Rotate and tilt'], ['Scroll, pinch', 'Zoom'], ['W A S D', 'Move'], ['Q E, R F', 'Turn, tilt'], ['N', 'Face north'], ['U', 'Underground'], ['M', 'Ambient mode'], ['H', 'Hide interface'], ['/', 'Search']].map(([a, b]) => this.row(a, b)) as Node[]))); }
  private legend() { return h('ul', { class: 'legend' }, ...([['observed', 'Observed', 'reported by a vehicle, sensor or agency'], ['estimated', 'Estimated', 'worked out from observations'], ['scheduled', 'Scheduled', 'published, not confirmed'], ['historical', 'Historical', 'a record of something over'], ['simulated', 'Simulated', 'street cars, lit windows, some street lamps']] as const).map(([c, n, t]) => h('li', { class: 'lg-' + c }, h('i'), h('b', {}, n), h('span', {}, t)))); }
  private renderAbout() { const src = h('p', { class: 'quiet' }, `Click anything to see its source and age. ${TEXT.form ?? 'City form is from open map data; colors, windows and trees are stylized.'}`); this.drawer.replaceChildren(h('div', { class: 'dh' }, h('h2', {}, 'About')), h('p', {}, TEXT.intro ?? `${CITY.description} ${TEXT.about ?? 'The trains, buses, ferries and planes are real and moving where they were last reported, a few seconds behind. The sun, tide and weather follow the real ones.'}`), ...(TEXT.guides?.length ? [h('div', { class: 'dh' }, h('h2', {}, 'Trail guides')), ...TEXT.guides.map(([t, u]) => h('p', { class: 'credits' }, this.a(t, u)))] : []), ...(TEXT.legend !== false ? [h('div', { class: 'dh' }, h('h2', {}, 'How it knows')), this.legend(), src] : []), ...(TEXT.more?.length ? [h('div', { class: 'dh' }, h('h2', {}, TEXT.moreTitle ?? 'More to find')), ...TEXT.more.map((t) => h('p', { class: 'credits' }, t))] : []), ...(TEXT.soon?.length ? [h('div', { class: 'dh' }, h('h2', {}, 'Coming soon')), h('ul', { class: 'credits soon' }, ...TEXT.soon.map((t) => h('li', {}, t)))] : []), h('div', { class: 'dh' }, h('h2', {}, 'Getting around')), h('p', { class: 'credits' }, TEXT.gettingAround ?? (matchMedia('(pointer: coarse)').matches ? 'Drag to move, pinch to zoom, twist to turn, drag two fingers up or down to tilt. Tap anything. Double-tap a vehicle to ride along.' : 'Drag to move, right-drag to turn and tilt, scroll to zoom. Click anything. Double-click a vehicle to ride along. Press / to search, U for underground, M for ambient mode.')), ...(TEXT.contribute ? [h('div', { class: 'dh' }, h('h2', {}, 'Help improve the map')), h('p', { class: 'credits' }, TEXT.contribute)] : []), h('div', { class: 'dh' }, h('h2', {}, 'Sources')), h('p', { class: 'credits' }, ...(TEXT.credits ?? ['Map: © ', ['OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'], ' and Overture Maps Foundation. ']).map((c) => (typeof c === 'string' ? c : this.a(c[0], c[1])))), ...(TEXT.legend === false ? [src] : []), h('p', { class: 'credits' }, h('button', { class: 'lk', onclick: () => { this.close(); this.toggle('sources'); } }, 'All sources and their status')), h('div', { class: 'dh' }, h('h2', {}, 'Independent experiment')), h('p', { class: 'credits' }, TEXT.standing ?? 'An independent experiment. Not affiliated with or endorsed by any data provider. Not for navigation, safety or travel decisions.'), ...this.made()); }
  /** Under the title: who made this city's site, and the list of cities it is part of. It is in every picture taken of the page, where About is not. */
  private byline() {
    if (CITY.byline === false) return null;
    const by = CITY.by, parts = [by ? ['by ', by.url ? this.a(by.name, by.url) : by.name] : null, CITY.credit !== false && CITY.world !== false ? ['Part of ', this.a(...ENGINE.world)] : null].filter(Boolean) as (Node | string)[][];
    return parts.length ? h('p', { class: 'by' }, ...parts.flatMap((x, i) => (i ? [' · ', ...x] : x))) : null;
  }
  /** Who made this city's site, what it is built on and part of, and where the code is. The engine's own credit stays unless the city file says "credit": false. */
  private made(): Node[] {
    const by = CITY.by, on = CITY.credit !== false, line = [by ? ['By ', by.url ? this.a(by.name, by.url) : by.name, '. '] : null, on && CITY.repo !== ENGINE.repo ? ['Built on ', this.a(ENGINE.title, ENGINE.repo), '. '] : null, on && CITY.world !== false ? ['Part of ', this.a(...ENGINE.world), '. '] : null, CITY.repo ? ['The code is open: ', this.a('source on GitHub', CITY.repo), '. Found something wrong? ', this.a('Report it', CITY.repo + '/issues'), '.'] : null].filter(Boolean) as (Node | string)[][];
    return line.length ? [h('div', { class: 'dh' }, h('h2', {}, 'Who made this')), h('p', { class: 'credits' }, ...line.flat()), this.signup('bd-email')].filter(Boolean) as Node[] : [];
  }
  /** The city's email signup, when it has one: a plain form that posts in a new tab, so the map stays where it is. */
  private signup(id: string) {
    const n = CITY.newsletter; if (!n || !AT_HOME) return null;
    return h('form', { class: 'nl', action: n.action, method: 'post', target: '_blank' }, h('label', { for: id }, n.label),
      h('div', {}, h('input', { type: 'email', name: 'email', id, required: true, autocomplete: 'email' }), n.tag ? h('input', { type: 'hidden', name: 'tag', value: n.tag }) : null, h('input', { type: 'submit', value: 'Subscribe' })),
      n.note || n.credit ? h('p', { class: 'quiet' }, n.note ? n.note + ' ' : null, n.credit ? this.a(n.credit[0], n.credit[1]) : null) : null);
  }
  /** One small card, once. */
  welcome() { if (get('met', false) || this.ambient) return; const go = () => { put('met', true); c.remove(); }, c = h('section', { class: 'card', 'aria-label': 'Welcome' }, h('p', {}, (TOUCH.matches && TEXT.welcomeTouch) || TEXT.welcome || 'Every train, bus, ferry and plane here is real and moving now. ' + (matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click') + ' one to ride along.'), h('p', { class: 'quiet' }, matchMedia('(pointer: coarse)').matches ? 'Drag to move, pinch to zoom, two fingers to turn and tilt.' : 'Drag to move, right-drag to turn and tilt, scroll to zoom.', CITY.square ? ' Street cars and the people downtown are simulated.' : ' Street cars are simulated.'), h('p', { class: 'acts' }, h('button', { class: 'pri', onclick: go }, 'Explore'), h('button', { onclick: () => { go(); this.toggle('about'); } }, 'About'))); this.root.append(c); setTimeout(() => { if (c.isConnected) { c.classList.add('bye'); setTimeout(go, 900); } }, 26000); }
  private a(t: string, u: string) { return h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, t); }
  private pushNotes(a: CityEvent[]) { if (!('Notification' in window) || Notification.permission !== 'granted') return; for (const e of a.filter((x) => x.severity >= 3 || (x.severity === 2 && ['weather-alert', 'emergency-alert', 'transit-alert', 'flood'].includes(x.kind))).slice(0, 3)) { const n = new Notification(e.title, { body: e.detail?.slice(0, 160), tag: e.id }); n.onclick = () => { focus(); this.select({ t: 'event', id: e.id }, true); }; } }
  // ------------------------------------------------------------ ambient
  private cineNext = 0; private cineLast = '';
  setAmbient(on: boolean) { this.ambient = on; document.body.classList.toggle('ambient', on); document.body.classList.remove('idle'); this.close(); if (on) { this.select(null); document.documentElement.requestFullscreen?.().catch(() => {}); this.cineNext = 0; this.cineHold = 0; } else { this.en.rig.drift = 0; this.en.rig.follow = null; if (document.fullscreenElement) void document.exitFullscreen(); this.capt.classList.remove('on'); } }
  private capt = this.root.appendChild(h('p', { class: 'caption' }));
  private caption(s: string) { this.capt.classList.remove('on'); setTimeout(() => { this.capt.textContent = s; if (this.ambient) this.capt.classList.add('on'); }, 700); }
  private cinematic(now: number) {
    const R = Math.random, rig = this.en.rig, opts: [string, number][] = [['view', 3], ['train', 2], ['plane', 2], ['boat', 2], ['obs', 2], ['venue', this.world.activeVenues.size ? 2 : 0]]; let pick = 'view', tot = opts.reduce((s, o) => s + (o[0] === this.cineLast ? 0 : o[1]), 0), r = R() * tot; for (const [n, w] of opts) { if (n === this.cineLast) continue; r -= w; if (r <= 0) { pick = n; break; } } this.cineLast = pick; rig.follow = null; this.cineNext = now + 22000 + R() * 12000; const some = <T>(a: T[]) => a[Math.floor(R() * a.length)];
    const trk = (f: (t: Track) => boolean, dist: number, tilt: number) => { const t = some([...this.fleet.tracks.values()].filter(f)); if (!t) return false; rig.flyTo({ x: t.x, z: t.z, dist, tilt, az: t.hd + (R() < 0.5 ? 35 : -35) }, 5); setTimeout(() => { if (this.ambient && this.cineLast === pick && performance.now() > this.cineHold) { rig.startFollow(() => this.fleet.pos(t.e.id)); rig.drift = 1.2; } }, 5100); const p = t.e.props as any; this.caption(t.kind === 'aircraft' ? `${t.e.label}${p.typeName ? ', ' + p.typeName : ''}${p.from && p.to ? `, ${p.from} to ${p.to}` : ''}` : `${p.route && ['Red', 'Orange', 'Blue'].includes(p.route) ? p.route + ' Line' : t.e.label}${p.to ? ' to ' + p.to : ''}`); return true; };
    if (pick === 'train' && trk((t) => (t.kind === 'subway' || t.kind === 'lightrail' || t.kind === 'commuter') && t.u !== 1 && Math.hypot(t.x, t.z) < 11000, 900 + R() * 900, 28)) return; if (pick === 'plane' && trk((t) => t.kind === 'aircraft' && t.y > 8 && t.y < 900 && Math.hypot(t.x, t.z) < 18000, 1500 + R() * 1200, 22)) return; if (pick === 'boat' && trk((t) => (t.kind === 'ferry' || t.kind === 'vessel') && Math.hypot(t.x, t.z) < 16000, 900 + R() * 700, 24)) return;
    if (pick === 'obs') { const o = some([...this.live.obs.values()].filter((q) => q.lat != null)); if (o) { rig.flyTo({ x: toX(o.lon!), z: toZ(o.lat!), dist: 2400, tilt: 36, az: R() * 360 }, 6); this.caption(o.text); rig.drift = 1; return; } } if (pick === 'venue') { const [k, evs] = some([...this.world.activeVenues]) ?? []; const v = k ? this.world.venues.get(k) : null; if (v && evs) { rig.flyTo({ x: toX(v.lon), z: toZ(v.lat), dist: 1500, tilt: 32, az: R() * 360 }, 6); this.caption(`${evs[0].title}, ${v.label}`); rig.drift = 1.4; return; } }
    const [n, p] = some(VIEWS); rig.flyTo({ ...p, az: p.az! + (R() - 0.5) * 30 }, 7); this.caption(n); setTimeout(() => { if (this.ambient) rig.drift = R() < 0.5 ? 0.9 : -0.9; }, 7200);
  }
}
export const VIEWS = CITY.places ?? [];
