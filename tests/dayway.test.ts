import { describe, expect, it } from 'vitest';
import { gist, times, told, wayOf, type DayAsk } from '../web/src/live/dayway.ts';
import { Router, type RideFile } from '../web/src/live/router.ts';

/** A made-up town: quiet streets 200 m apart in a 6 by 6 grid, each row and column named, with a system of dirt trails on the grid north of it. */
function town(): RideFile {
  const W = 6, H = 12, S = 2000, names = ['', 'Creek Loop'], f: RideFile = { v: 1, names, systems: ['', 'North Woods'], nodes: [], a: [], b: [], kind: [], imba: [], one: [], name: [], sys: [], len: [], up: [], down: [], pts: [] };
  const id = (n: string) => { let i = names.indexOf(n); if (i < 0) i = names.push(n) - 1; return i; }; let px = 0, pn = 0, u = 0; for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { f.nodes.push(c * S - px, r * S - pn); px = c * S; pn = r * S; }
  const add = (a: number, b: number, dirt: boolean, n: string) => { f.a.push(a - u); u = a; f.b.push(b - a); f.kind.push(dirt ? 0 : 3); f.imba.push(dirt ? 2 : -1); f.one.push(0); f.name.push(dirt ? 1 : id(n)); f.sys.push(dirt ? 1 : 0); f.len.push(200); f.up.push(0); f.down.push(0); f.pts.push([]); };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = r * W + c; if (c + 1 < W) add(i, i + 1, r >= 6, `Row ${r}`); if (r + 1 < H) add(i, i + W, r >= 6, `Avenue ${c}`); }
  return f;
}
const R = new Router(town()), plan = async (a: Parameters<Router['plan']>[0]) => R.plan(a), day = (o: Partial<DayAsk> = {}): DayAsk => ({ stops: [{ x: 0, n: 0 }, { x: 1000, n: 0 }, { x: 0, n: 400 }], sys: 'North Woods', m: 12000, max: 2, ...o });

describe('the way through a dealt day', () => {
  it('rides from stop to stop, the first time in the system chosen', async () => {
    const w = (await wayOf(day(), plan))!; expect(w.parts.map((p) => [p.from, p.to, p.car])).toEqual([[0, 1, false], [1, 2, false]]); expect(w.longer).toBe(false);
    const [a, b] = w.parts.map((p) => p.legs.flatMap((l) => l.line)); expect([a.slice(0, 2), a.slice(-2), b.slice(0, 2), b.slice(-2)]).toEqual([[0, 0], [1000, 0], [1000, 0], [0, 400]]);
    expect(told(w.parts[0].legs).some((x) => x.n === 'Creek Loop')).toBe(true); expect(told(w.parts[0].legs).some((x) => /Row|Avenue/.test(x.n))).toBe(true); const t = times(w); expect(t[0]).toBe(0); expect(t[2]!).toBeGreaterThan(t[1]! + 45);
  });
  it('makes a ride long enough to reach the trails, and says so', async () => { const w = (await wayOf(day({ m: 1500 }), plan))!; expect(w.longer).toBe(true); expect(w.parts[0].legs[0].kinds[0]).toBeGreaterThan(0); });
  it('starts and ends at the car when driving, and leaves out a missing stop', async () => {
    const w = (await wayOf(day({ drive: true, head: { x: 400, n: 1200 }, stops: [{ x: 9000, n: 9000 }, null, { x: 9000, n: 0 }] }), plan))!; expect(w.parts.map((p) => [p.from, p.to, p.car])).toEqual([[0, -1, true], [-1, -1, false], [-1, 2, true]]);
    const l = w.parts[1].legs.flatMap((q) => q.line); expect([l.slice(0, 2), l.slice(-2)]).toEqual([[400, 1200], [400, 1200]]); expect((await wayOf(day({ stops: [{ x: 0, n: 0 }, null, { x: 0, n: 400 }] }), plan))!.parts).toHaveLength(1);
  });
  it('rides out to a system far off, then rides in it, then comes back', async () => {
    const far = await wayOf(day({ stops: [{ x: 1000, n: -2000 }, { x: 0, n: 0 }, null], head: { x: 0, n: 1200 } }), async (a) => R.plan({ ...a, start: { x: 1000, n: 0 } })); const l = far!.parts[0].legs; expect(l.map((q) => q.ride)).toEqual([false, true]); expect(l[0].line.slice(-2)).toEqual([0, 1200]); expect(l[1].line.slice(-2)).toEqual([0, 0]); expect(l[1].kinds[0]).toBeGreaterThan(3000);
  });
  it('gives no way where there is none', async () => { expect(await wayOf(day({ sys: 'Elsewhere' }), plan)).toBeNull(); expect(await wayOf(day({ stops: [null, null, null] }), plan)).toBeNull(); });
  it('takes the ways local riders prefer', () => {
    const go = (favor?: string[]) => R.plan({ start: { x: 0, n: 0 }, back: false, prefs: { max: 2, on: 'dirt', pace: 1, favor }, steps: [{ t: 'stop', options: [{ x: 1000, n: 1000 }] }] }).legs[0].ways.map((w) => w.n);
    expect(go(['Avenue 3', 'Row 2'])).toEqual(expect.arrayContaining(['Avenue 3'])); expect(go(['Row 4'])).toContain('Row 4');
  });
  it('tells the longest ways in the order ridden', () => expect(gist([{ n: 'A', k: 0, imba: 1, sys: '', m: 50 }, { n: 'B', k: 0, imba: 1, sys: '', m: 900 }, { n: '', k: 3, imba: -2, sys: '', m: 2000 }, { n: 'C', k: 1, imba: -2, sys: '', m: 700 }], 2)).toEqual(['B', 'C']));
});
