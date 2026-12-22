import * as THREE from 'three';
import { mulberry32 } from '../core/math';
import { HALF, WATER_Y } from '../data/locations';
import { G, RAIN_GLSL, rainMap } from '../rendering/Uniforms';
import type { QualityProfile } from '../core/Settings';
import type { WorldGen } from './WorldGen';

const SIZE = 88, STEP = 5, DEEP = 30;
/** What the rain can land on. Solids stop it dead; canopies only thin it. */
export interface Occluders { solids: THREE.Mesh[]; canopies: THREE.Mesh[]; heightTex: THREE.Texture; gen: WorldGen }
/**
 * A height map looking along the rain, so anything the slanted rain cannot reach is known to the drops, the splashes and the wet surfaces.
 * It holds the highest solid (red) and leaf canopy (green) for each column of rain, and is redrawn only after the viewer has moved a few metres.
 */
class RainMap {
  private scene = new THREE.Scene(); private cam = new THREE.Camera(); private guests: THREE.Mesh[] = []; private solid: THREE.ShaderMaterial; private last = new THREE.Vector3(1e9, 0, 0); private center = { value: new THREE.Vector2() };
  constructor(o: Occluders) {
    const mat = (mask: string, pos = 'im*vec4(position,1.)', head = '') => new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uRainA: { value: G.rainA }, uCenter: this.center, uHeight: { value: o.heightTex } },
      vertexShader: `varying float vY; uniform vec4 uRainA; uniform vec2 uCenter; uniform sampler2D uHeight; ${head}\nvoid main(){ mat4 im=mat4(1.);\n#ifdef USE_INSTANCING\nim=instanceMatrix;\n#endif\nvec4 p=modelMatrix*(${pos}); vY=max(p.y-uRainA.w,0.); gl_Position=projectionMatrix*p; }`, fragmentShader: `varying float vY; void main(){ gl_FragColor=vec4(${mask})*vY; }` });
    const solid = (this.solid = mat('1.,0.,0.,0.')), leaf = mat('0.,1.,0.,0.'), add = (m: THREE.Mesh) => { m.matrixAutoUpdate = false; this.scene.add(m); return m; };
    for (const [list, m] of [[o.solids, solid], [o.canopies, leaf]] as const) for (const s of list) if (!(s instanceof THREE.InstancedMesh)) { s.updateWorldMatrix(true, false); add(new THREE.Mesh(s.geometry, m)).matrix.copy(s.matrixWorld); }
    for (const c of o.canopies) if (c instanceof THREE.InstancedMesh) { const m = new THREE.InstancedMesh(c.geometry, leaf, 0); m.instanceMatrix = c.instanceMatrix; m.count = c.count; m.boundingSphere = c.boundingSphere; add(m); }
    // The ground, one vertex per metre, and the water lying on it.
    const g = new THREE.PlaneGeometry(SIZE + 24, SIZE + 24, SIZE + 24, SIZE + 24); g.rotateX(-Math.PI / 2); const at = `(position.xz+uCenter+${HALF}.5)/${HALF * 2 + 1}.`; add(new THREE.Mesh(g, mat('1.,0.,0.,0.', `vec4(position.x+uCenter.x,texture2D(uHeight,${at}).r,position.z+uCenter.y,1.)`))).frustumCulled = false;
    const lake = new THREE.PlaneGeometry(230, 440); lake.rotateX(-Math.PI / 2); lake.translate(-125, WATER_Y, 104); add(new THREE.Mesh(lake, solid)); const R = o.gen.river, p: number[] = [], idx: number[] = []; R.forEach((q, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; for (const s of [-1, 1]) p.push(q.x - ((b.z - a.z) / l) * q.w * s, q.y, q.z + ((b.x - a.x) / l) * q.w * s); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }); const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); rg.setIndex(idx); add(new THREE.Mesh(rg, solid));
    this.cam.matrixAutoUpdate = false;
  }
  /** Adds the floors and roofs of a place that stands open in the Vale, or takes them away again. */
  shelter(solids: readonly THREE.Mesh[]) { this.guests.forEach(m => this.scene.remove(m)); this.guests = solids.map(s => { s.updateWorldMatrix(true, false); const m = new THREE.Mesh(s.geometry, this.solid); m.matrixAutoUpdate = false; m.matrix.copy(s.matrixWorld); this.scene.add(m); return m; }); this.last.x = 1e9; }
  setSize(n: number) { if (rainMap.width !== n) rainMap.setSize(n, n); this.last.x = 1e9; }
  update(r: THREE.WebGLRenderer, eye: THREE.Vector3) {
    if (this.last.distanceTo(eye) < STEP) return; this.last.copy(eye); const [sx, sz] = G.rainB, tx = SIZE / rainMap.width, cx = Math.round((eye.x + sx * eye.y) / tx) * tx, cz = Math.round((eye.z + sz * eye.y) / tx) * tx, k = 2 / SIZE;
    G.rainA.set([cx, cz, 1 / SIZE, Math.floor(eye.y) - DEEP]); this.center.value.set(Math.round(eye.x), Math.round(eye.z)); this.cam.projectionMatrix.set(k, k * sx, 0, -k * cx, 0, k * sz, k, -k * cz, 0, -0.002, 0, 0, 0, 0, 0, 1); this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    const was = r.getRenderTarget(), col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(rainMap); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(was); r.setClearColor(col, al);
  }
}
/** Every drop belongs to a column of rain; the map says how far down that column it may fall. */
const COLUMN = `${RAIN_GLSL} uniform float uK,uBox,uPx,uSnow; uniform vec2 uFwd; uniform vec3 uC; uniform vec4 uL[4]; uniform vec3 uLC[4]; attribute vec4 aI;
 vec2 column(vec2 r){ vec2 c=cameraPosition.xz+uRainB.xy*cameraPosition.y+uFwd*uBox*.26, k=r*uBox; return k-uBox*floor((k-c)/uBox+.5); }
 vec2 land(vec2 k){ vec2 uv=(k-uRainA.xy)*uRainA.z+.5; return max(abs(uv.x-.5),abs(uv.y-.5))>.495?vec2(-1.):texture2D(uRainMap,uv).rg+uRainA.w; }
 vec3 lamps(vec3 p){ vec3 s=vec3(0.); for(int i=0;i<4;i++){ vec3 d=uL[i].xyz-p; s+=uLC[i]*uL[i].w/(1.5+dot(d,d)*1.6); } return s; }`;
const DROP_V = `${COLUMN} uniform vec3 uShape; varying vec2 vU; varying vec4 vC;
 void main(){ gl_Position=vec4(2.,2.,2.,1.); vU=vec2(0.); vC=vec4(0.); if(aI.w>uK) return;
  float H=26., sn=step(fract(aI.w*29.),uSnow-.001), V=uShape.y*(.8+.4*fract(aI.w*37.))*mix(1.,.13,sn), y=aI.y*H-uRainT*V, lo=cameraPosition.y-H*.42, n=floor((y-lo)/H); y-=n*H;
  vec2 k=column(fract(aI.xz+n*vec2(.3719,.7137))), h=land(k); if(h.x<-.5) return; float L=uShape.z*(.7+.6*fract(aI.w*91.)), fl=.035+.03*fract(aI.w*91.); if(sn>.5) L=fl; float a=max(y,h.x), b=y+L; if(b<=a) return;
  if(h.y>a+.5&&fract(aI.w*53.)<.55) return;
  float t=position.y; vec3 p=vec3(k-uRainB.xy*mix(a,b,t),mix(a,b,t)).xzy, q=p-cameraPosition; float d=length(q), px=d*uPx/projectionMatrix[1][1], th=mix(uShape.x,fl,sn), w=max(th,px*1.25);
  vec3 side=normalize(cross(vec3(uRainB.x,-1.,uRainB.y),q)); p+=side*position.x*w*.5; vU=vec2(position.x,t);
  p.xz+=sn*.35*vec2(sin(uRainT*1.3+aI.w*90.),cos(uRainT*1.1+aI.w*70.)); float al=min(1.,th/w+.12)*(1.+sn*1.2)*smoothstep(1.2,3.6,d)*(1.-smoothstep(uBox*.36,uBox*.74,d)); vC=vec4(uC*1.15+.045+lamps(p),al); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SPLASH_V = `${COLUMN} varying vec2 vU; varying vec4 vC; varying vec2 vF;
 void main(){ gl_Position=vec4(2.,2.,2.,1.); vU=vec2(0.); vC=vec4(0.); vF=vec2(0.); if(aI.w>uK) return; float T=.3+.16*aI.y, s=uRainT/T+aI.y*13., n=floor(s), f=s-n;
  vec2 k=column(fract(aI.xz+n*vec2(.6180,.4142)+fract(n*.0173)*vec2(3.1,7.7))), h=land(k), e=vec2(.09,-.09); if(h.x<-.5||max(max(abs(land(k+e.xx).x-h.x),abs(land(k+e.yy).x-h.x)),max(abs(land(k+e.xy).x-h.x),abs(land(k+e.yx).x-h.x)))>.3||(h.y>h.x+.8&&fract(aI.w*53.+n*.31)<.55)) return;
  vec3 p=vec3(k.x-uRainB.x*h.x,h.x,k.y-uRainB.y*h.x), q=p-cameraPosition; float d=length(q); if(d<.6) return; float S=(.06+.06*fract(aI.w*71.+n*.7))*(1.+d*.03); vec3 R=normalize(vec3(q.z,0.,-q.x));
  p+=R*position.x*S+vec3(0.,position.y*S*1.25-.012,0.)-normalize(q)*.03; vU=position.xy; vF=vec2(f,fract(aI.w*17.+n*.37)); vC=vec4(uC*1.25+.06+lamps(p),smoothstep(.8,2.8,d)*(1.-smoothstep(uBox*.3,uBox*.62,d))); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const DROP_F = 'varying vec2 vU; varying vec4 vC; uniform float uA; void main(){ float a=(1.-vU.x*vU.x)*smoothstep(0.,.18,vU.y)*smoothstep(1.,.35,vU.y)*vC.a*uA; if(a<.004)discard; gl_FragColor=vec4(vC.rgb,a); }';
// A flattened ring on the surface and a few beads thrown up from it.
const SPLASH_F = `varying vec2 vU; varying vec4 vC; varying vec2 vF; uniform float uA; void main(){ float f=vF.x, a=smoothstep(.14,.0,abs(length(vec2(vU.x,vU.y*4.5))-(.15+f*.75)))*(1.-f)*.4;
 for(int i=0;i<4;i++){ float r=fract(vF.y*7.+float(i)*.618), x=(float(i)-1.5)*.42+(r-.5)*.25, y=4.*f*(1.-f)*(.35+.55*r); a+=smoothstep(.085,.02,length((vU-vec2(x*(.25+f*.8),y))*vec2(1.,.55)))*(1.-f)*.9; } a=min(a,1.)*vC.a*uA; if(a<.01)discard; gl_FragColor=vec4(vC.rgb,a); }`;
interface Layer { mesh: THREE.Mesh; share: number }
/** Falling rain and its splashes. Two depths of drops keep near streaks crisp and fill the distance without huge counts. */
export class Rain {
  readonly group = new THREE.Group(); private map: RainMap | null = null; private layers: Layer[] = []; private u = { uTime: { value: G.time }, uRainMap: { value: rainMap.texture }, uRainA: { value: G.rainA }, uRainB: { value: G.rainB }, uRainT: { value: G.rainT }, uK: { value: 0 }, uSnow: { value: 0 }, uPx: { value: 0.002 }, uFwd: { value: new THREE.Vector2() }, uC: { value: G.horizon }, uL: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uLC: { value: [0, 1, 2, 3].map(() => new THREE.Color()) } };
  constructor() {
    this.add(0.4, DROP_V, DROP_F, { uBox: 17, uShape: new THREE.Vector3(0.008, 15, 0.46), uA: 0.36 }, 5); this.add(0.6, DROP_V, DROP_F, { uBox: 46, uShape: new THREE.Vector3(0.02, 18, 0.85), uA: 0.42 }, 4); this.add(0.24, SPLASH_V, SPLASH_F, { uBox: 21, uA: 0.5 }, 3); this.group.visible = false;
  }
  private add(share: number, vertexShader: string, fragmentShader: string, u: Record<string, unknown>, order: number) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader, fragmentShader, uniforms: { ...this.u, ...Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])) } })); m.frustumCulled = false; m.layers.set(1); m.renderOrder = order; this.layers.push({ mesh: m, share }); this.group.add(m);
  }
  /** Share of the drops that fall as snow. */ snow = 0;
  shelter(solids: readonly THREE.Mesh[]) { this.map?.shelter(solids); }
  occlude(o: Occluders) { this.map = new RainMap(o); }
  setQuality(q: QualityProfile) {
    const n = 2200 + q.grass * 0.085; this.map?.setSize(q.shadow / 2); this.layers.forEach((l, i) => { const c = Math.round(n * l.share), a = new Float32Array(c * 4), r = mulberry32(3 + i); for (let j = 0; j < a.length; j++) a[j] = r(); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = c; l.mesh.geometry.dispose(); l.mesh.geometry = g; });
  }
  /** Runs before the frame is drawn, because the map needs the renderer. */
  prepare(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, lamps: THREE.Object3D[]) {
    if (G.rainB[2] < 0.004 && G.rainB[3] < 0.02) return; this.map?.update(r, cam.position); if (!this.group.visible) return; const u = this.u, d = cam.getWorldDirection(new THREE.Vector3()), l = Math.hypot(d.x, d.z) || 1; u.uFwd.value.set((d.x / l) * Math.min(1, l * 1.3), (d.z / l) * Math.min(1, l * 1.3)); u.uK.value = G.rainB[3]; u.uSnow.value = this.snow; this.layers[2].mesh.visible = this.snow < 0.6; u.uPx.value = 2 / r.getDrawingBufferSize(new THREE.Vector2()).y;
    for (let i = 0; i < 4; i++) { const p = lamps[i] as THREE.PointLight | undefined; u.uL.value[i].set(p?.position.x ?? 0, p?.position.y ?? 0, p?.position.z ?? 0, p ? p.intensity * 0.045 : 0); if (p) u.uLC.value[i].copy(p.color); }
  }
}
