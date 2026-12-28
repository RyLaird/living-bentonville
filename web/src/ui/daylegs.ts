import { h } from './dom.ts';
import { height, METRIC } from '../../../shared/units.ts';
import { gist, told, type Part, type Way } from '../live/dayway.ts';

/** The stretches between the stops of a dealt day: how far, on what, and by which trails and streets, in order. */
export const RIDES = ['#c4532f', '#f0c987'];
const KIND = ['dirt trail', 'paved path', 'other path', 'quiet street', 'busier street', 'busy road'], SHADE = ['#c08a4e', '#8fb59a', '#a79a83', '#8b9aa8', '#d0a24e', '#d9675a'], LEVEL = ['easiest', 'easy', 'intermediate', 'difficult', 'extremely difficult'];
const far = (m: number) => (METRIC ? `${(m / 1000).toFixed(1)} km` : `${(m / 1609.344).toFixed(1)} mi`), lasts = (s: number) => { const m = Math.max(1, Math.round(s / 300) * 5); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const name = (w: Way) => w.n || (w.k >= 3 ? 'Side streets' : w.k === 1 ? 'Paved path' : 'Unnamed trail');

export function legRow(p: Part, o: { color: string; open: boolean; toggle: () => void; see: () => void; car?: string }): HTMLElement {
  if (p.car) return h('div', { class: 'leg car' }, h('i', { class: 'thread' }), h('div', {}, h('p', {}, o.car ?? 'Drive')));
  const sum = (f: (l: Part['legs'][number]) => number) => p.legs.reduce((a, l) => a + f(l), 0), len = sum((l) => l.len); if (len < 60) return h('div', { class: 'leg' }, h('i', { class: 'thread' }), h('div', {}, h('p', {}, 'Right next door')));
  const ways = told(p.legs), top = gist(ways), kinds = KIND.map((n, k) => ({ n, k, m: sum((l) => l.kinds[k]) })).filter((q) => q.m > len * 0.02), most = kinds.map((q) => `${Math.round((q.m / len) * 100)}% ${q.n}`).join(', ');
  return h('div', { class: 'leg', style: `--ride:${o.color}` }, h('i', { class: 'thread' }), h('div', {},
    h('p', {}, h('b', {}, far(len)), ` · ${lasts(sum((l) => l.secs))} · ${height(sum((l) => l.up))} up`),
    h('div', { class: 'mix', role: 'img', 'aria-label': most, title: most }, ...kinds.map((q) => h('i', { style: `flex:${q.m.toFixed(0)};background:${SHADE[q.k]}` }))),
    top.length ? h('p', { class: 'by' }, ...top.flatMap((n, i) => (i ? [h('span', {}, ' › '), n] : [n]))) : null,
    h('p', { class: 'lks' }, h('button', { class: 'lk', 'aria-expanded': String(o.open), onclick: o.toggle }, o.open ? 'Hide the way' : 'The way, step by step'), h('button', { class: 'lk', onclick: o.see }, 'See it')),
    o.open ? h('ol', { class: 'ways' }, ...ways.map((w) => h('li', {}, h('i', { style: `background:${SHADE[w.k]}` }), h('span', {}, name(w), h('small', {}, w.k === 0 && w.imba >= 0 ? `${LEVEL[w.imba]} trail` : KIND[w.k])), h('em', {}, far(w.m))))) : null));
}
