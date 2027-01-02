import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { City, Square } from '../shared/city.ts';
import { Stroll, crowd } from '../web/src/live/stroll.ts';

const SQ = (JSON.parse(readFileSync('cities/bentonville/city.json', 'utf8')) as City).square!;
const off = (sq: Square, x: number, z: number) => Math.min(...sq.walks.flatMap((w) => w.paths).flatMap((p) => p.slice(1).map((b, i) => { const a = p[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); })));
test('everyone stays on the paths of their own block, and keeps moving', () => {
  const s = new Stroll(SQ.walkers, SQ.walks), far = s.parties.map(() => 0); expect(s.parties.length).toBe(SQ.walkers); for (let i = 0; i < 20; i++) s.step(0.1, 1);
  for (let i = 0; i < 3000; i++) { const was = s.parties.map((p) => [p.x, p.z, p.out]); s.step(0.1, 1); s.parties.forEach((p, k) => { const d = Math.hypot(p.x - was[k][0], p.z - was[k][1]); if (was[k][2] && p.out) { expect(d).toBeLessThan(0.6); far[k] += d; } if (i % 50 === 0) expect(off(SQ, p.x, p.z)).toBeLessThan(0.01); }); }
  expect(Math.min(...far)).toBeGreaterThan(40);
});
test('the paths round the fountain join up: one block has no stray piece', () => {
  for (const w of [...SQ.walks, ...SQ.rides!]) { const s = new Stroll(0, [w]), seen = new Set([0]); for (let n = -1; n !== seen.size; ) { n = seen.size; for (const l of s.links) if (seen.has(l.a) || seen.has(l.b)) { seen.add(l.a); seen.add(l.b); } } expect(seen.size).toBe(new Set(s.links.flatMap((l) => [l.a, l.b])).size); }
});
test('a crowd by day, a few at night, none when nobody is wanted', () => {
  expect(crowd(12)).toBeGreaterThan(0.9); expect(crowd(3)).toBeLessThan(0.1); expect(crowd(23.99)).toBeCloseTo(crowd(0), 1);
  const s = new Stroll(SQ.walkers, SQ.walks); for (let i = 0; i < 20; i++) s.step(0.1, 1); expect(s.parties.every((p) => p.out === 1 || p.leaving)).toBe(true); for (let i = 0; i < 20; i++) s.step(0.1, 0); expect(s.parties.every((p) => p.out === 0)).toBe(true);
});
test('a bike always has its rider, riding alone and faster than anyone walks', () => {
  const walk = new Stroll(SQ.walkers, SQ.walks), ride = new Stroll(SQ.riders!, SQ.rides!, true);
  expect(walk.parties.flatMap((p) => p.members).some((m) => m.kind === 'bike')).toBe(false); expect(walk.parties.some((p) => p.members.some((m) => m.kind === 'dog'))).toBe(true);
  expect(ride.parties.length).toBe(SQ.riders); expect(ride.parties.every((p) => p.members.length === 1 && p.members[0].kind === 'bike')).toBe(true); expect(Math.min(...ride.parties.map((p) => p.pace))).toBeGreaterThan(Math.max(...walk.parties.map((p) => p.pace)));
});
