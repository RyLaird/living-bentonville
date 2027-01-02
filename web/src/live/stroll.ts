/**
 * People out for a walk: who they are and where they go, with no drawing in it, so it can be tested without a screen.
 * They wander a network of footpaths, turning where paths meet, now and then stopping to look about. At a path's far end
 * they step indoors, and somebody else steps out elsewhere. Simulated: nobody here is a real person.
 */
import type { Square } from '../../../shared/city.ts';
export type Spot2 = [x: number, z: number];
export type Kind = 'adult' | 'child' | 'dog' | 'bike';
/** one body in a party, `bike` being a bike with its rider: metres to the right of its path and ahead of its middle */
export interface Member { kind: Kind; side: number; ahead: number; size: number; seed: number }
interface Link { a: number; b: number; pts: Spot2[]; at: number[]; len: number; busy: number }
export interface Party { link: number; s: number; dir: 1 | -1; pace: number; pause: number; rest: number; x: number; z: number; head: number; /** 0 indoors, 1 out */ out: number; leaving: boolean; gait: number; step: number; members: Member[] }

/** Share of the busiest crowd that is out at an hour of the day, 0 to 1: lunch and evening peak, a handful late at night. */
const CROWD = [0.14, 0.08, 0.05, 0.05, 0.05, 0.08, 0.18, 0.35, 0.5, 0.62, 0.75, 0.9, 1, 0.95, 0.85, 0.85, 0.9, 0.97, 1, 1, 0.9, 0.7, 0.45, 0.26];
export const crowd = (hour: number) => { const h = ((hour % 24) + 24) % 24, i = Math.floor(h); return CROWD[i] + (CROWD[(i + 1) % 24] - CROWD[i]) * (h - i); };
const JOIN = 0.8, TAU = Math.PI * 2;
const turn = (from: number, to: number) => { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

export class Stroll {
  readonly nodes: Spot2[] = []; readonly links: Link[] = []; readonly parties: Party[] = []; private ends: number[][] = []; private total = 0; private seed = 20270102;
  private rnd = () => (this.seed = (this.seed * 48271) % 2147483647) / 2147483647;
  /** `riding`: everyone is on a bike, alone, quicker and without stops */
  constructor(walkers: number, walks: Square['walks'], private riding = false) {
    for (const w of walks) {
      // paths meet wherever one's corner or end lies on another's: cut them all there
      const first = this.nodes.length, node = (p: Spot2) => { for (let i = first; i < this.nodes.length; i++) if (Math.hypot(this.nodes[i][0] - p[0], this.nodes[i][1] - p[1]) < JOIN) return i; this.nodes.push(p); this.ends.push([]); return this.nodes.length - 1; };
      const count = new Map<number, number>(), ids = w.paths.map((p) => p.map((q, i) => { const n = node(q); count.set(n, (count.get(n) ?? 0) + (i === 0 || i === p.length - 1 ? 2 : 1)); return n; }));
      for (const p of ids) { let run = [p[0]]; for (let i = 1; i < p.length; i++) { if (p[i] !== run.at(-1)) run.push(p[i]); if (count.get(p[i])! > 1 && run.length > 1) { this.join(run, w.busy ?? 1); run = [p[i]]; } } }
    }
    for (const l of this.links) this.total += l.len * l.busy;
    for (let i = 0; i < walkers && this.links.length; i++) { const p = this.party(); this.place(p); this.parties.push(p); }
  }
  private join(run: number[], busy: number) {
    const pts = run.map((n) => this.nodes[n]), at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const k = this.links.push({ a: run[0], b: run.at(-1)!, pts, at, len: at.at(-1)!, busy }) - 1; this.ends[run[0]].push(k); this.ends[run.at(-1)!].push(k);
  }
  private party(): Party {
    const r = this.rnd, k = r(), m = (kind: Kind, side = 0, ahead = 0): Member => ({ kind, side, ahead, seed: r(), size: kind === 'child' ? 0.58 + r() * 0.16 : kind === 'dog' ? 0.8 + r() * 0.5 : kind === 'bike' ? 1 : 0.93 + r() * 0.14 });
    if (this.riding) return { link: 0, s: 0, dir: 1, pace: 3.2 + r() * 1.3, pause: 0, rest: Infinity, x: 0, z: 0, head: 0, out: 0, leaving: false, gait: 1, step: r() * TAU, members: [m('bike')] };
    const members = k < 0.45 ? [m('adult')] : k < 0.75 ? [m('adult', -0.38), m('adult', 0.38, r() * 0.3)] : k < 0.86 ? [m('adult', -0.4), m('child', 0.35, r() * 0.5)] : [m('adult', -0.3), m('dog', 0.35, 0.8)];
    return { link: 0, s: 0, dir: 1, pace: 1.25 + r() * 0.6, pause: 0, rest: 4 + r() * 50, x: 0, z: 0, head: 0, out: 0, leaving: false, gait: 1, step: r() * TAU, members };
  }
  /** puts a party somewhere on the paths, more often where it is busy */
  private place(p: Party) {
    let t = this.rnd() * this.total, i = 0; while (i < this.links.length - 1 && (t -= this.links[i].len * this.links[i].busy) > 0) i++;
    p.link = i; p.s = this.rnd() * this.links[i].len; p.dir = this.rnd() < 0.5 ? 1 : -1; p.leaving = false; p.out = 0; const [x, z, h] = this.at(p); p.x = x; p.z = z; p.head = h;
  }
  private at(p: Party): [number, number, number] { const l = this.links[p.link]; let i = 1; while (i < l.at.length - 1 && l.at[i] < p.s) i++; const a = l.pts[i - 1], b = l.pts[i], f = Math.min(1, Math.max(0, (p.s - l.at[i - 1]) / (l.at[i] - l.at[i - 1]))); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2((b[0] - a[0]) * p.dir, (b[1] - a[1]) * p.dir)]; }
  /** Moves everyone on by `dt` seconds. `share` of the parties are wanted out (crowd, less in bad weather). `hurry` scales the pace. */
  step(dt: number, share: number, hurry = 1) {
    const n = Math.round(this.parties.length * share);
    this.parties.forEach((p, i) => {
      const wanted = i < n && !p.leaving; p.out = wanted ? Math.min(1, p.out + dt / 0.8) : Math.max(0, p.out - dt / 0.8);
      if (!p.out) { if (p.leaving) this.place(p); return; }
      if (p.pause > 0) p.pause -= dt; else if ((p.rest -= dt) < 0) { p.pause = 2 + this.rnd() * 6; p.rest = 25 + this.rnd() * 60; }
      p.gait += ((p.pause > 0 || p.leaving ? 0 : 1) - p.gait) * (1 - Math.exp(-dt * 5)); const go = p.pace * hurry * p.gait * dt; p.step += (go * (this.riding ? 1.5 : 4.1)) / hurry; p.s += go * p.dir;
      const l = this.links[p.link];
      if (p.s < 0 || p.s > l.len) {
        const over = p.s < 0 ? -p.s : p.s - l.len, here = p.s < 0 ? l.a : l.b, on = this.ends[here].filter((k) => k !== p.link);
        if (!on.length && l.a !== l.b) { p.s = Math.min(l.len, Math.max(0, p.s)); p.leaving = true; }
        else { const k = on.length ? on[Math.floor(this.rnd() * on.length)] : p.link, t = this.links[k]; p.link = k; p.dir = t.a === here ? 1 : -1; p.s = Math.min(t.len, Math.max(0, p.dir > 0 ? over : t.len - over)); }
      }
      const [x, z, h] = this.at(p); p.x = x; p.z = z; p.head += turn(p.head, h) * (1 - Math.exp(-dt * 5));
    });
  }
}
