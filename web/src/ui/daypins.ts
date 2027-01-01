import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { h } from './dom.ts';
import type { Item } from '../live/agenda.ts';

/** Pins for rides and events: small calendar pages that say the day ("FRI") or the date ("SEP 24"), today's larger and brighter. */
export class DayPins {
  el = h('div', { class: 'daypins', hidden: true }); private pins: { e: HTMLButtonElement; id: string; x: number; z: number; up: number }[] = []; private v = new THREE.Vector3(); private edge = 0; private seen = 0;
  constructor(private en: Engine, private open: (id: string) => void) { this.el.addEventListener('wheel', (e) => { e.preventDefault(); en.canvas.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false }); }
  /** `quiet`: smaller and fainter, the name only when pointed at, for what stands on the map at all times. */
  show(items: Item[], quiet = false) {
    this.el.hidden = !items.length; this.el.classList.toggle('quiet', quiet); this.pins = items.flatMap((it) => { const r = it.r; if (it.rest || r.lat == null || r.lon == null) return []; const e = h('button', { class: `dp${it.kind === 'event' ? ' big' : ''}${it.today ? ' now' : ''}`, 'aria-label': `${r.n}, ${it.tag.join(' ')}`, onclick: () => this.open(it.id) }, h('span', { class: 'pg' }, ...it.tag.map((t) => h('b', {}, t))), h('span', { class: 'nm' }, r.n, it.today ? h('small', {}, 'Today') : null)); return [{ e, id: it.id, x: toX(r.lon), z: toZ(r.lat), up: r.up ?? 0 }]; });
    this.el.replaceChildren(...this.pins.map((p) => p.e)); this.frame();
  }
  light(id: string | null) { for (const p of this.pins) p.e.classList.toggle('lit', p.id === id); }
  frame() {
    if (this.el.hidden) return; const c = this.en.rig.cam, W = this.en.canvas.clientWidth, H = this.en.canvas.clientHeight, v = this.v, now = performance.now();
    // names stay clear of an open card at the side
    if (now - this.seen > 300) { this.seen = now; const r = document.querySelector('.panel:not([hidden])')?.getBoundingClientRect(); this.edge = r && r.width < W * 0.7 ? r.left : W; }
    const at = this.pins.map((p) => { v.set(p.x, this.en.city.height(p.x, p.z) + p.up, p.z).project(c); return { p, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, on: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 }; });
    // nearer the foot of the screen stands in front; a name goes left where its right side has no room, and away where another pin stands on it
    for (const a of at) { const s = a.p.e.style; s.display = a.on ? '' : 'none'; if (!a.on) continue; s.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px) translate(-50%,-100%)`; s.zIndex = String(Math.round(a.y)); const crowd = (side: number, room = 150) => at.some((b) => b !== a && b.on && Math.abs(b.y - a.y) < 30 && (b.x - a.x) * side > 0 && (b.x - a.x) * side < room); const left = a.x > this.edge - 170 || (crowd(1) && !crowd(-1)); a.p.e.classList.toggle('left', left); a.p.e.classList.toggle('mute', left ? a.x < 190 || crowd(-1, 290) : crowd(1)); }
  }
}
