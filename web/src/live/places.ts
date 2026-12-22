import * as THREE from 'three';
import { LAYERS } from './layers.ts';

/**
 * Points a city may bake beside its overlays so a visitor can see, hover and click them: /city/o/places.json lists them,
 * each with a name, what it is, the overlay layer that switches it, its place in metres east and north of the centre, and
 * a few lines for its card ({ n, named, k, layer, x, north, text?, web?, osm? }). Only places whose layer is on are drawn
 * and can be picked. Quiet in a city without places.
 *
 * With a `style` the places are drawn as markers: a pin for each (one shape, its group's colour, a pictogram from the
 * city's own /icons/<name>.svg in the round top) or a small sign for kinds marked shape "sign". The marker is drawn once
 * per kind on a canvas and shown as screen-sized sprites, tip on the ground, dimmed a little after dark.
 */
export interface MapPlace { n: string; named?: boolean; k: string; layer?: string; x: number; north: number; text?: string; web?: string; osm?: string; /** a bike shop or station known to rent bikes */ rent?: boolean }
export interface PlaceStyle {
  groups?: Record<string, { pin?: string }>; edge?: string; icon?: string; night?: number;
  sign?: { board?: string; edge?: string; icon?: string };
  kinds?: Record<string, { group?: string; icon?: string; shape?: 'pin' | 'sign'; /** pin size against the rest (1) */ size?: number; /** pin opacity, 0 to 1 (default 1) */ opacity?: number }>;
  names?: { zoom?: number; trailheadZoom?: number };
}

const CELL = 200;
// the pin, in a 24 by 32 box, tip at the bottom middle
const PIN = 'M12 31C12 31 3 19.5 3 12a9 9 0 1 1 18 0c0 7.5-9 19-9 19z';
/** marker size on screen, in pixels: the point sprite is square and twice the marker's height, so the tip is its centre */
const PIN_PX = 34, SIGN_PX = 42;

export class Places {
  list: MapPlace[] = []; style: PlaceStyle | null = null; private grid = new Map<number, number[]>();
  private sets: { layer: string; obj: THREE.Points; mat: THREE.PointsMaterial; px: number; dim?: boolean; op: number }[] = []; focused: string[] | null = null; context: string[] = [];
  constructor(private scene?: THREE.Scene, private height?: (x: number, z: number) => number, private night?: () => number) {}

  async load(): Promise<boolean> {
    try {
      const r = await fetch('/city/o/places.json', { priority: 'low', cache: 'no-cache' }); if (!r.ok) return false; const d = (await r.json()) as { style?: PlaceStyle; places: MapPlace[] };
      this.list = (d.places ?? []).filter((p) => p && typeof p.n === 'string' && Number.isFinite(p.x) && Number.isFinite(p.north)); this.style = d.style ?? null;
      this.list.forEach((p, i) => { const key = Math.floor(p.x / CELL) * 65536 + Math.floor(p.north / CELL), c = this.grid.get(key); if (c) c.push(i); else this.grid.set(key, [i]); });
      if (this.style && this.scene && this.height) await this.draw();
      return this.list.length > 0;
    } catch { return false; }
  }

  /** The kind's marker shape. */
  shape(layer?: string) { return (layer && this.style?.kinds?.[layer]?.shape) === 'sign' ? 'sign' : 'pin'; }

  /** The place nearest the ground point (x, z) within `tol` metres, among those shown. */
  pick(x: number, z: number, tol: number): number | null {
    const n = -z; let best: number | null = null, bd = tol;
    for (let cx = Math.floor((x - tol) / CELL); cx <= Math.floor((x + tol) / CELL); cx++) for (let cn = Math.floor((n - tol) / CELL); cn <= Math.floor((n + tol) / CELL); cn++) for (const i of this.grid.get(cx * 65536 + cn) ?? []) {
      const p = this.list[i], l = p.layer ? LAYERS.find((q) => q.overlay === p.layer) : null; if (l && !l.on) continue;
      const d = Math.hypot(p.x - x, p.north - n); if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /** The place whose marker is under the screen point (sx, sy), as drawn: the pin or sign stands above its spot. */
  /** `pad`: screen pixels added round each marker, for a fingertip */
  pickScreen(sx: number, sy: number, cam: THREE.Camera, W: number, H: number, pad = 0): number | null {
    if (!this.sets.length || !this.height) return null; const v = new THREE.Vector3(); let best: number | null = null, bd = Infinity;
    const on = new Map(this.sets.map((s) => [s.layer, s.obj.visible]));
    this.list.forEach((p, i) => {
      if (on.get(p.layer ?? '') === false) return; const sign = this.shape(p.layer) === 'sign', h = (sign ? SIGN_PX : PIN_PX) * this.size(p.layer) * this.grow(p.layer), w = h * (sign ? 0.8 : 0.75);
      v.set(p.x, this.height!(p.x, -p.north) + 1, -p.north).project(cam); if (v.z > 1) return; const px = ((v.x + 1) / 2) * W, py = ((1 - v.y) / 2) * H;
      if (sx < px - w / 2 - pad || sx > px + w / 2 + pad || sy < py - h - pad || sy > py + 2 + pad) return; const d = Math.hypot(sx - px, sy - (py - h * 0.62)) * (this.focused && !this.focused.includes(p.layer ?? '') ? 3 : 1); if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /** Bring some kinds of place forward (larger, full strength), keep `context` kinds as they are, and fade the rest;
   *  null puts every kind back. */
  focus(layers: string[] | null, context: string[] = []) {
    this.focused = layers && layers.length ? layers : null; this.context = this.focused ? context : [];
    for (const s of this.sets) { const on = !this.focused || this.focused.includes(s.layer), keep = on || context.includes(s.layer); s.mat.size = s.px * 2 * (this.focused && on ? 1.4 : 1); s.dim = !keep; s.obj.renderOrder = this.focused && on ? 49 : 48; }
  }
  /** Pick out one place: its marker grows from its tip, over the others. Used when it is pointed at on the map or in a list. */
  light(i: number | null) {
    if (i === this.lit) return; this.lit = i; const p = i == null ? null : this.list[i], s = p && this.sets.find((q) => q.layer === (p.layer ?? '')); this.lamp?.removeFromParent(); this.lamp?.geometry.dispose(); this.lamp?.material.dispose(); this.lamp = null; if (!p || !s || !this.scene || !this.height) return;
    this.lamp = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([p.x, this.height(p.x, -p.north) + 1, -p.north], 3)), s.mat.clone()); this.lamp.renderOrder = 50; this.lamp.frustumCulled = false; this.lampT = 0; this.lampSet = s; this.scene.add(this.lamp);
  }
  lit: number | null = null; private lamp: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null; private lampT = 0; private lampSet: { mat: THREE.PointsMaterial; obj: THREE.Points } | null = null;
  private size(layer?: string) { return (layer && this.style?.kinds?.[layer]?.size) || 1; }
  private grow(layer?: string) { return this.focused?.includes(layer ?? '') ? 1.4 : 1; }

  /** Each frame: markers follow their layer's switch and soften after dark. */
  frame(dt = 0.016) {
    const n = this.night?.() ?? 0, k = 1 - (this.style?.night ?? 0.3) * n, fade = 0.65 + (0.3 - 0.65) * n; // pins outside a focus: lighter fade by day, stronger after dark
    for (const s of this.sets) { s.obj.visible = LAYERS.find((l) => l.overlay === s.layer)?.on ?? true; s.mat.color.setScalar(k); s.mat.opacity = (s.dim ? fade : 1) * s.op; }
    if (this.lamp && this.lampSet) { this.lampT = Math.min(1, this.lampT + dt / 0.16); const e = 1 - (1 - this.lampT) ** 3; this.lamp.material.size = this.lampSet.mat.size * (1 + 0.3 * e); this.lamp.material.color.setScalar(k); this.lamp.material.opacity = 1; this.lamp.visible = this.lampSet.obj.visible; }
  }

  private async draw() {
    const by = new Map<string, MapPlace[]>(); for (const p of this.list) { const k = p.layer ?? ''; by.set(k, [...(by.get(k) ?? []), p]); }
    for (const [layer, ps] of by) {
      const sign = this.shape(layer) === 'sign', px = (sign ? SIGN_PX : PIN_PX) * this.size(layer), tex = await this.marker(layer, sign);
      const P: number[] = []; for (const p of ps) P.push(p.x, this.height!(p.x, -p.north) + 1, -p.north);
      const mat = new THREE.PointsMaterial({ map: tex, size: px * 2, sizeAttenuation: false, transparent: true, alphaTest: 0.04, depthTest: false, depthWrite: false });
      const obj = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), mat); obj.renderOrder = 48; obj.frustumCulled = false;
      this.scene!.add(obj); this.sets.push({ layer, obj, mat, px, op: this.style?.kinds?.[layer]?.opacity ?? 1 });
    }
  }

  /** One marker, drawn at twice its size on screen for sharpness: the shape in the top half of a square, tip at the centre. */
  private async marker(layer: string, sign: boolean): Promise<THREE.Texture> {
    const S = this.style!, kind = S.kinds?.[layer] ?? {}, T = (sign ? SIGN_PX : PIN_PX) * 4, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d')!;
    const icon = await this.pictogram(kind.icon);
    if (sign) {
      // a small trail sign: a board on a post, the post's foot on the ground
      const k = T / 2 / 40, x0 = T / 2 - 16 * k, B = S.sign ?? {}, edge = B.edge ?? '#f4efe1'; g.lineWidth = 2 * k; g.strokeStyle = edge; g.fillStyle = B.board ?? '#6b5235';
      g.fillRect(x0 + 14 * k, 20 * k, 4 * k, 20 * k); g.strokeRect(x0 + 14 * k, 20 * k, 4 * k, 20 * k);
      g.beginPath(); g.roundRect(x0 + 2 * k, 2 * k, 28 * k, 20 * k, 3 * k); g.fill(); g.stroke();
      if (icon) this.stamp(g, icon, B.icon ?? edge, T / 2, 12 * k, 17 * k);
    } else {
      const k = T / 2 / 32, x0 = T / 2 - 12 * k; g.save(); g.translate(x0, 0); g.scale(k, k); const p = new Path2D(PIN);
      g.fillStyle = S.groups?.[kind.group ?? '']?.pin ?? '#3b4d31'; g.fill(p); g.lineWidth = 1.6; g.strokeStyle = S.edge ?? '#f4efe1'; g.stroke(p); g.restore();
      if (icon) this.stamp(g, icon, S.icon ?? '#f4efe1', T / 2, 12 * k, 13 * k);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 1; return t;
  }

  /** The city's pictogram, or none if it has no such file. */
  private pictogram(name?: string): Promise<HTMLImageElement | null> {
    if (!name || !/^[a-z0-9-]+$/.test(name)) return Promise.resolve(null);
    return new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = `/icons/${name}.svg`; });
  }

  /** Draw a one-colour pictogram centred at (cx, cy), `size` pixels square, in `colour`. */
  private stamp(g: CanvasRenderingContext2D, im: HTMLImageElement, colour: string, cx: number, cy: number, size: number) {
    const s = Math.ceil(size), t = document.createElement('canvas'); t.width = t.height = s; const q = t.getContext('2d')!;
    q.drawImage(im, 0, 0, s, s); q.globalCompositeOperation = 'source-in'; q.fillStyle = colour; q.fillRect(0, 0, s, s);
    g.drawImage(t, cx - s / 2, cy - s / 2);
  }
}
