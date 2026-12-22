import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { noBeads } from './raised.ts';
import { LAYERS, addLayer, type Layer } from './layers.ts';

/**
 * Lines and dots a city may bake beside its tiles: things that have a place but are not buildings or feeds, such as an old
 * shoreline, a flood line, power lines. /city/o/meta.json lists them; each is /city/o/<id>.json, in metres east and north
 * of the city's centre: { lines: [[x, n, x, n, ...], ...], points: [x, n, ...] }. Each becomes a layer, off until asked for.
 * They are drawn over the city and show through it: most of them are under the ground or not there yet. Lines are a few
 * pixels wide whatever the distance, with a faint wider band behind, since a hairline is lost against streets and roofs.
 *
 * A layer may carry a `style` (OverlayStyle) to be drawn differently: thinner as the camera pulls back, a band of another
 * colour behind (a casing), another colour after dark. A layer without one is drawn exactly as above.
 */
export interface OverlayStyle {
  /** core width in pixels, up close and far away */
  width?: [number, number];
  /** the band behind the core: width in pixels up close and far away, and its opacity */
  band?: [number, number]; bandOpacity?: number;
  /** colour of the band (a casing); the layer's colour when left out */
  casing?: string;
  /** colours after dark, for the core and the band; the day colours when left out */
  night?: string; nightCasing?: string;
  /** camera distance in metres at which the 'up close' and 'far away' widths apply; between them the change is eased */
  range?: [number, number];
}
interface OverlayInfo { id: string; name: string; color: string; group?: Layer['group']; note?: string; style?: OverlayStyle; /** shown from the start (a visitor's own choice, once made, is kept) */ on?: boolean; /** its mark in the Layers panel: 'pin' or 'sign' for places, a line swatch otherwise */ icon?: 'pin' | 'sign' }
/** a name the city bakes beside its overlays, such as a trail system: metres east and north of the centre, and how big it is */
export interface OverlayLabel { n: string; x: number; north: number; size?: number }
interface Styled { core: LineMaterial; band: LineMaterial; s: Required<Pick<OverlayStyle, 'width' | 'band' | 'bandOpacity' | 'range'>>; day: THREE.Color; dark: THREE.Color; cDay: THREE.Color; cDark: THREE.Color }
/** what the engine tells a styled layer each frame */
export interface OverlayView { dist: number; night: number; /** 0 to 1: styled layers step back while one of their lines is picked out */ fade?: number }

/** Test switch ?colors=easy-4f7a3a-3f6330,paved-7a5c78: try a colour (day, then night) on the layers whose id ends that way, without a bake. */
const TRY = new Map((new URLSearchParams(location.search).get('colors') ?? '').split(',').flatMap((c) => { const m = /^([a-z]+)-([0-9a-f]{6})(?:-([0-9a-f]{6}))?$/i.exec(c); return m ? [[m[1], ['#' + m[2], '#' + (m[3] ?? m[2])]] as const] : []; }));

const hex = (c: string | undefined, or: string) => new THREE.Color(c && /^#[0-9a-f]{6}$/i.test(c) ? c : or);

export class Overlays {
  private objs = new Map<string, THREE.Object3D | 'loading'>(); private v = ''; private info = new Map<string, OverlayInfo>(); private styled: Styled[] = []; labels: OverlayLabel[] = [];
  constructor(private scene: THREE.Scene, private height: (x: number, z: number) => number, private view?: () => OverlayView) {}

  /** Read the list and add its layers. Quiet in a city that has none. */
  async load(): Promise<boolean> {
    try {
      const r = await fetch('/city/o/meta.json', { priority: 'low', cache: 'no-cache' }); if (!r.ok) return false; const m = (await r.json()) as { v: string; overlays: OverlayInfo[]; labels?: OverlayLabel[] }; this.v = m.v; this.labels = (m.labels ?? []).filter((l) => typeof l.n === 'string' && Number.isFinite(l.x) && Number.isFinite(l.north));
      for (const o of m.overlays) { const c = TRY.get(o.id.split('-').pop()!); if (c && o.style) { o.color = c[0]; o.style.night = c[1]; } this.info.set(o.id, o); addLayer({ id: 'o:' + o.id, name: o.name, group: o.group ?? 'Under the city', on: o.on === true, icon: o.icon === 'pin' || o.icon === 'sign' ? o.icon : 'dot', color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#c9a23f', night: o.style?.night, far: 99, note: o.note, overlay: o.id }); }
      return m.overlays.length > 0 || this.labels.length > 0;
    } catch { return false; }
  }

  /** Show what is switched on, fetching each the first time. */
  sync() {
    for (const l of LAYERS) {
      if (!l.overlay) continue; const o = this.objs.get(l.overlay);
      if (o && o !== 'loading') o.visible = l.on;
      else if (!o && l.on) { this.objs.set(l.overlay, 'loading'); void this.build(l).then((g) => { if (g) { g.visible = l.on; this.objs.set(l.overlay!, g); this.scene.add(g); } else this.objs.delete(l.overlay!); }); }
    }
  }

  /** Each frame: styled layers follow the camera's distance and the dark. Nothing to do in a city without styles. */
  frame() {
    if (!this.styled.length || !this.view) return;
    const { dist, night, fade = 0 } = this.view();
    for (const t of this.styled) {
      const [n0, n1] = t.s.range, k = Math.min(1, Math.max(0, Math.log(dist / n0) / Math.log(n1 / n0))), e = k * k * (3 - 2 * k);
      t.core.linewidth = t.s.width[0] + (t.s.width[1] - t.s.width[0]) * e;
      t.band.linewidth = t.s.band[0] + (t.s.band[1] - t.s.band[0]) * e;
      t.band.opacity = t.band.linewidth < 0.5 ? 0 : t.s.bandOpacity * (1 - fade); t.core.opacity = 0.96 * (1 - fade);
      t.core.color.copy(t.day).lerp(t.dark, night); t.band.color.copy(t.cDay).lerp(t.cDark, night);
    }
  }

  private async build(l: Layer): Promise<THREE.Object3D | null> {
    try {
      const r = await fetch(`/city/o/${l.overlay}.json?v=${this.v}`); if (!r.ok) return null; const d = (await r.json()) as { lines?: number[][]; points?: number[] };
      const g = new THREE.Group(), col = new THREE.Color(l.color), P: number[] = [], at = (x: number, n: number, up: number) => { P.push(x, this.height(x, -n) + up, -n); };
      const st = this.info.get(l.overlay!)?.style;
      // long runs are cut every 40 m so they follow the ground instead of cutting through hills
      for (const s of d.lines ?? []) for (let i = 0; i + 3 < s.length; i += 2) { const k = Math.max(1, Math.ceil(Math.hypot(s[i + 2] - s[i], s[i + 3] - s[i + 1]) / 40)); for (let j = 0; j < k; j++) for (const f of [j / k, (j + 1) / k]) at(s[i] + (s[i + 2] - s[i]) * f, s[i + 1] + (s[i + 3] - s[i + 1]) * f, 2.5); }
      if (P.length) {
        const geo = new LineSegmentsGeometry().setPositions(P), mats: LineMaterial[] = [];
        // without a style: the band and the core in the layer's colour, as always. With one: its widths, casing and night colours.
        const layers: [number, number, THREE.Color][] = st ? [[st.band?.[0] ?? 7, st.bandOpacity ?? 0.22, hex(st.casing, l.color)], [st.width?.[0] ?? 3, 0.96, col.clone()]] : [[7, 0.22, col], [2.6, 0.96, col]];
        for (const [w, a, c] of layers) { const mat = new LineMaterial({ color: c, linewidth: w, transparent: true, opacity: a, depthTest: false, depthWrite: false }); if (st) noBeads(mat, a * 0.98); mats.push(mat); const m = new LineSegments2(geo, mat); m.renderOrder = 45; m.frustumCulled = false; g.add(m); }
        if (st) this.styled.push({ band: mats[0], core: mats[1], s: { width: st.width ?? [3, 1], band: st.band ?? [7, 0], bandOpacity: st.bandOpacity ?? 0.22, range: st.range ?? [1500, 20000] },
          day: col.clone(), dark: hex(st.night, l.color), cDay: hex(st.casing, l.color), cDark: hex(st.nightCasing ?? st.casing, st.casing ?? l.color) });
      }
      const Q: number[] = []; for (let i = 0; i + 1 < (d.points?.length ?? 0); i += 2) { const x = d.points![i], n = d.points![i + 1]; Q.push(x, this.height(x, -n) + 3, -n); }
      if (Q.length) { const m = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)), new THREE.PointsMaterial({ color: col, size: 8, sizeAttenuation: false, transparent: true, opacity: 0.95, depthTest: false })); m.renderOrder = 45; m.frustumCulled = false; g.add(m); }
      return g;
    } catch { return null; }
  }
}
