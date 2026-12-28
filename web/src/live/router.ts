/**
 * Finds rides on a city's own network of trails, paths and streets (/city/o/ride.json, made at bake). Plain numbers in and
 * out, no page and no 3D, so it runs in a worker (router.worker.ts) and in the tests.
 *
 * A plan is a start and a list of steps. A stop is a place, chosen from those offered (the easiest to reach by bike) unless
 * one is picked. A ride is a wander of about the length asked for, from where the last step ended to where the next begins:
 * several are tried, each a few hops towards trail not yet ridden, and the best few are kept as alternatives.
 */

/** What an edge is: 0 mountain bike trail, 1 paved trail or greenway, 2 other path or track, 3 quiet street, 4 busier street, 5 busy road */
export const KINDS = ['dirt', 'paved', 'path', 'quiet', 'busier', 'busy'] as const;

export interface RideFile {
  v: 1; built?: string; names: string[]; systems: string[];
  /** x and north of each junction in decimetres, each a step from the one before */
  nodes: number[];
  /** per edge: from (a step from the edge before), to (a step from its own from), kind, difficulty (-1 unrated), one way (1), name, system, metres long, decimetres up and down */
  a: number[]; b: number[]; kind: number[]; imba: number[]; one: number[]; name: number[]; sys: number[]; len: number[]; up: number[]; down: number[];
  /** the points between, in decimetres, each a step from the one before, beginning at the edge's from */
  pts: number[][];
}
export interface Prefs { /** hardest difficulty allowed, 0 to 4 */ max: number; /** what a ride looks for */ on: 'dirt' | 'paved'; /** pace against a steady rider's (1) */ pace: number; /** names of ways to prefer between trails, as local riders do */ favor?: string[]; /** use a trail harder than `max`, at a price, where there is no other way through; never seek one out */ through?: boolean }
export interface Spot { x: number; n: number }
export type Step = { t: 'ride'; m: number; sys?: string; alt?: number } | { t: 'stop'; options: (Spot & { /** metres of detour its rating is worth */ bonus?: number })[]; pick?: number };
export interface PlanAsk { start: Spot; steps: Step[]; back: boolean; prefs: Prefs }
export interface Leg {
  /** the step it belongs to (steps.length for the way back) */ step: number; ride: boolean;
  /** x, north, x, north... in metres */ line: number[]; len: number; up: number; down: number; /** seconds of riding */ secs: number;
  /** metres by kind and, for dirt, by difficulty (unrated last) */ kinds: number[]; diffs: number[];
  /** named trails in the order met */ trails: { n: string; sys: string; m: number; imba: number }[];
  /** every way used, streets too, in the order met; no name where it has none */ ways: { n: string; sys: string; m: number; imba: number; k: number }[];
  /** metres ridden a second time */ twice: number;
}
export interface PlanResult { legs: Leg[]; /** the option each stop took */ picks: (number | null)[]; /** how many alternatives each ride has */ alts: number[]; problem?: { step: number; why: 'far' | 'none' | 'system'; /** the least metres that would do */ need?: number } }

const INF = Infinity;

class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) { const { k, v } = this; let i = k.length; k.push(key); v.push(val); while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop(): [number, number] { const { k, v } = this, a = k[0], b = v[0], key = k.pop()!, val = v.pop()!, n = k.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = val; } return [a, b]; }
}

/** the tree a search leaves: cost and metres to each junction, and the arc it was reached by (edge * 2, + 1 when ridden backwards) */
interface Tree { cost: Float64Array; len: Float64Array; good: Float64Array; via: Int32Array; order: number[] }

/** a small repeatable random number generator, so a shared ride comes out the same */
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class Router {
  readonly nv: number; readonly ne: number; readonly systems: string[];
  private X: Float64Array; private N: Float64Array; private a: Int32Array; private b: Int32Array; private head: Int32Array; private arcs: Int32Array; private loops = new Map<string, number[][]>();
  constructor(private f: RideFile) {
    if (f?.v !== 1 || !Array.isArray(f.nodes) || !f.a?.length) throw new Error('not a ride network');
    const nv = (this.nv = f.nodes.length / 2), ne = (this.ne = f.a.length); this.systems = f.systems;
    this.X = new Float64Array(nv); this.N = new Float64Array(nv); let x = 0, n = 0; for (let i = 0; i < nv; i++) { this.X[i] = (x += f.nodes[2 * i]) / 10; this.N[i] = (n += f.nodes[2 * i + 1]) / 10; }
    this.a = new Int32Array(ne); this.b = new Int32Array(ne); let u = 0; for (let e = 0; e < ne; e++) { this.a[e] = u += f.a[e]; this.b[e] = u + f.b[e]; }
    this.head = new Int32Array(nv + 1); for (let e = 0; e < ne; e++) { this.head[this.a[e] + 1]++; this.head[this.b[e] + 1]++; } for (let i = 0; i < nv; i++) this.head[i + 1] += this.head[i];
    const at = this.head.slice(); this.arcs = new Int32Array(2 * ne); for (let e = 0; e < ne; e++) { this.arcs[at[this.a[e]]++] = 2 * e; this.arcs[at[this.b[e]]++] = 2 * e + 1; }
  }

  /** The junction nearest a spot (one that can be left and reached, not on a busy road), within `tol` metres. */
  snap(p: Spot, tol = 1500): number { let best = -1, bd = tol * tol; for (let i = 0; i < this.nv; i++) { const dx = this.X[i] - p.x, dn = this.N[i] - p.n, d = dx * dx + dn * dn; if (d < bd && this.calm(i)) { bd = d; best = i; } } return best; }
  private calm(v: number) { for (let j = this.head[v]; j < this.head[v + 1]; j++) { const e = this.arcs[j] >> 1; if (this.f.kind[e] < 5 && !this.f.one[e]) return true; } return false; }

  /** Cost per metre of each edge: `ride` seeks what the rider came for, otherwise the easy way there. */
  private costs(P: Prefs, ride: boolean): Float64Array {
    const f = this.f, c = new Float64Array(this.ne), per = !ride ? [1.35, 0.8, 1.3, 1, 1.9, 4.5] : P.on === 'dirt' ? [0.5, 1, 1.2, 1.6, 3, 7] : [2.5, 0.6, 1.8, 1.1, 2.4, 6];
    for (let e = 0; e < this.ne; e++) { const k = f.kind[e], d = f.imba[e]; c[e] = k === 0 && d > P.max ? (P.through ? 9 : INF) : per[k] * (k === 0 && d < 0 ? (P.max <= 1 ? 2.2 : 1.25) : 1); }
    if (P.favor?.length) { const like = new Set(P.favor), yes = f.names.map((n) => like.has(n)); for (let e = 0; e < this.ne; e++) if (yes[f.name[e]] && f.kind[e]) c[e] = Math.min(c[e], 1) * 0.6; }
    return c;
  }
  /** Is this what a ride is for: an allowed dirt trail (or a paved one), in the system asked for? */
  private wants(P: Prefs, sys: number): Uint8Array { const f = this.f, w = new Uint8Array(this.ne), k = P.on === 'dirt' ? 0 : 1; for (let e = 0; e < this.ne; e++) w[e] = f.kind[e] === k && (k === 1 || f.imba[e] <= P.max) && (sys < 0 || f.sys[e] === sys) ? 1 : 0; return w; }

  /** Dijkstra from a junction (or, `rev`, towards it). `used` edges cost more; `limit` metres ends it, `to` ends it early. */
  private search(src: number, cost: Float64Array, o: { rev?: boolean; used?: Uint8Array; want?: Uint8Array; limit?: number; to?: number } = {}): Tree {
    const { head, arcs, a, b } = this, f = this.f, nv = this.nv, T: Tree = { cost: new Float64Array(nv).fill(INF), len: new Float64Array(nv), good: new Float64Array(nv), via: new Int32Array(nv).fill(-1), order: [] }, done = new Uint8Array(nv), H = new Heap(), limit = o.limit ?? INF;
    T.cost[src] = 0; H.push(0, src);
    while (H.size) {
      const [, v] = H.pop(); if (done[v]) continue; done[v] = 1; T.order.push(v); if (v === o.to) break;
      for (let j = head[v]; j < head[v + 1]; j++) {
        const arc = arcs[j], e = arc >> 1, back = arc & 1; if (cost[e] === INF || (f.one[e] && !!back !== !!o.rev)) continue;
        const w = back ? a[e] : b[e]; if (done[w]) continue; const L = T.len[v] + f.len[e]; if (L > limit) continue;
        const c = T.cost[v] + f.len[e] * cost[e] * (o.used?.[e] ? 4 : 1); if (c < T.cost[w]) { T.cost[w] = c; T.len[w] = L; T.good[w] = T.good[v] + (o.want?.[e] && !o.used?.[e] ? f.len[e] : 0); T.via[w] = arc; H.push(c, w); }
      }
    }
    return T;
  }
  /** The arcs from the search's source to v, in riding order. */
  private path(T: Tree, v: number): number[] { const out: number[] = []; while (T.via[v] >= 0) { const arc = T.via[v]; out.push(arc); v = arc & 1 ? this.b[arc >> 1] : this.a[arc >> 1]; } return out.reverse(); }

  /** Rides of about `m` metres from A to B, best first, unlike one another. `before` holds edges already ridden that day: they cost a little more and no longer count as new. */
  rides(A: number, B: number, m: number, P: Prefs, sysName = '', before = new Set<number>()): number[][] | { why: 'far' | 'none' | 'system'; need?: number } {
    const sys = sysName ? this.systems.indexOf(sysName) : -1; if (sysName && sys < 0) return { why: 'system' };
    const key = [A, B, Math.round(m), P.max, P.on, sys, [...before].reduce((h, e) => (Math.imul(h, 31) + e) | 0, before.size)].join(), have = this.loops.get(key); if (have) return have;
    const f = this.f, cost = this.costs(P, true), want = this.wants(P, sys), reach = want.slice(); for (const e of before) { want[e] = 0; cost[e] *= 1.8; }
    const home = this.search(B, cost, { rev: true }), out0 = this.search(A, cost, { want });
    if (out0.cost[B] === INF) return { why: 'none' };
    // can the trails asked for be reached and left again within the distance?
    let need = INF; for (let e = 0; e < this.ne; e++) if (reach[e]) { const go = (p: number, q: number) => { if (out0.cost[p] < INF && home.cost[q] < INF) need = Math.min(need, out0.len[p] + f.len[e] + home.len[q]); }; go(this.a[e], this.b[e]); if (!f.one[e]) go(this.b[e], this.a[e]); }
    if (need === INF) return { why: 'none' }; if (need > m * 1.15) return { why: 'far', need };
    const found: { arcs: number[]; score: number; edges: Set<number> }[] = [], tries = Math.max(16, Math.min(72, Math.round(2.4e6 / this.nv)));
    for (let k = 0; k < tries; k++) {
      const R = rng(k * 7919 + Math.round(m)), used = new Uint8Array(this.ne); let cur = A, left = m, arcs: number[] = [];
      for (let hop = 0; hop < 9; hop++) {
        const T = hop ? this.search(cur, cost, { used, want, limit: left }) : out0, aim = left * (0.25 + 0.5 * R()); let best = -1, bs = 0;
        // the most fresh trail for the metres it takes, about as far as this hop aims, with the way home still in reach
        for (const v of T.order) { const L = T.len[v]; if (v === cur || L > aim * 1.5 || T.good[v] < 60 || home.cost[v] === INF || L + home.len[v] > left * 1.03) continue; const s = (T.good[v] - 0.45 * (L - T.good[v])) * (1 - 0.5 * Math.min(1, Math.abs(L - aim) / aim)) * (0.55 + 0.9 * R()); if (s > bs) { bs = s; best = v; } }
        if (best < 0) break;
        const leg = this.path(T, best); for (const arc of leg) used[arc >> 1] = 1; arcs = arcs.concat(leg); left -= T.len[best]; cur = best; if (left < home.len[cur] + m * 0.04) break;
      }
      const back = this.search(cur, cost, { used, want, to: B }); if (back.cost[B] === INF) continue;
      arcs = this.trim(arcs.concat(this.path(back, B))); if (!arcs.length) continue;
      const s = this.tally(arcs, want), err = Math.abs(s.len - m) / m; found.push({ arcs, edges: new Set(arcs.map((x) => x >> 1)), score: s.good / s.len - 1.6 * Math.max(0, err - 0.04) - 1.3 * (s.twice / s.len) - 1.5 * (s.busy / s.len) });
    }
    found.sort((p, q) => q.score - p.score); const keep: typeof found = [];
    for (const c of found) { if (keep.length >= 4) break; const same = (o: (typeof found)[number]) => { let s = 0, all = 0; for (const e of c.edges) { all += f.len[e]; if (o.edges.has(e)) s += f.len[e]; } return s / all; }; if (c.score > found[0].score - 0.6 && keep.every((o) => same(o) < 0.7)) keep.push(c); }
    const res = keep.map((c) => c.arcs); if (!res.length) return { why: 'none' }; if (this.loops.size > 60) this.loops.clear(); this.loops.set(key, res); return res;
  }
  /** Take out spurs: an edge ridden and at once ridden back. */
  private trim(arcs: number[]): number[] { const out: number[] = []; for (const x of arcs) if (out.length && out[out.length - 1] === (x ^ 1)) out.pop(); else out.push(x); return out; }
  private tally(arcs: number[], want: Uint8Array) { const f = this.f, seen = new Set<number>(); let len = 0, good = 0, twice = 0, busy = 0; for (const x of arcs) { const e = x >> 1, L = f.len[e]; len += L; if (seen.has(e)) twice += L; else if (want[e]) good += L; if (f.kind[e] >= 4) busy += L; seen.add(e); } return { len, good, twice, busy }; }

  /** What the rider sees of a run of arcs. */
  private leg(arcs: number[], step: number, ride: boolean, P: Prefs): Leg {
    const f = this.f, L: Leg = { step, ride, line: [], len: 0, up: 0, down: 0, secs: 0, kinds: [0, 0, 0, 0, 0, 0], diffs: [0, 0, 0, 0, 0, 0], trails: [], ways: [], twice: 0 }, seen = new Set<number>(), put = (x: number, n: number) => { const l = L.line; if (l.length < 2 || l[l.length - 2] !== x || l[l.length - 1] !== n) l.push(x, n); };
    // metres per second on the flat: by difficulty on dirt (unrated last), then paved, path, streets
    const dirt = [3.9, 3.7, 3.3, 2.7, 2.2, 3.2], flat = [0, 5, 3.8, 5, 5.3, 5.3];
    for (const arc of arcs) {
      const e = arc >> 1, back = arc & 1, d = f.len[e], k = f.kind[e], up = (back ? f.down[e] : f.up[e]) / 10, down = (back ? f.up[e] : f.down[e]) / 10, di = f.imba[e] < 0 ? 5 : f.imba[e];
      const P0: [number, number][] = [[this.X[this.a[e]], this.N[this.a[e]]]]; let x = Math.round(P0[0][0] * 10), n = Math.round(P0[0][1] * 10); const q = f.pts[e]; for (let i = 0; i + 1 < q.length; i += 2) P0.push([(x += q[i]) / 10, (n += q[i + 1]) / 10]); P0.push([this.X[this.b[e]], this.N[this.b[e]]]); if (back) P0.reverse(); for (const p of P0) put(p[0], p[1]);
      L.len += d; L.up += up; L.down += down; L.kinds[k] += d; if (k === 0) L.diffs[di] += d; if (seen.has(e)) L.twice += d; seen.add(e);
      L.secs += (d / (k === 0 ? dirt[di] : flat[k]) + up * 3.6) / P.pace;
      const nm = f.names[f.name[e]]; if (nm && k < 3) { const last = L.trails[L.trails.length - 1]; if (last?.n === nm) last.m += d; else L.trails.push({ n: nm, sys: f.systems[f.sys[e]] ?? '', m: d, imba: k === 0 ? f.imba[e] : -2 }); }
      const w = L.ways[L.ways.length - 1]; if (w && w.n === nm && (nm || w.k === k)) w.m += d; else L.ways.push({ n: nm, sys: f.systems[f.sys[e]] ?? '', m: d, imba: k === 0 ? f.imba[e] : -2, k });
    }
    return L;
  }

  plan(ask: PlanAsk): PlanResult {
    const P = ask.prefs, easy = this.costs(P, false), out: PlanResult = { legs: [], picks: ask.steps.map(() => null), alts: ask.steps.map(() => 0) }, S = this.snap(ask.start), stopped = (step: number, why: 'far' | 'none' | 'system', need?: number) => { out.problem = { step, why, need }; return out; };
    if (S < 0) return stopped(-1, 'none');
    // the stops first, each the easiest to reach from the one before; rides are then fitted between them
    const at: (number | null)[] = ask.steps.map(() => null), taken = new Set<string>(); let from = S;
    for (let i = 0; i < ask.steps.length; i++) {
      const s = ask.steps[i]; if (s.t !== 'stop') continue; const T = this.search(from, easy); let best = -1, bv = -1, bc = INF;
      s.options.forEach((o, j) => { if (s.pick != null ? j !== s.pick : taken.has(`${o.x},${o.n}`)) return; const v = this.snap(o, 400); if (v < 0 || T.cost[v] === INF) return; const c = T.cost[v] + 1.5 * Math.hypot(this.X[v] - o.x, this.N[v] - o.n) - (o.bonus ?? 0); if (c < bc) { bc = c; best = j; bv = v; } });
      if (best < 0) return stopped(i, 'none'); out.picks[i] = best; at[i] = from = bv; taken.add(`${s.options[best].x},${s.options[best].n}`);
    }
    let cur = S; const before = new Set<number>();
    for (let i = 0; i < ask.steps.length; i++) {
      const s = ask.steps[i];
      if (s.t === 'stop') { if (at[i] !== cur) { const p = this.path(this.search(cur, easy, { to: at[i]! }), at[i]!); if (p.length) out.legs.push(this.leg(p, i, false, P)); } cur = at[i]!; continue; }
      // a ride ends where the next stop is; two rides in a row meet where the first began; the last ends at the start (or where it began)
      const nx = ask.steps[i + 1], end = nx?.t === 'stop' ? at[i + 1]! : nx || !ask.back ? cur : S, r = this.rides(cur, end, s.m, P, s.sys, before); if (!Array.isArray(r)) return stopped(i, r.why, r.need);
      const arcs = r[(s.alt ?? 0) % r.length]; for (const x of arcs) before.add(x >> 1); out.alts[i] = r.length; out.legs.push(this.leg(arcs, i, true, P)); cur = end;
    }
    if (ask.back && cur !== S) { const p = this.path(this.search(cur, easy, { to: S }), S); if (p.length) out.legs.push(this.leg(p, ask.steps.length, false, P)); else return stopped(ask.steps.length, 'none'); }
    return out;
  }
}
