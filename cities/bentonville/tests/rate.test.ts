import { describe, expect, it } from 'vitest';
import { apply, type Baked, clean, crosses, type Entry, entryFor, guess, ratingOf, spot, twins } from '../rate/ratings.ts';

const cafe: Baked = { n: 'Airship Coffee', k: 'Coffee', layer: 'coffee', x: 0, north: 0, osm: 'node/1' };

describe('rating cards: saving', () => {
  it('reads a spot as the map copies it, and only one around here', () => { expect(spot('36.41920, -94.22162')).toEqual({ lat: 36.4192, lon: -94.22162 }); for (const t of ['-94.2, 36.4', '36.4', 'here', 5]) expect(spot(t)).toBeNull(); });
  it('adds an entry by OpenStreetMap id, and rating again changes that one', () => {
    const L: Entry[] = []; apply(L, cafe, { pick: 'favorite', coffee: true }); apply(L, cafe, { pick: 'yes', local: true });
    expect(L).toEqual([{ match: 'node/1', _name: 'Airship Coffee', pick: 'yes', local: true }]);
  });
  it('keeps what an entry already says, and uses an entry made by name', () => {
    const L: Entry[] = [{ match: 'airship coffee', what: 'Roaster', bike: 4, addr: 'here' }]; apply(L, cafe, { pick: 'yes' });
    expect(L).toEqual([{ match: 'airship coffee', what: 'Roaster', bike: 4, addr: 'here', pick: 'yes' }]);
  });
  it('rates one branch of a chain without touching the others', () => {
    const L: Entry[] = [{ match: 'Airship Coffee', what: 'Roaster' }]; apply(L, cafe, { pick: 'no' }, 2);
    expect(L).toHaveLength(2); expect(L[0]).toEqual({ match: 'Airship Coffee', what: 'Roaster' }); expect(entryFor(L, cafe)?.pick).toBe('no');
  });
  it('rates a place of our own in its own entry', () => {
    const L: Entry[] = [{ name: 'Bentonville Taproom', kind: 'drinks', lat: 36, lon: -94 }]; apply(L, { ...cafe, n: 'Bentonville Taproom', osm: '' }, { pick: 'yes', patio: true });
    expect(L).toEqual([{ name: 'Bentonville Taproom', kind: 'drinks', lat: 36, lon: -94, pick: 'yes', patio: true }]);
  });
  it('undoes a first rating completely, and only the rating of an older entry', () => {
    const L: Entry[] = [{ match: 'node/2', what: 'Bar' }]; apply(L, cafe, { pick: 'yes' }); apply(L, cafe, {});
    apply(L, { ...cafe, n: 'Tap', osm: 'node/2' }, { pick: 'no' }); apply(L, { ...cafe, n: 'Tap', osm: 'node/2' }, {});
    expect(L).toEqual([{ match: 'node/2', what: 'Bar' }]);
  });
  it('takes only the fields it knows', () => {
    expect(clean({ pick: 'yes', coffee: true, local: false, road: false, singletrack: 'x', lat: 1, note: '  a \n b ' })).toEqual({ pick: 'yes', coffee: true, road: false, note: 'a b' });
    expect(clean({ pick: 'yes', dress: 'bike' })).toEqual({ pick: 'yes', dress: 'bike' }); expect(clean({ dress: 'tux' })).toEqual({});
    expect(clean({ serves: ['wine', 'milk', 'beer'], ride: true })).toEqual({ serves: ['beer', 'wine'], ride: true }); expect(clean({ serves: [] })).toEqual({});
    expect(clean({ pick: 'maybe' })).toBeNull(); expect(clean('x')).toBeNull();
    expect(ratingOf({ match: 'a', what: 'Bar', road: false })).toEqual({ road: false });
  });
});

describe('rating cards: guesses from the map', () => {
  const road = [[50, -500, 50, 500]];
  it('sees a busy road between a place and the nearest trail, and none when the trail is on its side', () => {
    expect(guess(cafe, [[100, -50, 100, 50]], [], road)).toEqual({ dirt: 100, trail: 100, singletrack: true, road: true });
    expect(guess(cafe, [[700, -50, 700, 50]], [[-20, -50, -20, 50]], road)).toEqual({ dirt: 700, trail: 20, singletrack: false, road: false });
  });
  it('says nothing about roads it does not know, or trails too far to matter', () => {
    expect(guess(cafe, [[100, -50, 100, 50]], [], null).road).toBeUndefined();
    expect(guess(cafe, [[9000, -50, 9000, 50]], [], road).road).toBeUndefined();
    expect(crosses(0, 0, 40, 0, road)).toBe(false);
  });
});

describe('rating cards: places listed twice', () => {
  const at = (n: string, x = 0): Baked => ({ ...cafe, n, x });
  it('sees one place under two spellings', () => {
    expect(twins(at('Heros Coffee'), at('Heroes Coffee', 40))).toBe(true); expect(twins(at("Hero's Coffee Co."), at('Heroes Coffee', 40))).toBe(true); expect(twins(at('Onyx Coffee Lab'), at('Onyx', 20))).toBe(true);
  });
  it('leaves neighbours and far branches alone', () => {
    expect(twins(at('Heroes Coffee'), at('Heroes Coffee', 900))).toBe(false); expect(twins(at('Airship Coffee'), at('Onyx Coffee', 10))).toBe(false); expect(twins(at('Bar 211 Social'), at('Bar 212 Social', 10))).toBe(false);
  });
  it('hides the extra one and undoes that', () => {
    const L: Entry[] = []; apply(L, cafe, clean({ retire: true, same: 'node/9' })!); expect(L).toEqual([{ match: 'node/1', _name: 'Airship Coffee', retire: true, same: 'node/9' }]); apply(L, cafe, {}); expect(L).toEqual([]);
  });
});
