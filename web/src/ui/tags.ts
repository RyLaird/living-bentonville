import type { MapPlace, PlaceRate } from '../live/places.ts';
import { h, svg } from './dom.ts';

/**
 * What someone local says about a place (its `rate`), as things to see rather than read. In order of weight: the verdict,
 * then how the place fits a ride (large tiles), then what it has (small ones), then what to watch out for. Only what
 * was said is shown; nothing is made of what is missing. A place ruled out carries no verdict: that is for choosing
 * stops, not for telling a visitor.
 */
const PATH = {
  star: 'M12 3.2l2.700 5.600 6.100.8-4.500 4.300 1.100 6.100L12 17l-5.400 3 1.100-6.100L3.200 9.600l6.100-.8z',
  check: 'M5 12.500l4.500 4.500L19.500 7',
  shirt: 'M8.500 4L3 7l2 4.500 2-.8V20h10v-9.300l2 .8L21 7l-5.500-3c-.5 1.600-1.800 2.500-3.500 2.500S9 5.600 8.500 4z',
  hanger: 'M12 9.500V8.300c1.300-.3 2-1.100 2-2.300a2 2 0 0 0-4 0M12 9.500l8.700 6.200c1 .8.5 2.300-.7 2.300H4c-1.200 0-1.700-1.500-.7-2.300z',
  bow: 'M10 10.500L3.500 7v10l6.500-3.500M14 10.500L20.500 7v10L14 13.500M10 9.800h4v4.400h-4z',
  midway: 'M3 18.500c5 0 3.500-6.500 7-6.500M14 12c3.500 0 2-6.500 7-6.500M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  flag: 'M6 21V3.500M6 4.500h12.500L15.500 9l3 4.500H6',
  bike: 'M5.500 20a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M18.500 20a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M5.500 16.500L9 9h6l3.500 7.500M9 9l3.500 7.500L15 9M13 6h3',
  coffee: 'M5 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.500a2.500 2.500 0 0 1 0 5H16M9 3.500c-.6.8-.6 1.700 0 2.500M12.500 3.500c-.6.8-.6 1.700 0 2.500',
  home: 'M3.500 11.500L12 4l8.500 7.500M6 9.500V20h12V9.500M10 20v-5.500h4V20',
  people: 'M8.500 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 19.500c0-3.300 2.400-5.500 5.500-5.500s5.500 2.200 5.500 5.500M15.500 11a2.700 2.700 0 1 0-.6-5.300M17 14.300c2.400.4 4 2.300 4 5.200',
  hills: 'M2.500 19L9 8l4.500 7.500L16 12l5.500 7z',
  patio: 'M12 3.500V20M3.500 11.500C3.500 7 7 4.500 12 4.500s8.500 2.500 8.500 7zM8 20h8',
  rack: 'M3 20h18M5.500 20V8.500a3.200 3.200 0 0 1 6.500 0V20M12 20V8.500a3.200 3.200 0 0 1 6.500 0V20',
  beer: 'M6 4h12l-1.600 16H7.600zM6.600 9.500h10.800',
  wine: 'M8 3.500h8l.5 5a4.500 4.500 0 0 1-9 0zM12 13v7.500M8.500 20.500h7',
  cocktail: 'M4 4.500h16L12 13zM12 13v7.500M8.500 20.500h7',
  clock: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17M12 7.500V12l3 2',
  road: 'M12 4l9 15.500H3zM12 10v4.500M12 17v.200',
};
export type Icon = keyof typeof PATH;
export const tagIcon = (icon: Icon, size: number) => svg(PATH[icon], size);
interface Tag { icon: Icon; text: string; /** said shorter, in a row */ short?: string; /** its colour, by what it means */ tone?: 'go' | 'mind' | 'dress' }

const DRESS: Record<string, Tag> = {
  bike: { icon: 'shirt', text: 'Sweaty is fine', short: 'Sweaty OK', tone: 'go' }, clean: { icon: 'hanger', text: 'Change first', tone: 'mind' }, dressy: { icon: 'bow', text: 'Dress up', tone: 'dress' },
};
const POUR: Record<string, Tag> = { beer: { icon: 'beer', text: 'Beer' }, wine: { icon: 'wine', text: 'Wine' }, cocktails: { icon: 'cocktail', text: 'Cocktails' } };
const verdictOf = (r: PlaceRate): Tag | null => (r.pick === 'favorite' ? { icon: 'star', text: 'Local favorite', short: 'Favorite' } : r.pick === 'yes' ? { icon: 'check', text: 'Good stop' } : null);
const fits = (r: PlaceRate): Tag[] => [r.dress ? DRESS[r.dress] : null, r.during ? { icon: 'midway', text: 'Mid-ride' } : null, r.after ? { icon: 'flag', text: 'After a ride' } : null].filter((t): t is Tag => !!t);
const has = (r: PlaceRate): Tag[] => ([
  [r.ride, { icon: 'bike', text: 'Easy to ride to' }], [r.coffee, { icon: 'coffee', text: 'Great coffee' }], [r.hangout, { icon: 'people', text: 'Rider hangout' }], [r.local, { icon: 'home', text: 'Local spot' }],
  ...(r.serves ?? []).map((k) => [POUR[k], POUR[k]]), [r.patio, { icon: 'patio', text: 'Patio' }], [r.rack, { icon: 'rack', text: 'Bike rack' }], [r.singletrack, { icon: 'hills', text: 'Singletrack close by' }],
] as [unknown, Tag][]).filter(([on]) => on).map(([, t]) => t);

const one = (t: Tag, cls: string, size: number) => h('li', { class: `${cls} ${t.tone ?? ''} i-${t.icon}` }, svg(PATH[t.icon], size), h('span', {}, t.text));

/** The verdict: a gold star for a favorite, a green tick for a good stop. */
export function verdict(p: Pick<MapPlace, 'rate'>): HTMLElement | null { const v = verdictOf(p.rate ?? {}); return v && h('p', { class: `verdict i-${v.icon}` }, svg(PATH[v.icon], 17), v.text); }

/** Everything said about a place, for its own card. */
export function tags(p: Pick<MapPlace, 'rate'>): HTMLElement[] {
  const r = p.rate ?? {}, big = fits(r), small = has(r);
  const out: (HTMLElement | null)[] = [big.length ? h('ul', { class: 'fits' }, ...big.map((t) => one(t, 'fit', 26))) : null, small.length ? h('ul', { class: 'has' }, ...small.map((t) => one(t, 'tag', 19))) : null,
    r.road ? h('p', { class: 'mindroad' }, svg(PATH.road, 20), 'Busy road to cross to get here') : null]; return out.filter((e) => e != null);
}

/**
 * The same in brief, for a list or a stop of a day: the verdict, what to wear and what was asked for in words, then up to
 * `max` of what it has as pictures alone, named on hover and to a screen reader. `first` names
 * what the reader asked for, which goes ahead of the rest: drinks by their id, or any other word as it is.
 */
export function tagRow(p: Pick<MapPlace, 'rate'>, first: { id: string; name: string }[] = [], max = 5): HTMLElement | null {
  const r = p.rate ?? {}, v = verdictOf(r), asked: Tag[] = first.map((f) => POUR[f.id] ?? { icon: 'check', text: f.name }), said = [...(v ? [v] : []), ...(r.dress ? [DRESS[r.dress]] : []), ...asked], rest = has(r).filter((t) => t.icon !== 'hills' && !asked.some((a) => a.text === t.text)).slice(0, max);
  if (!said.length && !rest.length) return null;
  return h('ul', { class: 'tagrow' }, ...said.map((t) => one({ ...t, text: t.short ?? t.text }, t === v ? 'mark' : 'mini', 14)), ...rest.map((t) => { const e = one(t, 'dot', 16); e.title = t.text; return e; }));
}
