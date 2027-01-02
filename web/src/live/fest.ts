import * as THREE from 'three';
import { COMMON_FRAG, U } from '../engine/env.ts';
import type { Grounds, Spot2 } from './agenda.ts';

/**
 * A bike festival's grounds, drawn in 3D from a layout in the city's events.json: bunting round the edge, rows of vendor
 * tents, striped marquees, a stage, a giant wheel for a gateway, a line of dirt jumps and a pump track with riders on them.
 * Made in the spirit of the event, somewhat larger than life so it reads from above. One mesh, lit and shadowed as the
 * city is, built the first time it is shown.
 */
type V = [number, number, number];
const lin = (h: string): V => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const PAL = ['#c4512d', '#e3a62f', '#2c7f78', '#f4efe1', '#7a3350'].map(lin), CREAM = lin('#f4efe1'), WOOD = lin('#8a6a45'), PLANK = lin('#a5825a'), DARK = lin('#22201d'), SKIN = lin('#d9a77f');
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
  /** A rider on a bike: wheels on the ground at (x, y, z), heading along `dir` [x, z], nose up by `pitch`. */
  rider(x: number, y: number, z: number, dir: Spot2, pitch: number, s: number, k: V) {
    const l = Math.hypot(...dir) || 1, dx = dir[0] / l, dz = dir[1] / l, c = Math.cos(pitch), sn = Math.sin(pitch), q = (u: number, v: number, w = 0): V => { const f = (u * c - v * sn) * s; return [x + dx * f - dz * w * s, y + (u * sn + v * c) * s, z + dz * f + dx * w * s]; };
    for (const u of [-1.05, 1.05]) this.ring((r, t) => q(u + r * Math.cos(t), 0.7 + r * Math.sin(t)), 0.68, 0.18 * s, DARK);
    for (const [a, b] of [[[-1.05, 0.7], [-0.1, 0.75]], [[-0.1, 0.75], [-0.4, 1.5]], [[-0.4, 1.5], [0.7, 1.6]], [[-0.1, 0.75], [0.7, 1.5]], [[0.7, 1.8], [1.05, 0.7]], [[-1.05, 0.7], [-0.4, 1.5]]]) this.rod(q(a[0], a[1]), q(b[0], b[1]), 0.15 * s, PAL[1]);
    this.rod(q(0.65, 1.9, -0.5), q(0.65, 1.9, 0.5), 0.13 * s, DARK);
    for (const w of [0.2, -0.2]) { this.rod(q(-0.1, 0.85, w), q(0.15, 1.6, w * 1.2), 0.26 * s, DARK); this.rod(q(0.15, 1.6, w * 1.2), q(-0.55, 2), 0.3 * s, DARK); this.rod(q(0.1, 2.8, w * 1.5), q(0.65, 1.95, w * 2.2), 0.2 * s, k); }
    this.rod(q(-0.55, 2), q(0.15, 2.9), 0.55 * s, k); const h = q(0.4, 3); this.box(h[0], h[1], h[2], 0.6 * s, 0.6 * s, 0.6 * s, CREAM);
  }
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
  const [x0, z0] = J.from, len = Math.hypot(J.to[0] - x0, J.to[1] - z0), dx = (J.to[0] - x0) / len, dz = (J.to[1] - z0) / len, at = (m: number, side = 0): Spot2 => [x0 + dx * m - dz * side, z0 + dz * m + dx * side], run = (a: number, b: number) => (t: number) => at(a + (b - a) * t), dir: Spot2 = [dx, dz];
  const START = 31, each = (len - START) / J.n, W = 2.5, take = each * 0.28, gap = each * 0.22, land = each * 0.37;
  for (let j = 0; j < J.n; j++) {
    const a = START + j * each, h = 4.2 + j * 0.5, lh = h * 0.92, b = a + take + gap; s.face(s.dirt(run(a, a + take), (t) => h * t ** 1.9, 26, W).last, dir);
    s.face(s.dirt(run(b, b + land), (t) => lh * (t < 0.1 ? 1 - 0.03 * (1 - t / 0.1) : t < 0.78 ? 1 - (t - 0.1) / 0.9 : (1 - 0.68 / 0.9) * ((1 - t) / 0.22) ** 1.7), 30, W + 0.35).first, [-1.5 * dx, -1.5 * dz]);
    if (j < J.n - 1) s.dirt(run(b + land - 0.5, a + each + 0.5), () => 0.12, 4, W * 1.05);
    const fly = (t: number) => { const p = at(a + take + (gap + 2) * t); return s.on(p[0], p[1], h * (1 - 0.08 * t) + 1.1 + t * (1 - t) * 15); };
    for (let i = 0; i <= 10; i++) if (!(j % 2) || Math.abs(i / 10 - 0.5) > 0.3) { const p = fly(i / 10); s.box(p[0], p[1] - 0.2, p[2], 0.4, 0.4, 0.4, CREAM); }
    if (j % 2) { const p = fly(0.5); s.rider(p[0], p[1] - 0.9, p[2], dir, j % 4 === 1 ? 0.25 : -0.12, 1.7, PAL[j % 4 === 1 ? 0 : 2]); }
  }
  const H = 9, w = 2.7, g = s.on(x0, z0)[1], deck = (m: number, side: number, y: number): V => { const p = at(m, side); return [p[0], y, p[1]]; }, post = (m: number, e: number, y: number) => s.rod(s.on(...at(m, e), -0.2), deck(m, e, y), 0.32, WOOD);
  s.quad(deck(-3.5, -w, g + H), deck(3.5, -w, g + H), deck(3.5, w, g + H), deck(-3.5, w, g + H), PLANK);
  for (const e of [-w + 0.2, w - 0.2]) { for (const m of [-3.2, 0, 3.2]) post(m, e, g + H + (m < 3 ? 2.2 : 4)); s.rod(deck(-3.2, e, g), deck(3.2, e, g + H - 0.4), 0.22, WOOD); s.rod(deck(-3.2, e, g + H + 2), deck(0, e, g + H + 2), 0.22, WOOD); } s.rod(deck(3, -w, g + H + 3.6), deck(3, w, g + H + 3.6), 0.9, PAL[0]);
  const slope = (t: number) => H * (t < 0.75 ? 1 - (t / 0.75) * 0.9 : 0.1 * ((1 - t) / 0.25) ** 1.5), R = START - 6, N = 32;
  for (let i = 0; i < N; i++) { const q = (t: number, e: number, y = 0) => { const p = at(3.5 + R * t, e); return s.on(p[0], p[1], 0.25 + slope(t) + y); }, a = i / N, b = (i + 1) / N; s.quad(q(a, -w), q(a, w), q(b, w), q(b, -w), i % 2 ? WOOD : PLANK); for (const e of [-w, w]) { s.quad(q(a, e), q(a, e, -0.4), q(b, e, -0.4), q(b, e), WOOD); if (i % 5 === 0 && i < 24) s.rod(s.on(...at(3.5 + R * a, e)), q(a, e), 0.28, WOOD); } }
  s.dirt(run(START - 5, START + 1), () => 0.12, 4, W); s.rider(...deck(1, 0, g + H), dir, 0, 1.5, PAL[4]);
}
/** low rollers round a loop with banked ends, and a line across the middle */
function pump(s: Shape, P: NonNullable<Grounds['pump']>) {
  const [cx, cz] = P.at, T = 2 * Math.PI, ring = (t: number): Spot2 => { const a = -t * T, r = 1 + 0.16 * Math.cos(2 * a); return [cx + P.rx * r * Math.cos(a), cz + P.rz * r * Math.sin(a)]; }, end = (t: number) => Math.abs(Math.sin(t * T)), h = (t: number) => 0.55 + (1 - end(t) ** 6) * (0.5 + 0.5 * Math.cos(t * T * 14));
  // going round this way the outside is on the left of travel, where `bank` does not reach: run it backwards
  s.dirt((t) => ring(1 - t), h, 260, 1.9, { loop: true, bank: (t) => 1.7 * end(t) ** 4 });
  s.dirt((t) => [cx + 5 * Math.sin(t * T), cz + P.rz * 0.84 * (2 * t - 1)], (t) => 0.5 + 0.5 - 0.5 * Math.cos(t * T * 6), 100, 1.7);
  for (const [t, k] of [[0.02, 0], [0.55, 2]]) { const p = ring(t), q = ring(t + 0.005); s.rider(...s.on(p[0], p[1], h(t) + 0.35), [p[0] - q[0], p[1] - q[1]], 0, 1.5, PAL[k]); }
}

/** The layout as triangles: split from the drawing so it can be tested without a screen. */
export function shapeOf(G: Grounds, h: (x: number, z: number) => number) {
  const s = new Shape(h); let n = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, person = (x: number, z: number) => { const p = s.on(x, z); s.box(...p, 0.75, 1.7, 0.75, PAL[Math.floor(rnd() * 5)]); s.box(p[0], p[1] + 1.7, p[2], 0.55, 0.6, 0.55, SKIN); };
  bunting(s, G.edge);
  for (const r of G.rows ?? []) { const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L; for (let t = r.step / 2; t <= L - r.step / 3; t += r.step) { const x = r.a[0] + dx * t, z = r.a[1] + dz * t; for (const o of [-1, 1]) tent(s, x - dz * r.off * o, z + dx * r.off * o, r.size, PAL[(n++ * 3 + (o > 0 ? 1 : 0)) % 5], Math.atan2(dz, dx)); for (let i = 0; i < 2; i++) person(x + (rnd() - 0.5) * 2.4, z + (rnd() - 0.5) * 4); } }
  (G.tents ?? []).forEach(([x, z, size], i) => tent(s, x, z, size, PAL[(i * 2 + 1) % 5])); for (const m of G.marquees ?? []) marquee(s, m.at, m.w, m.l, m.peaks, PAL[m.color % 5]);
  if (G.stage) stage(s, G.stage); if (G.wheel) wheel(s, G.wheel); if (G.jumps) jumps(s, G.jumps); if (G.pump) pump(s, G.pump);
  for (const [x, z, w, d, k] of G.crowd ?? []) for (let i = 0; i < k; i++) person(x + rnd() * w, z + rnd() * d);
  // the trodden ground inside the edge, as a thin sheet
  const ground: number[] = [], xs = G.edge.map((p) => p[0]), zs = G.edge.map((p) => p[1]), C = 2, at = (x: number, z: number) => [x, h(x, z) + 0.45, z];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += C) for (let z = Math.min(...zs); z < Math.max(...zs); z += C) if (inside(G.edge, x + C / 2, z + C / 2)) ground.push(...at(x, z), ...at(x, z + C), ...at(x + C, z + C), ...at(x, z), ...at(x + C, z + C), ...at(x + C, z));
  return { position: s.p, color: s.c, normal: s.n, glow: s.g, ground };
}

const VERT = 'attribute vec3 col; attribute float glow; varying vec3 vC,vW,vN; varying float vG; void main(){ vC=col; vG=glow; vW=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }';
const FRAG = COMMON_FRAG + 'uniform float uQuiet; varying vec3 vC,vW,vN; varying float vG; void main(){ REFLCLIP\n vec3 N=normalize(vN); if(dot(N,cameraPosition-vW)<0.) N=-N; vec3 k=mix(vC,vec3(dot(vC,vec3(.3,.6,.1)))*.7+vec3(.13,.11,.06),uQuiet*.45); vec3 c=lit(k,N,vW,1.)+k*vec3(1.,.8,.5)*vG*uLamps*(1.-.6*uQuiet); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }';
const PLAIN = 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }';
export class Fest {
  private group: THREE.Group; private body: THREE.Mesh; private quiet = { value: 1 };
  constructor(scene: THREE.Scene, casters: THREE.Object3D[], readonly grounds: Grounds, h: (x: number, z: number) => number) {
    const d = shapeOf(grounds, h), F = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n), g = new THREE.BufferGeometry().setAttribute('position', F(d.position, 3)).setAttribute('normal', F(d.normal, 3)).setAttribute('col', F(d.color, 3)).setAttribute('glow', F(d.glow, 1)), e = new THREE.BufferGeometry().setAttribute('position', F(d.ground, 3));
    this.body = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uQuiet: this.quiet }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })); this.body.userData.depth = new THREE.ShaderMaterial({ vertexShader: PLAIN, fragmentShader: 'void main(){}', side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2 }); this.body.renderOrder = 9; g.computeBoundingSphere();
    const floor = new THREE.Mesh(e, new THREE.ShaderMaterial({ uniforms: { ...U, uQuiet: this.quiet }, vertexShader: 'varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: COMMON_FRAG + 'uniform float uQuiet; varying vec3 vW; void main(){ vec3 c=lit(vec3(.69,.43,.1),vec3(0.,1.,0.),vW,1.); gl_FragColor=vec4(fog(c,vW,cameraPosition),.3-.14*uQuiet); }', transparent: true, depthWrite: false })); floor.renderOrder = 9; e.computeBoundingSphere();
    this.group = new THREE.Group(); this.group.add(floor, this.body); scene.add(this.group); this.group.updateMatrixWorld(true); casters.push(this.body);
  }
  /** returns whether anything changed */
  show(on: boolean) { const was = this.group.visible; this.group.visible = this.body.visible = on; return was !== on; }
  /** eases between full colour and the softer look it has while nobody asked about it */
  frame(dt: number, quiet: boolean) { const q = this.quiet, to = quiet ? 1 : 0; q.value += (to - q.value) * (1 - Math.exp(-dt * 4)); }
  has(x: number, z: number) { return this.group.visible && inside(this.grounds.edge, x, z); }
}
