import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import type { Stroll } from './stroll.ts';

/** The people of the map, for the town square and for festivals: walkers, dogs, riders and dirt jumpers. Small figures, moved in the shader and drawn many at a time. */
export type V = [number, number, number];
const lin = (h: string): V => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const SHIRTS = ['#c4512d', '#e3a62f', '#2c7f78', '#f4efe1', '#7a3350', '#3f6f9e', '#d98a7a', '#55704a', '#e9dcc0', '#35506b', '#b6452f', '#8fb0c2'].map(lin), PANTS = ['#2f3b4d', '#4b5a70', '#6b5b48', '#2b2a2a', '#a39274', '#57606a'].map(lin);
const SKIN = ['#f0c8a4', '#d9a77f', '#b97f57', '#8a5a3b', '#5f3d2a'].map(lin), HAIR = ['#2a1d16', '#4a3020', '#8a5f35', '#c9a063', '#1b1918', '#9a9691'].map(lin), COATS = ['#8a5a34', '#2c2723', '#d8c3a0', '#a8744a', '#efe9dc'].map(lin), HELMETS = ['#e9e4d8', '#c4512d', '#e3a62f', '#2c7f78', '#7a3350'].map(lin), FRAMES = ['#c4512d', '#2c7f78', '#e3a62f', '#e9e4d8', '#3f6f9e'].map(lin);
const pick = <T,>(a: T[], k: number) => a[Math.floor((k % 1) * a.length)];

/** Pieces of a small figure, facing +z: `part` says what moves it, `tone` which of its own colours it takes. */
export class Body {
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

/** someone on a dirt jump bike: up off the saddle with level pedals and elbows out, in a full-face helmet. Tones: 0 jersey, 1 trousers, 2 bike, 3 helmet */
function jumper() {
  const b = new Body(); for (const z of [-0.52, 0.52]) { const t = new THREE.TorusGeometry(0.31, 0.05, 6, 18); t.rotateY(Math.PI / 2); b.add(t, 0, 4, [0, 0.36, z]); const c = cyl(0.05, 0.05, 0.12, 6); c.rotateZ(Math.PI / 2); b.add(c, 0, 2, [0, 0.36, z]); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4, u = 0.3 * Math.cos(a), v = 0.3 * Math.sin(a); b.rod([0, 0.36 - v, z - u], [0, 0.36 + v, z + u], 0.008, 0, 2); } }
  for (const [p, q] of [[[-0.52, 0.36], [-0.06, 0.35]], [[-0.06, 0.35], [-0.2, 0.66]], [[-0.2, 0.64], [0.32, 0.8]], [[-0.06, 0.35], [0.34, 0.7]], [[-0.52, 0.36], [-0.18, 0.62]]]) b.rod([0, p[1], p[0]], [0, q[1], q[0]], 0.034, 0, 2);
  for (const s of [-1, 1]) b.rod([s * 0.07, 0.74, 0.35], [s * 0.07, 0.36, 0.52], 0.026, 0, 4); b.rod([0, 0.72, 0.35], [0, 1, 0.33], 0.03, 0, 4).rod([-0.38, 1.04, 0.33], [0.38, 1.04, 0.33], 0.022, 0, 4).add(new THREE.BoxGeometry(0.11, 0.05, 0.26), 0, 4, [0, 0.69, -0.22]).rod([0, 0.35, -0.24], [0, 0.35, 0.12], 0.022, 0, 4);
  b.add(ball(0.155), 0, 1, [0, 1.03, -0.27], [1.1, 0.85, 1]).add(cyl(0.2, 0.15, 0.5), 0, 0, [0, 1.25, -0.08], [1, 1, 0.68], 0.7);
  for (const [s, foot, knee] of [[1, [0.12, 0.38], [0.09, 0.8]], [-1, [-0.24, 0.38], [0.02, 0.72]]] as [number, number[], number[]][]) b.rod([s * 0.09, 1.01, -0.27], [s * 0.2, knee[1], knee[0]], 0.078, 0, 1).add(ball(0.078), 0, 1, [s * 0.2, knee[1], knee[0]]).rod([s * 0.2, knee[1], knee[0]], [s * 0.14, foot[1] + 0.05, foot[0] - 0.03], 0.058, 0, 1).add(new THREE.BoxGeometry(0.1, 0.08, 0.27), 0, 4, [s * 0.14, foot[1] + 0.01, foot[0] + 0.03]);
  for (const s of [-1, 1]) b.add(ball(0.075), 0, 0, [s * 0.2, 1.41, 0.07]).rod([s * 0.2, 1.41, 0.07], [s * 0.39, 1.22, 0.14], 0.056, 0, 0).add(ball(0.055), 0, 0, [s * 0.39, 1.22, 0.14]).rod([s * 0.39, 1.22, 0.14], [s * 0.34, 1.06, 0.32], 0.045, 0, 0).add(ball(0.05), 0, 4, [s * 0.34, 1.05, 0.33]);
  // the helmet: shell, chin guard, peak, and the dark of the goggles between them
  return b.add(cyl(0.07, 0.08, 0.12, 6), 0, 0, [0, 1.47, 0.12], [1, 1, 1], 0.5).add(ball(0.165, 2), 0, 3, [0, 1.63, 0.18], [0.9, 0.95, 1.1]).add(ball(0.12), 0, 4, [0, 1.62, 0.275], [0.95, 0.55, 0.75]).add(ball(0.11), 0, 3, [0, 1.53, 0.29], [0.95, 0.5, 1]).add(new THREE.BoxGeometry(0.22, 0.025, 0.17), 0, 3, [0, 1.735, 0.36], [1, 1, 1], -0.2);
}

// iP: x, y, z, heading. iM: step, gait (0 still, 1 walking, -1 seated), size, seed. iT: nose up, the height it turns about, lean to the left, height over the ground
const FIG_VERT = COMMON_VERT + /* glsl */ `attribute vec2 kind; attribute vec4 iP,iM,iT; attribute vec3 iTop,iLegs,iSkin,iHair; varying vec3 vW,vN,vK;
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
  p.y+=abs(cos(iM.x))*.025*go-sit*.38;
  bend(p,n,iT.y,-iT.x); float lc=cos(iT.z),ls=sin(iT.z); p.y-=iT.y; p.xy=vec2(p.x*lc+p.y*ls,p.y*lc-p.x*ls); p.y+=iT.y; n.xy=vec2(n.x*lc+n.y*ls,n.y*lc-n.x*ls); p*=iM.z;
  float c=cos(iP.w),s=sin(iP.w); vW=iP.xyz+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);
  vK=t==0?iTop:t==1?iLegs:t==2?iSkin:t==3?iHair:vec3(.03); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FIG_FRAG = COMMON_FRAG + 'uniform float uQuiet; varying vec3 vW,vN,vK; void main(){ vec3 k=mix(vK,vec3(dot(vK,vec3(.3,.6,.1)))*.7+vec3(.13,.11,.06),uQuiet*.45); vec3 c=lit(k,normalize(vN),vW,1.)+k*vec3(1.,.76,.48)*uLamps*.42; gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }';
// a soft shadow on the ground, drawn out away from the sun: the city's own shadow map is redrawn too seldom for someone walking
const SHADE_VERT = COMMON_VERT + /* glsl */ `uniform vec3 uSunDir; uniform float uShadowOn; attribute vec4 iP,iM,iT; varying vec2 vQ; varying vec3 vW; void main(){ vQ=position.xy; vec2 d=-normalize(uSunDir.xz+vec2(1e-4)); float l=min(1.5,.8*length(uSunDir.xz)/max(uSunDir.y,.2))*uShadowOn; vec2 q=d*(position.x*(.3+l)+l)+vec2(-d.y,d.x)*position.y*.34; vW=iP.xyz+vec3(q.x*iM.z,.05-iT.w,q.y*iM.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const SHADE_FRAG = COMMON_FRAG + 'varying vec2 vQ; varying vec3 vW; void main(){ float a=1.-smoothstep(.35,1.,length(vQ)); gl_FragColor=vec4(.05,.05,.08,a*mix(.16,.5*shadowAt(vW,vec3(0.,1.,0.)),uShadowOn)); }';

const LEVEL: [number, number, number, number] = [0, 0, 0, 0];
/** Many of one figure, moved by instance attributes. */
export class Troop {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; shade: THREE.Mesh<THREE.InstancedBufferGeometry>; n = 0; private P: THREE.InstancedBufferAttribute; private M: THREE.InstancedBufferAttribute; private T: THREE.InstancedBufferAttribute; private looks: THREE.InstancedBufferAttribute[];
  constructor(b: Body, cap: number, mat: THREE.Material, shade: THREE.Material) {
    const I = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute, F = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    this.P = I(4); this.M = I(4); this.T = I(4); this.looks = [I(3), I(3), I(3), I(3)];
    const g = new THREE.InstancedBufferGeometry().setAttribute('position', F(b.p, 3)).setAttribute('normal', F(b.n, 3)).setAttribute('kind', F(b.k, 2)).setAttribute('iP', this.P).setAttribute('iM', this.M).setAttribute('iT', this.T) as THREE.InstancedBufferGeometry; ['iTop', 'iLegs', 'iSkin', 'iHair'].forEach((k, i) => g.setAttribute(k, this.looks[i]));
    const q = new THREE.InstancedBufferGeometry().setAttribute('position', F([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3)).setAttribute('iP', this.P).setAttribute('iM', this.M).setAttribute('iT', this.T) as THREE.InstancedBufferGeometry;
    this.mesh = new THREE.Mesh(g, mat); this.shade = new THREE.Mesh(q, shade); this.mesh.frustumCulled = this.shade.frustumCulled = false; this.mesh.renderOrder = 10; this.shade.renderOrder = 9;
  }
  add(x: number, y: number, z: number, head: number, step: number, gait: number, size: number, seed: number, kind = 'adult', tilt: [up: number, about: number, lean: number, over: number] = LEVEL) {
    const dog = kind === 'dog';
    const i = this.n++; this.P.setXYZW(i, x, y, z, head); this.M.setXYZW(i, step, gait, size, seed); this.T.setXYZW(i, ...tilt); const c = [pick(SHIRTS, seed * 7.3), pick(PANTS, seed * 31.7), pick(dog ? COATS : kind === 'jumper' ? FRAMES : SKIN, seed * 13.1), pick(dog ? COATS : kind === 'bike' ? FRAMES : kind === 'jumper' ? HELMETS : HAIR, seed * (kind === 'jumper' ? 3.3 : 53.9))]; this.looks.forEach((l, k) => l.setXYZ(i, ...c[k]));
  }
  flush() { for (const a of [this.P, this.M, this.T, ...this.looks]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } for (const m of [this.mesh, this.shade]) { m.geometry.instanceCount = this.n; m.visible = this.n > 0; } this.n = 0; }
}

/** Everyone in one place: a troop of each figure, with walking parties put in place by `walk`. `quiet` (0 to 1) softens their colours. */
export class Folk {
  readonly group = new THREE.Group(); readonly person: Troop; readonly dog: Troop; readonly bike: Troop; readonly jumper: Troop;
  /** `still`: how many sit or stand about besides the strollers; `jumpers`: riders on dirt jumps */
  constructor(scene: THREE.Scene, private strolls: Stroll[], still: number, jumpers = 0, quiet = { value: 0 }) {
    const fig = new THREE.ShaderMaterial({ uniforms: { ...U, uQuiet: quiet }, vertexShader: FIG_VERT, fragmentShader: FIG_FRAG }), shade = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: SHADE_VERT, fragmentShader: SHADE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }), all = strolls.flatMap((s) => s.parties).flatMap((p) => p.members), count = (...k: string[]) => Math.max(1, all.filter((m) => k.includes(m.kind)).length);
    this.person = new Troop(person(), count('adult', 'child') + still, fig, shade); this.dog = new Troop(dog(), count('dog'), fig, shade); this.bike = new Troop(rider(), count('bike'), fig, shade); this.jumper = new Troop(jumper(), Math.max(1, jumpers), fig, shade);
    for (const t of this.troops) this.group.add(t.shade, t.mesh); scene.add(this.group); this.group.updateMatrixWorld(true);
  }
  private get troops() { return [this.person, this.dog, this.bike, this.jumper]; }
  /** everyone out for a walk or a ride, drawn `big` times life size, `lift` over the ground */
  walk(big: number, ground: (x: number, z: number) => number, lift: number) {
    for (const p of this.strolls.flatMap((s) => s.parties)) {
      if (!p.out) continue; const s = Math.sin(p.head), c = Math.cos(p.head), keep = 0.3;
      for (const m of p.members) { const side = (m.side + keep) * big, ahead = m.ahead * big, x = p.x - c * side + s * ahead, z = p.z + s * side + c * ahead; (m.kind === 'dog' ? this.dog : m.kind === 'bike' ? this.bike : this.person).add(x, ground(x, z) + lift, z, p.head, p.step * (m.kind === 'dog' ? 1.7 : m.kind === 'child' ? 1.35 : 1) + m.seed * 6, p.gait, m.size * big * p.out, m.seed, m.kind); }
    }
  }
  flush() { for (const t of this.troops) t.flush(); }
}
