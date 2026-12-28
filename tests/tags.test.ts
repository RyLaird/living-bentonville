import { describe, expect, it } from 'vitest';
import type { PlaceRate } from '../web/src/live/places.ts';

// just enough of a page for the tags to be built without a browser
class El { kids: (El | string)[] = []; className = ''; title = ''; constructor(public tag: string) {} append(...k: (El | string)[]) { this.kids.push(...k); } setAttribute() {} get words(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.words)).join('|').replace(/^\|+/, ''); } }
Object.assign(globalThis, { Node: El, document: { createElement: (t: string) => new El(t), createElementNS: (_: string, t: string) => new El(t) } });
const { tags, tagRow, verdict } = await import('../web/src/ui/tags.ts');
const all = (rate?: PlaceRate) => [verdict({ rate }), ...tags({ rate })].filter(Boolean).map((e) => (e as unknown as El).words).join('|');

describe('what a local says about a place', () => {
  it('says nothing about a place nobody has rated', () => { expect(all()).toBe(''); expect(tagRow({})).toBeNull(); });
  it('puts the verdict first and the warning last', () => { const s = all({ pick: 'favorite', road: true, patio: true, dress: 'bike' }); expect(s.startsWith('Local favorite')).toBe(true); expect(s.indexOf('Sweaty')).toBeLessThan(s.indexOf('Patio')); expect(s.endsWith('Busy road to cross to get here')).toBe(true); });
  it('never tells a visitor that a place was ruled out', () => { expect(all({ pick: 'no', patio: true })).toBe('Patio'); });
  it('passes over a drink or a dress it does not know', () => { expect(all({ serves: ['beer', 'mead'], dress: 'tux' as never })).toBe('Beer'); });
  it('names what was asked for once', () => { const s = (tagRow({ rate: { pick: 'yes', serves: ['beer'] } }, [{ id: 'beer', name: 'Beer' }]) as unknown as El).words; expect(s.match(/Beer/g)).toHaveLength(1); });
});
