import * as THREE from 'three';
import { G } from './Uniforms';
export interface Emit { x: number; y: number; z: number; n?: number; vx?: number; vy?: number; vz?: number; spread?: number; vel?: number; up?: number; life?: number; size?: number; grow?: number; color?: number; color2?: number; gravity?: number; drag?: number; glow?: number; kind?: 0 | 1 | 2 | 3; alpha?: number }
const MAX = 2600;
/** Pooled billboard particles. kind: 0 soft dot, 1 spark streak, 2 smoke puff, 3 leaf/petal. */
export class Particles {
  readonly points: THREE.Points; private p = new Float32Array(MAX * 3); private c = new Float32Array(MAX * 4); private s = new Float32Array(MAX * 4); private v = new Float32Array(MAX * 3); private life = new Float32Array(MAX); private max = new Float32Array(MAX); private meta = new Float32Array(MAX * 5); private col2 = new Float32Array(MAX * 3); private head = 0; private a = new THREE.Color(); private b = new THREE.Color(); live = 0;
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aS', new THREE.BufferAttribute(this.s, 4).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: { value: G.time }, uH: { value: 900 } },
      vertexShader: 'attribute vec4 aC,aS; varying vec4 vC; varying vec3 vS; uniform float uH; void main(){ vC=aC; vS=aS.yzw; vec4 m=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=aC.a<=0.?0.:min(aS.x*uH/max(-m.z,.1),420.); }',
      fragmentShader: `varying vec4 vC; varying vec3 vS; void main(){ vec2 q=gl_PointCoord*2.-1.; float ca=cos(vS.z),sa=sin(vS.z); q=mat2(ca,-sa,sa,ca)*q; float a; if(vS.x<.5) a=pow(max(0.,1.-length(q)),1.6); else if(vS.x<1.5) a=smoothstep(.22,.0,abs(q.x))*smoothstep(1.,.1,abs(q.y)); else if(vS.x<2.5){ float n=.7+.3*sin(q.x*4.+vS.z*7.)*cos(q.y*5.+vS.z*3.); a=smoothstep(1.,.15,length(q)+(1.-n)*.6)*.75; } else a=step(abs(q.x)*2.4+q.y*q.y,.85); a*=vC.a; if(a<.004)discard; gl_FragColor=vec4(vC.rgb*a,a*(1.-vS.y)); }` }));
    this.points.frustumCulled = false; this.points.layers.set(1); this.points.renderOrder = 5;
  }
  emit(e: Emit) {
    const n = e.n ?? 1, sp = e.spread ?? 0, vel = e.vel ?? 0; this.a.setHex(e.color ?? 0xffffff); this.b.setHex(e.color2 ?? e.color ?? 0xffffff);
    for (let k = 0; k < n; k++) { const i = this.head; this.head = (this.head + 1) % MAX; const u = Math.random() * 2 - 1, t = Math.random() * 6.283, r = Math.sqrt(1 - u * u), q = Math.cbrt(Math.random()), L = (e.life ?? 1) * (0.7 + Math.random() * 0.6);
      this.p[i * 3] = e.x + Math.cos(t) * r * sp * q; this.p[i * 3 + 1] = e.y + u * sp * q; this.p[i * 3 + 2] = e.z + Math.sin(t) * r * sp * q; const V = vel * (0.5 + Math.random() * 0.8); this.v[i * 3] = (e.vx ?? 0) + Math.cos(t) * r * V; this.v[i * 3 + 1] = (e.vy ?? 0) + u * V + (e.up ?? 0) * Math.random(); this.v[i * 3 + 2] = (e.vz ?? 0) + Math.sin(t) * r * V;
      this.life[i] = this.max[i] = L; const sz = (e.size ?? 0.2) * (0.7 + Math.random() * 0.6); this.meta.set([sz, e.grow ?? 1, e.gravity ?? 0, e.drag ?? 0.5, e.alpha ?? 1], i * 5); this.c.set([this.a.r, this.a.g, this.a.b, e.alpha ?? 1], i * 4); this.col2.set([this.b.r, this.b.g, this.b.b], i * 3); this.s.set([sz, e.kind ?? 0, e.glow ?? 0, Math.random() * 6.28], i * 4); }
  }
  update(dt: number, height: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.uH.value = height; this.live = 0;
    for (let i = 0; i < MAX; i++) { if (this.life[i] <= 0) continue; this.life[i] -= dt; const t = 1 - this.life[i] / this.max[i], m = i * 5, d = Math.exp(-this.meta[m + 3] * dt); if (this.life[i] <= 0) { this.c[i * 4 + 3] = 0; continue; } this.live++;
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.meta[m + 2] * dt; this.v[i * 3 + 2] *= d; for (let k = 0; k < 3; k++) this.p[i * 3 + k] += this.v[i * 3 + k] * dt; this.s[i * 4] = this.meta[m] * (1 + (this.meta[m + 1] - 1) * t); const f = Math.min(1, t * 8) * (1 - t * t); this.c[i * 4 + 3] = this.meta[m + 4] * f; for (let k = 0; k < 3; k++) this.c[i * 4 + k] += (this.col2[i * 3 + k] - this.c[i * 4 + k]) * Math.min(1, dt * 2.5 / this.max[i]); if (this.s[i * 4 + 1] === 3) this.s[i * 4 + 3] += dt * 3; }
    for (const k of ['position', 'aC', 'aS']) this.points.geometry.attributes[k].needsUpdate = true;
  }
}
