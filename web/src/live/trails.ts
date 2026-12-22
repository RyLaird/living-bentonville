import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LAYERS } from './layers.ts';
import { Raised, type Lift } from './raised.ts';
import { METRIC } from '../../../shared/units.ts';

/**
 * Whole trails a city may bake beside its overlays, so a visitor can click one: /city/o/trails.json lists them, each with
 * its name and facts and its lines in metres east and north of the centre ({ lines: [[x, n, x, n, ...], ...] }).
 * A trail is picked by the ground point under the pointer, from a grid of its segments; only trails whose overlay layer is
 * on can be picked. The trail pointed at or selected is lifted off the ground in its own colour (raised.ts) while the rest fade. Quiet in a city without trails.
 */
export interface Trail { n: string; sys?: string; kind: string; km: number; imba?: string; surf?: string; oneway?: string; osm?: number; layer?: string; lines: number[][]; /** climb and descent in metres measured at bake (from LiDAR), when the city has them */ up?: number; down?: number }
export interface TrailStats { climb: number; descent: number }

const CELL = 100;

/** the IMBA difficulty scale in a rider's words */
export const DIFFICULTY: Record<string, string> = { '0': 'Easiest', '1': 'Easy', '2': 'Intermediate', '3': 'Difficult', '4': 'Extremely difficult' };
export const isDirt = (t: Trail) => t.kind === 'mtb' || t.kind === 'natural surface';
/** A trail in a few words, for the hover label: its difficulty (or that it is paved) and its length. */
export function brief(t: Trail): string {
  const d = METRIC ? t.km : t.km * 0.621371, len = `${d < 0.1 ? 'under 0.1' : d.toFixed(1)} ${METRIC ? 'km' : 'mi'}`;
  const what = isDirt(t) ? (t.imba ? DIFFICULTY[t.imba] ?? null : 'Not yet rated') : /^paved/.test(t.kind) ? 'Paved' : null;
  return [what, len].filter(Boolean).join(' · ');
}

export class Trails {
  list: Trail[] = []; private grid = new Map<number, number[]>(); private hl = new Map<number, Raised>(); private hv: Raised | null = null; private hvId: number | null = null; private stat = new Map<number, TrailStats>();
  constructor(private scene: THREE.Scene, private height: (x: number, z: number) => number, private lift: Lift = 'wall') {}

  async load(): Promise<boolean> {
    try {
      const r = await fetch('/city/o/trails.json', { priority: 'low', cache: 'no-cache' }); if (!r.ok) return false; const d = (await r.json()) as { v?: string; trails: Trail[] };
      this.list = (d.trails ?? []).filter((t) => t && typeof t.n === 'string' && Array.isArray(t.lines));
      this.list.forEach((t, i) => { for (const s of t.lines) for (let k = 0; k + 3 < s.length; k += 2) {
        const x0 = Math.floor(Math.min(s[k], s[k + 2]) / CELL), x1 = Math.floor(Math.max(s[k], s[k + 2]) / CELL), n0 = Math.floor(Math.min(s[k + 1], s[k + 3]) / CELL), n1 = Math.floor(Math.max(s[k + 1], s[k + 3]) / CELL);
        for (let x = x0; x <= x1; x++) for (let n = n0; n <= n1; n++) { const key = x * 65536 + n, c = this.grid.get(key); if (!c) this.grid.set(key, [i]); else if (c[c.length - 1] !== i) c.push(i); }
      } });
      return this.list.length > 0;
    } catch { return false; }
  }

  /** Is the trail's layer on? */
  visible(t: Trail) { return this.shown(t); }
  private shown(t: Trail) { const l = t.layer ? LAYERS.find((x) => x.overlay === t.layer) : null; return !l || l.on; }

  /** The trail nearest to the ground point (x, z) within `tol` metres, among those shown. */
  pick(x: number, z: number, tol: number): number | null { return this.near(x, z, tol)?.i ?? null; }
  /** The same with its distance in metres; `named` skips trails without a name. */
  near(x: number, z: number, tol: number, named = false): { i: number; d: number } | null {
    const n = -z, seen = new Set<number>(); let best: number | null = null, bd = tol;
    for (let cx = Math.floor((x - tol) / CELL); cx <= Math.floor((x + tol) / CELL); cx++) for (let cn = Math.floor((n - tol) / CELL); cn <= Math.floor((n + tol) / CELL); cn++) for (const i of this.grid.get(cx * 65536 + cn) ?? []) {
      if (seen.has(i)) continue; seen.add(i); const t = this.list[i]; if (!this.shown(t) || (named && /^Unnamed /.test(t.n))) continue;
      for (const s of t.lines) for (let k = 0; k + 3 < s.length; k += 2) {
        const ax = s[k], an = s[k + 1], dx = s[k + 2] - ax, dn = s[k + 3] - an, L = dx * dx + dn * dn, f = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (n - an) * dn) / L)) : 0, d = Math.hypot(x - ax - f * dx, n - an - f * dn);
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best == null ? null : { i: best, d: bd };
  }

  /** A point on the trail near its middle, as [x, z]. */
  center(i: number): [number, number] | null {
    const t = this.list[i]; if (!t?.lines.length) return null; const s = t.lines.reduce((a, b) => (b.length > a.length ? b : a)); const k = Math.floor(s.length / 4) * 2; return [s[k], -s[k + 1]];
  }

  /** Climb and descent along the trail: as measured at bake when the city has them, else from the map's ground every 10 m. */
  stats(i: number): TrailStats & { measured: boolean } {
    const t = this.list[i]; if (t && typeof t.up === 'number' && typeof t.down === 'number') return { climb: t.up, descent: t.down, measured: true };
    const have = this.stat.get(i); if (have) return { ...have, measured: false }; let climb = 0, descent = 0;
    for (const s of this.list[i]?.lines ?? []) { let prev: number | null = null; for (let k = 0; k + 3 < s.length; k += 2) { const m = Math.max(1, Math.ceil(Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]) / 10)); for (let j = k === 0 ? 0 : 1; j <= m; j++) { const x = s[k] + ((s[k + 2] - s[k]) * j) / m, n = s[k + 1] + ((s[k + 3] - s[k + 1]) * j) / m, y = this.height(x, -n); if (prev != null) { if (y > prev) climb += y - prev; else descent += prev - y; } prev = y; } } }
    const r = { climb, descent }; this.stat.set(i, r); return { ...r, measured: false };
  }

  /** Height along the trail's longest line every 10 m (a branching trail shows its main line): distance from its start,
   *  ground height, and the map point. */
  profile(i: number): { d: number[]; y: number[]; x: number[]; n: number[] } | null {
    const have = this.prof.get(i); if (have !== undefined) return have;
    const t = this.list[i]; let out: { d: number[]; y: number[]; x: number[]; n: number[] } | null = null;
    if (t?.lines.length) {
      const s = t.lines.reduce((a, b) => (b.length > a.length ? b : a)), d: number[] = [], y: number[] = [], x: number[] = [], n: number[] = []; let D = 0;
      for (let k = 0; k + 3 < s.length; k += 2) { const L = Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]), m = Math.max(1, Math.ceil(L / 10)); for (let j = k === 0 ? 0 : 1; j <= m; j++) { const px = s[k] + ((s[k + 2] - s[k]) * j) / m, pn = s[k + 1] + ((s[k + 3] - s[k + 1]) * j) / m; d.push(D + (L * j) / m); y.push(this.height(px, -pn)); x.push(px); n.push(pn); } D += L; }
      if (d.length > 2 && D > 50) out = { d, y, x, n };
    }
    this.prof.set(i, out); return out;
  }
  private prof = new Map<number, { d: number[]; y: number[]; x: number[]; n: number[] } | null>();

  /** A dot on the map at a point of the selected trail (the profile's hover), or none. */
  mark(p: [number, number] | null) {
    if (!this.dot) {
      // a round marker: gold disc, white ring, dark outline, drawn once into a small texture
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
      x.beginPath(); x.arc(32, 32, 29, 0, Math.PI * 2); x.fillStyle = '#1f1a14'; x.fill(); x.beginPath(); x.arc(32, 32, 25, 0, Math.PI * 2); x.fillStyle = '#fffdf6'; x.fill(); x.beginPath(); x.arc(32, 32, 18, 0, Math.PI * 2); x.fillStyle = '#e9b84c'; x.fill(); x.beginPath(); x.arc(32, 32, 6, 0, Math.PI * 2); x.fillStyle = '#1f1a14'; x.fill();
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
      this.dot = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size: 26, sizeAttenuation: false, depthTest: false, transparent: true, alphaTest: 0.05 })); this.dot.renderOrder = 48; this.dot.frustumCulled = false; this.scene.add(this.dot);
    }
    this.dot.visible = !!p; if (p) { this.dot.position.set(p[0], this.height(p[0], -p[1]) + 3, -p[1]); this.dot.updateMatrixWorld(true); }
  }
  private dot: THREE.Points | null = null;

  /** The selected trails, lifted off the ground in their own colours. The first one carries the profile's dot. */
  highlight(ids: number[]) {
    for (const [i, r] of this.hl) if (!ids.includes(i)) { this.drop(r); this.hl.delete(i); }
    for (const i of ids) if (!this.hl.has(i)) { const r = this.raise(i, 6, 13, i === this.hvId ? this.hv?.grown ?? 0 : 0, 47); if (r) this.hl.set(i, r); }
    if (this.hvId != null && ids.includes(this.hvId)) { this.drop(this.hv); this.hv = null; this.hvId = null; }
  }

  /** A warm glow on a set of trails (the Find a trail matches), or none. Redrawn only when the set changes. */
  glow(ids: number[] | null) {
    const key = ids?.length ? ids.join(',') : ''; if (key === this.glowKey) return; this.glowKey = key; this.drop(this.gl); this.gl = null;
    if (ids?.length) this.gl = this.draw(ids, [[11, '#ffb52e', 0.28], [4, '#ffe9a8', 0.85]], 45);
  }
  private gl: THREE.Group | null = null; private glowKey = '';

  /** The trail's colour exactly as its layer draws it now, day or night, for the line and for lists. */
  color(i: number): string { const l = this.list[i]?.layer ? LAYERS.find((x) => x.overlay === this.list[i].layer) : null, c = new THREE.Color(l?.color ?? '#e9b84c'); if (l?.night) c.lerp(new THREE.Color(l.night), this.night); return '#' + c.getHexString(); }
  /** The lifted line keeps the look it has at rest, only wider: the same colour (settled a little, as the layer's own see-through line is) in the same cream casing, dark at night. A dark casing would make it look brighter than its neighbours. */
  private tint(i: number): { core: string; edge: string } {
    const c = new THREE.Color(this.color(i)), q = { h: 0, s: 0, l: 0 }, cream = new THREE.Color('#f4efe1'), dark = new THREE.Color('#10161c'); c.getHSL(q, THREE.SRGBColorSpace);
    const edge = q.l > 0.75 ? dark : cream.clone().lerp(dark, this.night); return { core: '#' + c.lerp(edge, 0.04).getHexString(), edge: '#' + edge.getHexString() };
  }
  private night = 0;

  /** The trail under the pointer, lifted a little less than a selected one, or none. */
  hover(i: number | null) {
    if (i === this.hvId) return; this.drop(this.hv); this.hv = null; this.hvId = i;
    if (i != null && !this.hl.has(i)) this.hv = this.raise(i, 5, 8, 0, 49);
  }

  private raise(i: number, width: number, lift: number, grown: number, order: number): Raised | null {
    const t = this.list[i], P = t ? this.ground([t]) : []; if (!P.length) return null; const r = new Raised(P, { ...this.tint(i), width, lift }, this.lift, lift, grown, order); this.scene.add(r.group); return r;
  }

  /** How far the other trails should fade while one is pointed at or selected: 0 not at all, 1 out of sight. Eased, so sweeping the pointer over the map does not flicker. */
  fade = 0;
  /** Each frame: the lifted trails keep their size on screen, the rest fade or come back. `riding` lays the trail flat under the rider. */
  frame(dt: number, mpp: number, riding: boolean, night = 0) { this.night = night;
    this.hv?.frame(dt, mpp, riding); for (const r of this.hl.values()) r.frame(dt, mpp, riding);
    const to = this.hl.size ? 0.65 : this.hv ? 0.5 : 0; this.fade += (to - this.fade) * (1 - Math.exp(-dt / 0.15)); if (Math.abs(to - this.fade) < 0.004) this.fade = to;
    this.gl?.traverse((o: any) => { if (o.material) o.material.opacity = o.userData.a * (1 - this.fade); });
    if (this.dot?.visible) { const y = this.height(this.dot.position.x, this.dot.position.z) + 3; this.dot.position.y = y + (this.hl.values().next().value?.up(y) ?? 0); this.dot.updateMatrixWorld(true); }
  }

  private drop(r: Raised | THREE.Group | null) { if (!r) return; const g = r instanceof Raised ? r.group : r; this.scene.remove(g); g.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }

  /** The trails' lines on the ground, cut every 20 m so they follow it: x, y, z of each segment's two ends. */
  private ground(ts: Trail[]): number[] {
    const P: number[] = [], at = (x: number, n: number) => P.push(x, this.height(x, -n) + 3, -n);
    for (const t of ts) for (const s of t.lines) for (let k = 0; k + 3 < s.length; k += 2) { const m = Math.max(1, Math.ceil(Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]) / 20)); for (let j = 0; j < m; j++) for (const f of [j / m, (j + 1) / m]) at(s[k] + (s[k + 2] - s[k]) * f, s[k + 1] + (s[k + 3] - s[k + 1]) * f); }
    return P;
  }

  private draw(which: number[], bands: readonly (readonly [number, string, number])[], order: number): THREE.Group | null {
    const P = this.ground(which.map((i) => this.list[i]).filter(Boolean)); if (!P.length) return null; const g = new THREE.Group(), geo = new LineSegmentsGeometry().setPositions(P);
    for (const [w, c, a] of bands) { const m = new LineSegments2(geo, new LineMaterial({ color: new THREE.Color(c), linewidth: w, transparent: true, opacity: a, depthTest: false, depthWrite: false })); m.renderOrder = order; m.frustumCulled = false; m.userData.a = a; g.add(m); }
    this.scene.add(g); return g;
  }
}
