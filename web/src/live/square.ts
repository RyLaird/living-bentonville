import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { clearTrees } from '../engine/trees.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { Square } from '../../../shared/city.ts';
import { Stroll, crowd } from './stroll.ts';

/**
 * The town square (city.json `square`): a running fountain in a ring of paving, people sitting by it, people walking
 * the paths and sidewalks about and a few riding through (stroll.ts says who goes where). Everyone is drawn a little larger than life, more so from
 * far off, so the square reads as the busy place it is. The fountain is in the spirit of one, not a model of the real one.
 */
type V = [number, number, number];
const lin = (h: string): V => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const SHIRTS = ['#c4512d', '#e3a62f', '#2c7f78', '#f4efe1', '#7a3350', '#3f6f9e', '#d98a7a', '#55704a', '#e9dcc0', '#35506b', '#b6452f', '#8fb0c2'].map(lin), PANTS = ['#2f3b4d', '#4b5a70', '#6b5b48', '#2b2a2a', '#a39274', '#57606a'].map(lin);
const SKIN = ['#f0c8a4', '#d9a77f', '#b97f57', '#8a5a3b', '#5f3d2a'].map(lin), HAIR = ['#2a1d16', '#4a3020', '#8a5f35', '#c9a063', '#1b1918', '#9a9691'].map(lin), COATS = ['#8a5a34', '#2c2723', '#d8c3a0', '#a8744a', '#efe9dc'].map(lin), FRAMES = ['#c4512d', '#2c7f78', '#e3a62f', '#e9e4d8', '#3f6f9e'].map(lin);
const pick = <T,>(a: T[], k: number) => a[Math.floor((k % 1) * a.length)];

/** Pieces of a small figure, facing +z: `part` says what moves it, `tone` which of its own colours it takes. */
class Body {
  p: number[] = []; n: number[] = []; k: number[] = [];
  add(g: THREE.BufferGeometry, part: number, tone: number, at: V = [0, 0, 0], size: V = [1, 1, 1], tip = 0) {
    g = g.index ? g.toNonIndexed() : g; g.scale(...size); if (tip) g.rotateX(tip); g.translate(...at); g.computeVertexNormals();
    this.p.push(...g.getAttribute('position').array); this.n.push(...g.getAttribute('normal').array); for (let i = 0; i < g.getAttribute('position').count; i++) this.k.push(part, tone); return this;
  }
  rod(a: V, b: V, r: number, part: number, tone: number) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.CylinderGeometry(r, r, d.length(), 5, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(g, part, tone, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }
}
// tones: 0 top, 1 legs, 2 skin or coat, 3 hair, 4 dark. Parts: 0 still, 1/2 thighs, 3/4 shins, 5/6 arms; the shader turns them about hip (0.88), knee (0.46) and shoulder (1.4)
const cyl = (a: number, b: number, h: number, n = 7) => new THREE.CylinderGeometry(a, b, h, n), ball = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
function person() {
  const b = new Body().add(cyl(0.2, 0.15, 0.54), 0, 0, [0, 1.16, 0], [1, 1, 0.66]).add(cyl(0.155, 0.16, 0.14), 0, 1, [0, 0.89, 0], [1, 1, 0.72]).add(cyl(0.055, 0.06, 0.12, 6), 0, 2, [0, 1.47, 0]).add(ball(0.125), 0, 2, [0, 1.62, 0.01], [0.92, 1.1, 1]).add(ball(0.137), 0, 3, [0, 1.665, -0.025], [0.96, 0.92, 1]);
  [-1, 1].forEach((s, i) => { const x = s * 0.085; b.add(cyl(0.083, 0.066, 0.44, 6), 1 + i, 1, [x, 0.66, 0]).add(cyl(0.064, 0.048, 0.42, 6), 3 + i, 1, [x, 0.27, 0]).add(new THREE.BoxGeometry(0.095, 0.08, 0.25), 3 + i, 4, [x, 0.04, 0.05]).add(cyl(0.056, 0.045, 0.34, 6), 5 + i, 0, [s * 0.235, 1.24, 0]).add(cyl(0.04, 0.035, 0.26, 5), 5 + i, 2, [s * 0.24, 0.95, 0.01]); });
  return b;
}
function dog() {
  const b = new Body().add(cyl(0.13, 0.11, 0.56), 0, 2, [0, 0.42, 0], [1, 1, 1], Math.PI / 2).add(ball(0.12), 0, 2, [0, 0.62, 0.36]).add(cyl(0.045, 0.06, 0.16, 6), 0, 2, [0, 0.59, 0.49], [1, 1, 1], Math.PI / 2).add(cyl(0.07, 0.09, 0.22, 6), 0, 0, [0, 0.52, 0.28], [1, 1, 1], 0.6).rod([0, 0.48, -0.26], [0, 0.72, -0.42], 0.028, 0, 2);
  for (const s of [-1, 1]) b.rod([s * 0.06, 0.64, 0.33], [s * 0.11, 0.76, 0.31], 0.03, 0, 3); [[-0.075, 0.2, 7], [0.075, 0.2, 8], [-0.075, -0.2, 8], [0.075, -0.2, 7]].forEach(([x, z, p]) => b.rod([x, 0.4, z], [x, 0, z], 0.035, p, 2)); return b;
}
/** a bike being ridden. Legs are unit rods the shader sets between hip, knee and turning pedal (parts 9/10 thighs, 11/12 shins, 13/14 shoes) */
function rider() {
  const b = new Body(); for (const z of [-0.54, 0.54]) { const t = new THREE.TorusGeometry(0.34, 0.035, 5, 16); t.rotateY(Math.PI / 2); b.add(t, 0, 4, [0, 0.37, z]); }
  for (const [p, q] of [[[-0.54, 0.37], [-0.08, 0.33]], [[-0.08, 0.33], [-0.2, 0.84]], [[-0.2, 0.84], [0.36, 0.88]], [[-0.08, 0.33], [0.38, 0.76]], [[0.34, 1], [0.54, 0.37]], [[-0.54, 0.37], [-0.2, 0.84]]]) b.rod([0, p[1], p[0]], [0, q[1], q[0]], 0.03, 0, 3);
  b.rod([-0.3, 1.02, 0.36], [0.3, 1.02, 0.36], 0.022, 0, 4).add(new THREE.BoxGeometry(0.13, 0.05, 0.26), 0, 4, [0, 0.91, -0.22]).add(ball(0.15), 0, 1, [0, 1.0, -0.2], [1.1, 0.8, 1]);
  b.add(cyl(0.19, 0.15, 0.52), 0, 0, [0, 1.23, -0.03], [1, 1, 0.68], 0.62).add(ball(0.12), 0, 2, [0, 1.6, 0.22], [0.92, 1.1, 1]).add(cyl(0.05, 0.055, 0.14, 6), 0, 2, [0, 1.49, 0.16], [1, 1, 1], 0.4).add(ball(0.15), 0, 3, [0, 1.675, 0.2], [0.9, 0.72, 1.15]);
  for (const s of [-1, 1]) b.rod([s * 0.2, 1.42, 0.1], [s * 0.27, 1.2, 0.2], 0.052, 0, 0).rod([s * 0.27, 1.2, 0.2], [s * 0.25, 1.04, 0.36], 0.038, 0, 2);
  for (const i of [0, 1]) b.add(cyl(0.062, 0.085, 1, 6), 9 + i, 1, [0, 0.5, 0]).add(cyl(0.042, 0.06, 1, 6), 11 + i, 2, [0, 0.5, 0]).add(new THREE.BoxGeometry(0.09, 0.07, 0.25), 13 + i, 4, [0, 0, 0.05]); return b;
}

// iP: x, y, z, heading. iM: step, gait (0 still, 1 walking, -1 seated), size, seed
const FIG_VERT = COMMON_VERT + /* glsl */ `attribute vec2 kind; attribute vec4 iP,iM; attribute vec3 iTop,iLegs,iSkin,iHair; varying vec3 vW,vN,vK;
void bend(inout vec3 p,inout vec3 n,float y,float a){ float c=cos(a),s=sin(a); p.y-=y; p=vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c); p.y+=y; n=vec3(n.x,n.y*c-n.z*s,n.y*s+n.z*c); }
// y and z along the bike; knees bend forward
void ride(inout vec3 p,inout vec3 n,int k){ float s=(k==9||k==11||k==13)?-1.:1.,a=-iM.x+(s>0.?3.1416:0.); vec2 H=vec2(.97,-.19),F=vec2(.33,-.08)+.17*vec2(sin(a),cos(a))+vec2(.05,0.),D=F-H; float d=length(D); vec2 K=(H+F)*.5+vec2(D.y,-D.x)/d*sqrt(max(0.,.1936-d*d*.25));
  if(k>=13){ p+=vec3(s*.11,F); return; } vec2 A=k<=10?H:K,B=k<=10?K:F,u=normalize(B-A),v=vec2(u.y,-u.x); p=vec3(s*.1+p.x,A+(B-A)*p.y+v*p.z); n=vec3(n.x,u*n.y+v*n.z); }
void main(){ vec3 p=position,n=normal; int k=int(kind.x+.5),t=int(kind.y+.5); float go=max(iM.y,0.),sit=max(-iM.y,0.);
  float leg=(k==2||k==4||k==5||k==8)?-1.:1.,w=sin(iM.x)*leg;
  if(k==3||k==4) bend(p,n,.46,max(0.,cos(iM.x)*leg)*.75*go+sit*1.45);
  if(k>=1&&k<=4) bend(p,n,.88,-w*.5*go-sit*1.5);
  if(k==5||k==6) bend(p,n,1.4,-w*.42*go-sit*.45-.06);
  if(k==7||k==8) bend(p,n,.4,w*.55*go);
  if(k>=9) ride(p,n,k);
  p.y+=abs(cos(iM.x))*.025*go-sit*.38; p*=iM.z;
  float c=cos(iP.w),s=sin(iP.w); vW=iP.xyz+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);
  vK=t==0?iTop:t==1?iLegs:t==2?iSkin:t==3?iHair:vec3(.03); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FIG_FRAG = COMMON_FRAG + 'varying vec3 vW,vN,vK; void main(){ vec3 c=lit(vK,normalize(vN),vW,1.)+vK*vec3(1.,.76,.48)*uLamps*.42; gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }';
// a soft shadow on the ground, drawn out away from the sun: the city's own shadow map is redrawn too seldom for someone walking
const SHADE_VERT = COMMON_VERT + /* glsl */ `uniform vec3 uSunDir; uniform float uShadowOn; attribute vec4 iP,iM; varying vec2 vQ; varying vec3 vW; void main(){ vQ=position.xy; vec2 d=-normalize(uSunDir.xz+vec2(1e-4)); float l=min(1.5,.8*length(uSunDir.xz)/max(uSunDir.y,.2))*uShadowOn; vec2 q=d*(position.x*(.3+l)+l)+vec2(-d.y,d.x)*position.y*.34; vW=iP.xyz+vec3(q.x*iM.z,.05,q.y*iM.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const SHADE_FRAG = COMMON_FRAG + 'varying vec2 vQ; varying vec3 vW; void main(){ float a=1.-smoothstep(.35,1.,length(vQ)); gl_FragColor=vec4(.05,.05,.08,a*mix(.16,.5*shadowAt(vW,vec3(0.,1.,0.)),uShadowOn)); }';

/** Many of one figure, moved by instance attributes. */
class Troop {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; shade: THREE.Mesh<THREE.InstancedBufferGeometry>; n = 0; private P: THREE.InstancedBufferAttribute; private M: THREE.InstancedBufferAttribute; private looks: THREE.InstancedBufferAttribute[];
  constructor(b: Body, cap: number, mat: THREE.Material, shade: THREE.Material) {
    const I = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute, F = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    this.P = I(4); this.M = I(4); this.looks = [I(3), I(3), I(3), I(3)];
    const g = new THREE.InstancedBufferGeometry().setAttribute('position', F(b.p, 3)).setAttribute('normal', F(b.n, 3)).setAttribute('kind', F(b.k, 2)).setAttribute('iP', this.P).setAttribute('iM', this.M) as THREE.InstancedBufferGeometry; ['iTop', 'iLegs', 'iSkin', 'iHair'].forEach((k, i) => g.setAttribute(k, this.looks[i]));
    const q = new THREE.InstancedBufferGeometry().setAttribute('position', F([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3)).setAttribute('iP', this.P).setAttribute('iM', this.M) as THREE.InstancedBufferGeometry;
    this.mesh = new THREE.Mesh(g, mat); this.shade = new THREE.Mesh(q, shade); this.mesh.frustumCulled = this.shade.frustumCulled = false; this.mesh.renderOrder = 10; this.shade.renderOrder = 9;
  }
  add(x: number, y: number, z: number, head: number, step: number, gait: number, size: number, seed: number, kind = 'adult') {
    const dog = kind === 'dog';
    const i = this.n++; this.P.setXYZW(i, x, y, z, head); this.M.setXYZW(i, step, gait, size, seed); const c = [pick(SHIRTS, seed * 7.3), pick(PANTS, seed * 31.7), pick(dog ? COATS : SKIN, seed * 13.1), pick(dog ? COATS : kind === 'bike' ? FRAMES : HAIR, seed * 53.9)]; this.looks.forEach((l, k) => l.setXYZ(i, ...c[k]));
  }
  flush() { for (const a of [this.P, this.M, ...this.looks]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } for (const m of [this.mesh, this.shade]) { m.geometry.instanceCount = this.n; m.visible = this.n > 0; } this.n = 0; }
}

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
  private group = new THREE.Group(); private folk: THREE.Group = new THREE.Group(); private stroll: Stroll; private riders: Stroll; private troops: Record<'person' | 'dog' | 'bike', Troop>; private seats: { x: number; y: number; z: number; head: number; seed: number }[] = []; private stone: THREE.Mesh | null = null;
  constructor(scene: THREE.Scene, casters: THREE.Object3D[], sq: Square, private ground: (x: number, z: number) => number) {
    this.stroll = new Stroll(sq.walkers, sq.walks); this.riders = new Stroll(sq.riders ?? 0, sq.rides ?? [], true); if (sq.fountain) this.fountain(sq.fountain, casters);
    const fig = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: FIG_VERT, fragmentShader: FIG_FRAG }), shade = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: SHADE_VERT, fragmentShader: SHADE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }), all = [...this.stroll.parties, ...this.riders.parties].flatMap((p) => p.members), count = (...k: string[]) => Math.max(1, all.filter((m) => k.includes(m.kind)).length);
    this.troops = { person: new Troop(person(), count('adult', 'child') + this.seats.length, fig, shade), dog: new Troop(dog(), count('dog'), fig, shade), bike: new Troop(rider(), count('bike'), fig, shade) };
    for (const t of Object.values(this.troops)) this.folk.add(t.shade, t.mesh); scene.add(this.group, this.folk); this.group.updateMatrixWorld(true); this.folk.updateMatrixWorld(true);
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
    const near = on && mpp < 2.4; this.folk.visible = near; if (!near) return;
    const big = Math.min(2.1, Math.max(1.3, mpp * 3)), share = crowd(hour) * (1 - 0.7 * Math.min(1, rain * 2.5)) * (1 - 0.45 * U.uSnow.value), { person: P, dog: D, bike: B } = this.troops; this.stroll.step(dt, share, big / 1.3); this.riders.step(dt, share, big / 1.3);
    for (const p of [...this.stroll.parties, ...this.riders.parties]) {
      if (!p.out) continue; const s = Math.sin(p.head), c = Math.cos(p.head), keep = 0.3;
      for (const m of p.members) { const side = (m.side + keep) * big, ahead = m.ahead * big, x = p.x - c * side + s * ahead, z = p.z + s * side + c * ahead; (m.kind === 'dog' ? D : m.kind === 'bike' ? B : P).add(x, this.ground(x, z) + 0.14, z, p.head, p.step * (m.kind === 'dog' ? 1.7 : m.kind === 'child' ? 1.35 : 1) + m.seed * 6, p.gait, m.size * big * p.out, m.seed, m.kind); }
    }
    // the seat is at 0.5 of a figure's height unit: hips (0.88) come down by 0.38
    const n = Math.round(this.seats.length * share * (rain > 0.1 ? 0.2 : 1)); this.seats.forEach((q, i) => { if ((i * 7) % this.seats.length < n) P.add(q.x, q.y - 0.42 * SEAT, q.z, q.head, 0, -1, SEAT, q.seed); });
    P.flush(); D.flush(); B.flush();
  }
}
