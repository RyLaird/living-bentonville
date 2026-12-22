import * as THREE from 'three';
import type { Trails } from './trails.ts';
import { height as fmtHeight, METRIC } from '../../../shared/units.ts';

/**
 * Ride a trail: the camera rides low behind a rider along a trail's line, following the ground and turning with the
 * trail, at riding pace times a speed the visitor picks. A bar at the foot of the screen shows how far, how much climb,
 * and an elevation profile. When the visitor takes the camera the ride pauses; Resume carries on. A trail with branches
 * is ridden along its longest line.
 */
interface Pt { x: number; n: number; y: number; s: number }
interface Rig { follow: (() => THREE.Vector3 | null) | null; startFollow(fn: () => THREE.Vector3 | null): void; goal: { dist: number; tilt: number; az: number }; pose: { az: number; dist: number } }

/** a steady trail pace, metres per second (about 12.5 km/h, 7.8 mph) */
const PACE = 3.5;
const SPEEDS = [1, 3, 8];

/** something to ride: a trail's main line, or a planned route */
interface Way { name: string; line: number[]; up?: number; down?: number; /** a route is ridden the way it was planned, and is long: no Reverse, faster speeds */ route?: boolean }
const FAST = [3, 8, 20];

export class TrailRide {
  active = false; private rev = false; private paused = false; private speed = 3; private path: Pt[] = []; private s = 0; private way: Way | null = null; private name = '';
  private marker: THREE.Group | null = null; private wheels: THREE.Object3D[] = []; private hd = 0; private lean = 0; private bar: HTMLElement | null = null; private barT = 0; private climbAt: number[] = [];
  constructor(private scene: THREE.Scene, private rig: Rig, private height: (x: number, z: number) => number, private trails: Trails) {}

  /** Ride trail i from its start (or from its end, reversed). */
  start(i: number, reverse = false) {
    const t = this.trails.list[i]; if (t?.lines.length) this.run({ name: t.n, line: t.lines.reduce((a, b) => (b.length > a.length ? b : a)), up: t.up, down: t.down }, reverse);
  }
  /** Ride a planned route from its start. */
  startRoute(name: string, line: number[], up: number, down: number) { this.run({ name, line, up, down, route: true }); }

  private run(w: Way, reverse = false) {
    this.stop(false); const line = w.line, P: Pt[] = []; let s = 0;
    const raw: [number, number][] = []; for (let k = 0; k + 1 < line.length; k += 2) raw.push([line[k], line[k + 1]]); if (reverse) raw.reverse();
    // every 5 m along the line, with the ground's height
    for (let k = 0; k + 1 < raw.length; k++) { const [x0, n0] = raw[k], [x1, n1] = raw[k + 1], L = Math.hypot(x1 - x0, n1 - n0), m = Math.max(1, Math.ceil(L / 5));
      for (let j = k === 0 ? 0 : 1; j <= m; j++) { const x = x0 + ((x1 - x0) * j) / m, n = n0 + ((n1 - n0) * j) / m; if (P.length) s += Math.hypot(x - P[P.length - 1].x, n - P[P.length - 1].n); P.push({ x, n, y: this.height(x, -n), s }); } }
    if (P.length < 2) return;
    this.climbAt = [0]; for (let k = 1; k < P.length; k++) this.climbAt.push(this.climbAt[k - 1] + Math.max(0, P[k].y - P[k - 1].y));
    // when the trail's climb was measured at bake (LiDAR), the bar's running figure is scaled to end on it
    const want = reverse ? w.down : w.up, got = this.climbAt[P.length - 1]; if (typeof want === 'number' && got > 0) this.climbAt = this.climbAt.map((c) => (c * want) / got);
    this.path = P; this.s = 0; if (this.way?.route !== w.route) this.speed = w.route ? 8 : 3; this.way = w; this.rev = reverse; this.name = w.name; this.active = true; this.paused = false;
    this.marker = this.rider(); this.scene.add(this.marker); this.hd = this.heading(0); this.follow(); this.drawBar(true);
  }

  /** End the ride; `release` hands the camera back. */
  stop(release = true) {
    if (this.marker) { this.scene.remove(this.marker); this.marker.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.marker = null; this.wheels = []; }
    this.bar?.remove(); this.bar = null; if (release && this.active) this.rig.follow = null; this.active = false; this.path = [];
  }

  /** Each frame: move on, turn the camera with the trail, keep the bar current. */
  frame(dt: number) {
    if (!this.active) return;
    if (!this.paused && !this.rig.follow) { this.paused = true; this.drawBar(true); }  // the visitor took the camera
    const end = this.path[this.path.length - 1].s;
    if (!this.paused) { this.s = Math.min(end, this.s + Math.min(dt, 0.1) * PACE * this.speed); if (this.s >= end) { this.paused = true; this.drawBar(true); }
      const a = this.at(this.s - 15), b = this.at(this.s + 35), hd = (Math.atan2(b.x - a.x, b.n - a.n) * 180) / Math.PI;
      this.rig.goal.az = this.rig.pose.az + ((((hd - this.rig.pose.az) % 360) + 540) % 360) - 180; }
    // the rider faces along the trail just ahead, leans into turns, and its wheels turn with the distance ridden
    const p = this.at(this.s), want = this.heading(this.s), dh = ((((want - this.hd) % 360) + 540) % 360) - 180, k = 1 - Math.exp(-Math.min(dt, 0.1) * 6);
    this.hd += dh * k; const rate = this.paused ? 0 : dh * 6 * (PACE * this.speed) / 4; this.lean += (Math.max(-22, Math.min(22, rate * 0.35)) - this.lean) * k;
    const g = this.marker!; g.position.set(p.x, p.y + 0.15, -p.n); g.rotation.set(0, (-this.hd * Math.PI) / 180, (-this.lean * Math.PI) / 180, 'YXZ');
    g.scale.setScalar(Math.max(1, Math.min(6, this.rig.pose.dist / 55))); for (const w of this.wheels) w.rotation.x = -this.s / 0.33;
    if (performance.now() - this.barT > 250) this.drawBar(false);
  }

  /** The point `s` metres along the path, between its samples. */
  private at(s: number): Pt {
    const P = this.path; s = Math.max(0, Math.min(P[P.length - 1].s, s)); let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].s <= s) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0; return { x: a.x + (b.x - a.x) * f, n: a.n + (b.n - a.n) * f, y: a.y + (b.y - a.y) * f, s };
  }

  private follow() {
    // the camera looks at a point a little ahead of the rider, from low behind
    this.rig.startFollow(() => { if (!this.active) return null; const q = this.at(this.s + 12); return new THREE.Vector3(q.x, q.y, -q.n); });
    this.rig.goal.dist = 170; this.rig.goal.tilt = 24;
  }

  /** Compass bearing of the trail around `s` metres along. */
  private heading(s: number) { const a = this.at(s), b = this.at(s + 8); return (Math.atan2(b.x - a.x, b.n - a.n) * 180) / Math.PI; }

  /**
   * A small low-poly rider on a bike, in metres, facing -z (north before turning). Unlit flat colours; drawn over the
   * scene so trees and hills never hide it, in an order that reads from behind, where the camera rides.
   */
  private rider(): THREE.Group {
    const G = new THREE.Group(), up = new THREE.Vector3(0, 1, 0);
    const mat = (c: string, order: number) => Object.assign(new THREE.MeshBasicMaterial({ color: new THREE.Color(c), depthTest: false, depthWrite: false }), { userData: { order } });
    const add = (geo: THREE.BufferGeometry, m: THREE.MeshBasicMaterial, at?: THREE.Vector3) => { const o = new THREE.Mesh(geo, m); if (at) o.position.copy(at); o.renderOrder = 49 + m.userData.order; o.frustumCulled = false; G.add(o); return o; };
    const bar = (a: number[], b: number[], r: number, m: THREE.MeshBasicMaterial) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A); const o = add(new THREE.CylinderGeometry(r, r, d.length(), 6), m, A.clone().add(B).multiplyScalar(0.5)); o.quaternion.setFromUnitVectors(up, d.normalize()); return o; };
    const BIKE = '#2a2622', JERSEY = '#c4703f', SHORTS = '#3b2f2f', SKIN = '#d9b48f', HELMET = '#f4efe1';
    const front = mat(BIKE, 0), arms = mat(JERSEY, 1), bike = mat(BIKE, 2), legs = mat(SHORTS, 3), torso = mat(JERSEY, 4), head = mat(HELMET, 5), hands = mat(SKIN, 1);
    // wheels, across the bike's length (axle along x)
    for (const [z, m] of [[-0.55, front], [0.55, bike]] as const) { const w = new THREE.Group(); w.position.set(0, 0.33, z); const t = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.05, 6, 18), m); t.rotation.y = Math.PI / 2; t.renderOrder = 49 + m.userData.order; t.frustumCulled = false; w.add(t);
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 0.03), m); sp.renderOrder = t.renderOrder; sp.frustumCulled = false; w.add(sp); G.add(w); this.wheels.push(w); }
    // frame and fork, bars
    bar([0, 0.33, 0.55], [0, 0.5, 0.05], 0.03, bike); bar([0, 0.5, 0.05], [0, 0.82, 0.3], 0.03, bike); bar([0, 0.5, 0.05], [0, 0.78, -0.38], 0.035, bike);
    bar([0, 0.82, 0.3], [0, 0.78, -0.38], 0.03, bike); bar([0, 0.33, -0.55], [0, 0.95, -0.42], 0.03, front); bar([-0.33, 0.98, -0.42], [0.33, 0.98, -0.42], 0.022, front);
    // rider: legs to the pedals, body leaning forward, arms to the bars, helmet
    bar([-0.11, 0.92, 0.27], [-0.13, 0.42, 0.02], 0.06, legs); bar([0.11, 0.92, 0.27], [0.13, 0.55, 0.12], 0.06, legs);
    bar([0, 0.92, 0.27], [0, 1.4, -0.12], 0.14, torso);
    bar([-0.18, 1.36, -0.1], [-0.28, 1.0, -0.42], 0.045, arms); bar([0.18, 1.36, -0.1], [0.28, 1.0, -0.42], 0.045, arms);
    add(new THREE.SphereGeometry(0.05, 6, 4), hands, new THREE.Vector3(-0.29, 0.98, -0.43)); add(new THREE.SphereGeometry(0.05, 6, 4), hands, new THREE.Vector3(0.29, 0.98, -0.43));
    add(new THREE.SphereGeometry(0.075, 8, 6), mat(SKIN, 5), new THREE.Vector3(0, 1.5, -0.24)); const hm = add(new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), head, new THREE.Vector3(0, 1.54, -0.22)); hm.scale.set(1, 0.9, 1.25);
    G.rotation.order = 'YXZ'; return G;
  }

  private dist(m: number) { return METRIC ? `${(m / 1000).toFixed(1)} km` : `${(m / 1609.34).toFixed(1)} mi`; }

  /** The bar at the foot of the screen; `full` rebuilds its buttons, otherwise only the numbers and profile move. */
  private drawBar(full: boolean) {
    this.barT = performance.now(); const P = this.path; if (!P.length) return; const end = P[P.length - 1].s, k = Math.min(P.length - 1, Math.round((this.s / Math.max(1, end)) * (P.length - 1)));
    const done = this.s >= end - 0.5, left = end - this.s, mins = Math.round(left / PACE / 60);
    if (!this.bar) { this.bar = document.createElement('div'); this.bar.id = 'ridebar'; this.bar.setAttribute('role', 'region'); this.bar.setAttribute('aria-label', 'Trail ride'); document.body.append(this.bar); full = true; }
    if (full) {
      const btn = (label: string, fn: () => void, on = false) => { const b = document.createElement('button'); b.textContent = label; if (on) b.className = 'on'; b.onclick = fn; return b; };
      const tt = document.createElement('div'); tt.className = 'tt'; const name = document.createElement('b'); name.textContent = this.name; const info = document.createElement('span'); info.className = 'info'; tt.append(name, info);
      const prof = document.createElement('canvas'); prof.className = 'prof'; prof.width = 200; prof.height = 34;
      const play = done ? btn('Ride again', () => { this.s = 0; this.paused = false; this.follow(); this.drawBar(true); })
        : this.paused ? btn('Resume', () => { this.paused = false; this.follow(); this.drawBar(true); }) : btn('Pause', () => { this.paused = true; this.drawBar(true); });
      const speeds = document.createElement('span'); speeds.className = 'speeds'; for (const v of this.way?.route ? FAST : SPEEDS) speeds.append(btn(`${v}×`, () => { this.speed = v; this.drawBar(true); }, v === this.speed));
      this.bar.replaceChildren(tt, prof, play, speeds, ...(this.way?.route ? [] : [btn('Reverse', () => this.run(this.way!, !this.rev))]), btn('End', () => this.stop()));
    }
    const info = this.bar.querySelector('.info'); if (info) info.textContent = done ? `${this.dist(end)} · ${fmtHeight(this.climbAt[P.length - 1])} of climb` : `${this.dist(this.s)} of ${this.dist(end)} · ${fmtHeight(this.climbAt[k])} up · ${mins} min left`;
    const cv = this.bar.querySelector('canvas.prof') as HTMLCanvasElement | null; if (!cv) return; const g = cv.getContext('2d')!, W = cv.width, H = cv.height;
    let lo = Infinity, hi = -Infinity; for (const p of P) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); } const span = Math.max(8, hi - lo), X = (s: number) => (s / Math.max(1, end)) * (W - 2) + 1, Y = (y: number) => H - 3 - ((y - lo) / span) * (H - 8);
    g.clearRect(0, 0, W, H); g.beginPath(); g.moveTo(X(0), H); for (const p of P) g.lineTo(X(p.s), Y(p.y)); g.lineTo(X(end), H); g.closePath(); g.fillStyle = '#e8d5a333'; g.fill();
    g.beginPath(); for (const p of P) g.lineTo(X(p.s), Y(p.y)); g.strokeStyle = '#e8d5a3'; g.lineWidth = 1.5; g.stroke();
    const x = X(this.s); g.beginPath(); g.moveTo(x, 2); g.lineTo(x, H); g.strokeStyle = '#fff6dc'; g.lineWidth = 1; g.stroke(); g.beginPath(); g.arc(x, Y(this.at(this.s).y), 3, 0, Math.PI * 2); g.fillStyle = '#fff6dc'; g.fill();
  }

}
