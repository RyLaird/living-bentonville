import * as THREE from 'three';
import type { WaterTower } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { COMMON_FRAG, U } from '../engine/env.ts';
import { clearTrees } from '../engine/trees.ts';

/**
 * A water tower (city.json `towers`): a domed steel tank on leaning legs, with struts and crossed rods between them, a pipe
 * up the middle, a walkway round the tank and the town's name on a painted band. A building map knows such a tower only
 * as a low box, if at all, so the building standing there is taken away (City.cut).
 */
type V = [number, number, number];
const lin = (h: string): V => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const STEEL = lin('#e9e8e2'), SHADE = lin('#c9c8c0'), BRICK = lin('#8d7b68'), ROOF = lin('#b9b2a4'), FOOT = lin('#bdb7aa');
const VERT = 'attribute vec3 col; attribute float ink; varying vec3 vW,vN,vC; varying vec2 vU; varying float vI; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vC=col; vU=uv; vI=ink; gl_Position=projectionMatrix*viewMatrix*w; }';
const FRAG = COMMON_FRAG + /* glsl */ `uniform sampler2D uBand; varying vec3 vW,vN,vC; varying vec2 vU; varying float vI; void main(){ REFLCLIP
  vec3 N=normalize(vN),V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N; vec3 k=vI>.5?texture(uBand,vU).rgb:vC; k=mix(k,vec3(.86,.88,.92),uSnow*smoothstep(.5,.9,N.y)*.8); vec3 R=reflect(-V,N);
  vec3 c=lit(k,N,vW,mix(.72,1.,N.y*.5+.5))+k*vec3(1.,.84,.62)*uLamps*.2+uSunCol*pow(max(dot(R,uSunDir),0.),30.)*.07; gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`;

/** The painted band, once round the tank, with the name three times so it reads from every side. */
function band(t: WaterTower, round: number, high: number) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 4096; c.height = 256; const sx = c.width / round, sy = c.height / high; g.fillStyle = '#e9e8e2'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = t.line ?? '#b8433c'; g.fillRect(0, 0, c.width, 0.16 * sy); g.fillStyle = t.band ?? '#2b4fa3'; g.fillRect(0, 0.4 * sy, c.width, c.height);
  if (t.name) { g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 100px Georgia, "Times New Roman", serif'; const wide = g.measureText(t.name).width, want = (round / 3) * 0.72 * sx, tall = 2 * sy, k = Math.min(want / wide, (tall / 100) * (sx / sy)); for (let i = 0; i < 3; i++) { g.save(); g.translate(((i + 0.5) / 3) * c.width, (0.4 * sy + c.height) / 2); g.scale(k, (k * sy) / sx); g.fillText(t.name, 0, 0); g.restore(); } }
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.wrapS = THREE.RepeatWrapping; x.anisotropy = 8; return x;
}

export class Tower {
  readonly mesh: THREE.Mesh;
  constructor(scene: THREE.Scene, casters: THREE.Object3D[], t: WaterTower, ground: (x: number, z: number) => number) {
    const X = toX(t.lon), Z = toZ(t.lat), Y = ground(X, Z), R = t.r, H = t.height, L = t.legs ?? 8, p: number[] = [], n: number[] = [], c: number[] = [], uv: number[] = [], ink: number[] = [];
    const add = (g: THREE.BufferGeometry, k: V, painted = false) => { g = g.index ? g.toNonIndexed() : g; const a = g.getAttribute('position'), m = g.getAttribute('normal'), u = g.getAttribute('uv'); for (let i = 0; i < a.count; i++) { p.push(a.getX(i), a.getY(i), a.getZ(i)); n.push(m.getX(i), m.getY(i), m.getZ(i)); c.push(...k); uv.push(u.getX(i), u.getY(i)); ink.push(painted ? 1 : 0); } };
    const rod = (a: V, b: V, r: number, k: V, sides = 8) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); add(g, k); };
    // the tank: a bowl below, a short straight wall, a dome above. `walk` is the height of the walkway, `eave` where the dome begins
    const walk = H * 0.818, eave = H * 0.905, belly = R * 0.74, curve: [number, number][] = [];
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * (Math.PI / 2); curve.push([Math.max(0.01, R * Math.sin(a)), walk - belly * Math.cos(a)]); }
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * (Math.PI / 2); curve.push([Math.max(0.01, R * Math.cos(a)), eave + (H - eave) * Math.sin(a)]); }
    add(new THREE.LatheGeometry(curve.map(([x, y]) => new THREE.Vector2(x, y)), 56), STEEL);
    const low = walk + 0.95, high = eave - low - 0.05, hoop = new THREE.CylinderGeometry(R + 0.03, R + 0.03, high, 72, 1, true).translate(0, low + high / 2, 0); add(hoop, STEEL, true);
    // walkway and rail
    const W = R * 1.11; add(new THREE.RingGeometry(R * 0.98, W, 56).rotateX(-Math.PI / 2).translate(0, walk, 0), SHADE); add(new THREE.CylinderGeometry(W, W, 0.35, 56, 1, true).translate(0, walk - 0.1, 0), STEEL);
    for (const h of [0.55, 1.05]) add(new THREE.TorusGeometry(W, 0.045, 4, 64).rotateX(Math.PI / 2).translate(0, walk + h, 0), STEEL); for (let i = 0; i < 40; i++) { const a = (i / 40) * 2 * Math.PI; rod([Math.sin(a) * W, walk, Math.cos(a) * W], [Math.sin(a) * W, walk + 1.05, Math.cos(a) * W], 0.035, STEEL, 4); }
    // legs lean in toward the top, tied by two rings of struts and crossed rods
    const foot = R * 1.16, head = R * 1.045, at = (i: number, y: number): V => { const a = ((i + 0.5) / L) * 2 * Math.PI, r = foot + ((head - foot) * y) / walk; return [Math.sin(a) * r, y, Math.cos(a) * r]; }, tiers = [0.9, walk * 0.34, walk * 0.67, walk - 0.3];
    for (let i = 0; i < L; i++) {
      const b = at(i, 0), low = ground(X + b[0], Z + b[2]) - Y; rod([b[0], low - 0.6, b[2]], at(i, walk), R * 0.058, STEEL, 10); add(new THREE.CylinderGeometry(R * 0.1, R * 0.13, 1.1, 10).translate(b[0], low - 0.05, b[2]), FOOT);
      for (let k = 0; k < 3; k++) { rod(at(i, tiers[k]), at(i + 1, tiers[k + 1]), 0.05, STEEL, 4); rod(at(i + 1, tiers[k]), at(i, tiers[k + 1]), 0.05, STEEL, 4); if (k) rod(at(i, tiers[k]), at(i + 1, tiers[k]), 0.2, SHADE, 6); }
    }
    add(new THREE.CylinderGeometry(R * 0.12, R * 0.12, walk - belly + 1.6, 14, 1, true).translate(0, (walk - belly) / 2 - 0.2, 0), STEEL); add(new THREE.CylinderGeometry(R * 0.2, R * 0.23, 1, 14).translate(0, 0, 0), FOOT);
    if (t.hut) { const [hx, hz] = t.hut, y = ground(X + hx, Z + hz) - Y; add(new THREE.BoxGeometry(4.2, 3.2, 3.2).translate(hx, y + 1.2, hz), BRICK); add(new THREE.BoxGeometry(4.8, 0.25, 3.8).translate(hx, y + 2.9, hz), ROOF); }
    const F = (a: number[], k: number) => new THREE.BufferAttribute(new Float32Array(a), k), g = new THREE.BufferGeometry().setAttribute('position', F(p, 3)).setAttribute('normal', F(n, 3)).setAttribute('col', F(c, 3)).setAttribute('uv', F(uv, 2)).setAttribute('ink', F(ink, 1)); g.computeBoundingSphere();
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uBand: { value: band(t, 2 * Math.PI * R, high) } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })); this.mesh.position.set(X, Y, Z); this.mesh.renderOrder = 8;
    this.mesh.userData.depth = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'void main(){}', side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2 });
    scene.add(this.mesh); this.mesh.updateMatrixWorld(true); casters.push(this.mesh); clearTrees(X, Z, foot + 2);
  }
}
