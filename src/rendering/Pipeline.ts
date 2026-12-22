import * as THREE from 'three';
import type { QualityProfile } from '../core/Settings';
import { G } from './Uniforms';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
/** HDR scene target -> bloom pyramid -> light shafts -> tone map + grade. */
export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  private rt!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = []; private shaftRT!: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private qs = new THREE.Scene(); private qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private shaft: THREE.ShaderMaterial; private final: THREE.ShaderMaterial;
  profile!: QualityProfile;
  /** Gameplay-driven screen effects, 0..1 */
  fx = { hurt: 0, lowHp: 0, hush: 0, fade: 0, desat: 0, warp: 0 };
  drawCalls = 0; triangles = 0;
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const M = (frag: string, u: Record<string, unknown>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])) });
    this.down = M(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 S(vec2 o){vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(18.)); return first>.5?c*smoothstep(.95,2.4,max(c.r,max(c.g,c.b))):c;}
      void main(){ vec3 c=S(vec2(0.))*4.+S(vec2(1,1))+S(vec2(-1,1))+S(vec2(1,-1))+S(vec2(-1,-1)); gl_FragColor=vec4(c/8.,1.); }`, { t: null, px: new THREE.Vector2(), first: 0 });
    this.up = M(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=vec3(0.); c+=texture2D(t,vUv+vec2(-2,0)*px).rgb+texture2D(t,vUv+vec2(2,0)*px).rgb+texture2D(t,vUv+vec2(0,2)*px).rgb+texture2D(t,vUv+vec2(0,-2)*px).rgb;
      c+=2.*(texture2D(t,vUv+vec2(-1,1)*px).rgb+texture2D(t,vUv+vec2(1,1)*px).rgb+texture2D(t,vUv+vec2(-1,-1)*px).rgb+texture2D(t,vUv+vec2(1,-1)*px).rgb); gl_FragColor=vec4(c/12.*k,1.); }`, { t: null, px: new THREE.Vector2(), k: 1 });
    this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.shaft = M(`varying vec2 vUv; uniform sampler2D t,d; uniform vec2 sun; uniform float k;
      void main(){ vec2 s=(sun-vUv)/22.*.85; vec2 p=vUv+s*fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5); vec3 c=vec3(0.); float w=1.; for(int i=0;i<22;i++){ float sky=step(.99999,texture2D(d,p).r); c+=min(texture2D(t,p).rgb,vec3(3.))*sky*w; p+=s; w*=.95; } gl_FragColor=vec4(c/22.*k,1.); }`, { t: null, d: null, sun: new THREE.Vector2(), k: 0 });
    this.final = M(`varying vec2 vUv; uniform sampler2D t,b,s; uniform float hurt,lowHp,hush,fade,desat,warp,time,night; uniform vec2 res;
      vec3 aces(vec3 v){ v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; v=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
      void main(){ vec2 uv=vUv, q=uv-.5; float r2=dot(q,q); uv+=q*r2*warp*.35+vec2(sin(uv.y*22.+time*3.),cos(uv.x*18.+time*2.6))*.0025*hush;
       float ca=(.0012+.006*hurt+.004*hush)*r2*4.; vec3 c=vec3(texture2D(t,uv+q*ca).r,texture2D(t,uv).g,texture2D(t,uv-q*ca).b);
       c+=texture2D(b,uv).rgb*.13+texture2D(s,uv).rgb; c*=mix(1.02,1.25,night); c=aces(c*1.05);
       float l=dot(c,vec3(.2126,.7152,.0722));
       // Split tone: cool ink in the shadows, warm bronze in the lights.
       c=mix(c,c*vec3(.90,.97,1.12),(1.-smoothstep(0.,.42,l))*.55); c=mix(c,c*vec3(1.06,1.01,.90),smoothstep(.45,1.,l)*.6);
       c=mix(vec3(l),c,1.14-desat); c=mix(c,c*c*(3.-2.*c),.22); c=mix(c,vec3(l)*vec3(.78,.72,1.05),hush*.45);
       float vig=smoothstep(.95,.25,r2*1.75); c*=mix(.62,1.,vig); c=mix(c,vec3(.45,.03,.02)*(.5+l),smoothstep(.12,.55,r2)*clamp(hurt+lowHp*(.45+.2*sin(time*4.)),0.,.85));
       c=pow(c,vec3(1./2.2)); c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)/200.; gl_FragColor=vec4(c*(1.-fade),1.); }`,
      { t: null, b: null, s: null, hurt: 0, lowHp: 0, hush: 0, fade: 0, desat: 0, warp: 0, time: 0, night: 0, res: new THREE.Vector2() });
    this.quad.frustumCulled = false; this.qs.add(this.quad);
  }
  setQuality(q: QualityProfile) { this.profile = q; this.resize(); }
  resize() {
    const pr = Math.min(window.devicePixelRatio || 1, 2) >= 1.5 ? this.profile.pixelRatio : Math.min(1, this.profile.pixelRatio);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(innerWidth, innerHeight, false);
    const w = Math.max(2, Math.floor(innerWidth * pr)), h = Math.max(2, Math.floor(innerHeight * pr));
    this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.mips.forEach(m => m.dispose()); this.shaftRT?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.profile.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.mips = []; for (let i = 1; i <= 6; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), { type: THREE.HalfFloatType, depthBuffer: false }));
    this.shaftRT = new THREE.WebGLRenderTarget(w >> 2, h >> 2, { type: THREE.HalfFloatType, depthBuffer: false });
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, clear = true) { this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.autoClear = clear; this.renderer.render(this.qs, this.qc); this.renderer.autoClear = true; }
  private sunV = new THREE.Vector3();
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, before?: () => void) {
    const r = this.renderer; r.info.reset(); before?.();
    r.setRenderTarget(this.rt); r.setClearColor(scene.fog?.color ?? 0, 1); r.render(scene, cam);
    this.drawCalls = r.info.render.calls; this.triangles = r.info.render.triangles;
    let src: THREE.WebGLRenderTarget = this.rt;
    this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.up.uniforms; u.t.value = this.mips[i].texture; u.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); u.k.value = 0.92; this.pass(this.up, this.mips[i - 1], false); }
    const s = this.sunV.set(G.sunDir[0], G.sunDir[1], G.sunDir[2]).multiplyScalar(800).add(cam.position).project(cam), facing = s.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(s.x), Math.abs(s.y)) / 1.7) : 0;
    const su = this.shaft.uniforms, on = this.profile.shafts && facing > 0 && scene.getObjectByName('noShafts') === undefined; su.k.value = on ? facing * 0.42 * (1 - G.night[0] * 0.7) : 0; su.t.value = this.rt.texture; su.d.value = this.rt.depthTexture; su.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    this.pass(this.shaft, this.shaftRT);
    const f = this.final.uniforms; f.t.value = this.rt.texture; f.b.value = this.mips[0].texture; f.s.value = this.shaftRT.texture; Object.entries(this.fx).forEach(([k, v]) => (f[k].value = v)); f.time.value = G.time[0]; f.night.value = G.night[0];
    this.pass(this.final, null);
  }
}
