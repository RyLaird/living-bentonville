import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LAYERS } from './layers.ts';

/**
 * Whole trails a city may bake beside its overlays, so a visitor can click one: /city/o/trails.json lists them, each with
 * its name and facts and its lines in metres east and north of the centre ({ lines: [[x, n, x, n, ...], ...] }).
 * A trail is picked by the ground point under the pointer, from a grid of its segments; only trails whose overlay layer is
 * on can be picked. The selected trail is drawn again, brighter and wider, over the rest. Quiet in a city without trails.
 */
export interface Trail { n: string; sys?: string; kind: string; km: number; imba?: string; surf?: string; oneway?: string; osm?: number; layer?: string; lines: number[][]; /** climb and descent in metres measured at bake (from LiDAR), when the city has them */ up?: number; down?: number }
/** distance from the start, ground height, and the map point */
export interface Profile { d: number[]; y: number[]; x: number[]; n: number[] }
export interface TrailStats { climb: number; descent: number }

const CELL = 100;

export class Trails {
  list: Trail[] = []; private grid = new Map<number, number[]>(); private hl: THREE.Group | null = null; private hv: THREE.Group | null = null; private hvId: number | null = null; private selId: number | null = null; private stat = new Map<number, TrailStats>();
  constructor(private scene: THREE.Scene, private height: (x: number, z: number) => number) {}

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
  pick(x: number, z: number, tol: number): number | null {
    const n = -z, seen = new Set<number>(); let best: number | null = null, bd = tol;
    for (let cx = Math.floor((x - tol) / CELL); cx <= Math.floor((x + tol) / CELL); cx++) for (let cn = Math.floor((n - tol) / CELL); cn <= Math.floor((n + tol) / CELL); cn++) for (const i of this.grid.get(cx * 65536 + cn) ?? []) {
      if (seen.has(i)) continue; seen.add(i); const t = this.list[i]; if (!this.shown(t)) continue;
      for (const s of t.lines) for (let k = 0; k + 3 < s.length; k += 2) {
        const ax = s[k], an = s[k + 1], dx = s[k + 2] - ax, dn = s[k + 3] - an, L = dx * dx + dn * dn, f = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (n - an) * dn) / L)) : 0, d = Math.hypot(x - ax - f * dx, n - an - f * dn);
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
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
  profile(i: number): Profile | null {
    const have = this.prof.get(i); if (have !== undefined) return have; const t = this.list[i], out = t?.lines.length ? this.along(t.lines.reduce((a, b) => (b.length > a.length ? b : a))) : null; this.prof.set(i, out); return out;
  }
  /** The same along any line (x, north, x, north...), a point every `step` metres. */
  along(s: number[], step = 10): Profile | null {
    const d: number[] = [], y: number[] = [], x: number[] = [], n: number[] = []; let D = 0;
    for (let k = 0; k + 3 < s.length; k += 2) { const L = Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]), m = Math.max(1, Math.ceil(L / step)); for (let j = k === 0 ? 0 : 1; j <= m; j++) { const px = s[k] + ((s[k + 2] - s[k]) * j) / m, pn = s[k + 1] + ((s[k + 3] - s[k + 1]) * j) / m; d.push(D + (L * j) / m); y.push(this.height(px, -pn)); x.push(px); n.push(pn); } D += L; }
    return d.length > 2 && D > 50 ? { d, y, x, n } : null;
  }
  private prof = new Map<number, Profile | null>();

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

  /** Draw one trail brighter and wider over the rest, or none. */
  highlight(i: number | null) {
    this.drop(this.hl); this.hl = null; this.selId = i; if (i != null && i === this.hvId) { this.drop(this.hv); this.hv = null; this.hvId = null; }
    this.hl = i == null ? null : this.draw(i, [[10, '#1f1a14', 0.45], [4.5, '#fff6dc', 1]], 47);
  }

  /** A warm glow on a set of trails (the Find a trail matches), or none. Redrawn only when the set changes. */
  glow(ids: number[] | null) {
    const key = ids?.length ? ids.join(',') : ''; if (key === this.glowKey) return; this.glowKey = key; this.drop(this.gl); this.gl = null;
    if (ids?.length) this.gl = this.draw(ids, [[11, '#ffb52e', 0.28], [4, '#ffe9a8', 0.85]], 45);
  }
  private gl: THREE.Group | null = null; private glowKey = '';

  /** A softer light on the trail under the pointer, or none. */
  hover(i: number | null) {
    if (i === this.hvId) return; this.drop(this.hv); this.hv = null; this.hvId = i;
    if (i != null && i !== this.selId) this.hv = this.draw(i, [[7, '#1f1a14', 0.3], [3, '#fff6dc', 0.7]], 46);
  }

  private drop(g: THREE.Group | null) { if (!g) return; this.scene.remove(g); g.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }

  private draw(which: number | number[], bands: readonly (readonly [number, string, number])[], order: number): THREE.Group | null {
    const ts = (Array.isArray(which) ? which : [which]).map((i) => this.list[i]).filter(Boolean); if (!ts.length) return null;
    const P: number[] = [], at = (x: number, n: number) => P.push(x, this.height(x, -n) + 3, -n);
    for (const t of ts) for (const s of t.lines) for (let k = 0; k + 3 < s.length; k += 2) { const m = Math.max(1, Math.ceil(Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]) / 20)); for (let j = 0; j < m; j++) for (const f of [j / m, (j + 1) / m]) at(s[k] + (s[k + 2] - s[k]) * f, s[k + 1] + (s[k + 3] - s[k + 1]) * f); }
    if (!P.length) return null; const g = new THREE.Group(), geo = new LineSegmentsGeometry().setPositions(P);
    for (const [w, c, a] of bands) { const m = new LineSegments2(geo, new LineMaterial({ color: new THREE.Color(c), linewidth: w, transparent: true, opacity: a, depthTest: false, depthWrite: false })); m.renderOrder = order; m.frustumCulled = false; g.add(m); }
    this.scene.add(g); return g;
  }
}
