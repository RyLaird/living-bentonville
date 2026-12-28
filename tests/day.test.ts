import { describe, expect, it } from 'vitest';
import { openAt, parseHours } from '../web/src/live/hours.ts';
import { choices, deal, fromTrails, linked, tastesOf, type Wants } from '../web/src/live/day.ts';
import type { MapPlace } from '../web/src/live/places.ts';

describe('opening hours', () => {
  const H = 'Mo-Fr 07:00-17:00; Sa,Su 08:00-15:00';
  it('reads days and spells', () => { expect(openAt(H, 0, 480)).toEqual({ state: 'open', from: 420, to: 1020 }); expect(openAt(H, 5, 450).state).toBe('closed'); expect(openAt(H, 6, 480).state).toBe('open'); });
  it('runs past midnight, into the next day and week', () => { expect(openAt('Fr-Sa 16:00-02:00', 6, 60).state).toBe('open'); expect(openAt('Su 18:00-01:00', 0, 30).state).toBe('open'); expect(openAt('Fr 16:00-02:00', 4, 1500).state).toBe('open'); expect(openAt('Fr-Sa 16:00-02:00', 6, 180).state).toBe('closed'); });
  it('takes a later rule over an earlier one, and days off', () => { expect(openAt('Mo-Su 11:00-21:00; Mo off', 0, 720).state).toBe('closed'); expect(openAt('Mo-Su 11:00-21:00; PH off', 0, 720).state).toBe('open'); });
  it('reads 24/7, split days and hours without days', () => { expect(openAt('24/7', 3, 0).state).toBe('open'); expect(openAt('11:00-14:00, 17:00-21:00', 2, 900).state).toBe('closed'); expect(openAt('11:00-14:00, 17:00-21:00', 2, 1080).state).toBe('open'); });
  it('does not guess at what it cannot read', () => { for (const t of ['sunrise-sunset', 'Apr-Oct 08:00-18:00', 'by appointment', 'Mo-Fr 8am-5pm', '']) expect(openAt(t, 0, 600).state).toBe('unknown'); expect(parseHours('PH off')).toBeNull(); });
});

describe('a dealt day', () => {
  const p = (n: string, layer: string, x: number, more: Partial<MapPlace> = {}): MapPlace => ({ n, named: true, k: layer, layer, x, north: 0, ...more }), trail = [{ n: 'T', kind: 'mtb', km: 5, lines: [[0, 0, 0, 100]] }];
  const run = (ps: MapPlace[], stop = 0) => choices(ps, fromTrails(ps, trail), stop, 0, 480).map((c) => ps[c.i].n);
  it('puts the nearest first and leaves out what is shut or too far', () => expect(run([p('far', 'coffee', 9000), p('b', 'coffee', 900), p('a', 'coffee', 100), p('shut', 'coffee', 50, { text: 'Main St\n\nHours: Mo-Su 10:00-18:00' }), p('beer', 'drinks', 10)])).toEqual(['a', 'b']));
  it('lets local knowledge outweigh distance', () => expect(run([p('chain', 'coffee', 200), p('loved', 'coffee', 1800, { rate: { pick: 'favorite', coffee: true } }), p('no', 'coffee', 10, { rate: { pick: 'no' } })])).toEqual(['loved', 'chain']));
  it('prefers somewhere fine in bike clothes, and leaves dressing up to those who drive', () => expect(run([p('dressy', 'food', 100, { rate: { dress: 'dressy' } }), p('clean', 'food', 100, { rate: { dress: 'clean' } }), p('kit', 'food', 900, { rate: { dress: 'bike' } })], 1)).toEqual(['kit', 'clean']));
  const want = (ps: MapPlace[], stop: number, w: Wants) => choices(ps, fromTrails(ps, trail), stop, 0, 480, w).map((c) => ps[c.i].n);
  it('rides only to what is close, beside a path or vouched for, and drives farther before and after', () => {
    const ps = [p('mall', 'food', 3000), p('path', 'food', 3000), p('liked', 'food', 3000, { rate: { ride: true } }), p('road', 'food', 300, { rate: { road: true } })], path = [9999, 100, 9999, 9999];
    expect(want(ps, 1, { path }).sort()).toEqual(['liked', 'path']); expect(want(ps, 2, { path, drive: true })).toContain('mall'); expect(want(ps, 1, { path, drive: true })).not.toContain('mall');
  });
  it('follows the ways local riders use, back into town from a system far out', () => {
    const far = [{ n: 'Loop', kind: 'mtb', km: 9, lines: [[0, 9000, 0, 9500]] }], way = { n: 'Greenway', kind: 'paved bike trail', km: 9, lines: [[0, 8800, 0, 0]] }, ps = [p('strip', 'food', 0, { north: 7000 }), p('town', 'food', 100), p('off', 'food', 2500)], links = [{ n: 'the Greenway', trail: 'Greenway', end: [0, 0] as [number, number] }];
    const dist = fromTrails(ps, far), via = linked(ps, links, [way], 'Out', far, dist), go = (stop: number) => choices(ps, dist, stop, 0, 480, { via }).map((c) => ps[c.i].n);
    expect(go(2)).toEqual(['town', 'strip']); expect(go(1)).toEqual(['strip']);
    expect(linked(ps, [{ n: 'Main St', line: [[-500, 0], [500, 0]], serves: ['Other'] }], [], 'Out', far, dist)).toEqual([null, null, null]);
  });
  it('is swayed by wishes: a drink afterwards, a meal partway', () => {
    const ps = [p('Grill', 'food', 50), p('Slices', 'food', 900, { text: '1 Main St\n\nPizza' }), p('Cellar', 'drinks', 900, { k: 'Winery' }), p('Hops', 'drinks', 50, { k: 'Brewery' })];
    expect(want(ps, 1, { tastes: ['wine', 'pizza'] })[0]).toBe('Slices'); expect(want(ps, 2, { tastes: ['wine', 'pizza'] })[0]).toBe('Cellar'); expect(want(ps, 2, { tastes: ['dry'] })).toEqual(['Grill', 'Slices']);
    expect(tastesOf(p('Any', 'drinks', 0, { rate: { serves: ['cocktails'] } }))).toEqual(['cocktails']); expect(tastesOf(p('Smoke', 'food', 0, { text: 'Barbecue' }))).toEqual(['barbecue']);
  });
  it('deals a chain only where there is nothing else, whatever was wished for', () => {
    const ps = [p('Golden', 'food', 20, { chain: true, k: 'Fast food', text: 'Burger' }), p('Diner', 'food', 1100), p('Kept', 'food', 900, { chain: true, rate: { pick: 'yes' } })];
    expect(want(ps, 1, {})).toEqual(['Kept', 'Diner', 'Golden']); expect(want(ps, 1, { tastes: ['burgers'] }).at(-1)).toBe('Golden'); const all = [choices(ps, fromTrails(ps, trail), 1, 0, 480)]; expect(deal(all, (n) => n - 1)).not.toEqual([0]);
  });
  it('never reshuffles into something much worse', () => { const c = (i: number, s: number) => ({ i, d: 0, s, path: false, open: { state: 'open' as const } }); expect(deal([[c(1, 0), c(2, 1), c(3, 4)]], (n) => n - 1)).toEqual([2]); });
  it('eats partway, asks for pizza and gets it, and does not send anyone to one coffee shop twice', () => {
    const fav = { pick: 'favorite' as const, coffee: true, local: true, hangout: true, during: true, after: true }, ps = [p('Bean North', 'coffee', 10, { rate: fav }), p('Bean South', 'coffee', 20, { rate: fav }), p('Lunch', 'food', 500, { rate: { pick: 'favorite', local: true, during: true } }), p('Pizza Place', 'food', 900), p('Bar', 'drinks', 10), p('Bike Bar', 'drinks', 10, { rate: fav })];
    expect(want(ps, 1, {})[0]).toBe('Lunch'); expect(want(ps, 1, { tastes: ['pizza'] })[0]).toBe('Pizza Place'); expect(want(ps, 1, {})).not.toContain('Bar'); expect(want(ps, 1, {})).toContain('Bike Bar');
    const some = ps.slice(0, 2), dist = fromTrails(some, trail), all = [0, 1].map((k) => choices(some, dist, k, 0, 480)); expect(deal(all, () => 0)).toEqual([0, null]);
  });
  it('never deals one place twice, and leaves a gap rather than force one', () => { const c = (i: number) => ({ i, d: 0, s: i, path: false, open: { state: 'unknown' as const } }); expect(deal([[c(1)], [c(1), c(2)], [c(1), c(2)]], () => 0)).toEqual([1, 2, null]); });
});
