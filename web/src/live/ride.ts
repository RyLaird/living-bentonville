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
interface Rig { follow: (() => THREE.Vector3 | null) | null; startFollow(fn: () => THREE.Vector3 | null): void; goal: { dist: number; tilt: number; az: number }; pose: { az: number } }

/** a steady trail pace, metres per second (about 12.5 km/h, 7.8 mph) */
const PACE = 3.5;
const SPEEDS = [1, 3, 8];

export class TrailRide {
  active = false; private rev = false; private paused = false; private speed = 3; private path: Pt[] = []; private s = 0; private trail = -1; private name = '';
  private marker: THREE.Points | null = null; private bar: HTMLElement | null = null; private barT = 0; private climbAt: number[] = [];
  constructor(private scene: THREE.Scene, private rig: Rig, private height: (x: number, z: number) => number, private trails: Trails) {}

  /** Ride trail i from its start (or from its end, reversed). */
  start(i: number, reverse = false) {
    const t = this.trails.list[i]; if (!t?.lines.length) return; this.stop(false);
    const line = t.lines.reduce((a, b) => (b.length > a.length ? b : a)), P: Pt[] = []; let s = 0;
    const raw: [number, number][] = []; for (let k = 0; k + 1 < line.length; k += 2) raw.push([line[k], line[k + 1]]); if (reverse) raw.reverse();
    // every 5 m along the line, with the ground's height
    for (let k = 0; k + 1 < raw.length; k++) { const [x0, n0] = raw[k], [x1, n1] = raw[k + 1], L = Math.hypot(x1 - x0, n1 - n0), m = Math.max(1, Math.ceil(L / 5));
      for (let j = k === 0 ? 0 : 1; j <= m; j++) { const x = x0 + ((x1 - x0) * j) / m, n = n0 + ((n1 - n0) * j) / m; if (P.length) s += Math.hypot(x - P[P.length - 1].x, n - P[P.length - 1].n); P.push({ x, n, y: this.height(x, -n), s }); } }
    if (P.length < 2) return;
    this.climbAt = [0]; for (let k = 1; k < P.length; k++) this.climbAt.push(this.climbAt[k - 1] + Math.max(0, P[k].y - P[k - 1].y));
    this.path = P; this.s = 0; this.trail = i; this.rev = reverse; this.name = t.n; this.active = true; this.paused = false;
    this.marker = this.dot(); this.scene.add(this.marker); this.follow(); this.drawBar(true);
  }

  /** End the ride; `release` hands the camera back. */
  stop(release = true) {
    if (this.marker) { this.scene.remove(this.marker); this.marker.geometry.dispose(); (this.marker.material as THREE.Material).dispose(); this.marker = null; }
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
    const p = this.at(this.s); (this.marker!.geometry.getAttribute('position') as THREE.BufferAttribute).setXYZ(0, p.x, p.y + 1.5, -p.n); this.marker!.geometry.getAttribute('position').needsUpdate = true;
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

  private dot(): THREE.Points {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.beginPath(); g.arc(32, 32, 22, 0, Math.PI * 2); g.fillStyle = '#1f1a14'; g.fill(); g.beginPath(); g.arc(32, 32, 15, 0, Math.PI * 2); g.fillStyle = '#fff6dc'; g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), new THREE.PointsMaterial({ map: t, size: 18, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false }));
    m.renderOrder = 49; m.frustumCulled = false; return m;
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
      const speeds = document.createElement('span'); speeds.className = 'speeds'; for (const v of SPEEDS) speeds.append(btn(`${v}×`, () => { this.speed = v; this.drawBar(true); }, v === this.speed));
      this.bar.replaceChildren(tt, prof, play, speeds, btn('Reverse', () => this.start(this.trail, !this.rev)), btn('End', () => this.stop()));
    }
    const info = this.bar.querySelector('.info'); if (info) info.textContent = done ? `${this.dist(end)} · ${fmtHeight(this.climbAt[P.length - 1])} of climb` : `${this.dist(this.s)} of ${this.dist(end)} · ${fmtHeight(this.climbAt[k])} up · ${mins} min left`;
    const cv = this.bar.querySelector('canvas.prof') as HTMLCanvasElement | null; if (!cv) return; const g = cv.getContext('2d')!, W = cv.width, H = cv.height;
    let lo = Infinity, hi = -Infinity; for (const p of P) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); } const span = Math.max(8, hi - lo), X = (s: number) => (s / Math.max(1, end)) * (W - 2) + 1, Y = (y: number) => H - 3 - ((y - lo) / span) * (H - 8);
    g.clearRect(0, 0, W, H); g.beginPath(); g.moveTo(X(0), H); for (const p of P) g.lineTo(X(p.s), Y(p.y)); g.lineTo(X(end), H); g.closePath(); g.fillStyle = '#e8d5a333'; g.fill();
    g.beginPath(); for (const p of P) g.lineTo(X(p.s), Y(p.y)); g.strokeStyle = '#e8d5a3'; g.lineWidth = 1.5; g.stroke();
    const x = X(this.s); g.beginPath(); g.moveTo(x, 2); g.lineTo(x, H); g.strokeStyle = '#fff6dc'; g.lineWidth = 1; g.stroke(); g.beginPath(); g.arc(x, Y(this.at(this.s).y), 3, 0, Math.PI * 2); g.fillStyle = '#fff6dc'; g.fill();
  }

}
