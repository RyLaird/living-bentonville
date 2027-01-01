import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { CITY } from '../shared/city.ts';
import { cityPages, readPages, rich, rows, type BakedTrail } from '../shared/pages.ts';
import { ROOT } from '../server/src/core/load.ts';

const dir = join(ROOT, 'cities', CITY.id), pages = readPages(dir), at = cityPages(CITY, dir, '/nowhere', 'https://example.org');
const trail = (n: string, more: Partial<BakedTrail> = {}): BakedTrail => ({ n, km: 1, layer: 'mtb-easy', lines: [[0, 0, 100, 100]], up: 10, down: 20, ...more });

describe('text pages', () => {
  it('links only to web addresses and this site, and escapes the rest', () => {
    expect(rich('see [it](https://a.b/c) & [x](javascript:alert)')).toBe('see <a href="https://a.b/c">it</a> &amp; [x](javascript:alert)');
  });
  it('adds up the pieces of a trail and leaves out what the map lacks', () => {
    const p = { short: 'S', trails: [{ n: 'A', also: ['A1'] }, { n: 'B', level: 'difficult' }, { n: 'Gone' }] } as never;
    const r = rows(p, [trail('A', { sys: 'S' }), trail('A1', { sys: 'S' }), trail('A', { sys: 'Elsewhere', km: 50 }), trail('B', { sys: 'S', layer: 'mtb-unrated', way: [[0, 0, 1, 1]] })]);
    expect(r.map((x) => [x.n, +x.mi.toFixed(2), x.level, x.downhill])).toEqual([['A', 1.24, 'Easy', false], ['B', 0.62, 'Difficult', true]]);
  });
  it('a city without pages answers nothing', () => { if (!pages.length) for (const f of ['robots.txt', 'sitemap.xml', 'trails/coler']) expect(at(f)).toBeUndefined(); });
  it('draws every page without baked trails, and lists each in the sitemap', () => {
    for (const p of pages) {
      const html = at(p.path)!.body;
      expect(html).toContain(`<link rel="canonical" href="https://example.org/${p.path}">`); expect(html).not.toContain('undefined');
      expect(at('sitemap.xml')!.body).toContain(`<loc>https://example.org/${p.path}</loc>`);
      expect(CITY.places?.some((v) => v[0] === p.view), p.view).toBe(true);
      expect(p.description.length).toBeLessThan(200); expect(p.title.length).toBeLessThan(60);
    }
  });
  it('links from About only to pages there are', () => { for (const [, u] of CITY.text?.guides ?? []) expect(pages.map((p) => `/${p.path}`)).toContain(u); });
});
