import { describe, expect, it } from 'vitest';
import type { MapPlace } from '../web/src/live/places.ts';
import { rankOf, sifted, type Sift } from '../web/src/live/sift.ts';

const at = (o: Partial<MapPlace>): MapPlace => ({ n: 'A', k: 'Cafe', x: 0, north: 0, ...o }), ask = (p: MapPlace, ids: Sift[], minute = 600) => sifted(p, new Set(ids), 0, minute);

describe('narrowing the places nearby', () => {
  it('keeps everything when nothing is asked', () => { expect(ask(at({ rate: { pick: 'no' } }), [])).toBe(true); });
  it('wants every tag asked for', () => { const p = at({ rate: { during: true, dress: 'bike' } }); expect(ask(p, ['during', 'sweaty'])).toBe(true); expect(ask(p, ['during', 'patio'])).toBe(false); });
  it('reads the hours, and never takes unknown ones for open', () => { const p = at({ about: { hours: 'Mo-Fr 07:00-17:00', src: '' } }); expect(ask(p, ['open'])).toBe(true); expect(ask(p, ['open'], 1100)).toBe(false); expect(ask(at({}), ['open'])).toBe(false); });
  it('leaves out a place ruled out for riders', () => { expect(ask(at({ rate: { pick: 'no', patio: true } }), ['patio'])).toBe(false); });
  it('puts what a local vouches for first, and chains and ruled-out places last', () => { expect([at({ rate: { pick: 'favorite' }, chain: true }), at({}), at({ chain: true }), at({ rate: { pick: 'no' } })].map(rankOf)).toEqual([0, 1, 2, 2]); });
});
