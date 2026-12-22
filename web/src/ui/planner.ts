import { h, hourIn, svg, dayKey } from './dom.ts';
import { CITY } from '../../../shared/city.ts';
import { height, HM, LOCALE, METRIC, speed, temp } from '../../../shared/units.ts';
import { toLat, toLon } from '../../../shared/geo.ts';
import type { MapPlace } from '../live/places.ts';
import type { RouteLine } from '../live/route.ts';
import type { Leg, PlanAsk, PlanResult } from '../live/router.ts';

/**
 * Design my ride: a start, then rides and stops in any order (coffee, ride, art, pizza, ride again), made into one route
 * with times. The rider says how far and how hard; the router (live/router.ts, in a worker) finds the trails and the
 * nearest fitting places, and every choice it makes can be changed. The plan is small enough to live in a link.
 */
type StopKind = 'coffee' | 'food' | 'pizza' | 'beer' | 'art';
type At = [name: string, x: number, north: number];
interface PlanStep { k: 'ride' | StopKind; /** a ride's length in metres */ m?: number; sys?: string; alt?: number; /** a stop's length in minutes, and the place when the rider chose it */ min?: number; at?: At }
interface Plan { v: 1; start: At; steps: PlanStep[]; max: number; on: 'dirt' | 'paved'; pace: number; back: boolean; day: string; time: string }
interface Option { n: string; x: number; north: number; k: string; hours?: string; bonus: number }

export interface PlannerHost {
  places(): MapPlace[]; poi(): { n: string; k: string; x: number; z: number }[]; days(): any[];
  route: RouteLine; height(x: number, n: number): number; say(s: string): void; /** fold the card away on a phone, or bring it back */ fold(on: boolean): void;
  chart(line: number[]): Node | null; fit(line: number[]): void; fly?: (name: string, line: number[], up: number, down: number) => void;
}

const STOPS: Record<StopKind, { name: string; min: number; layers: string[]; test?: RegExp }> = {
  coffee: { name: 'Coffee', min: 20, layers: ['coffee'] }, food: { name: 'Food', min: 45, layers: ['food'] }, pizza: { name: 'Pizza', min: 45, layers: ['food'], test: /pizz/i },
  beer: { name: 'Beer', min: 40, layers: ['drinks'] }, art: { name: 'Art', min: 75, layers: [] },
};
const LEVELS: [number, string][] = [[1, 'Easy'], [2, 'Intermediate'], [3, 'Difficult'], [4, 'Extreme']], PACES: [number, string][] = [[0.8, 'Easy'], [1, 'Steady'], [1.25, 'Quick']];
const COLORS = ['#ffb52e', '#7fd0e8', '#f29a7e', '#b9e07a'], STOP = '#f4efe1', GO = '#d9cfbb', KIND = ['Dirt trail', 'Paved trail', 'Other path', 'Quiet street', 'Busier street', 'Busy road'], KCOL = ['#c98a3a', '#8fb59a', '#a79a83', '#8b9aa8', '#d0a24e', '#d9675a'], DIFF = ['easiest', 'easy', 'intermediate', 'difficult', 'extremely difficult', 'not yet rated'];
const UNIT = METRIC ? 1000 : 1609.344, U = METRIC ? 'km' : 'mi', MAXSTEPS = 12, MAXRIDE = 40;
const dist = (m: number) => `${(m / UNIT).toFixed(1)} ${U}`, clock = (min: number) => new Date(Date.UTC(2000, 0, 1, 0, Math.round(min))).toLocaleTimeString(LOCALE, { timeZone: 'UTC', ...HM }), lasts = (min: number) => { min = Math.round(min); return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`; };
const UP = 'M6 15l6-6 6 6', DOWN = 'M6 9l6 6 6-6', X = 'M6 6l12 12M18 6L6 18';
const store = { get: (): { n: string; p: Plan }[] => { try { const l = JSON.parse(localStorage.getItem('lb.rides') ?? '[]'); return Array.isArray(l) ? l.map((r: any) => ({ n: String(r?.n ?? 'Ride').slice(0, 80), p: valid(r?.p)! })).filter((r) => r.p) : []; } catch { return []; } }, put: (l: unknown) => { try { localStorage.setItem('lb.rides', JSON.stringify(l)); return true; } catch { return false; } } };

/** A plan from a link or from storage, checked field by field: anything odd is set right or refused. */
export function valid(p: any): Plan | null {
  const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  const at = (a: any): At | undefined => (Array.isArray(a) && typeof a[0] === 'string' && Number.isFinite(a[1]) && Number.isFinite(a[2]) && Math.abs(a[1]) < 1e5 && Math.abs(a[2]) < 1e5 ? [a[0].slice(0, 80), a[1], a[2]] : undefined);
  const start = at(p?.start); if (p?.v !== 1 || !start || !Array.isArray(p.steps)) return null; const steps: PlanStep[] = [];
  for (const s of p.steps.slice(0, MAXSTEPS)) {
    if (s?.k === 'ride') steps.push({ k: 'ride', m: num(s.m, UNIT, MAXRIDE * UNIT, 8 * UNIT), sys: typeof s.sys === 'string' && s.sys ? s.sys.slice(0, 80) : undefined, alt: Math.round(num(s.alt, 0, 9, 0)) || undefined });
    else if (typeof s?.k === 'string' && Object.hasOwn(STOPS, s.k)) steps.push({ k: s.k, min: num(s.min, 0, 480, STOPS[s.k as StopKind].min), at: at(s.at) });
  }
  return { v: 1, start, steps, max: LEVELS.some(([v]) => v === p.max) ? p.max : 2, on: p.on === 'paved' ? 'paved' : 'dirt', pace: PACES.some(([v]) => v === p.pace) ? p.pace : 1, back: p.back !== false, day: /^\d{4}-\d\d-\d\d$/.test(p.day) ? p.day : '', time: /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : '09:00' };
}
export const pack = (p: Plan) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(p)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unpack(s: string): Plan | null { if (s.length > 6000) return null; try { return valid(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))))); } catch { return null; } }

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
/** The route as a GPX file: one track, and a waypoint for the start and each stop. `points` are x, north, height in metres. */
export function gpx(name: string, points: [number, number, number][], stops: At[]): string {
  const ll = (x: number, n: number) => `lat="${toLat(-n).toFixed(6)}" lon="${toLon(x).toFixed(6)}"`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="${xml(CITY.title)}" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${xml(name)}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>\n${stops.map(([n, x, y]) => `<wpt ${ll(x, y)}><name>${xml(n)}</name></wpt>`).join('\n')}\n<trk><name>${xml(name)}</name><trkseg>\n${points.map(([x, n, y]) => `<trkpt ${ll(x, n)}><ele>${y.toFixed(1)}</ele></trkpt>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
}

export class Planner {
  readonly el = h('div', { class: 'planner' }); picking = false; /** the city's places are in */ ready: Promise<unknown> = Promise.resolve();
  private plan: Plan; private built: { r: PlanResult; opts: Option[][]; line: number[] } | null = null; private busy = false; private bad = ''; private worker: Worker | null = null; private state: 'idle' | 'loading' | 'ready' | 'missing' = 'idle'; private systems: string[] = []; private seq = 0; private late: ReturnType<typeof setTimeout> | undefined; private refit = false; private more = false;
  constructor(private host: PlannerHost) { this.plan = this.fresh(CITY.planner?.plans?.[0]?.steps ?? ['ride:8']); }

  private spot(name?: string): At | null { const p = CITY.places?.find(([n]) => n === name); return p && typeof p[1].x === 'number' && typeof p[1].z === 'number' ? [p[0], p[1].x, -p[1].z] : null; }
  private fresh(steps: string[]): Plan {
    const old = this.plan as Plan | undefined, mk = (s: string): PlanStep => (s.startsWith('ride:') ? { k: 'ride', m: +s.slice(5) * UNIT } : { k: s as StopKind, min: STOPS[s as StopKind].min });
    return { v: 1, start: old?.start ?? this.spot(CITY.planner?.start) ?? [`Centre of ${CITY.name}`, 0, 0], steps: steps.map(mk), max: old?.max ?? 2, on: old?.on ?? 'dirt', pace: old?.pace ?? 1, back: old?.back ?? true, day: old?.day ?? '', time: old?.time ?? '09:00' };
  }

  // ---- open and close
  open() {
    if (this.state === 'idle') {
      this.state = 'loading'; const w = (this.worker = new Worker(new URL('../live/router.worker.ts', import.meta.url), { type: 'module' }));
      w.onmessage = (e) => { const d = e.data; if ('ready' in d) { this.state = d.ready ? 'ready' : 'missing'; this.systems = (d.systems ?? []).filter(Boolean).sort(); this.render(); if (this.busy) this.busy = false, void this.build(); } else if (d.id === this.seq) this.done(d.plan, d.error); };
      w.onerror = () => { this.state = 'missing'; this.busy = false; this.render(); };
    }
    this.host.route.show(true); this.render();
  }
  hide() { this.picking = false; this.host.route.show(false); }
  fromLink(search: string) { const s = new URLSearchParams(search).get('ride'), p = s ? unpack(s) : null; if (!p) return false; this.plan = p; this.busy = true; return true; }
  tapped(x: number, n: number) { if (!this.picking) return false; this.picking = false; this.host.fold(false); this.plan.start = ['Spot on the map', Math.round(x), Math.round(n)]; this.change(true); return true; }

  // ---- what may be chosen
  private options(k: StopKind): Option[] {
    if (k === 'art') { const l: Option[] = (CITY.planner?.art ?? []).flatMap((n) => { const s = this.spot(n); return s ? [{ n: s[0], x: s[1], north: s[2], k: 'Art', bonus: 600 }] : []; }); for (const p of this.host.poi()) if (p.k === 'Museum' && !l.some((o) => Math.hypot(o.x - p.x, o.north + p.z) < 300)) l.push({ n: p.n, x: p.x, north: -p.z, k: p.k, bonus: 0 }); return l; }
    const S = STOPS[k];
    return this.host.places().filter((p) => p.named && S.layers.includes(p.layer ?? '') && (!S.test || S.test.test(p.n + ' ' + (p.text ?? '')))).map((p) => { const r = (p as any).rate ?? {}; return { n: p.n, x: p.x, north: p.north, k: p.k, hours: /Hours: ([^\n]+)/.exec(p.text ?? '')?.[1], bonus: (Number(r.bike) || 0) * 80 + (r.during || r.after ? 200 : 0) + (r.patio ? 80 : 0) + (r.rack ? 80 : 0) - (p.k === 'Fast food' || p.k === 'Ice cream' ? 1200 : 0) }; });
  }

  // ---- build
  /** Something was changed: once a route is up it follows by itself, else it waits for the button. */
  private change(fit = false) { const had = !!this.built || this.busy || !!this.bad; this.refit ||= fit; this.render(); if (had) { clearTimeout(this.late); this.late = setTimeout(() => void this.build(), 250); } }
  async build() {
    clearTimeout(this.late); this.bad = ''; if (this.state !== 'ready') { this.busy = this.state === 'loading'; this.render(); return; }
    if (!this.plan.steps.length) { this.clear(); return; } const id = ++this.seq; this.busy = true; this.render(); await this.ready; if (id !== this.seq) return;
    const P = this.plan; this.opts = P.steps.map((s) => { if (s.k === 'ride') return []; const o = this.options(s.k); if (s.at && !o.some((q) => this.is(q, s.at!))) o.push({ n: s.at[0], x: s.at[1], north: s.at[2], k: STOPS[s.k].name, bonus: 0 }); return o; });
    const ask: PlanAsk = { start: { x: P.start[1], n: P.start[2] }, back: P.back, prefs: { max: P.max, on: P.on, pace: P.pace }, steps: P.steps.map((s, i) => { if (s.k === 'ride') return { t: 'ride', m: s.m!, sys: s.sys, alt: s.alt }; const j = s.at ? this.opts[i].findIndex((q) => this.is(q, s.at!)) : -1; return { t: 'stop', options: this.opts[i].map((o) => ({ x: o.x, n: o.north, bonus: o.bonus })), pick: j < 0 ? undefined : j }; }) };
    this.worker!.postMessage({ id, ask });
  }
  private opts: Option[][] = [];
  private is(o: Option, a: At) { return o.n === a[0] && Math.hypot(o.x - a[1], o.north - a[2]) < 60; }
  private done(r: PlanResult | undefined, error?: string) {
    this.busy = false; const fresh = !this.built, first = fresh || this.refit; this.refit = false;
    if (!r || r.problem) { this.built = null; this.host.route.clear(); this.bad = r?.problem ? this.sorry(r.problem) : 'The route could not be worked out. Please try again.'; if (error) console.warn(error); this.render(); return; }
    const line: number[] = []; for (const l of r.legs) for (let k = 0; k + 1 < l.line.length; k += 2) if (line[line.length - 2] !== l.line[k] || line[line.length - 1] !== l.line[k + 1]) line.push(l.line[k], l.line[k + 1]);
    this.built = { r, opts: this.opts, line }; const P = this.plan, marks = [{ x: P.start[1], n: P.start[2], text: 'S', color: STOP }];
    P.steps.forEach((s, i) => { const o = this.stopAt(i); if (o) marks.push({ x: o.x, n: o.north, text: String(i + 1), color: STOP }); else if (s.k === 'ride') { const l = r.legs.find((q) => q.step === i); if (l) { const k = Math.floor(l.line.length / 4) * 2; marks.push({ x: l.line[k], n: l.line[k + 1], text: String(i + 1), color: this.color(i) }); } } });
    this.host.route.draw(r.legs.map((l) => ({ line: l.line, color: l.ride ? this.color(l.step) : GO, width: l.ride ? 5 : 3 })), marks); if (first) this.host.fit(line); this.render(); if (fresh) { const p = this.el.closest('.panel'); if (p) p.scrollTop = 0; }
  }
  private sorry(p: NonNullable<PlanResult['problem']>): string {
    if (p.step < 0) return 'There is no trail or street near that start. Pick another one.'; const s = this.plan.steps[p.step], n = p.step + 1; if (!s) return 'There is no way back to the start from the last stop.';
    if (s.k !== 'ride') return `Step ${n}: no ${STOPS[s.k].name.toLowerCase()} stop on this map can be reached by bike.`; const what = s.sys || (this.plan.on === 'dirt' ? 'a dirt trail you would ride' : 'a paved trail');
    return p.why === 'far' ? `Step ${n}: getting to ${what} and on to the next step takes about ${dist(p.need!)}. Give this ride at least ${Math.ceil(p.need! / 1.1 / UNIT)} ${U}${s.sys ? ', or choose trails nearer by' : ''}.` : `Step ${n}: no way was found to ${what}${this.plan.on === 'dirt' && this.plan.max < 4 ? ' at this difficulty' : ''}. Try a harder limit or other trails.`;
  }
  private color(i: number) { return COLORS[this.plan.steps.slice(0, i).filter((s) => s.k === 'ride').length % COLORS.length]; }
  private stopAt(i: number): Option | null { const j = this.built?.r.picks[i]; return j == null ? null : this.built!.opts[i]?.[j] ?? null; }
  private clear() { this.seq++; this.built = null; this.busy = false; this.bad = ''; this.host.route.clear(); this.render(); }
  private title() { const t = this.plan.steps.map((s) => (s.k === 'ride' ? s.sys ?? 'ride' : this.stopAt(this.plan.steps.indexOf(s))?.n ?? STOPS[s.k].name.toLowerCase())).join(', '); return t.charAt(0).toUpperCase() + t.slice(1); }

  // ---- the card
  private render() {
    const P = this.plan, B = this.built, chips = <T>(l: [T, string][], cur: T, set: (v: T) => void, name: string) => h('div', { class: 'chips', role: 'group', 'aria-label': name }, ...l.map(([v, n]) => h('button', { class: v === cur ? 'on' : '', 'aria-pressed': String(v === cur), onclick: () => { set(v); this.change(); } }, n)));
    if (this.state === 'missing') { this.el.replaceChildren(h('p', { class: 'quiet' }, 'The planner needs the trail network, which is not on this map yet. Please check back soon.')); return; }
    const top = this.el.closest('.panel')?.scrollTop ?? 0, plans = CITY.planner?.plans ?? [], saved = store.get(), days = this.days();
    const heads = this.host.places().filter((p) => p.layer === 'trailheads' && p.named).sort((a, b) => a.n.localeCompare(b.n)), home = this.spot(CITY.planner?.start), starts: At[] = [...(home ? [home] : []), ...heads.map((p): At => [p.n, p.x, p.north])]; let cur = starts.findIndex((s) => s[0] === P.start[0] && Math.hypot(s[1] - P.start[1], s[2] - P.start[2]) < 60); if (cur < 0) { starts.unshift(P.start); cur = 0; }
    const legs = B?.r.legs ?? [], [hh, mm] = P.time.split(':').map(Number); let t = hh * 60 + mm; const t0 = t, rows: Node[] = [];
    const go = (l: Leg) => h('p', { class: 'pgo' }, `${dist(l.len)} · ${lasts(l.secs / 60)} to ${P.steps[l.step] ? this.stopAt(l.step)?.n ?? 'the next step' : 'the start'}`);
    P.steps.forEach((s, i) => {
      const l = legs.find((q) => q.step === i), o = this.stopAt(i); if (l && !l.ride) { rows.push(go(l)); t += l.secs / 60; } const began = t;
      const move = (d: number) => { const [x] = P.steps.splice(i, 1); P.steps.splice(i + d, 0, x); this.change(); }, tool = (path: string, name: string, off: boolean, fn: () => void) => h('button', { class: 'ptool', title: name, 'aria-label': `${name}: step ${i + 1}`, disabled: off, onclick: fn }, svg(path, 14));
      const tools = h('span', { class: 'ptools' }, tool(UP, 'Earlier', i === 0, () => move(-1)), tool(DOWN, 'Later', i === P.steps.length - 1, () => move(1)), tool(X, 'Remove', false, () => { P.steps.splice(i, 1); this.change(); }));
      const body: (Node | null)[] = [];
      if (s.k === 'ride') {
        const set = (n: number) => { s.m = Math.min(MAXRIDE, Math.max(1, n)) * UNIT; s.alt = undefined; this.change(); }, n = Math.round(s.m! / UNIT), alts = B?.r.alts[i] ?? 0;
        body.push(h('div', { class: 'prow' }, h('span', { class: 'pstep' }, h('button', { 'aria-label': `Shorter: step ${i + 1}`, disabled: n <= 1, onclick: () => set(n - 1) }, '−'), h('b', {}, `${n} ${U}`), h('button', { 'aria-label': `Longer: step ${i + 1}`, disabled: n >= MAXRIDE, onclick: () => set(n + 1) }, '+')),
          h('select', { 'aria-label': `Where to ride: step ${i + 1}`, onchange: (e: Event) => { s.sys = (e.target as HTMLSelectElement).value || undefined; s.alt = undefined; this.change(true); } }, h('option', { value: '' }, 'Any trails'), ...(s.sys && !this.systems.includes(s.sys) ? [s.sys, ...this.systems] : this.systems).map((y) => h('option', { value: y, selected: y === s.sys }, y)))));
        if (l) {
          t += l.secs / 60; const by = new Map<string, number>(); for (const q of l.trails) by.set(q.n, (by.get(q.n) ?? 0) + q.m); const main = [...by].sort((a, b) => b[1] - a[1]).filter(([, m]) => m > 150);
          body.push(h('p', {}, `${clock(began)} · ${dist(l.len)} · ${height(l.up)} up · ${lasts(l.secs / 60)}`), main.length ? h('p', { class: 'quiet' }, main.slice(0, 5).map(([q]) => q).join(', ') + (main.length > 5 ? ` and ${main.length - 5} more` : '')) : null,
            alts > 1 ? h('button', { class: 'lk', onclick: () => { s.alt = ((s.alt ?? 0) + 1) % alts; this.change(); } }, `Try another route (${((s.alt ?? 0) % alts) + 1} of ${alts})`) : null);
        }
      } else {
        const S = STOPS[s.k], from = i ? this.near(i) : P.start, l2 = (B?.opts[i] ?? this.options(s.k)).map((q) => ({ q, d: Math.hypot(q.x - from[1], q.north - from[2]) })).sort((a, b) => a.d - b.d).slice(0, 60); if (s.at && !l2.some(({ q }) => this.is(q, s.at!))) l2.unshift({ q: { n: s.at[0], x: s.at[1], north: s.at[2], k: S.name, bonus: 0 }, d: Math.hypot(s.at[1] - from[1], s.at[2] - from[2]) });
        body.push(h('div', { class: 'prow' }, h('select', { 'aria-label': `Where to stop: step ${i + 1}`, onchange: (e: Event) => { const q = l2[+(e.target as HTMLSelectElement).value]?.q; s.at = q ? [q.n, Math.round(q.x), Math.round(q.north)] : undefined; this.change(true); } }, h('option', { value: '' }, o && !s.at ? `${o.n} (our pick)` : 'Pick one for me'), ...l2.map(({ q, d }, j) => h('option', { value: String(j), selected: !!s.at && this.is(q, s.at) }, `${q.n} · ${dist(d)}`))),
          h('select', { class: 'pmin', 'aria-label': `How long: step ${i + 1}`, onchange: (e: Event) => { s.min = +(e.target as HTMLSelectElement).value; this.render(); } }, ...[...new Set([10, 20, 30, 45, 60, 75, 90, 120, s.min!])].sort((a, b) => a - b).map((m) => h('option', { value: String(m), selected: m === s.min }, lasts(m))))));
        if (o) { t += s.min!; body.push(h('p', {}, `${clock(began)} to ${clock(t)}`), o.hours ? h('p', { class: 'quiet' }, `Listed hours: ${o.hours}`) : null); }
      }
      rows.push(h('li', {}, h('i', { class: 'pnum', style: `background:${s.k === 'ride' ? this.color(i) : STOP}` }, String(i + 1)), h('div', { class: 'pbody' }, h('div', { class: 'phead' }, h('b', {}, s.k === 'ride' ? 'Ride' : STOPS[s.k].name), tools), ...body)));
    });
    const last = legs.find((l) => l.step === P.steps.length); if (last) { rows.push(go(last)); t += last.secs / 60; }
    const add = (k: PlanStep['k'], name: string) => h('button', { disabled: P.steps.length >= MAXSTEPS, onclick: () => { P.steps.push(k === 'ride' ? { k, m: 6 * UNIT } : { k, min: STOPS[k].min }); this.change(true); } }, `+ ${name}`);
    const set1 = [LEVELS.find(([v]) => v === P.max)![1], P.on === 'dirt' ? 'singletrack' : 'paved', `${PACES.find(([v]) => v === P.pace)![1].toLowerCase()} pace`, `${(days.find((d) => d.key === P.day) ?? days[0]).name.split(',')[0]} at ${clock(t0)}`].join(' · ');
    this.el.replaceChildren(
      ...(B ? this.summary(t0, t, days) : []),
      ...(plans.length ? [h('div', { class: 'chips', role: 'group', 'aria-label': 'Ready-made days' }, ...plans.map((q) => h('button', { onclick: () => { this.plan = this.fresh(q.steps); this.change(true); } }, q.name)))] : []),
      h('div', { class: 'prow' }, h('select', { 'aria-label': 'Start from', onchange: (e: Event) => { const s = starts[+(e.target as HTMLSelectElement).value]; if (s) { P.start = s; this.change(true); } } }, ...starts.map((s, i) => h('option', { value: String(i), selected: i === cur }, `Start: ${s[0]}`))),
        h('button', { class: 'lk', 'aria-pressed': String(this.picking), onclick: () => { this.picking = !this.picking; this.render(); if (this.picking) { this.host.say(`${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} the map where you start`); setTimeout(() => this.host.fold(true)); /* after this click, which would unfold it again */ } } }, this.picking ? 'Cancel' : 'Pick on map')),
      h('ol', { class: 'psteps' }, ...rows),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Add a step' }, add('ride', 'Ride'), ...(Object.keys(STOPS) as StopKind[]).map((k) => add(k, STOPS[k].name))),
      h('label', { class: 'pback' }, h('input', { type: 'checkbox', checked: P.back, onchange: (e: Event) => { P.back = (e.target as HTMLInputElement).checked; this.change(); } }), 'Finish back at the start'),
      h('details', { class: 'pset', open: this.more, ontoggle: (e: Event) => { this.more = (e.target as HTMLDetailsElement).open; } }, h('summary', {}, h('b', {}, 'Level, pace and time'), h('span', {}, set1)),
      h('h3', {}, 'Hardest trail'), chips(LEVELS, P.max, (v) => { P.max = v; this.noAlts(); }, 'Hardest trail'),
      h('h3', {}, 'Ride on'), chips([['dirt', 'Singletrack'], ['paved', 'Greenway and paved']] as [Plan['on'], string][], P.on, (v) => { P.on = v; this.noAlts(); }, 'Ride on'),
      h('h3', {}, 'Pace'), chips(PACES, P.pace, (v) => (P.pace = v), 'Pace'),
      h('h3', {}, 'When'), h('div', { class: 'prow' }, h('select', { 'aria-label': 'Day', onchange: (e: Event) => { P.day = (e.target as HTMLSelectElement).value; this.render(); } }, ...days.map((d, i) => h('option', { value: d.key, selected: d.key === (P.day || days[0].key) }, i === 0 ? `Today, ${d.name}` : d.name))), h('input', { type: 'time', value: P.time, 'aria-label': 'Start time', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; if (v) { P.time = v; this.render(); } } }))),
      this.bad ? h('p', { class: 'pbad', role: 'alert' }, this.bad) : '',
      ...(B ? [] : [h('div', { class: 'acts' }, h('button', { class: 'pri', disabled: this.busy || !P.steps.length, onclick: () => { this.refit = true; void this.build(); } }, this.busy ? 'Finding your route…' : 'Build my ride'))]),
      ...(saved.length ? [h('h3', {}, 'Saved on this device'), h('div', { class: 'xlist' }, ...saved.map((r, i) => h('div', { class: 'psaved' }, h('button', { onclick: () => { this.plan = r.p; this.refit = true; void this.build(); } }, r.n), h('button', { class: 'ptool', 'aria-label': `Delete ${r.n}`, onclick: () => { saved.splice(i, 1); store.put(saved); this.render(); } }, svg(X, 14)))))] : []),
      h('p', { class: 'quiet' }, 'Times are estimates. Trails and hours come from OpenStreetMap and can be out of date: check signs, closures and wet trails before you ride.'));
    const panel = this.el.closest('.panel'); if (panel) panel.scrollTop = top;
  }
  private noAlts() { for (const s of this.plan.steps) s.alt = undefined; }
  /** where the rider is before step i, for listing the nearest places */
  private near(i: number): At { for (let j = i - 1; j >= 0; j--) { const o = this.stopAt(j), s = this.plan.steps[j]; if (o) return [o.n, o.x, o.north]; if (s?.at) return s.at; } return this.plan.start; }
  private days() { const f = this.host.days(), now = Date.now(); return Array.from({ length: 7 }, (_, i) => { const t = now + i * 864e5, key = dayKey(t); return { key, name: new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: 'long', month: 'short', day: 'numeric' }), w: f.find((d) => dayKey(d.t) === key) }; }); }

  private summary(t0: number, t: number, days: ReturnType<Planner['days']>): Node[] {
    const B = this.built!, L = B.r.legs, sum = (f: (l: Leg) => number) => L.reduce((a, l) => a + f(l), 0), len = sum((l) => l.len), up = sum((l) => l.up), kinds = KIND.map((_, k) => sum((l) => l.kinds[k])), diffs = DIFF.map((_, k) => sum((l) => l.diffs[k])), hard = [4, 3, 2, 1, 0].find((k) => diffs[k] > 50);
    const d = days.find((q) => q.key === this.plan.day) ?? days[0], w = d.w, notes: string[] = [], sunset = w?.sunset ? hourIn(w.sunset) * 60 : null;
    if (sunset != null && t > sunset - 15) notes.push(`You would finish about ${clock(t)}, and the sun sets at ${clock(sunset)}: start earlier or bring lights.`); else if (t >= 1440) notes.push('This plan runs past midnight.');
    if (diffs[5] > 200) notes.push(`${dist(diffs[5])} is on trail nobody has rated yet, so it could be harder than you expect.`);
    if (kinds[5] > 100) notes.push(`${dist(kinds[5])} is on a busy road.`);
    const share = async () => { const url = `${location.origin}${location.pathname}?ride=${pack({ ...this.plan, day: '' })}`; try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `${CITY.title}: ${this.title()}`, url }); else { await navigator.clipboard.writeText(url); this.host.say('Link copied'); } } catch (e) { if ((e as Error).name !== 'AbortError') this.host.say('The link could not be copied'); } };
    const save = () => { const l = store.get(); l.unshift({ n: `${this.title()} · ${dist(len)}`, p: this.plan }); const ok = store.put(l.slice(0, 20)); this.host.say(ok ? 'Saved on this device' : 'This browser does not allow saving'); this.render(); };
    const file = () => { const pts: [number, number, number][] = []; for (let k = 0; k + 1 < B.line.length; k += 2) pts.push([B.line[k], B.line[k + 1], this.host.height(B.line[k], B.line[k + 1])]); const stops = this.plan.steps.flatMap((_, i): At[] => { const o = this.stopAt(i); return o ? [[o.n, o.x, o.north]] : []; }), a = h('a', { href: URL.createObjectURL(new Blob([gpx(this.title(), pts, [this.plan.start, ...stops])], { type: 'application/gpx+xml' })), download: `${CITY.id}-ride.gpx` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
    const fact = (v: string, n: string) => h('div', {}, h('b', {}, v), h('span', {}, n));
    return [h('div', { class: 'psum' + (this.busy ? ' busy' : '') },
      h('div', { class: 'pfacts' }, fact(dist(len), 'in all'), fact(height(up), 'climb'), fact(lasts(sum((l) => l.secs) / 60), 'riding'), fact(clock(t), 'finish')),
      h('div', { class: 'pmix', role: 'img', 'aria-label': KIND.map((n, k) => (kinds[k] > 50 ? `${n} ${dist(kinds[k])}` : '')).filter(Boolean).join(', ') }, ...kinds.map((m, k) => (m > 50 ? h('i', { style: `flex:${m};background:${KCOL[k]}` }) : null))),
      h('p', { class: 'pkey' }, ...kinds.map((m, k) => (m > 50 ? h('span', {}, h('i', { style: `background:${KCOL[k]}` }), `${KIND[k]} ${dist(m)}`) : null))),
      hard != null ? h('p', {}, `Hardest trail on it: ${DIFF[hard]}.`) : null,
      w ? h('p', {}, `${d.name}: ${[w.hiC != null ? `high ${temp(w.hiC)}` : '', w.rainPct != null ? `${Math.round(w.rainPct)}% chance of rain` : '', w.windMps != null ? `wind to ${speed(w.windMps)}` : ''].filter(Boolean).join(', ')}.`) : null,
      ...notes.map((n) => h('p', { class: 'pnote' }, n)), this.host.chart(B.line),
      h('div', { class: 'acts pacts' }, this.host.fly ? h('button', { class: 'pri', onclick: () => this.host.fly!(this.title(), B.line, up, sum((l) => l.down)) }, 'Ride it in 3D') : null, h('button', { onclick: file }, 'GPX file'), h('button', { onclick: () => void share() }, 'Share link'), h('button', { onclick: save }, 'Save'), h('button', { onclick: () => this.clear() }, 'Clear')))];
  }
}
