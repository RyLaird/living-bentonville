import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { openAt, type Open } from './hours.ts';
import type { RideLink } from '../../../shared/city.ts';
import { Arrows } from './arrows.ts';
import type { MapPlace } from './places.ts';
import type { Trail } from './trails.ts';

/** The stops of a day on the bike, in order: what each is for, the kinds of place that do for it, and minutes after setting out. */
export const STOPS = [
  { id: 'before', title: 'Coffee first', layers: ['coffee'], after: 0 },
  { id: 'during', title: 'Stop partway', layers: ['food', 'coffee', 'drinks'], after: 120 },
  { id: 'after', title: 'After the ride', layers: ['drinks', 'food'], after: 240 },
] as const;
export interface Choice { /** the place's index */ i: number; /** its kind and the first word of its name: two branches of one coffee shop share it */ brand?: string; /** metres from the nearest trail of the system, in a straight line */ d: number; /** beside a paved bike path */ path: boolean; /** on a way local riders use */ via?: Via; open: Open; /** lower suits better */ s: number }
/** What the rider would like. Everything may be left out: then it is a day spent on the bike, with no wishes. */
export interface Wants { /** driving to the trail, so the stops before and after may be farther off */ drive?: boolean; tastes?: string[]; /** metres from each place to the nearest paved bike path */ path?: number[]; /** the ways local riders use, by place */ via?: (Via | null)[]; /** minutes after setting out that each stop is reached, when better known than STOPS has it */ after?: number[] }

/** Wishes that sway a day: what tells that a place has it (its kind, name, note or cuisine), and whether it is a drink or a meal. */
export const TASTES: { id: string; name: string; for: 'drink' | 'meal'; is: RegExp }[] = [
  { id: 'beer', name: 'Beer', for: 'drink', is: /brewery|brewing|\bbeers?\b|\bpub\b|tap ?(room|house)|\btap\b|biergarten/i }, { id: 'wine', name: 'Wine', for: 'drink', is: /\bwines?\b|winery|vineyard/i }, { id: 'cocktails', name: 'Cocktails', for: 'drink', is: /cocktail|distillery|speakeasy|spirits|^bar$/im },
  { id: 'pizza', name: 'Pizza', for: 'meal', is: /pizz/i }, { id: 'tacos', name: 'Tacos', for: 'meal', is: /taco|taquer|mexican|tex-mex/i }, { id: 'burgers', name: 'Burgers', for: 'meal', is: /burger/i }, { id: 'barbecue', name: 'Barbecue', for: 'meal', is: /barbe[cq]ue|\bbbq\b/i }, { id: 'sandwiches', name: 'Sandwiches', for: 'meal', is: /sandwich|\bdeli\b|\bsubs?\b/i }, { id: 'breakfast', name: 'Breakfast', for: 'meal', is: /breakfast|brunch|bagel|pancake|diner/i },
];
/** Which of the wishes a place answers. What someone local wrote down about its drinks counts as well as what its own words say. */
export function tastesOf(p: MapPlace): string[] {
  const words = [p.k, p.n, (p.text ?? '').replace(/(^|\n)Hours: .*/g, '')].join('\n'), serves = p.rate?.serves ?? []; return TASTES.filter((t) => (t.for === 'meal' ? p.layer !== 'drinks' : p.layer !== 'coffee') && (serves.includes(t.id) || t.is.test(words))).map((t) => t.id);
}

/** How far from the trails a stop may be, in metres: ridden to with nothing known about it, ridden to along a paved bike path or because someone local vouches for it, and driven to. */
const NEAR = 1200, RIDE = 5000, DRIVE = 16000, /** and how close to the path counts as beside it */ BESIDE = 250;
/** what being a chain costs: more than any wish or rating can make up for */
const CHAIN = 20;
/** a place's opening hours: the "Hours:" line of its card */
export const hoursOf = (p: MapPlace) => /(?:^|\n)Hours: (.+)/.exec(p.text ?? '')?.[1];

/** How far each place is from a system's trails, in metres. */
export function fromTrails(places: MapPlace[], trails: Trail[]): number[] {
  return places.map((p) => { let b = Infinity; for (const t of trails) for (const s of t.lines) for (let k = 0; k + 1 < s.length; k += 2) { let dx = s[k] - p.x, dn = s[k + 1] - p.north; if (k + 3 < s.length) { const ax = s[k + 2] - s[k], an = s[k + 3] - s[k + 1], f = Math.max(0, Math.min(1, -(dx * ax + dn * an) / (ax * ax + an * an || 1))); dx += ax * f; dn += an * f; } const q = dx * dx + dn * dn; if (q < b) b = q; } return Math.sqrt(b); });
}
/** A good way to ride between a system and a place, and how far off that makes it feel, in kilometres. */
export interface Via { n: string; trail?: string; cost: number }
/** Which places are on a way local riders use to get to or from a system (city.json `rides`), as the crow flies. */
export function linked(places: MapPlace[], links: RideLink[], trails: Trail[], system: string, own: Trail[], dist: number[]): (Via | null)[] {
  const out: (Via | null)[] = places.map(() => null), at = (l: Trail[], x: number, north: number) => fromTrails([{ x, north } as MapPlace], l)[0];
  for (const l of links) {
    const way = l.trail ? trails.filter((t) => t.n === l.trail) : [{ n: l.n, kind: '', km: 0, lines: [(l.line ?? []).flatMap(([x, z]) => [x, -z])] }]; if (!way.length) continue;
    if (!l.serves?.includes(system) && !(l.trail && way.some((t) => t.lines.some((s) => { for (let k = 0; k + 1 < s.length; k += 10) if (at(own, s[k], s[k + 1]) < 1000) return true; return false; })))) continue;
    // from a system well out of town the best stops are where the ride ends, not wherever the way passes first
    const end = l.end && at(own, l.end[0], -l.end[1]) > 3000 ? l.end : null;
    fromTrails(places, way).forEach((d, i) => { if (d > (l.near ?? 300)) return; const p = places[i], cost = end ? (Math.hypot(p.x - end[0], p.north + end[1]) / 1000) * 0.3 - 1 : (dist[i] / 1000) * 0.3; if (!out[i] || cost < out[i]!.cost) out[i] = { n: l.n, trail: l.trail, cost }; });
  }
  return out;
}
/**
 * The places that suit one stop, best first: easy to ride to, open then, and well rated for it by someone local. A place
 * known to be shut is left out, and so is one that is awkward on a bike: better no stop than a poor one. One whose hours
 * nobody has written down comes a little later than one known to be open.
 */
export function choices(places: MapPlace[], dist: number[], stop: number, day: number, minute: number, want: Wants = {}): Choice[] {
  const S = STOPS[stop], out: Choice[] = [], drive = !!want.drive && S.id !== 'during', tastes = want.tastes ?? [], dry = tastes.includes('dry');
  // a drink is for after the ride; a meal is for partway, and for afterwards too unless a drink was asked for
  const wish = TASTES.filter((t) => tastes.includes(t.id)), drinks = wish.filter((t) => t.for === 'drink' && !dry), ask = S.id === 'before' ? [] : S.id === 'after' && drinks.length ? drinks : wish.filter((t) => t.for === 'meal');
  places.forEach((p, i) => {
    const r = p.rate ?? {}, kind = (S.layers as readonly string[]).indexOf(p.layer ?? ''); if (!p.named || kind < 0 || r.pick === 'no' || (dry && p.layer === 'drinks') || (S.id === 'during' && p.layer === 'drinks' && !r.during)) return;
    const path = (want.path?.[i] ?? Infinity) < BESIDE, via = (dist[i] <= (S.id === 'during' ? RIDE : DRIVE) && want.via?.[i]) || undefined, known = r.pick === 'favorite' || r.pick === 'yes' || !!r.ride || (r.bike ?? 0) >= 4 || (S.id === 'during' && !!r.during) || (S.id === 'after' && !!r.after);
    if (dist[i] > (drive || via ? DRIVE : known || path ? RIDE : NEAR) || (!drive && ((r.road && !known) || r.dress === 'dressy'))) return;
    const open = openAt(hoursOf(p), day, minute + (want.after?.[stop] ?? S.after)); if (open.state === 'closed') return;
    // partway is for eating, so coffee, or a bar that someone local stops at mid-ride, comes after good food
    // lower is better: a kilometre from the trails weighs 1 on a bike, and what a local says about the place can outweigh a few
    const plain = (dist[i] / 1000) * (drive ? 0.2 : path ? 0.6 : 1), way = via && (S.id === 'during' ? (dist[i] / 1000) * 0.3 : via.cost);
    let s = Math.min(plain, way ?? plain) + (open.state === 'unknown' ? 0.4 : 0) + (S.id === 'during' ? (kind ? 2.5 : 0) : kind * 0.3) - (r.bike ? (Number(r.bike) - 3) * 0.4 : 0) - (r.pick === 'favorite' ? 2 : r.pick === 'yes' ? 0.6 : 0) + (r.road && !drive ? 1 : 0);
    if (S.id === 'before' && r.coffee) s -= 1; if ((S.id === 'during' && r.during) || (S.id === 'after' && r.after)) s -= 1.5; if (r.local) s -= 1.2; if (r.hangout) s -= 0.6; for (const k of ['singletrack', 'patio', 'rack'] as const) if (r[k]) s -= 0.3;
    // before and during a ride people are in bike clothes; afterwards there may be time to change
    if (r.dress) s += { bike: -0.6, clean: S.id === 'after' ? 0.5 : 2, dressy: S.id === 'after' ? 1.5 : 4 }[r.dress] ?? 0;
    if (r.ride && !drive) s -= 1.5;
    if (p.k === 'Fast food' && !known) s += 1.5;
    // a chain is dealt only where there is nothing else, even to someone who wished for what it sells
    if (p.chain && !(r.pick === 'favorite' || r.pick === 'yes')) s += CHAIN;
    // a wish counts for more than any rating: who asks for pizza gets pizza where there is some
    if (ask.length) { const has = tastesOf(p); if (ask.some((t) => has.includes(t.id))) s -= 6; }
    out.push({ i, brand: `${p.layer} ${p.n.toLowerCase().replace(/^the /, '').split(/\s/)[0]}`, d: dist[i], path, via, open, s });
  });
  return out.sort((a, b) => a.s - b.s);
}
/** One place for each stop, no place twice, nor two branches of one. `pick` chooses among a stop's best few (0 is the best), none of them much worse than the best; null where nothing suits. */
export function deal(all: Choice[][], pick: (n: number, stop: number) => number): (number | null)[] {
  const used = new Set<number>(), brands = new Set<string | undefined>(); return all.map((l, k) => { const left = l.filter((c) => !used.has(c.i) && !(c.brand && brands.has(c.brand))), free = left.filter((c) => c.s <= left[0].s + 1.5).slice(0, 8); if (!free.length) return null; const c = free[Math.min(free.length - 1, pick(free.length, k))]; used.add(c.i); brands.add(c.brand); return c.i; });
}

const EDGE = '#1f1a14';
/** A stretch of the day as it is drawn: the way ridden, or only its two ends, for a dashed arc. */
export interface DayStretch { line: number[]; arc: boolean; color: string }

/** The day on the map, drawn over the finished picture: the way ridden with arrowheads along it, and dashed arcs where there is none to show. */
export class DayLine {
  private group: THREE.Group | null = null; private arrows: Arrows;
  constructor(private scene: THREE.Scene, private height: (x: number, z: number) => number) { this.arrows = new Arrows(scene, height); }
  show(parts: DayStretch[]) {
    if (this.group) { this.scene.remove(this.group); this.group.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.group = null; }
    const rides = parts.filter((p) => !p.arc && p.line.length >= 4), arcs = parts.filter((p) => p.arc && p.line.length >= 4), g = (this.group = new THREE.Group());
    // colours go straight to the display in this scene, so they are taken as they are
    const flat = (c: string) => new THREE.Color().setStyle(c, THREE.NoColorSpace), draw = (P: number[], w: number, color: string, o: number, order: number) => { const m = new LineMaterial({ linewidth: w, transparent: true, depthTest: false, depthWrite: false }); m.color.copy(flat(color)); m.opacity = o; const l = new LineSegments2(new LineSegmentsGeometry().setPositions(P), m); l.renderOrder = order; l.frustumCulled = false; g.add(l); };
    rides.forEach((p, i) => {
      const P: number[] = [], s = p.line; for (let k = 0; k + 3 < s.length; k += 2) { const m = Math.max(1, Math.ceil(Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]) / 20)); for (let j = 0; j < m; j++) for (const f of [j / m, (j + 1) / m]) { const x = s[k] + (s[k + 2] - s[k]) * f, n = s[k + 1] + (s[k + 3] - s[k + 1]) * f; P.push(x, this.height(x, -n) + 3, -n); } }
      draw(P, 6.5, EDGE, 0.6, 44 + i * 0.1); draw(P, 3.5, p.color, 1, 44.05 + i * 0.1);
    });
    const P: number[] = [];
    for (const { line: [ax, an, ...rest] } of arcs) {
      const [bx, bn] = rest.slice(-2), ya = this.height(ax, -an), yb = this.height(bx, -bn), L = Math.hypot(bx - ax, bn - an), up = Math.min(400, L * 0.22), n = 56;
      const at = (f: number) => [ax + (bx - ax) * f, ya + (yb - ya) * f + up * 4 * f * (1 - f) + 2, -(an + (bn - an) * f)];
      for (let j = 0; j < n; j += 2) P.push(...at(j / n), ...at((j + 1.1) / n)); // every other piece: dashes that keep their number at any zoom
    }
    if (P.length) { draw(P, 6.5, EDGE, 0.55, 46); draw(P, 3.5, '#f4efe1', 1, 47); }
    this.arrows.set(rides.map((p, id) => ({ id, line: p.line }))); this.arrows.paint((id) => ({ color: flat(rides[id].color), edge: flat(EDGE), alpha: 1 }));
    this.scene.add(g); g.updateMatrixWorld(true);
  }
}
