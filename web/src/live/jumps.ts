/**
 * The line of dirt jumps and the pump track at a festival (events.json `grounds`), as shapes to draw and to ride: heights
 * along them, and where a rider is at a given time. No drawing in it, so it can be tested without a screen.
 */
import type { Grounds, Spot2 } from './agenda.ts';
/** a rider's wheels: where, how high over the ground there, and which way; `up` the nose's angle, `lean` to the left, `size` 0 to 1 as one comes and goes, `air` metres between the wheels and what is below */
export interface Ride { x: number; z: number; y: number; head: number; up: number; lean: number; size: number; air: number }
const DECK = 9, START = 31, RAMP = START - 6, TOP = 0.35, ARC = 11, WHEEL = 0.54;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** A wooden start tower with a ramp, then `n` jumps, each a takeoff, a gap and a landing. Distances `m` run from the tower. */
export function course(J: NonNullable<Grounds['jumps']>) {
  const [x0, z0] = J.from, len = Math.hypot(J.to[0] - x0, J.to[1] - z0), dx = (J.to[0] - x0) / len, dz = (J.to[1] - z0) / len, each = (len - START) / J.n, take = each * 0.28, gap = each * 0.22, land = each * 0.37;
  const at = (m: number, side = 0): Spot2 => [x0 + dx * m - dz * side, z0 + dz * m + dx * side], high = (j: number) => 4.2 + j * 0.5;
  const slope = (t: number) => DECK * (t < 0.75 ? 1 - (t / 0.75) * 0.9 : 0.1 * ((1 - t) / 0.25) ** 1.5), takeoff = (j: number, t: number) => high(j) * t ** 1.9, landing = (j: number, t: number) => high(j) * 0.92 * (t < 0.1 ? 1 - 0.03 * (1 - t / 0.1) : t < 0.78 ? 1 - (t - 0.1) / 0.9 : (1 - 0.68 / 0.9) * (Math.max(0, 1 - t) / 0.22) ** 1.7);
  /** the wheels' way through the air, from the lip to just past the top of the landing */
  const fly = (j: number, t: number) => high(j) + (landing(j, 2 / land) - high(j)) * t + ARC * t * (1 - t);
  /** height of the wheels over the ground, and how far they are off the dirt */
  const ride = (m: number): { y: number; air: number } => {
    if (m < 3.5) return { y: DECK, air: 0 }; if (m < 3.5 + RAMP) return { y: 0.25 + slope((m - 3.5) / RAMP), air: 0 };
    const j = Math.floor((m - START) / each), u = m - START - j * each; if (j < 0 || j >= J.n) return { y: TOP + 0.12, air: 0 };
    if (u < take) return { y: TOP + Math.max(0.06, takeoff(j, u / take)), air: 0 };
    if (u < take + gap + 2) { const y = TOP + fly(j, (u - take) / (gap + 2)); return { y, air: u < take + gap ? y : y - TOP - landing(j, (u - take - gap) / land) }; }
    return { y: TOP + Math.max(0.12, landing(j, (u - take - gap) / land)), air: 0 };
  };
  // one run, timed: a pause on the deck, then as quick as the drop so far makes it, never slow
  const STEP = 0.05, WAIT = 1.6, end = START + J.n * each + 2, way = [0]; for (let m = 0; m < end;) { const r = ride(m), v = r.air > 0 ? clamp(Math.sqrt(19.6 * (DECK + 2 - high(0))), 7, 10) : m < 3.5 ? 1.2 + m : clamp(Math.sqrt(19.6 * Math.max(0, DECK + 2 - r.y)), 4, 11); way.push((m += v * STEP)); }
  const time = WAIT + way.length * STEP, head = Math.atan2(dx, dz);
  /** A rider `t` seconds into the run, drawn `big` times life size; `trick` 1 is a backflip over the last jump, 2 a lean in the air. */
  const run = (t: number, big: number, trick = 0): Ride => {
    const i = clamp((t - WAIT) / STEP, 0, way.length - 1.001), k = Math.floor(i), m = way[k] + (way[k + 1] - way[k]) * (i - k), r = ride(m), w = WHEEL * big, j = Math.floor((m - START) / each), f = r.air > 0 ? clamp((m - START - j * each - take) / (gap + 2), 0, 1) : 0, a = ride(Math.max(0, m - w)).y, b = ride(m + w).y;
    let up = Math.atan2(b - a, 2 * w) * (1 - 0.35 * Math.sin(f * Math.PI)), lean = 0; if (trick === 1 && j === J.n - 1) up += 2 * Math.PI * smooth((f - 0.08) / 0.8); if (trick === 2 && f) lean = 0.5 * Math.sin(f * Math.PI) * (j % 2 ? 1 : -1);
    const [x, z] = at(m); return { x, z, y: r.y, head, up, lean, air: r.air, size: smooth(t / 0.7) * smooth((time - t) / 0.7) };
  };
  return { at, dir: [dx, dz] as Spot2, len, each, take, gap, land, high, slope, takeoff, landing, fly, run, time, n: J.n, START, RAMP, DECK };
}

/** Low rollers round a loop with banked ends, and a line across the middle. `t` runs once round from 0 to 1. */
export function pumpTrack(P: NonNullable<Grounds['pump']>) {
  const [cx, cz] = P.at, T = 2 * Math.PI, ring = (t: number): Spot2 => { const a = -t * T, r = 1 + 0.16 * Math.cos(2 * a); return [cx + P.rx * r * Math.cos(a), cz + P.rz * r * Math.sin(a)]; }, end = (t: number) => Math.abs(Math.sin(t * T)), high = (t: number) => 0.55 + (1 - end(t) ** 6) * (0.5 + 0.5 * Math.cos(t * T * 14));
  const cross = (t: number): Spot2 => [cx + 5 * Math.sin(t * T), cz + P.rz * 0.84 * (2 * t - 1)], crossHigh = (t: number) => 1 - 0.5 * Math.cos(t * T * 6);
  const seg = (a: number, b: number) => { const p = ring(a), q = ring(b); return Math.hypot(q[0] - p[0], q[1] - p[1]); }; let len = 0; for (let i = 0; i < 100; i++) len += seg(i / 100, (i + 1) / 100);
  const ride = (t: number, big: number): Ride => {
    const w = (WHEEL * big) / len, p = ring(t), f = ring(t + w), b = ring(t - w), h = Math.atan2(f[0] - b[0], f[1] - b[1]), g = ring(t + w * 3); let bend = Math.atan2(g[0] - p[0], g[1] - p[1]) - h; bend -= T * Math.round(bend / T);
    return { x: p[0], z: p[1], y: TOP + high(t), head: h, up: Math.atan2(high(t + w) - high(t - w), 2 * WHEEL * big), lean: clamp(bend * 1.6, -0.45, 0.45), size: 1, air: 0 };
  };
  return { ring, end, high, cross, crossHigh, len, ride };
}
