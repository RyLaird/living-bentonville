import * as THREE from 'three';
import { COMMON_FRAG, U } from '../engine/env.ts';
import type { Grounds, Spot2 } from './agenda.ts';
import { Folk } from './figures.ts';
import { course, pumpTrack } from './jumps.ts';
import type { Ride } from './jumps.ts';
import { Stroll, crowd } from './stroll.ts';

/**
 * A bike festival's grounds, drawn in 3D from a layout in the city's events.json: bunting round the edge, rows of vendor
 * tents, striped marquees, a stage, a giant wheel for a gateway, a line of dirt jumps and a pump track. Riders go round both,
 * and people stroll the aisles, look at the tents and watch.
 * Made in the spirit of the event, somewhat larger than life so it reads from above. The grounds are one mesh, lit and shadowed
 * as the city is, built the first time it is shown; the people are the same figures as on the town square (figures.ts).
 */
type V = [number, number, number];
const lin = (h: string): V => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const PAL = ['#c4512d', '#e3a62f', '#2c7f78', '#f4efe1', '#7a3350'].map(lin), CREAM = lin('#f4efe1'), WOOD = lin('#8a6a45'), PLANK = lin('#a5825a'), DARK = lin('#22201d');
const DIRT = { top: lin('#c9a67c'), edge: lin('#b38a5f'), side: lin('#93785a'), foot: lin('#765c44') };
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** hand-shaped dirt: a little unevenness, the same every time */
const lump = (a: number, b: number) => 0.5 + 0.25 * Math.sin(a * 2.1 + b * 1.3) + 0.25 * Math.sin(a * 0.9 - b * 2.7);
export const inside = (poly: Spot2[], x: number, z: number) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) r = !r; } return r; };

/** Triangles being gathered, with a colour, a normal and how much each lights up after dark. */
class Shape {
  p: number[] = []; c: number[] = []; n: number[] = []; g: number[] = []; glow = 0;
  constructor(private h: (x: number, z: number) => number) {}
  on(x: number, z: number, y = 0): V { return [x, this.h(x, z) + y, z]; }
  private put(v: V, n: V, k: V) { this.p.push(...v); this.n.push(...n); this.c.push(...k); this.g.push(this.glow); }
  tri(a: V, b: V, c: V, k: V) { const n = unit(cross(sub(b, a), sub(c, a))); this.put(a, n, k); this.put(b, n, k); this.put(c, n, k); }
  quad(a: V, b: V, c: V, d: V, k: V) { this.tri(a, b, c, k); this.tri(a, c, d, k); }
  /** a smooth surface through rows of points; `loop` joins the last row to the first */
  sheet(G: V[][], K: V[][], loop = false) {
    const n = G.length, m = G[0].length, N = G.map((r, i) => r.map((_, j) => unit(cross(sub(G[loop ? (i + 1) % (n - 1) : Math.min(n - 1, i + 1)][j], G[loop ? (i + n - 2) % (n - 1) : Math.max(0, i - 1)][j]), sub(r[Math.min(m - 1, j + 1)], r[Math.max(0, j - 1)])))));
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) this.put(G[a][b], N[a][b], K[a][b]);
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, k: V, turn = 0) {
    const c = Math.cos(turn), s = Math.sin(turn), q = (u: number, v: number, t: number): V => [x + u * c - t * s, y + v, z + u * s + t * c], a = w / 2, b = d / 2;
    const v = [q(-a, 0, -b), q(a, 0, -b), q(a, 0, b), q(-a, 0, b), q(-a, h, -b), q(a, h, -b), q(a, h, b), q(-a, h, b)]; for (const f of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) this.quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], k);
  }
  /** a straight bar between two points */
  rod(a: V, b: V, w: number, k: V) {
    const n = unit(sub(b, a)), s = unit(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(n, s), at = (o: V, i: number, j: number): V => [o[0] + ((s[0] * i + t[0] * j) * w) / 2, o[1] + ((s[1] * i + t[1] * j) * w) / 2, o[2] + ((s[2] * i + t[2] * j) * w) / 2];
    const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]]; for (let i = 0; i < 4; i++) { const [p, q] = c[i], [r, u] = c[(i + 1) % 4]; this.quad(at(a, p, q), at(a, r, u), at(b, r, u), at(b, p, q), k); }
  }
  ring(at: (r: number, t: number) => V, r: number, w: number, k: V, n = 16) { for (let i = 0; i < n; i++) this.rod(at(r, (i / n) * 2 * Math.PI), at(r, ((i + 1) / n) * 2 * Math.PI), w, k); }
  /** Shaped dirt along a line: a flat riding surface `half` wide each side, `y(t)` high, with steep straight sides. `bank` lifts the outer edge. Returns its two end sections. */
  dirt(line: (t: number) => Spot2, y: (t: number) => number, steps: number, half: number, o: { loop?: boolean; bank?: (t: number) => number } = {}) {
    const T: V[][] = [], TK: V[][] = [], S: V[][][] = [[], []], SK: V[][][] = [[], []];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = line(t), q = line(t + 0.002), r = line(t - 0.002), d = unit([q[0] - r[0], 0, q[1] - r[1]]), h = Math.max(0.06, y(t)), bank = o.bank?.(t) ?? 0, at = (u: number): Spot2 => [p[0] - d[2] * u, p[1] + d[0] * u];
      const up = (u: number) => this.on(...at(u), 0.35 + h + bank * Math.max(0, u / half) ** 2), tr: V[] = [], tk: V[] = [];
      for (let j = 0; j <= 6; j++) { const e = j / 3 - 1; tr.push(up(e * half)); tk.push(mix(DIRT.top, DIRT.edge, e * e * 0.8 + lump(t * steps * 0.35, j) * 0.25)); } T.push(tr); TK.push(tk);
      [-1, 1].forEach((s, k) => { const a = up(s * half), run = (h + (s > 0 ? bank : 0)) * 0.42 + 0.35, r2: V[] = [], k2: V[] = []; for (let m = 0; m <= 3; m++) { const f = m / 3, jig = m % 3 ? (lump(t * steps * 0.9, m * 3) - 0.5) * 0.28 : 0, [x, z] = at(s * (half + run * f + jig)), g = this.h(x, z) - 0.1; r2.push([x, a[1] + (g - a[1]) * f, z]); k2.push(mix(DIRT.side, DIRT.foot, f * 0.7 + lump(t * steps * 0.6, m * 2) * 0.3)); } S[k].push(r2); SK[k].push(k2); });
    }
    this.sheet(T, TK, o.loop); this.sheet(S[0], SK[0], o.loop); this.sheet(S[1], SK[1], o.loop); return { first: [S[0][0], T[0], S[1][0]], last: [S[0][steps], T[steps], S[1][steps]] };
  }
  /** The steep face at the end of a ramp, from its lip to the ground, leaning out by `out` [x, z]. */
  face(E: V[][], out: Spot2) {
    const L = E[1], n = L.length - 1, across = unit(sub(L[n], L[0])), G: V[][] = [], K: V[][] = [];
    for (let m = 0; m <= 4; m++) { const f = m / 4; G.push(L.map((a, j) => { const ex = (j / n - 0.5) * 2 * (a[1] - this.h(a[0], a[2])) * 0.42 * f, r = m % 4 ? (lump(j * 1.7, m * 2) - 0.5) * 0.3 : 0, x = a[0] + across[0] * ex + out[0] * (f + r), z = a[2] + across[2] * ex + out[1] * (f + r), g = this.h(x, z) - 0.1; return [x, a[1] + (g - a[1]) * f, z] as V; })); K.push(L.map(() => mix(DIRT.side, DIRT.foot, 0.25 + f * 0.6))); }
    this.sheet(G, K); for (const s of [0, 2]) this.tri(E[s][0], E[s][3], G[4][s ? n : 0], mix(DIRT.side, DIRT.foot, 0.5));
  }
}

function bunting(s: Shape, edge: Spot2[]) {
  let n = 0; edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 16)), at = (t: number) => s.on(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), sag = (t: number) => 7.1 - 7 * t * (1 - t);
    for (let j = 0; j < k; j++) { const p = at(j / k); s.box(...p, 0.7, 7.5, 0.7, CREAM); for (let m = 0; m < 6; m++) { const u = m / 6 + 0.02, v = (m + 1) / 6 - 0.02, c = at((j + u) / k), d = at((j + v) / k); c[1] += sag(u); d[1] += sag(v); s.tri(c, d, [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2 - 2.3, (c[2] + d[2]) / 2], PAL[n++ % 5]); } }
  });
}
function tent(s: Shape, x: number, z: number, size: number, k: V, turn = 0) {
  const g = s.on(x, z)[1], a = size / 2, hh = size * 0.42 + 0.9, c0 = Math.cos(turn), s0 = Math.sin(turn), q = (i: number, j: number, y: number): V => [x + i * c0 - j * s0, g + y, z + i * s0 + j * c0], c = [[-a, -a], [a, -a], [a, a], [-a, a]], top = q(0, 0, hh + size * 0.42);
  for (const [i, j] of c) s.rod(q(i * 0.93, j * 0.93, 0), q(i * 0.93, j * 0.93, hh), 0.28, CREAM); s.box(x, g, z, size * 0.6, 1, size * 0.25, WOOD, turn);
  s.glow = 0.5; for (let i = 0; i < 4; i++) { const A = q(c[i][0], c[i][1], hh), e = c[(i + 1) % 4], B = q(e[0], e[1], hh); s.tri(A, B, top, i % 2 ? k : mix(k, [0.4, 0.4, 0.4], 0.18)); s.quad([A[0], A[1] - 0.6, A[2]], [B[0], B[1] - 0.6, B[2]], B, A, CREAM); } s.glow = 0;
}
/** a big striped tent, its cloth drawn up to a row of poles */
function marquee(s: Shape, [x, z]: Spot2, w: number, l: number, peaks: number, k: V) {
  const g = s.on(x, z)[1], eave = 4.6, NX = 20, NZ = Math.round((l / w) * 20) + 4, G: V[][] = [], K: V[][] = [], ps = Array.from({ length: peaks }, (_, i) => -l / 2 + (l * (i + 0.5)) / peaks);
  for (let i = 0; i <= NZ; i++) { const r: V[] = [], q: V[] = []; for (let j = 0; j <= NX; j++) { const u = (j / NX - 0.5) * w, v = (i / NZ - 0.5) * l; let y = 0; for (const p of ps) y = Math.max(y, Math.max(0, 1 - Math.hypot(u, (v - p) * 1.05) / (w * 0.62)) ** 1.7 * 9); const e = ss(0, 0.22, Math.min(0.5 - Math.abs(j / NX - 0.5), 0.5 - Math.abs(i / NZ - 0.5)) * 2); r.push([x + u, g + eave + y + 1.3 * e, z + v]); q.push(Math.floor((i / NZ) * peaks * 6) % 2 ? k : CREAM); } G.push(r); K.push(q); }
  s.glow = 0.5; s.sheet(G, K); s.glow = 0;
  for (const e of [-1, 1]) for (let i = 0; i <= peaks * 2; i++) { const v = (i / (peaks * 2) - 0.5) * l, top: V = [x + (e * w) / 2, g + eave, z + v]; s.rod([top[0], g, top[2]], top, 0.35, CREAM); s.rod([top[0] + e * 2.6, g, top[2]], top, 0.12, CREAM); }
  ps.forEach((p, i) => { s.rod([x, g, z + p], [x, g + 17, z + p], 0.35, WOOD); s.tri([x, g + 17, z + p], [x, g + 15.4, z + p], [x + 3, g + 16.2, z + p], PAL[(i + 1) % 5]); });
  for (let i = 0; i < peaks * 3; i++) s.box(x + (i % 2 ? 4 : -4), g, z - l / 2 + (l * (i + 0.5)) / (peaks * 3), 5, 1, 1.6, WOOD);
}
function stage(s: Shape, [x, z]: Spot2) {
  const g = s.on(x, z)[1]; s.box(x, g, z, 30, 2, 14, WOOD); for (const i of [-15, 15]) for (const j of [-7, 7]) s.box(x + i, g, z + j, 1, 14, 1, DARK); s.glow = 0.9; s.box(x, g + 2, z + 6.5, 29, 11, 0.6, PAL[4]); s.glow = 0.4;
  for (let i = 0; i < 10; i++) { const a = x - 16 + i * 3.2; s.quad([a, g + 13.5, z - 9], [a + 3.2, g + 13.5, z - 9], [a + 3.2, g + 16.5, z + 8], [a, g + 16.5, z + 8], PAL[i % 2]); } s.glow = 0; for (const i of [-18, 18]) s.box(x + i, g, z - 6, 3, 8, 3, DARK);
}
function wheel(s: Shape, [x, z]: Spot2) {
  const g = s.on(x, z)[1], y = g + 13, at = (r: number, t: number): V => [x + r * Math.cos(t), y + r * Math.sin(t), z]; s.ring(at, 12, 2, DARK, 40); s.ring(at, 10.5, 0.8, PAL[1], 40);
  for (let i = 0; i < 20; i++) s.rod([x, y, z], at(10.5, (i / 20) * 2 * Math.PI), 0.25, CREAM); s.box(x, y - 1.3, z, 2.6, 2.6, 2.6, PAL[0]); for (const e of [-1, 1]) s.rod([x + e * 7, g, z + 3], [x, y, z + 1.5], 0.9, PAL[0]);
}
/** A wooden start tower, then jump after jump: a curved takeoff with a steep lip, a gap of grass, a long sloped landing. */
function jumps(s: Shape, J: NonNullable<Grounds['jumps']>) {
  const C = course(J), { at, each, take, gap, land, START } = C, [dx, dz] = C.dir, [x0, z0] = J.from, run = (a: number, b: number) => (t: number) => at(a + (b - a) * t), W = 2.5;
  for (let j = 0; j < J.n; j++) {
    const a = START + j * each, b = a + take + gap; s.face(s.dirt(run(a, a + take), (t) => C.takeoff(j, t), 26, W).last, C.dir); s.face(s.dirt(run(b, b + land), (t) => C.landing(j, t), 30, W + 0.35).first, [-1.5 * dx, -1.5 * dz]);
    if (j < J.n - 1) s.dirt(run(b + land - 0.5, a + each + 0.5), () => 0.12, 4, W * 1.05);
    for (let i = 1; i < 10; i++) { const p = s.on(...at(a + take + ((gap + 2) * i) / 10), C.fly(j, i / 10) + 1.1); s.box(p[0], p[1], p[2], 0.28, 0.28, 0.28, CREAM); }
  }
  const H = C.DECK, w = 2.7, g = s.on(x0, z0)[1], deck = (m: number, side: number, y: number): V => { const p = at(m, side); return [p[0], y, p[1]]; }, post = (m: number, e: number, y: number) => s.rod(s.on(...at(m, e), -0.2), deck(m, e, y), 0.32, WOOD);
  s.quad(deck(-3.5, -w, g + H), deck(3.5, -w, g + H), deck(3.5, w, g + H), deck(-3.5, w, g + H), PLANK);
  for (const e of [-w + 0.2, w - 0.2]) { for (const m of [-3.2, 0, 3.2]) post(m, e, g + H + (m < 3 ? 2.2 : 4)); s.rod(deck(-3.2, e, g), deck(3.2, e, g + H - 0.4), 0.22, WOOD); s.rod(deck(-3.2, e, g + H + 2), deck(0, e, g + H + 2), 0.22, WOOD); } s.rod(deck(3, -w, g + H + 3.6), deck(3, w, g + H + 3.6), 0.9, PAL[0]);
  const R = C.RAMP, N = 32;
  for (let i = 0; i < N; i++) { const q = (t: number, e: number, y = 0) => { const p = at(3.5 + R * t, e); return s.on(p[0], p[1], 0.25 + C.slope(t) + y); }, a = i / N, b = (i + 1) / N; s.quad(q(a, -w), q(a, w), q(b, w), q(b, -w), i % 2 ? WOOD : PLANK); for (const e of [-w, w]) { s.quad(q(a, e), q(a, e, -0.4), q(b, e, -0.4), q(b, e), WOOD); if (i % 5 === 0 && i < 24) s.rod(s.on(...at(3.5 + R * a, e)), q(a, e), 0.28, WOOD); } }
  s.dirt(run(START - 5, START + 1), () => 0.12, 4, W);
}
function pump(s: Shape, P: NonNullable<Grounds['pump']>) {
  // going round this way the outside is on the left of travel, where `bank` does not reach: run it backwards
  const T = pumpTrack(P); s.dirt((t) => T.ring(1 - t), T.high, 260, 1.9, { loop: true, bank: (t) => 1.7 * T.end(t) ** 4 }); s.dirt(T.cross, T.crossHigh, 100, 1.7);
}

export interface Stander { x: number; z: number; head: number; seed: number }
/** Those who stand about: some at the vendors' tents, facing them, and the crowds of the layout, each facing its way or any way. */
export function standers(G: Grounds) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out: Stander[] = [], add = (x: number, z: number, head: number) => { if (out.every((o) => Math.hypot(o.x - x, o.z - z) > 0.85)) out.push({ x, z, head, seed: rnd() }); };
  for (const t of stalls(G)) if (rnd() < 0.55) for (let i = rnd() < 0.35 ? 2 : 1, a = (rnd() - 0.5) * t.size * 0.5; i--; a += 0.95) { const far = t.size / 2 + 0.55 + rnd() * 0.3, x = t.x + t.in[0] * far - t.in[1] * a, z = t.z + t.in[1] * far + t.in[0] * a; add(x, z, Math.atan2(-t.in[0], -t.in[1]) + (rnd() - 0.5) * 0.5); }
  for (const [x, z, w, d, k, to] of G.crowd ?? []) for (let i = 0; i < k; i++) add(x + rnd() * w, z + rnd() * d, to == null ? rnd() * 6.283 : Math.PI - (to * Math.PI) / 180 + (rnd() - 0.5) * 0.7);
  return out;
}
/** the vendors' tents along the rows; `in` points from a tent to its aisle */
function stalls(G: Grounds) {
  const out: { x: number; z: number; size: number; in: Spot2; turn: number; side: number }[] = [];
  for (const r of G.rows ?? []) { const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L; for (let t = r.step / 2; t <= L - r.step / 3; t += r.step) for (const o of [-1, 1]) out.push({ x: r.a[0] + dx * t - dz * r.off * o, z: r.a[1] + dz * t + dx * r.off * o, size: r.size, in: [dz * o, -dx * o], turn: Math.atan2(dz, dx), side: o }); }
  return out;
}

/** The layout as triangles: split from the drawing so it can be tested without a screen. */
export function shapeOf(G: Grounds, h: (x: number, z: number) => number) {
  const s = new Shape(h); let n = 0; bunting(s, G.edge);
  for (const t of stalls(G)) tent(s, t.x, t.z, t.size, PAL[(n++ * 3 + (t.side > 0 ? 1 : 0)) % 5], t.turn);
  (G.tents ?? []).forEach(([x, z, size], i) => tent(s, x, z, size, PAL[(i * 2 + 1) % 5])); for (const m of G.marquees ?? []) marquee(s, m.at, m.w, m.l, m.peaks, PAL[m.color % 5]);
  if (G.stage) stage(s, G.stage); if (G.wheel) wheel(s, G.wheel); if (G.jumps) jumps(s, G.jumps); if (G.pump) pump(s, G.pump);
  // the trodden ground inside the edge, as a thin sheet
  const ground: number[] = [], xs = G.edge.map((p) => p[0]), zs = G.edge.map((p) => p[1]), C = 2, at = (x: number, z: number) => [x, h(x, z) + 0.45, z];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += C) for (let z = Math.min(...zs); z < Math.max(...zs); z += C) if (inside(G.edge, x + C / 2, z + C / 2)) ground.push(...at(x, z), ...at(x, z + C), ...at(x + C, z + C), ...at(x, z), ...at(x + C, z + C), ...at(x + C, z));
  return { position: s.p, color: s.c, normal: s.n, glow: s.g, ground };
}

const VERT = 'attribute vec3 col; attribute float glow; varying vec3 vC,vW,vN; varying float vG; void main(){ vC=col; vG=glow; vW=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }';
const FRAG = COMMON_FRAG + 'uniform float uQuiet; varying vec3 vC,vW,vN; varying float vG; void main(){ REFLCLIP\n vec3 N=normalize(vN); if(dot(N,cameraPosition-vW)<0.) N=-N; vec3 k=mix(vC,vec3(dot(vC,vec3(.3,.6,.1)))*.7+vec3(.13,.11,.06),uQuiet*.45); vec3 c=lit(k,N,vW,1.)+k*vec3(1.,.8,.5)*vG*uLamps*(1.-.6*uQuiet); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }';
const PLAIN = 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }';
const JUMPER = 2, SPEED = 5.2;
export class Fest {
  private folk: Folk; private stroll: Stroll; private riders: Stroll; private still: (Stander & { y: number })[]; private course; private pump; private clock = 0; private mid: Spot2;
  private group: THREE.Group; private body: THREE.Mesh; private quiet = { value: 1 };
  constructor(scene: THREE.Scene, casters: THREE.Object3D[], readonly grounds: Grounds, private h: (x: number, z: number) => number) {
    const d = shapeOf(grounds, h), F = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n), g = new THREE.BufferGeometry().setAttribute('position', F(d.position, 3)).setAttribute('normal', F(d.normal, 3)).setAttribute('col', F(d.color, 3)).setAttribute('glow', F(d.glow, 1)), e = new THREE.BufferGeometry().setAttribute('position', F(d.ground, 3));
    this.body = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uQuiet: this.quiet }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })); this.body.userData.depth = new THREE.ShaderMaterial({ vertexShader: PLAIN, fragmentShader: 'void main(){}', side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2 }); this.body.renderOrder = 9; g.computeBoundingSphere();
    const floor = new THREE.Mesh(e, new THREE.ShaderMaterial({ uniforms: { ...U, uQuiet: this.quiet }, vertexShader: 'varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: COMMON_FRAG + 'uniform float uQuiet; varying vec3 vW; void main(){ vec3 c=lit(vec3(.69,.43,.1),vec3(0.,1.,0.),vW,1.); gl_FragColor=vec4(fog(c,vW,cameraPosition),.3-.14*uQuiet); }', transparent: true, depthWrite: false })); floor.renderOrder = 9; e.computeBoundingSphere();
    this.group = new THREE.Group(); this.group.add(floor, this.body); scene.add(this.group); this.group.updateMatrixWorld(true); casters.push(this.body);
    this.stroll = new Stroll(grounds.walkers ?? 0, grounds.walks ?? []); this.riders = new Stroll(grounds.riders ?? 0, grounds.rides ?? [], true); this.still = standers(grounds).map((p) => ({ ...p, y: h(p.x, p.z) + 0.47 })); this.course = grounds.jumps ? course(grounds.jumps) : null; this.pump = grounds.pump ? pumpTrack(grounds.pump) : null;
    this.folk = new Folk(scene, [this.stroll, this.riders], this.still.length, 12, this.quiet); const e2 = grounds.edge; this.mid = [e2.reduce((a, p) => a + p[0], 0) / e2.length, e2.reduce((a, p) => a + p[1], 0) / e2.length];
  }
  /** returns whether anything changed */
  show(on: boolean) { const was = this.group.visible; this.group.visible = this.body.visible = on; return was !== on; }
  /** Moves everyone on. `quiet` eases to the softer look it has while nobody asked about it; `mpp`, metres per pixel, and the view's centre say whether anyone could be made out. */
  frame(dt: number, quiet: boolean, mpp: number, x: number, z: number, hour: number, rain: number) {
    const q = this.quiet, to = quiet ? 1 : 0; q.value += (to - q.value) * (1 - Math.exp(-dt * 4));
    const near = this.group.visible && mpp < 4 && Math.hypot(x - this.mid[0], z - this.mid[1]) < 600 + mpp * 1500; this.folk.group.visible = near; if (!near) return;
    const big = Math.min(1.6, Math.max(1.3, mpp * 2)), share = Math.max(0.3, crowd(hour)) * (1 - 0.6 * Math.min(1, rain * 2.5)); this.clock += dt; this.stroll.step(dt, share, big / 1.3); this.riders.step(dt, share, big / 1.3); this.folk.walk(big, this.h, 0.47);
    const n = Math.round(this.still.length * share); this.still.forEach((p, i) => { if ((i * 7) % this.still.length < n) this.folk.person.add(p.x, p.y, p.z, p.head + 0.25 * Math.sin(this.clock * 0.35 + p.seed * 40), 0, 0, (0.92 + 0.16 * p.seed) * big, p.seed); });
    const s = JUMPER * (big / 1.3), put = (r: Ride, seed: number) => { const g = this.h(r.x, r.z), k = s * r.size; if (k > 0.02) this.folk.jumper.add(r.x, g + r.y, r.z, r.head, 0, 0, k, seed, 'jumper', [r.up, r.air > 0 ? 0.85 : 0, r.lean, r.air]); };
    // riders follow each other down the line, and each comes round again
    if (this.course) { const C = this.course, N = 5, every = (C.time + 1) / N; for (let i = 0; i < N; i++) { const t = this.clock + i * every, lap = Math.floor(t / (N * every)), now = t % (N * every); if (now < C.time) put(C.run(now, s, (i + lap) % 3), (i * 0.37 + lap * 0.21 + 0.11) % 1); } }
    if (this.pump) for (let i = 0; i < 4; i++) put(this.pump.ride((this.clock * SPEED) / this.pump.len + i / 4 + 0.03 * Math.sin(i * 5), s * 0.85), (i * 0.29 + 0.17) % 1);
    this.folk.flush();
  }
  has(x: number, z: number) { return this.group.visible && inside(this.grounds.edge, x, z); }
}
