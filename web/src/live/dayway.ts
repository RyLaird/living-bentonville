import type { Leg, PlanAsk, PlanResult, Spot, Step } from './router.ts';

/**
 * How a dealt day is ridden: the way between its stops on the city's own network of trails, paths and streets (router.ts,
 * in a worker, on /city/o/ride.json). Without that file there is no way to show, and the day stays a list of stops.
 */
export interface DayAsk {
  /** coffee, partway and after; null where there is no stop */ stops: (Spot | null)[];
  /** the trail system ridden first, metres to ride in all, hardest difficulty (0 to 4) */ sys: string; m: number; max: number;
  /** names of ways local riders prefer */ favor?: string[];
  /** where the system is entered: its trailhead */ head?: Spot; /** driving there, so the ride starts and ends at the head */ drive?: boolean;
}
/** One stretch of the day. `from` and `to` are stops (0 to 2), or -1 for where the car is. By car there are no legs. */
export interface Part { from: number; to: number; car: boolean; legs: Leg[] }
export interface DayWay { parts: Part[]; /** longer than asked for, as the trails are farther off */ longer: boolean }

/** minutes at a stop, and metres ridden in a minute when nothing better is known */
export const STAY = [25, 45, 0], PACE = 200;
/** the first ride's share of the day when there is a stop partway */
const FIRST = 0.6;
/** from this many metres off, a system is ridden to first and then ridden in, for at least LEAST metres */
const OFF = 3000, LEAST = 8000;

/** The day as the router takes it, with the stretch each step belongs to. */
export function askOf(d: DayAsk): { ask: PlanAsk; parts: Part[]; at: number[]; longer: boolean } | null {
  let longer = false;
  const have = [0, 1, 2].filter((k) => d.stops[k]), steps: Step[] = [], parts: Part[] = [], at: number[] = [], prefs = { max: d.max, on: 'dirt' as const, pace: 1, favor: d.favor, through: true };
  const ride = (m: number, sys?: string) => { steps.push({ t: 'ride', m, sys }); at.push(parts.length - 1); }, stop = (k: number) => { steps.push({ t: 'stop', options: [d.stops[k]!], pick: 0 }); at.push(parts.length - 1); }, part = (from: number, to: number, car = false) => parts.push({ from, to, car, legs: [] });
  if (d.drive && d.head) {
    if (d.stops[0]) part(0, -1, true);
    if (d.stops[1]) { part(-1, 1); ride(d.m * FIRST, d.sys); stop(1); part(1, -1); ride(d.m * (1 - FIRST), d.sys); } else { part(-1, -1); ride(d.m, d.sys); }
    if (d.stops[2]) part(-1, 2, true);
    return { ask: { start: d.head, steps, back: true, prefs }, parts, at, longer };
  }
  if (!have.length) return null; const start = d.stops[have[0]]!;
  const off = d.head ? Math.hypot(d.head.x - start.x, d.head.n - start.n) : 0, first = (m: number) => { if (off < OFF) return ride(m, d.sys); steps.push({ t: 'stop', options: [d.head!], pick: 0 }); at.push(parts.length - 1); const left = m - off * 2.5; if (left < LEAST) longer = true; ride(Math.max(LEAST, left), d.sys); };
  if (have.length === 1) { part(have[0], have[0]); first(d.m); return { ask: { start, steps, back: true, prefs }, parts, at, longer }; }
  // the first ride is in the system chosen; the next is on whatever trail lies towards the last stop
  have.slice(1).forEach((k, i) => { part(have[i], k); const m = have.length === 2 ? d.m : d.m * (i ? 1 - FIRST : FIRST); if (i) ride(m); else first(m); stop(k); });
  return { ask: { start, steps, back: false, prefs }, parts, at, longer };
}

/** Find the way. A ride too short to reach its trails is made longer; one with no trail on the way becomes the plain way there. */
export async function wayOf(d: DayAsk, plan: (a: PlanAsk) => Promise<PlanResult>): Promise<DayWay | null> {
  const q = askOf(d); if (!q) return null; const { ask, parts, at } = q; let { longer } = q;
  for (let n = 0; n < 8; n++) {
    const r = await plan(ask), p = r.problem;
    if (!p) { for (const l of r.legs) (parts[at[l.step]] ?? parts.filter((x) => !x.car).pop()!).legs.push(l); return { parts, longer }; }
    const s = ask.steps[p.step]; if (s?.t !== 'ride') return null;
    if (p.why === 'far' && p.need! < (s.sys ? 65000 : s.m * 1.3)) { s.m = Math.max(p.need! * 1.05, s.m * 1.1); longer = true; } else if (s.sys) { return null; } else { ask.steps.splice(p.step, 1); at.splice(p.step, 1); }
  }
  return null;
}

/** When each stop is reached, in minutes after setting out, from the riding times; null for one not reached. */
export function times(w: DayWay): (number | null)[] {
  const out: (number | null)[] = [null, null, null]; let t = 0, stood = -1; const first = w.parts[0]; if (first && first.from >= 0) { out[first.from] = 0; stood = first.from; }
  for (const p of w.parts) { if (stood >= 0) t += STAY[stood]; t += p.car ? 20 : p.legs.reduce((a, l) => a + l.secs, 0) / 60; stood = p.to; if (p.to >= 0 && out[p.to] == null) out[p.to] = t; }
  return out;
}

export interface Way { n: string; k: number; imba: number; sys: string; m: number }
/** The ways of a stretch as a rider would tell them: little unnamed bits left out, and a name picked up again just after is one way. */
export function told(legs: Leg[]): Way[] {
  const out: Way[] = []; for (const w of legs.flatMap((l) => l.ways)) { if (w.m < (w.n ? 100 : 200)) continue; const last = out[out.length - 1]; if (last && last.n === w.n && (w.n || (last.k >= 3) === (w.k >= 3))) last.m += w.m; else out.push({ ...w }); }
  return out;
}
/** The few that say the most, in the order ridden. */
export function gist(ways: Way[], n = 4): string[] {
  const by = new Map<string, number>(); for (const w of ways) if (w.n) by.set(w.n, (by.get(w.n) ?? 0) + w.m * (w.k < 2 ? 1 : 0.6)); const top = new Set([...by].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k)); return [...by.keys()].filter((k) => top.has(k));
}

/** The worker, started when first asked. */
export class WayFinder {
  private w: Worker | null = null; private up: Promise<boolean> | null = null; private seq = 0; private wait = new Map<number, { ok: (r: PlanResult) => void; no: (e: unknown) => void }>();
  private start(): Promise<boolean> {
    return (this.up ??= new Promise((ok) => {
      const w = (this.w = new Worker(new URL('./router.worker.ts', import.meta.url), { type: 'module' })); w.onerror = () => { ok(false); for (const q of this.wait.values()) q.no(new Error('worker')); this.wait.clear(); };
      w.onmessage = (e) => { const d = e.data; if ('ready' in d) { ok(d.ready); return; } const q = this.wait.get(d.id); this.wait.delete(d.id); if (d.plan) q?.ok(d.plan); else q?.no(d.error); };
    }));
  }
  /** null when the city has no ride network, or no way was found */
  async find(d: DayAsk): Promise<DayWay | null> { if (!(await this.start())) return null; return wayOf(d, (ask) => new Promise((ok, no) => { const id = ++this.seq; this.wait.set(id, { ok, no }); this.w!.postMessage({ id, ask }); })); }
}
