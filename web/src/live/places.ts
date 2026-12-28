import * as THREE from 'three';
import { LAYERS } from './layers.ts';

/**
 * Points a city may bake beside its overlays so a visitor can see, hover and click them: /city/o/places.json lists them,
 * each with a name, what it is, the overlay layer that switches it, its place in metres east and north of the centre, and
 * a few lines for its card ({ n, named, k, layer, x, north, text?, web?, osm? }). Only places whose layer is on are drawn
 * and can be picked. Quiet in a city without places.
 *
 * With a `style` the places are drawn as markers: a pin for each (one shape, its group's colour, a pictogram from the
 * city's own /icons/<name>.svg in the round top) or a small sign for kinds marked shape "sign". The marker is drawn
 * on a canvas for each kind and each size it is shown at, so it stays sharp when it grows, and shown as screen-sized
 * sprites, tip on the ground, dimmed a little after dark. The scene given is drawn over the finished picture (engine `top`).
 */
export interface MapPlace { n: string; named?: boolean; k: string; layer?: string; x: number; north: number; text?: string; web?: string; osm?: string; /** a bike shop or station known to rent bikes */ rent?: boolean; /** one of a chain, which nobody local vouches for */ chain?: boolean; /** what someone local says about it, for riders (places_local.json); every part may be missing */ rate?: PlaceRate; /** the parts of `text`, for a card that sets them out: a local's own words, address, opening hours, what it cooks, and where the facts are from. Missing in a map baked before these were kept */ about?: { note?: string; addr?: string; hours?: string; food?: string; src: string } }
export interface PlaceRate { /** "no" rules it out for riders */ pick?: 'favorite' | 'yes' | 'no'; bike?: number; /** easy to ride to; missing says nothing either way */ ride?: boolean; coffee?: boolean; local?: boolean; hangout?: boolean; singletrack?: boolean; /** a busy road to cross */ road?: boolean; during?: boolean; after?: boolean; patio?: boolean; rack?: boolean; /** fine in bike clothes, change first, or dress up */ dress?: 'bike' | 'clean' | 'dressy'; /** drinks it is good for: beer, wine, cocktails */ serves?: string[] }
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
const PIN_PX = 38, SIGN_PX = 46;
/** how much larger a marker is while its kind has the focus, and again when it is picked out */
const FOCUS = 1.4, LIT = 1.3;
/** canvas pixels for each screen pixel of a marker: twice the display's own, for clean edges between pixels */
const DENSE = () => 2 * Math.min(3, Math.max(1, devicePixelRatio || 1));
/** `c` mixed towards white (k > 0) or black (k < 0) */
const shade = (c: string, k: number) => { const v = parseInt(c.slice(1), 16), to = k > 0 ? 255 : 0, m = (x: number) => Math.round(x + (to - x) * Math.abs(k)); return `rgb(${m(v >> 16)},${m((v >> 8) & 255)},${m(v & 255)})`; };
/** The warmth the picture's grade gives a colour in the scene, which markers drawn over it would miss. */
const warm = (c: string) => { const q = { h: 0, s: 0, l: 0 }, k = new THREE.Color(c); k.getHSL(q, THREE.SRGBColorSpace); return '#' + k.setHSL(q.h, Math.min(1, q.s * 1.55), q.l * 0.94, THREE.SRGBColorSpace).getHexString(); };
const six = (c: string | undefined, or: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : or);
interface MarkerSet { layer: string; ps: MapPlace[]; obj: THREE.Points; mat: THREE.PointsMaterial; px: number; dim?: boolean; op: number; /** the marker drawn for a size: 1, FOCUS, and each times LIT */ tex: (scale: number) => THREE.Texture }

export class Places {
  list: MapPlace[] = []; style: PlaceStyle | null = null; private grid = new Map<number, number[]>();
  private sets: MarkerSet[] = []; focused: string[] | null = null; context: string[] = [];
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
      if (this.veiled.has(i)) continue; const p = this.list[i], l = p.layer ? LAYERS.find((q) => q.overlay === p.layer) : null; if (l && !l.on) continue;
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
      if (on.get(p.layer ?? '') === false || this.veiled.has(i)) return; const sign = this.shape(p.layer) === 'sign', h = (sign ? SIGN_PX : PIN_PX) * this.size(p.layer) * this.grow(p.layer), w = h * (sign ? 0.8 : 0.75);
      v.set(p.x, this.height!(p.x, -p.north) + 1, -p.north).project(cam); if (v.z > 1) return; const px = ((v.x + 1) / 2) * W, py = ((1 - v.y) / 2) * H;
      if (sx < px - w / 2 - pad || sx > px + w / 2 + pad || sy < py - h - pad || sy > py + 2 + pad) return; const d = Math.hypot(sx - px, sy - (py - h * 0.62)) * (this.focused && !this.focused.includes(p.layer ?? '') ? 3 : 1); if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /** Bring some kinds of place forward (larger, full strength), keep `context` kinds as they are, and fade the rest;
   *  null puts every kind back. */
  focus(layers: string[] | null, context: string[] = []) {
    this.focused = layers && layers.length ? layers : null; this.context = this.focused ? context : [];
    for (const s of this.sets) { const on = !this.focused || this.focused.includes(s.layer), keep = on || context.includes(s.layer); const k = this.focused && on ? FOCUS : 1; s.mat.size = s.px * 2 * k; s.mat.map = s.tex(k); s.dim = !keep; s.obj.renderOrder = this.focused && on ? 49 : 48; }
  }
  /** Pick out one place: its marker grows from its tip, over the others. Used when it is pointed at on the map or in a list. */
  light(i: number | null) {
    if (i === this.lit) return; if (this.lit != null) this.hide(this.lit, false); this.lit = i; const p = i == null ? null : this.list[i], s = p && this.sets.find((q) => q.layer === (p.layer ?? '')); this.lamp?.removeFromParent(); this.lamp?.geometry.dispose(); this.lamp?.material.dispose(); this.lamp = null; if (!p || !s || !this.scene || !this.height) return;
    this.lamp = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([p.x, this.height(p.x, -p.north) + 1, -p.north], 3)), s.mat.clone()); this.lamp.material.map = s.tex(this.grow(p.layer) * LIT); this.lamp.renderOrder = 50; this.lamp.frustumCulled = false; this.lampT = 0; this.lampSet = s; this.scene.add(this.lamp); this.hide(i!, true);
  }
  private dealt: THREE.Points[] = [];
  /** Stand these places out at full size whatever the focus, each with its number above it, or none. */
  number(ids: number[]) {
    for (const o of this.dealt) { o.removeFromParent(); o.geometry.dispose(); (o.material as THREE.PointsMaterial).dispose(); if (o.userData.own) (o.material as THREE.PointsMaterial).map?.dispose(); } this.dealt = [];
    ids.forEach((i, k) => {
      const p = this.list[i], s = p && this.sets.find((q) => q.layer === (p.layer ?? '')); if (!p || !s || !this.height || !this.scene) return; const at = [p.x, this.height(p.x, -p.north) + 1, -p.north], pin = s.px * FOCUS;
      const R = 11, T = Math.ceil(pin + R * 2 + 3) * 2, D = DENSE(), c = document.createElement('canvas'); c.width = c.height = T * D; const g = c.getContext('2d')!; g.scale(D, D); g.translate(T / 2, T / 2 - pin - R - 1);
      g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fillStyle = '#f4efe1'; g.fill(); g.beginPath(); g.arc(0, 0, R - 2, 0, Math.PI * 2); g.fillStyle = '#8f3f2a'; g.fill(); g.fillStyle = '#fffdf6'; g.font = '700 12.5px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k + 1), 0, 0.8);
      const badge = new THREE.CanvasTexture(c); badge.colorSpace = THREE.NoColorSpace; badge.generateMipmaps = false; badge.minFilter = badge.magFilter = THREE.LinearFilter;
      for (const [map, size, own] of [[s.tex(FOCUS), pin * 2, false], [badge, T, true]] as const) { const o = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), new THREE.PointsMaterial({ map, size, sizeAttenuation: false, transparent: true, alphaTest: 0.01, depthTest: false, depthWrite: false })); o.renderOrder = own ? 52 : 51; o.frustumCulled = false; o.userData.own = own; this.scene.add(o); o.updateMatrixWorld(true); this.dealt.push(o); }
    });
  }
  /** The marker itself steps aside while its larger copy stands in for it. */
  private hide(i: number, on: boolean) {
    const p = this.list[i], s = this.sets.find((q) => q.layer === (p.layer ?? '')), k = s ? s.ps.indexOf(p) : -1; if (!s || k < 0) return;
    const a = s.obj.geometry.getAttribute('position') as THREE.BufferAttribute; a.setY(k, on || this.veiled.has(i) ? 1e7 : this.height!(p.x, -p.north) + 1); a.needsUpdate = true;
  }
  /** Places left off the map for now, by index: what a filter in a list has ruled out. */
  veiled: ReadonlySet<number> = new Set();
  veil(ids: ReadonlySet<number>) { const was = this.veiled; this.veiled = ids; if (this.height) for (const i of new Set([...was, ...ids])) this.hide(i, i === this.lit); }
  lit: number | null = null; private lamp: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null; private lampT = 0; private lampSet: { mat: THREE.PointsMaterial; obj: THREE.Points } | null = null;
  private size(layer?: string) { return (layer && this.style?.kinds?.[layer]?.size) || 1; }
  private grow(layer?: string) { return this.focused?.includes(layer ?? '') ? FOCUS : 1; }

  /** Each frame: markers follow their layer's switch and soften after dark. */
  frame(dt = 0.016) {
    const n = this.night?.() ?? 0, k = 1 - (this.style?.night ?? 0.3) * n, fade = 0.65 + (0.3 - 0.65) * n; // pins outside a focus: lighter fade by day, stronger after dark
    for (const s of this.sets) { s.obj.visible = LAYERS.find((l) => l.overlay === s.layer)?.on ?? true; s.mat.color.setScalar(k ** 0.45); s.mat.opacity = (s.dim ? fade : 1) * s.op; }
    if (this.lamp && this.lampSet) { this.lampT = Math.min(1, this.lampT + dt / 0.16); const e = 1 - (1 - this.lampT) ** 3; this.lamp.material.size = this.lampSet.mat.size * (1 + (LIT - 1) * e); this.lamp.material.color.setScalar(k ** 0.45); this.lamp.material.opacity = 1; this.lamp.visible = this.lampSet.obj.visible; }
  }

  private async draw() {
    const by = new Map<string, MapPlace[]>(); for (const p of this.list) { const k = p.layer ?? ''; by.set(k, [...(by.get(k) ?? []), p]); }
    for (const [layer, ps] of by) {
      const sign = this.shape(layer) === 'sign', px = (sign ? SIGN_PX : PIN_PX) * this.size(layer), icon = await this.pictogram(this.style!.kinds?.[layer]?.icon), made = new Map<number, THREE.Texture>();
      const tex = (scale: number) => { let t = made.get(scale); if (!t) made.set(scale, (t = this.marker(layer, sign, icon, px * scale * DENSE()))); return t; };
      const P: number[] = []; for (const p of ps) P.push(p.x, this.height!(p.x, -p.north) + 1, -p.north);
      const mat = new THREE.PointsMaterial({ map: tex(1), size: px * 2, sizeAttenuation: false, transparent: true, alphaTest: 0.01, depthTest: false, depthWrite: false });
      const obj = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), mat); obj.renderOrder = 48; obj.frustumCulled = false;
      this.scene!.add(obj); this.sets.push({ layer, ps, obj, mat, px, tex, op: this.style?.kinds?.[layer]?.opacity ?? 1 });
    }
  }

  /** One marker `H` canvas pixels tall, in the top half of a square with its tip at the centre: lit a little from above, cream edge, soft shadow. */
  private marker(layer: string, sign: boolean, icon: HTMLImageElement | null, H: number): THREE.Texture {
    const S = this.style!, kind = S.kinds?.[layer] ?? {}, h = Math.round(H), T = h * 2, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d')!;
    const k = h / (sign ? 41 : 32.5), top = 1 * k, drop = (on: boolean) => { g.shadowColor = on ? 'rgba(24,17,10,.5)' : 'transparent'; g.shadowBlur = on ? 2.4 * k : 0; g.shadowOffsetY = on ? 0.9 * k : 0; };
    // where it touches the ground
    g.save(); g.translate(T / 2, h - 0.6 * k); g.scale(1, 0.36); const spot = g.createRadialGradient(0, 0, 0, 0, 0, 5 * k); spot.addColorStop(0, 'rgba(24,17,10,.5)'); spot.addColorStop(1, 'rgba(24,17,10,0)'); g.fillStyle = spot; g.beginPath(); g.arc(0, 0, 5 * k, 0, Math.PI * 2); g.fill(); g.restore();
    const lit = (base: string, y0: number, y1: number) => { const f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, shade(base, 0.13)); f.addColorStop(0.55, base); f.addColorStop(1, shade(base, -0.16)); return f; };
    if (sign) {
      // a small trail sign: a board on a post, the post's foot on the ground
      const B = S.sign ?? {}, base = warm(six(B.board, '#6b5235')), edge = B.edge ?? '#f4efe1', x0 = T / 2 - 16 * k, post = () => { g.beginPath(); g.roundRect(x0 + 14.2 * k, 19 * k, 3.6 * k, 20.6 * k, 1.2 * k); }, board = () => { g.beginPath(); g.roundRect(x0 + 1.5 * k, top + 0.8 * k, 29 * k, 20.6 * k, 3.6 * k); };
      g.lineJoin = 'round'; g.strokeStyle = edge; g.lineWidth = 3 * k; // the edge is stroked first and half covered, so it stays outside the wood
      drop(true); post(); g.stroke(); board(); g.stroke(); drop(false); g.fillStyle = lit(base, 12 * k, 40 * k); post(); g.fill(); g.lineWidth = 3 * k; board(); g.stroke(); g.fillStyle = lit(base, top, 22 * k); board(); g.fill();
      if (icon) this.stamp(g, icon, B.icon ?? edge, T / 2, top + 11.1 * k, 17 * k);
    } else {
      const p = new Path2D(PIN), base = warm(six(S.groups?.[kind.group ?? '']?.pin, '#3b4d31')); g.save(); g.translate(T / 2 - 12 * k, 0); g.scale(k, k); g.lineJoin = 'round';
      drop(true); g.lineWidth = 2.6; g.strokeStyle = S.edge ?? '#f4efe1'; g.stroke(p); drop(false); g.fillStyle = lit(base, 3, 31); g.fill(p);
      g.restore();
      if (icon) this.stamp(g, icon, S.icon ?? '#f4efe1', T / 2, 12.1 * k, 12.6 * k);
    }
    // colours go straight to the display, so the texture is read as it is
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; return t;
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
