import type { MapPlace } from './places.ts';
import { hoursOf } from './day.ts';
import { openAt, type Open } from './hours.ts';

/** Ways to narrow a list of places, by the clock and by what someone local says about them (their `rate`). `icon` is a tag's picture (web/src/ui/tags.ts). */
export const SIFTS = [
  { id: 'open', name: 'Open now', icon: 'clock' }, { id: 'favorite', name: 'Favorites', icon: 'star' }, { id: 'during', name: 'Mid-ride', icon: 'midway' }, { id: 'after', name: 'After a ride', icon: 'flag' },
  { id: 'sweaty', name: 'Sweaty OK', icon: 'shirt' }, { id: 'patio', name: 'Patio', icon: 'patio' }, { id: 'rack', name: 'Bike rack', icon: 'rack' },
] as const;
export type Sift = (typeof SIFTS)[number]['id'];

/** Open at this weekday (0 Monday) and minute; unknown where no hours are listed or they can't be read. */
export const openFor = (p: MapPlace, day: number, minute: number): Open => openAt(p.about?.hours ?? hoursOf(p), day, minute);

/** Where a place stands in a list: 0 for what someone local vouches for, 1 for the rest, 2 for chains and what is ruled out for riders. */
export const rankOf = (p: MapPlace) => (p.rate?.pick === 'favorite' || p.rate?.pick === 'yes' ? 0 : p.chain || p.rate?.pick === 'no' ? 2 : 1);

/** Does the place have everything asked for? Unknown hours don't count as open, and a place ruled out for riders answers to no tag. */
export function sifted(p: MapPlace, on: ReadonlySet<Sift>, day: number, minute: number): boolean {
  const r = p.rate ?? {};
  for (const id of on) {
    if (id === 'open') { if (openFor(p, day, minute).state !== 'open') return false; continue; }
    if (r.pick === 'no') return false;
    if (id === 'favorite' ? r.pick !== 'favorite' : id === 'sweaty' ? r.dress !== 'bike' : !r[id]) return false;
  }
  return true;
}
