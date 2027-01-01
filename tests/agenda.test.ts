import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { agenda, season, span, type AgendaFile } from '../web/src/live/agenda.ts';
import { inside, shapeOf } from '../web/src/live/fest.ts';

const F: AgendaFile = {
  rides: [{ id: 'mon', n: 'Mon', day: 'mon', time: '18:30', months: [4, 10] }, { id: 'fri', n: 'Fri', day: 'fri', time: '18:00' }, { id: 'wed', n: 'Wed', day: 'wed' }, { id: 'held', n: 'Held', day: 'fri', hold: true }],
  events: [{ id: 'fest', n: 'Fest', from: '2027-09-24', to: '2027-09-26' }, { id: 'race', n: 'Race', from: '2027-05-08' }],
};
const get = (d: string, m = 540) => Object.fromEntries(agenda(F, d, m).map((i) => [i.id, i]));
test('a ride is today until an hour after it starts, then a week away', () => {
  expect(get('2027-01-01').fri).toMatchObject({ days: 0, today: true, tag: ['FRI'] });
  expect(get('2027-01-01', 19 * 60).fri.today).toBe(true); expect(get('2027-01-01', 19 * 60 + 1).fri).toMatchObject({ days: 7, today: false });
  expect(get('2027-01-01').wed.days).toBe(5);
});
test('a seasonal ride rests out of season, judged by its next day', () => {
  expect(get('2027-01-04').mon).toMatchObject({ rest: true, today: false }); expect(get('2027-04-05').mon).toMatchObject({ rest: false, today: true });
  expect(get('2027-03-31').mon.rest).toBe(false); expect(get('2027-10-30').mon.rest).toBe(true);
});
test('events run from first to last day, then leave; held entries never show', () => {
  expect(get('2027-09-23').fest).toMatchObject({ days: 1, today: false, tag: ['SEP', '24'] }); expect(get('2027-09-26').fest.today).toBe(true); expect(get('2027-09-27').fest).toBeUndefined();
  expect(get('2027-05-09').race).toBeUndefined(); expect(get('2027-01-01').held).toBeUndefined();
});
test('dates in words', () => {
  expect(span(F.events![0])).toBe('September 24 to 26'); expect(span(F.events![1])).toBe('May 8'); expect(span({ ...F.events![0], from: '2027-09-30', to: '2027-10-02' })).toBe('September 30 to October 2'); expect(season([4, 10])).toBe('April to October');
});

const B = JSON.parse(readFileSync('cities/bentonville/static/events.json', 'utf8')) as AgendaFile;
test('the Bentonville list is well formed', () => {
  const all = [...B.rides!, ...B.events!]; expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
  for (const e of all) { expect(e.url, e.id).toMatch(/^https:\/\//); expect(e.checked, e.id).toMatch(/^\d{4}-\d\d-\d\d$/); expect(e.lat == null, e.id).toBe(e.lon == null); if (e.lat != null) { expect(Math.abs(e.lat - 36.37), e.id).toBeLessThan(0.15); expect(Math.abs(e.lon! + 94.21), e.id).toBeLessThan(0.2); } }
  for (const r of B.rides!) { expect(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']).toContain(r.day); if (r.time) expect(r.time).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/); }
  for (const e of B.events!) { expect(e.from).toMatch(/^\d{4}-\d\d-\d\d$/); if (e.to) expect(e.to >= e.from).toBe(true); if (e.grounds) expect(B.grounds![e.grounds]).toBeDefined(); }
});
test('the festival is drawn inside its grounds, with sound triangles', () => {
  const G = B.grounds!.bikefest, d = shapeOf(G, () => 100), n = d.position.length / 3; expect(d.position.every(Number.isFinite) && d.normal.every(Number.isFinite)).toBe(true);
  expect([d.color.length / 3, d.normal.length / 3, d.glow.length]).toEqual([n, n, n]); expect(n % 3).toBe(0); expect(n).toBeLessThan(400000);
  let out = 0; for (let i = 0; i < n; i++) if (!inside(G.edge, d.position[i * 3], d.position[i * 3 + 2])) out++; expect(out / n).toBeLessThan(0.05); // posts and bunting stand on the edge
});
