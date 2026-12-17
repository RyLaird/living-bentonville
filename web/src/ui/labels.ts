import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h } from './dom.ts';

export interface Place { n: string; x: number; z: number; rank: number; cls: string; lo: number; hi: number; pad?: number; /** beside a marker: the label's left edge this many pixels right of the point, and its middle `dy` pixels below it (negative: above) */ dx?: number; dy?: number }
/** Cartographic lettering: a small pool of DOM labels placed by priority with collision avoidance. */
export class Labels {
  el = h('div', { class: 'labels', 'aria-hidden': 'true' }); private pool: { e: HTMLDivElement; id: string; a: number }[] = []; private list: Place[] = []; private base: Place[] = []; private extra = new Map<string, Place[]>(); on = true; private tick = 0; private cur = new Map<string, HTMLDivElement>(); private widths = new Map<string, number>();
  /** the most names of one kind on screen at once, so trail names leave room for street names */
  static CAP: Record<string, number> = { trl: 22 };
  /** kinds with their own budget, outside the 44: street names, lowest in rank, would otherwise never get a place */
  static OWN: Record<string, number> = { st: 18 };
  constructor(private en: Engine) {}
  set(list: Place[]) { this.base = list; this.merge(); }
  /** names that arrive on their own (a city's baked labels, such as trail systems or places), by source; kept when set() replaces the rest */
  add(list: Place[], from = '') { this.extra.set(from, list); this.merge(); }
  private merge() { this.list = [...this.base, ...[...this.extra.values()].flat()].sort((a, b) => a.rank - b.rank); }
  /** whether this name is on the screen now (so a pointer tag need not repeat it) */
  showing(n: string, cls: string, x: number) { return !!this.on && !!this.cur.get(n + cls + x)?.classList.contains('in'); }
  update() {
    const place0 = (this.tick + 1) % 6 === 0; const W = this.en.canvas.clientWidth, H = this.en.canvas.clientHeight, cam = this.en.rig.cam, v = new THREE.Vector3(), mpp = this.en.mpp; this.el.style.opacity = this.on ? '1' : '0'; if (!this.on) return; const place = ++this.tick % 6 === 0, keep = new Set<string>(); const taken: [number, number, number, number][] = [[0, 0, 330, 100], [W - 250, 0, W, 66]]; if (!document.body.classList.contains('ambient')) { for (const s of ['.feedbox', '.panel', '.drawer', '.explore']) { const e = document.querySelector(s) as HTMLElement | null; if (e && !e.hidden && place0) { const r = e.getBoundingClientRect(); taken.push([r.left, r.top, r.right, r.bottom]); } } }
    const pos = (p: Place) => { v.set(p.x, Math.max(0, this.en.city.height(p.x, p.z)) + (p.pad ?? 0), p.z); if (v.distanceTo(cam.position) > this.en.rig.pose.dist * 2.1) return null; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return null; const sx = ((v.x + 1) / 2) * W, sy = ((1 - v.y) / 2) * H; return p.dx == null ? ([sx, sy] as const) : ([sx + p.dx + (this.widths.get(p.n + p.cls + p.x) ?? p.n.length * 7) / 2, sy + (p.dy ?? 0)] as const); };
    if (place) { let n = 0; const per = new Map<string, number>(); for (const p of this.list) { const cap = Labels.CAP[p.cls], own = Labels.OWN[p.cls]; if (own == null && n > 44) continue; if (mpp < p.lo || mpp > p.hi) continue; if (cap != null && (per.get(p.cls) ?? 0) >= cap) continue; if (own != null && (per.get(p.cls) ?? 0) >= own) continue; const q = pos(p); if (!q) continue; const id = p.n + p.cls + p.x, w = (this.widths.get(id) ?? p.n.length * 7) / 2 + 12, hh = 11, b: [number, number, number, number] = [q[0] - w, q[1] - hh, q[0] + w, q[1] + hh]; if (taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue; taken.push(b); keep.add(id); if (Labels.OWN[p.cls] == null) n++; per.set(p.cls, (per.get(p.cls) ?? 0) + 1); let e = this.cur.get(id); if (!e) { e = h('div', { class: 'lb ' + p.cls }, p.n); (e as any).p = p; this.cur.set(id, e); this.el.append(e); this.widths.set(id, e.offsetWidth); requestAnimationFrame(() => e!.classList.add('in')); } else e.classList.add('in'); } for (const [id, e] of this.cur) if (!keep.has(id)) { e.classList.remove('in'); if (!(e as any).dead) { (e as any).dead = 1; setTimeout(() => { (e as any).dead = 0; if (!e.classList.contains('in')) { e.remove(); this.cur.delete(id); } }, 450); } } }
    for (const e of this.cur.values()) { const q = pos((e as any).p); if (q) e.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(-50%,-50%)`; else e.classList.remove('in'); }
  }
}
