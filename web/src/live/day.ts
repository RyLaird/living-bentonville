import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { openAt, type Open } from './hours.ts';
import type { MapPlace } from './places.ts';
import type { Trail } from './trails.ts';

/** The stops of a day on the bike, in order: what each is for, the kinds of place that do for it, and minutes after setting out. */
export const STOPS = [
  { id: 'before', title: 'Coffee first', layers: ['coffee'], after: 0 },
  { id: 'during', title: 'Stop partway', layers: ['food', 'coffee'], after: 120 },
  { id: 'after', title: 'After the ride', layers: ['drinks', 'food'], after: 240 },
] as const;
export interface Choice { /** the place's index */ i: number; /** metres from the nearest trail of the system, in a straight line */ d: number; open: Open }

/** The farthest a stop may be from the trails, in metres. */
const FAR = 6000;
/** a place's opening hours: the "Hours:" line of its card */
export const hoursOf = (p: MapPlace) => /(?:^|\n)Hours: (.+)/.exec(p.text ?? '')?.[1];

/** How far each place is from a system's trails, in metres. */
export function fromTrails(places: MapPlace[], trails: Trail[]): number[] {
  return places.map((p) => { let b = Infinity; for (const t of trails) for (const s of t.lines) for (let k = 0; k + 1 < s.length; k += 2) { const dx = s[k] - p.x, dn = s[k + 1] - p.north, q = dx * dx + dn * dn; if (q < b) b = q; } return Math.sqrt(b); });
}
/**
 * The places that suit one stop, best first: near the trails, open then, and well rated for it by someone local. A place
 * known to be shut is left out; one whose hours nobody has written down comes a little later than one known to be open.
 */
export function choices(places: MapPlace[], dist: number[], stop: number, day: number, minute: number): Choice[] {
  const S = STOPS[stop], out: (Choice & { s: number })[] = [];
  places.forEach((p, i) => {
    const r = p.rate ?? {}, kind = (S.layers as readonly string[]).indexOf(p.layer ?? ''); if (!p.named || kind < 0 || dist[i] > FAR || r.pick === 'no') return;
    const open = openAt(hoursOf(p), day, minute + S.after); if (open.state === 'closed') return;
    // lower is better: a kilometre from the trails weighs 1, and what a local says about the place can outweigh a few
    let s = dist[i] / 1000 + (open.state === 'unknown' ? 0.4 : 0) + kind * 0.3 - (r.bike ? (Number(r.bike) - 3) * 0.4 : 0) - (r.pick === 'favorite' ? 2 : r.pick === 'yes' ? 0.6 : 0) + (r.road ? 1 : 0);
    if (S.id === 'before' && r.coffee) s -= 1; if ((S.id === 'during' && r.during) || (S.id === 'after' && r.after)) s -= 1.5; for (const k of ['local', 'hangout'] as const) if (r[k]) s -= 0.6; for (const k of ['singletrack', 'patio', 'rack'] as const) if (r[k]) s -= 0.3;
    // before and during a ride people are in bike clothes; afterwards there may be time to change
    if (r.dress) s += { bike: -0.6, clean: S.id === 'after' ? 0.5 : 2, dressy: S.id === 'after' ? 1.5 : 4 }[r.dress] ?? 0;
    out.push({ i, d: dist[i], open, s });
  });
  return out.sort((a, b) => a.s - b.s).map(({ i, d, open }) => ({ i, d, open }));
}
/** One place for each stop, no place twice. `pick` chooses among a stop's best few (0 is the best); null where nothing suits. */
export function deal(all: Choice[][], pick: (n: number, stop: number) => number): (number | null)[] {
  const used = new Set<number>(); return all.map((l, k) => { const free = l.filter((c) => !used.has(c.i)).slice(0, 8); if (!free.length) return null; const c = free[Math.min(free.length - 1, pick(free.length, k))]; used.add(c.i); return c.i; });
}

/** The day on the map: dashed arcs from stop to stop, drawn over the finished picture. */
export class DayLine {
  private group: THREE.Group | null = null;
  constructor(private scene: THREE.Scene, private height: (x: number, z: number) => number) {}
  show(ps: MapPlace[]) {
    if (this.group) { this.scene.remove(this.group); this.group.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.group = null; }
    if (ps.length < 2) return; const g = (this.group = new THREE.Group()), P: number[] = [];
    for (let k = 0; k + 1 < ps.length; k++) {
      const a = ps[k], b = ps[k + 1], ya = this.height(a.x, -a.north), yb = this.height(b.x, -b.north), L = Math.hypot(b.x - a.x, b.north - a.north), up = Math.min(400, L * 0.22), n = 56;
      const at = (f: number) => [a.x + (b.x - a.x) * f, ya + (yb - ya) * f + up * 4 * f * (1 - f) + 2, -(a.north + (b.north - a.north) * f)];
      for (let j = 0; j < n; j += 2) P.push(...at(j / n), ...at((j + 1.1) / n)); // every other piece: dashes that keep their number at any zoom
    }
    const geo = new LineSegmentsGeometry().setPositions(P);
    // colours go straight to the display in this scene, so they are taken as they are
    for (const [w, c, o] of [[6.5, '#1f1a14', 46], [3.5, '#f4efe1', 47]] as const) { const m = new LineMaterial({ linewidth: w, transparent: true, depthTest: false, depthWrite: false }); m.color.setStyle(c, THREE.NoColorSpace); m.opacity = o === 46 ? 0.55 : 1; const l = new LineSegments2(geo, m); l.renderOrder = o; l.frustumCulled = false; g.add(l); }
    this.scene.add(g); g.updateMatrixWorld(true);
  }
}
