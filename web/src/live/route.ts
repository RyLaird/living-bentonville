import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

/** A planned ride on the map: a line for each leg over a dark casing, and a numbered marker at the start and each stop. */
export interface RouteLeg { line: number[]; color: string; width: number }
export interface RouteMark { x: number; n: number; text: string; color: string }

export class RouteLine {
  private g: THREE.Group | null = null; private m: THREE.Group | null = null;
  /** `top` is drawn over the finished picture, as the place markers are: the numbers go there, over the pins. */
  constructor(private scene: THREE.Scene, private top: THREE.Scene, private height: (x: number, z: number) => number) {}
  clear() { for (const g of [this.g, this.m]) { g?.removeFromParent(); g?.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); }); } this.g = this.m = null; }
  /** is a ride drawn and showing? */
  get on() { return !!this.g?.visible; }
  show(on: boolean) { for (const g of [this.g, this.m]) if (g) g.visible = on; }
  draw(legs: RouteLeg[], marks: RouteMark[]) {
    this.clear(); const g = (this.g = new THREE.Group()), over = (this.m = new THREE.Group());
    const lines = (P: number[], w: number, color: string, opacity: number, order: number, geo = new LineSegmentsGeometry().setPositions(P)) => { const m = new LineSegments2(geo, new LineMaterial({ color: new THREE.Color(color), linewidth: w, transparent: true, opacity, depthTest: false, depthWrite: false })); m.renderOrder = order; m.frustumCulled = false; g.add(m); return geo; };
    legs.forEach((l, i) => {
      const P: number[] = [], s = l.line; for (let k = 0; k + 3 < s.length; k += 2) { const m = Math.max(1, Math.ceil(Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1]) / 20)); for (let j = 0; j < m; j++) for (const f of [j / m, (j + 1) / m]) { const x = s[k] + (s[k + 2] - s[k]) * f, n = s[k + 1] + (s[k + 3] - s[k + 1]) * f; P.push(x, this.height(x, -n) + 3, -n); } }
      if (P.length) lines(P, l.width, l.color, 1, 44 + i * 0.01, lines(P, l.width + 4, '#1f1a14', 0.55, 43));
    });
    for (const [i, k] of marks.entries()) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.beginPath(); x.arc(32, 32, 30, 0, Math.PI * 2); x.fillStyle = '#1f1a14'; x.fill(); x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.fillStyle = k.color; x.fill();
      x.fillStyle = '#1b1712'; x.font = '700 32px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(k.text, 32, 34); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.NoColorSpace; /* straight to the display */
      const p = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([k.x, this.height(k.x, -k.n) + 3, -k.n], 3)), new THREE.PointsMaterial({ map, size: 26, sizeAttenuation: false, depthTest: false, transparent: true, alphaTest: 0.05 })); p.renderOrder = 51 + i * 0.01; p.frustumCulled = false; over.add(p);
    }
    g.updateMatrixWorld(true); over.updateMatrixWorld(true); this.scene.add(g); this.top.add(over);
  }
}
