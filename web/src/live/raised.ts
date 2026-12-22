import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'; import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'; import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

/**
 * One trail lifted off the ground. 'wall' stands a see-through curtain under it that is taller where the trail runs higher,
 * so its climbs and drops can be read from the side; 'ribbon' floats it at one height over its shadow; 'off' leaves it on
 * the ground. The lift is set in screen pixels, so it looks alike at any zoom, and grows from the ground when it appears.
 */
export type Lift = 'wall' | 'ribbon' | 'off';
export interface RaisedLook { core: string; edge: string; /** line width and lift, in pixels */ width: number; lift: number }

/** Line segments have round ends that overlap at every joint, which shows as a row of beads once a line is see-through. This leaves the ends off while the line's opacity is under `below`. */
export function noBeads(m: LineMaterial, below: number): LineMaterial {
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('float alpha = opacity;', `float alpha = opacity; if (opacity < ${below.toFixed(3)} && abs(vUv.y) > 1.0) discard;`); };
  m.customProgramCacheKey = () => 'nobeads' + below.toFixed(3); return m;
}

/** climb in metres at which the curtain shows its full difference between low and high; flatter trails show less */
const FULL_RELIEF = 30, GROW = 0.28;
const STILL = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Raised {
  readonly group = new THREE.Group(); grown: number; private at = -1; private lo = Infinity; private span = 1; private amp = 0;
  private line = new LineSegmentsGeometry(); private wall: THREE.BufferGeometry | null = null; private P: Float32Array;
  /** ground: the trail's segments on the ground, as x, y, z of each end in turn */
  constructor(ground: number[], look: RaisedLook, private mode: Lift, private px = look.lift, grown = 0, order = 46) {
    this.grown = STILL || mode === 'off' ? 1 : grown; this.P = new Float32Array(ground); let hi = -Infinity;
    for (let i = 1; i < ground.length; i += 3) { this.lo = Math.min(this.lo, ground[i]); hi = Math.max(hi, ground[i]); }
    this.span = Math.max(0.1, hi - this.lo); this.amp = Math.min(1, this.span / FULL_RELIEF); this.line.setPositions(this.P.slice());
    const add = (geo: LineSegmentsGeometry, w: number, c: string, a: number, o: number) => { const m = new LineSegments2(geo, noBeads(new LineMaterial({ color: new THREE.Color(c), linewidth: w, transparent: true, opacity: a, depthTest: false, depthWrite: false }), 0.5)); m.renderOrder = o; m.frustumCulled = false; this.group.add(m); };
    if (mode !== 'off') add(new LineSegmentsGeometry().setPositions(this.P), look.width + 3, '#1f1a14', mode === 'ribbon' ? 0.4 : 0.25, order);
    if (mode === 'wall') {
      // two triangles for each segment: a and b on the ground, A and B on the line above
      const n = this.P.length / 6, k = new Float32Array(n * 6); for (let i = 0; i < n; i++) k.set([0, 0, 1, 0, 1, 1], i * 6);
      this.wall = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 18), 3)).setAttribute('k', new THREE.BufferAttribute(k, 1));
      const m = new THREE.Mesh(this.wall, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(look.core) } },
        vertexShader: 'attribute float k; varying float v; void main(){ v = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 c; varying float v; void main(){ gl_FragColor = vec4(c, mix(0.18, 0.72, v)); }' }));
      m.renderOrder = order + 0.1; m.frustumCulled = false; this.group.add(m);
    }
    add(this.line, look.width + 3.5, look.edge, 1, order + 0.2); add(this.line, look.width, look.core, 1, order + 0.3);
  }

  /** How far above the ground the line is at a ground height y, in metres. */
  up(y: number) { return this.mode === 'off' ? 0 : Math.max(0, this.at) * (this.mode === 'wall' ? 0.45 + (1.1 * this.amp * (y - this.lo)) / this.span : 1); }

  /** Each frame: grow, and keep the lift the same size on screen. `flat` lays it on the ground (while riding it). */
  frame(dt: number, mpp: number, flat: boolean) {
    this.grown = Math.min(1, this.grown + dt / GROW); const e = 1 - (1 - this.grown) ** 3, want = flat || this.mode === 'off' ? 0 : Math.min(600, this.px * mpp) * e;
    if (this.at >= 0 && Math.abs(want - this.at) <= this.at * 0.01) return; this.at = want;
    const P = this.P, L = (this.line.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data, l = L.array, W = this.wall?.getAttribute('position') as THREE.BufferAttribute | undefined, w = W?.array;
    for (let i = 0, j = 0; i < P.length; i += 6, j += 18) {
      const ya = P[i + 1] + this.up(P[i + 1]), yb = P[i + 4] + this.up(P[i + 4]); l[i + 1] = ya; l[i + 4] = yb; if (!w) continue;
      const v = [P[i], P[i + 1], P[i + 2], P[i + 3], P[i + 4], P[i + 5], P[i], ya, P[i + 2], P[i + 3], P[i + 4], P[i + 5], P[i + 3], yb, P[i + 5], P[i], ya, P[i + 2]]; for (let q = 0; q < 18; q++) w[j + q] = v[q];
    }
    L.needsUpdate = true; if (W) W.needsUpdate = true;
  }
}
