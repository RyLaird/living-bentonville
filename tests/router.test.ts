import { describe, expect, it } from 'vitest';
import { Router, type PlanAsk, type RideFile } from '../web/src/live/router.ts';
import { gpx, pack, unpack, valid } from '../web/src/ui/planner.ts';

/** A made-up town: a 6 by 6 grid of quiet streets 200 m apart, with dirt trails on the 6 by 6 grid north of it. */
function town(o: { oneWay?: boolean; imba?: number } = {}): RideFile {
  const W = 6, H = 12, S = 2000, f: RideFile = { v: 1, names: ['', 'Creek Loop', 'Main Street'], systems: ['', 'North Woods'], nodes: [], a: [], b: [], kind: [], imba: [], one: [], name: [], sys: [], len: [], up: [], down: [], pts: [] };
  let px = 0, pn = 0, u = 0; for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { f.nodes.push(c * S - px, r * S - pn); px = c * S; pn = r * S; }
  const add = (a: number, b: number, dirt: boolean, climb: number) => { f.a.push(a - u); u = a; f.b.push(b - a); f.kind.push(dirt ? 0 : 3); f.imba.push(dirt ? o.imba ?? 2 : -1); f.one.push(dirt && o.oneWay ? 1 : 0); f.name.push(dirt ? 1 : 2); f.sys.push(dirt ? 1 : 0); f.len.push(200); f.up.push(climb); f.down.push(0); f.pts.push([]); };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = r * W + c; if (c + 1 < W) add(i, i + 1, r >= 6, 0); if (r + 1 < H) add(i, i + W, r >= 6, 100); }
  return f;
}
const prefs = { max: 2, on: 'dirt' as const, pace: 1 }, start = { x: 0, n: 0 }, ask = (steps: PlanAsk['steps'], p: Partial<PlanAsk['prefs']> = {}): PlanAsk => ({ start, steps, back: true, prefs: { ...prefs, ...p } });

describe('design my ride', () => {
  it('makes a loop of about the length asked for, mostly on trail, back to the start', () => {
    const p = new Router(town()).plan(ask([{ t: 'ride', m: 8000 }])), l = p.legs[0]; expect(p.problem).toBeUndefined(); expect(Math.abs(l.len - 8000)).toBeLessThan(900); expect(l.kinds[0]).toBeGreaterThan(l.len / 2);
    expect(l.line.slice(0, 2)).toEqual([0, 0]); expect(l.line.slice(-2)).toEqual([0, 0]); expect(l.up).toBeCloseTo(l.down); expect(l.trails.map((t) => t.n)).toContain('Creek Loop');
  });
  it('gives the same ride for the same question', () => { const q = ask([{ t: 'ride', m: 8000, alt: 1 }]); expect(new Router(town()).plan(q)).toEqual(new Router(town()).plan(q)); });
  it('takes the nearest stop, or the one picked, and joins the steps up', () => {
    const options = [{ x: 1000, n: 1000 }, { x: 200, n: 0 }], R = new Router(town()), p = R.plan(ask([{ t: 'stop', options }, { t: 'ride', m: 6000 }])); expect(p.picks).toEqual([1, null]); expect(p.legs.map((l) => [l.step, l.ride])).toEqual([[0, false], [1, true]]);
    for (let i = 1; i < p.legs.length; i++) expect(p.legs[i].line.slice(0, 2)).toEqual(p.legs[i - 1].line.slice(-2)); expect(p.legs.at(-1)!.line.slice(-2)).toEqual([0, 0]);
    expect(R.plan(ask([{ t: 'stop', options, pick: 0 }])).picks).toEqual([0]);
  });
  it('never uses a trail harder than allowed', () => { const p = new Router(town({ imba: 3 })).plan(ask([{ t: 'ride', m: 8000 }])); expect(p.problem?.why).toBe('none'); expect(new Router(town({ imba: 3 })).plan(ask([{ t: 'ride', m: 8000 }], { max: 3 })).problem).toBeUndefined(); });
  it('keeps to one-way trails', () => {
    // every trail runs east or north only; streets are the only way back
    const p = new Router(town({ oneWay: true })).plan(ask([{ t: 'ride', m: 8000 }])); expect(p.problem).toBeUndefined();
    let seen = 0; for (const { line: l } of p.legs) for (let i = 2; i < l.length; i += 2) { const dx = l[i] - l[i - 2], dn = l[i + 1] - l[i - 1], trail = dn ? Math.min(l[i + 1], l[i - 1]) >= 1200 : l[i + 1] >= 1200; if (trail) { seen++; expect(dx + dn).toBeGreaterThan(0); } }
    expect(seen).toBeGreaterThan(0);
  });
  it('says how far it would need when the trails are out of reach', () => { const p = new Router(town()).plan(ask([{ t: 'ride', m: 1000, sys: 'North Woods' }])).problem!; expect(p.why).toBe('far'); expect(p.need).toBeGreaterThan(2400); });
});

describe('a shared ride', () => {
  const plan = valid({ v: 1, start: ['Café “Square”', 1, 2], steps: [{ k: 'ride', m: 9000 }, { k: 'coffee', min: 20 }], max: 3, on: 'dirt', pace: 1, back: true, day: '', time: '08:30' })!;
  it('survives the trip through a link', () => expect(unpack(pack(plan))).toEqual(plan));
  it('refuses nonsense and tames the rest', () => { for (const s of ['', 'garbage%%', 'e30', btoa('null')]) expect(unpack(s)).toBeNull(); const p = valid({ v: 1, start: ['x', 0, 0], steps: [{ k: 'constructor' }, { k: 'ride', m: 1e12 }, ...Array(50).fill({ k: 'art' })], max: 99, time: '99:99' })!; expect(p.steps[0].k).toBe('ride'); expect(p.steps[0].m).toBeLessThan(1e5); expect(p.steps.length).toBeLessThan(13); expect([p.max, p.time]).toEqual([2, '09:00']); });
  it('writes names safely into a GPX file', () => { const g = gpx('A & <B>', [[0, 0, 300], [100, 50, 310]], [['Joe\'s', 0, 0]]); expect(g).toContain('A &amp; &lt;B&gt;'); expect(g.match(/<trkpt/g)).toHaveLength(2); expect(g).not.toContain('<B>'); });
});
