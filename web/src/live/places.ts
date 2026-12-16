import { LAYERS } from './layers.ts';

/**
 * Points a city may bake beside its overlays so a visitor can hover and click them: /city/o/places.json lists them, each
 * with a name, what it is, the overlay layer that draws its dot, its place in metres east and north of the centre, and
 * a few lines for its card ({ n, k, layer, x, north, text?, web?, osm? }). Only places whose layer is on can be picked.
 * Quiet in a city without places.
 */
export interface MapPlace { n: string; k: string; layer?: string; x: number; north: number; text?: string; web?: string; osm?: string }

const CELL = 200;

export class Places {
  list: MapPlace[] = []; private grid = new Map<number, number[]>();

  async load(): Promise<boolean> {
    try {
      const r = await fetch('/city/o/places.json', { priority: 'low' }); if (!r.ok) return false; const d = (await r.json()) as { places: MapPlace[] };
      this.list = (d.places ?? []).filter((p) => p && typeof p.n === 'string' && Number.isFinite(p.x) && Number.isFinite(p.north));
      this.list.forEach((p, i) => { const key = Math.floor(p.x / CELL) * 65536 + Math.floor(p.north / CELL), c = this.grid.get(key); if (c) c.push(i); else this.grid.set(key, [i]); });
      return this.list.length > 0;
    } catch { return false; }
  }

  /** The place nearest the ground point (x, z) within `tol` metres, among those shown. */
  pick(x: number, z: number, tol: number): number | null {
    const n = -z; let best: number | null = null, bd = tol;
    for (let cx = Math.floor((x - tol) / CELL); cx <= Math.floor((x + tol) / CELL); cx++) for (let cn = Math.floor((n - tol) / CELL); cn <= Math.floor((n + tol) / CELL); cn++) for (const i of this.grid.get(cx * 65536 + cn) ?? []) {
      const p = this.list[i], l = p.layer ? LAYERS.find((q) => q.overlay === p.layer) : null; if (l && !l.on) continue;
      const d = Math.hypot(p.x - x, p.north - n); if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
}
