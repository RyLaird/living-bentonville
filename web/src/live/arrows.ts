import * as THREE from 'three';

/**
 * Small arrowheads along trails ridden one way, in the trail's own colour. They are sized in screen pixels, a
 * little smaller and further apart as the camera pulls back: each line has one at its middle, then more between as the camera comes closer, so none jump about
 * while zooming. From far off there are none. All of them are one draw call.
 */
export interface ArrowPath { /** the trail it belongs to */ id: number; /** x, n, x, n ... in the direction ridden */ line: number[] }
/** How a trail's arrows look now: its colour, and how clearly they show (0 hidden); up lifts them with a raised line. */
export interface ArrowLook { color: THREE.Color; edge: THREE.Color; alpha: number; up?: (y: number) => number }

/** metres between arrows at the closest zoom; then, close up and zoomed out, the pixels of line around each arrow and its size in pixels */
const CLOSEST = 25, ROOM = [100, 135], SIZE = [13, 9];

export class Arrows {
  private mesh: THREE.Mesh | null = null; private ids: number[] = []; private y0: number[] = [];
  constructor(private scene: THREE.Scene, private height: (x: number, z: number) => number) {}

  /** Place the arrows. Their look comes from paint(). */
  set(paths: ArrowPath[]) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh = null; }
    const pos: number[] = [], dir: number[] = [], gap: number[] = []; this.ids = []; this.y0 = [];
    for (const { id, line } of paths) {
      const at = [0]; for (let k = 2; k + 1 < line.length; k += 2) at.push(at[at.length - 1] + Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1])); const L = at[at.length - 1]; if (L < 8) continue;
      const point = (d: number) => { d = Math.max(0, Math.min(L, d)); let k = 1; while (k < at.length - 1 && at[k] < d) k++; const f = (d - at[k - 1]) / (at[k] - at[k - 1] || 1), i = (k - 1) * 2; return [line[i] + (line[i + 2] - line[i]) * f, line[i + 1] + (line[i + 3] - line[i + 1]) * f]; };
      // the middle first, then the middles of what is left, down to CLOSEST metres: `gap` is the spacing an arrow comes in at
      for (let n = 1; n === 1 || L / n >= CLOSEST; n *= 2) for (let j = 0; j < n; j++) {
        const d = (L * (j + 0.5)) / n, [x, no] = point(d), a = point(d - 5), b = point(d + 5), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, y = this.height(x, -no) + 3;
        pos.push(x, y, -no); dir.push((b[0] - a[0]) / l, 0, -(b[1] - a[1]) / l); gap.push(L / n); this.ids.push(id); this.y0.push(y);
      }
    }
    if (!this.ids.length) return;
    const n = this.ids.length, inst = (a: number[] | Float32Array, k: number) => new THREE.InstancedBufferAttribute(new Float32Array(a), k), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
    g.setAttribute('at', inst(pos, 3)).setAttribute('dir', inst(dir, 3)).setAttribute('gap', inst(gap, 1)).setAttribute('core', inst(new Float32Array(n * 4), 4)).setAttribute('edge', inst(new Float32Array(n * 3), 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { view: { value: new THREE.Vector2(1, 1) }, room: { value: new THREE.Vector2(...ROOM) }, size: { value: new THREE.Vector2(...SIZE) } },
      vertexShader: `attribute vec3 at, dir, edge; attribute float gap; attribute vec4 core; uniform vec2 view; uniform vec2 room, size; varying vec2 q; varying vec4 c; varying vec3 e;
        void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(at, 1.0), f = projectionMatrix * modelViewMatrix * vec4(at + dir, 1.0);
          float px = 0.5 * view.y * projectionMatrix[1][1] / max(p.w, 0.001), far = 1.0 - smoothstep(0.3, 1.5, px), need = mix(room.x, room.y, far), show = smoothstep(need * 0.8, need, gap * px) * smoothstep(0.14, 0.24, px); // none in the wide view, where a trail is a hairline
         
          vec2 d = (f.xy / f.w - p.xy / p.w) * view; float l = length(d); d = l > 1e-6 ? d / l : vec2(0.0, 1.0);
          q = position.xy; c = vec4(core.rgb, core.a * show); e = edge; vec2 o = (d * q.y + vec2(d.y, -d.x) * q.x) * mix(size.x, size.y, far) * 0.5;
          gl_Position = p.w <= 0.0 || c.a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : p + vec4(o * 2.0 / view * p.w, 0.0, 0.0); }`,
      // an arrowhead with a notched tail, with an even edge around it
      fragmentShader: `varying vec2 q; varying vec4 c; varying vec3 e;
        void main(){ float side = (0.66 - q.y - abs(q.x) * 1.75) / 2.016, tail = (q.y + 0.72 - (0.62 - abs(q.x)) * 0.5) / 1.118, d = min(side, tail), w = fwidth(q.y);
          float a = smoothstep(-0.2 - w, -0.2 + w, d); if (a < 0.01) discard; gl_FragColor = vec4(mix(e, c.rgb, smoothstep(-w, w, d)), a * c.a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; this.mesh.onBeforeRender = (r) => { r.getViewport(VP); m.uniforms.view.value.set(VP.z, VP.w); }; // the page's own pixels, whatever the scene is drawn at
    this.scene.add(this.mesh);
  }

  /** Give every arrow its trail's look. Call when a look changes, not every frame. */
  paint(look: (id: number) => ArrowLook) {
    if (!this.mesh) return; const g = this.mesh.geometry, at = g.getAttribute('at') as THREE.BufferAttribute, core = g.getAttribute('core') as THREE.BufferAttribute, edge = g.getAttribute('edge') as THREE.BufferAttribute, L = new Map<number, ArrowLook>();
    this.ids.forEach((id, i) => { let l = L.get(id); if (!l) L.set(id, (l = look(id))); const y = this.y0[i]; at.setY(i, y + (l.up?.(y) ?? 0)); core.setXYZW(i, l.color.r, l.color.g, l.color.b, l.alpha); edge.setXYZ(i, l.edge.r, l.edge.g, l.edge.b); });
    at.needsUpdate = core.needsUpdate = edge.needsUpdate = true;
  }
}
const VP = new THREE.Vector4();

/** The lines of a one-way trail pointed the way it is ridden, if that is downhill; none when it climbs or only rolls along.
 *  `turn`: the direction is not known, only that it is ridden downhill, so each line is pointed at its lower end. */
export function downhill(lines: number[][], height: (x: number, z: number) => number, turn = false): number[][] {
  const drop = (l: number[]) => height(l[0], -l[1]) - height(l[l.length - 2], -l[l.length - 1]);
  if (turn) return lines.flatMap((l) => { const d = drop(l); if (Math.abs(d) < 1) return []; if (d > 0) return [l]; const r: number[] = []; for (let k = l.length - 2; k >= 0; k -= 2) r.push(l[k], l[k + 1]); return [r]; });
  let L = 0, D = 0; for (const l of lines) { D += drop(l); for (let k = 0; k + 3 < l.length; k += 2) L += Math.hypot(l[k + 2] - l[k], l[k + 3] - l[k + 1]); }
  return D >= STEEP * L && L > 0 ? lines : [];
}
/** the average grade from which a one-way trail counts as a downhill one: a one-way loop comes back to its height and stays under it */
const STEEP = 0.02;
