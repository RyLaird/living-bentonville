import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { clearTrees } from '../engine/trees.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { Square } from '../../../shared/city.ts';
import { Body, Folk } from './figures.ts';
import { Stroll, crowd } from './stroll.ts';

/**
 * The town square (city.json `square`): a running fountain in a ring of paving, people sitting by it, people walking
 * the paths and sidewalks about and a few riding through (stroll.ts says who goes where). Everyone is drawn a little larger than life, more so from
 * far off, so the square reads as the busy place it is. The fountain is in the spirit of one, not a model of the real one.
 */
const WORLD = 'varying vec3 vW,vN,vL; void main(){ vec4 w=modelMatrix*vec4(position,1.); vL=position; vW=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }';
const STONE = COMMON_FRAG + /* glsl */ `varying vec3 vW,vN,vL; uniform float uWood; void main(){ vec3 N=normalize(vN); if(dot(N,cameraPosition-vW)<0.) N=-N; float r=length(vL.xz); vec3 k=mix(vec3(.60,.55,.46),vec3(.33,.19,.10),uWood); k*=.9+.2*noise(vL.xz*.13+vL.y*.21); if(uWood<.5) k*=mix(.62,1.,smoothstep(-.1,.5,vL.y)); k=mix(k,vec3(.86,.88,.92),uSnow*smoothstep(.6,.9,N.y)*.7);
  vec3 c=lit(k,N,vW,.95)+k*uLamps*(uWood>.5?vec3(.45,.32,.2):mix(vec3(1.25,.92,.55),vec3(.5,.36,.22),smoothstep(2.5,5.,r))); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`;
// rings of brick and stone, with the fountain's light on them after dark
const PAVING = COMMON_FRAG + /* glsl */ `varying vec3 vW,vN,vL; uniform vec2 uRing; void main(){ float r=length(vL.xz),a=atan(vL.z,vL.x),px=max(length(dFdx(vW)),length(dFdy(vW))),see=smoothstep(.35,.08,px); float row=floor(r/.42),n=floor(r*6.2832/.8),b=h21(vec2(row,floor((a/6.2832+.5)*n+row*.5))); vec3 k=mix(vec3(.50,.29,.21),vec3(.60,.38,.28),b*see+.5*(1.-see)); float band=step(abs(r-uRing.x-.35),.35)+step(abs(r-uRing.y+.3),.3); k=mix(k,vec3(.68,.63,.54),min(1.,band)); k*=1.-.14*see*step(.86,fract(r/.42)); k=mix(k,vec3(.86,.88,.92),uSnow*.55); k*=1.-.3*uWet;
  vec3 c=lit(k,vec3(0.,1.,0.),vW,1.)+k*vec3(1.,.72,.42)*uLamps*(.12+.95*exp(-max(0.,r-uRing.x)*.42)); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`;
const POOL = COMMON_FRAG + /* glsl */ `varying vec3 vW,vN,vL; void main(){ float r=length(vL.xz),t=uTime; vec2 e=vec2(.06,0.); float n1=noise(vL.xz*.09+vec2(t*.03,t*.021)),n2=noise(vL.zx*.16-vec2(t*.04,0.)); float ring=sin(r*7.-t*5.)*.5; vec3 N=normalize(vec3((n1-.5)*.7+ring*.12*vL.x/max(r,.2),1.,(n2-.5)*.7+ring*.12*vL.z/max(r,.2))),V=normalize(cameraPosition-vW),R=reflect(-V,N);
  vec3 deep=mix(vec3(.07,.24,.27),vec3(.20,.46,.47),smoothstep(.35,.75,n1*.6+n2*.4)); float foam=smoothstep(.55,.9,n2+.45*exp(-pow((r-2.75)/.55,2.))); vec3 c=lit(mix(deep,vec3(.85,.92,.93),foam*.75),N,vW,1.); c+=sky(vec3(R.x,abs(R.y),R.z))*(.06+.5*pow(1.-max(dot(N,V),0.),4.)); c+=(deep*1.5+vec3(.30,.26,.16)*(.5+foam))*uLamps*1.1; gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`;
// falling sheets: streaks sliding down, thinning as they go
const SHEET = COMMON_FRAG + /* glsl */ `varying vec3 vW,vN,vL; void main(){ float a=atan(vL.z,vL.x); float s=noise(vec2(a*1.9,vL.y*.10+uTime*.55))*.6+noise(vec2(a*4.1+.3,vL.y*.22+uTime*.9))*.4; float k=smoothstep(.38,.72,s); vec3 c=lit(vec3(.80,.90,.93),vec3(0.,1.,0.),vW,1.)+vec3(1.,.86,.6)*uLamps*.55; gl_FragColor=vec4(fog(c,vW,cameraPosition),.16+.58*k); }`;
// drops thrown up and falling back, each on its own clock
const DROP_VERT = COMMON_VERT + /* glsl */ `uniform float uPx; attribute vec4 from; attribute vec3 up; varying vec3 vW; varying float vA; void main(){ float life=up.z,t=fract(uTime/life+from.w)*life; float y=from.y+up.x*t-4.9*t*t; vec2 d=normalize(from.xz+vec2(1e-5)); vec4 w=modelMatrix*vec4(from.x+d.x*up.y*t,y,from.z+d.y*up.y*t,1.); vW=w.xyz; vec4 m=viewMatrix*w; gl_Position=projectionMatrix*m; float s=.2/(uPx*-m.z); gl_PointSize=clamp(s,1.,24.); vA=min(1.,s)*smoothstep(0.,.05,t/life)*.85; }`;
const DROP_FRAG = COMMON_FRAG + 'varying vec3 vW; varying float vA; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; vec3 c=lit(vec3(.88,.95,.97),vec3(0.,1.,0.),vW,1.)+vec3(1.,.86,.6)*uLamps*.9; gl_FragColor=vec4(fog(c,vW,cameraPosition),vA*(1.-d*.6)); }';
const PLAIN = 'void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }';
const lathe = (p: [number, number][], n = 48) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
/** the basin is drawn 5 m across its radius and scaled to the city's */
const R0 = 5, SEAT = 1.3;

export class TownSquare {
  private group = new THREE.Group(); private folk: Folk; private stroll: Stroll; private riders: Stroll; private seats: { x: number; y: number; z: number; head: number; seed: number }[] = []; private stone: THREE.Mesh | null = null;
  constructor(scene: THREE.Scene, casters: THREE.Object3D[], sq: Square, private ground: (x: number, z: number) => number) {
    this.stroll = new Stroll(sq.walkers, sq.walks); this.riders = new Stroll(sq.riders ?? 0, sq.rides ?? [], true); if (sq.fountain) this.fountain(sq.fountain, casters);
    this.folk = new Folk(scene, [this.stroll, this.riders], this.seats.length); scene.add(this.group); this.group.updateMatrixWorld(true);
  }
  private fountain(f: NonNullable<Square['fountain']>, casters: THREE.Object3D[]) {
    const x = toX(f.lon), z = toZ(f.lat), k = f.r / R0, paved = f.paved ?? f.r + 3.5, y = this.ground(x, z) + 0.15, mat = (fragmentShader: string, more: object = {}, uniforms: object = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, vertexShader: WORLD, fragmentShader, side: THREE.DoubleSide, ...more }), glassy = { transparent: true, depthWrite: false };
    clearTrees(x, z, f.r + 1.5); // no tree stands in the water
    const put = (g: THREE.BufferGeometry, m: THREE.Material, order = 9) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.setScalar(k); o.renderOrder = order; this.group.add(o); return o; };
    // paving, laid on the ground ring by ring
    const P: number[] = [], RINGS = 6, N = 64, at = (i: number, j: number) => { const r = f.r * 0.9 + ((paved - f.r * 0.9) * i) / RINGS, a = (j / N) * Math.PI * 2, u = Math.cos(a) * r, v = Math.sin(a) * r; return [u, this.ground(x + u, z + v) + 0.2 - y, v]; };
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < N; j++) P.push(...at(i, j), ...at(i, j + 1), ...at(i + 1, j + 1), ...at(i, j), ...at(i + 1, j + 1), ...at(i + 1, j));
    put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), new THREE.ShaderMaterial({ uniforms: { ...U, uRing: { value: new THREE.Vector2(f.r, paved) } }, vertexShader: 'varying vec3 vW,vN,vL; void main(){ vec4 w=modelMatrix*vec4(position,1.); vL=position; vW=w.xyz; vN=vec3(0.,1.,0.); gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: PAVING, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 }), 8).scale.setScalar(1);
    // basin, two bowls on a column
    const solid = new THREE.ShaderMaterial({ vertexShader: PLAIN, fragmentShader: 'void main(){}', side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2 }), B = new Body();
    for (const g of [lathe([[5, -1.2], [5, 0.12], [4.85, 0.16], [4.78, 0.55], [4.95, 0.62], [5, 0.7], [4.95, 0.78], [4.3, 0.78], [4.25, 0.7], [4.25, 0.1]], 64), lathe([[1.05, 0.2], [1.05, 0.75], [0.6, 0.95], [0.42, 1.5], [0.5, 2.1], [1.2, 2.3], [2, 2.72], [2.08, 2.85], [1.95, 2.85], [1.1, 2.5], [0.38, 2.5], [0.28, 3.3], [0.34, 3.75], [0.8, 3.9], [1.14, 4.15], [1.18, 4.26], [1.06, 4.26], [0.6, 4.05], [0.18, 4.05], [0.14, 4.6], [0.01, 4.75]])]) B.add(g, 0, 0);
    this.stone = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)), mat(STONE, {}, { uWood: { value: 0 } })); this.stone.userData.depth = solid; casters.push(this.stone);
    const disc = (r: number, h: number) => new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2).translate(0, h, 0), pool = mat(POOL), sheet = mat(SHEET, glassy); put(disc(4.28, 0.6), pool); put(disc(1.96, 2.8), pool); put(disc(1.06, 4.22), pool);
    const fall = (r: number, top: number, low: number, out: number) => lathe(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [r + out * t, top - (top - low) * t * t] as [number, number]; })); put(fall(2.06, 2.85, 0.6, 0.66), sheet, 12); put(fall(1.17, 4.26, 2.82, 0.42), sheet, 12);
    // a plume from the top, and a ring of jets leaning in from the edge
    let seed = 99; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, from: number[] = [], up: number[] = [], throwUp = (px: number, py: number, pz: number, v: number, out: number, end: number) => { from.push(px, py, pz, rnd()); up.push(v, out, (v + Math.sqrt(v * v + 19.6 * (py - end))) / 9.8); };
    for (let i = 0; i < 170; i++) { const a = rnd() * 6.283; throwUp(Math.cos(a) * 0.05, 4.7, Math.sin(a) * 0.05, 5 + rnd() * 1.5, 0.2 + rnd() * 0.75, 4.2); }
    for (let j = 0; j < 16; j++) for (let i = 0; i < 34; i++) { const a = ((j + 0.5) / 16) * 6.283 + (rnd() - 0.5) * 0.03; throwUp(Math.cos(a) * 4.1, 0.6, Math.sin(a) * 4.1, 5.9 + rnd() * 0.35, -1 - rnd() * 0.08, 0.6); }
    const d = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((from.length / 4) * 3), 3)).setAttribute('from', new THREE.Float32BufferAttribute(from, 4)).setAttribute('up', new THREE.Float32BufferAttribute(up, 3)), new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, ...glassy })); d.position.set(x, y, z); d.scale.setScalar(k); d.frustumCulled = false; d.renderOrder = 13; this.group.add(d);
    // benches facing the water, and people on them and on the basin's edge
    const wood = new Body(), dirs = (b: number): [number, number] => [Math.sin((b * Math.PI) / 180), -Math.cos((b * Math.PI) / 180)], sit = (px: number, pz: number, h: number, head: number) => this.seats.push({ x: x + px, z: z + pz, y: h, head, seed: rnd() });
    for (const [b, far] of f.benches ?? []) {
      const [ux, uz] = dirs(b), face = Math.atan2(-ux, -uz), bx = ux * far, bz = uz * far, h = this.ground(x + bx, z + bz) + 0.12; for (const [w, t, dd, oy, oz] of [[2.6, 0.1, 0.62, 0.55, 0], [2.6, 0.5, 0.09, 0.75, -0.34], [0.12, 0.6, 0.55, 0.25, 0.001], [0.12, 0.6, 0.55, 0.25, -0.001]]) { const g = new THREE.BoxGeometry(w, t, dd).translate(oz === 0.001 ? 1.05 : oz === -0.001 ? -1.05 : 0, oy, oz).rotateY(face); wood.add(g, 0, 0, [bx, h - y, bz]); }
      for (const o of [-0.65, 0.55]) if (rnd() < 0.8) sit(bx + Math.cos(face) * o, bz - Math.sin(face) * o, h + 0.6, face);
    }
    if (wood.p.length) { const m = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wood.p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(wood.n, 3)), mat(STONE, {}, { uWood: { value: 1 } })); m.scale.setScalar(1); m.userData.depth = solid; casters.push(m); }
    for (let i = 0; i < 13; i++) { const b = i * 27.7 + rnd() * 12, [ux, uz] = dirs(b); sit(ux * f.r * 0.95, uz * f.r * 0.95, y + 0.78 * k, Math.atan2(ux, uz) + (rnd() - 0.5) * 0.7); }
  }
  /** `hour` and the weather say how many are out; `mpp`, metres per pixel, how large they are drawn. */
  frame(dt: number, mpp: number, hour: number, rain: number, on: boolean) {
    this.group.visible = mpp < 6; if (this.stone) for (const o of this.group.children) o.visible = this.group.visible; // the shadow pass asks each object, not its group
    const near = on && mpp < 2.4; this.folk.group.visible = near; if (!near) return;
    const big = Math.min(2.1, Math.max(1.3, mpp * 3)), share = crowd(hour) * (1 - 0.7 * Math.min(1, rain * 2.5)) * (1 - 0.45 * U.uSnow.value);
    this.stroll.step(dt, share, big / 1.3); this.riders.step(dt, share, big / 1.3);
    this.folk.walk(big, this.ground, 0.14);
    // the seat is at 0.5 of a figure's height unit: hips (0.88) come down by 0.38
    const n = Math.round(this.seats.length * share * (rain > 0.1 ? 0.2 : 1)); this.seats.forEach((q, i) => { if ((i * 7) % this.seats.length < n) this.folk.person.add(q.x, q.y - 0.42 * SEAT, q.z, q.head, 0, -1, SEAT, q.seed); });
    this.folk.flush();
  }
}
