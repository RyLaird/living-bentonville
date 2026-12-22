import { describe, expect, it } from 'vitest';
import { openAt, parseHours } from '../web/src/live/hours.ts';
import { choices, deal, fromTrails } from '../web/src/live/day.ts';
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
  it('prefers somewhere fine in bike clothes', () => expect(run([p('dressy', 'food', 100, { rate: { dress: 'dressy' } }), p('clean', 'food', 100, { rate: { dress: 'clean' } }), p('kit', 'food', 900, { rate: { dress: 'bike' } })], 1)).toEqual(['kit', 'clean', 'dressy']));
  it('never deals one place twice, and leaves a gap rather than force one', () => { const c = (i: number) => ({ i, d: 0, open: { state: 'unknown' as const } }); expect(deal([[c(1)], [c(1), c(2)], [c(1), c(2)]], () => 0)).toEqual([1, 2, null]); });
});
