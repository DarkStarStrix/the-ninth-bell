import * as THREE from 'three';
import { G, SKY_GLSL, skyUniforms } from './Uniforms';
import { clamp, lerp, smoothstep } from '../core/math';
import type { QualityProfile } from '../core/Settings';

interface Key { h: number; zen: number; hor: number; sun: number; sunI: number; amb: number; ambI: number; gnd: number; fog: number }
const KEYS: Key[] = [
  { h: 0, zen: 0x0b1430, hor: 0x24365c, sun: 0x8fb0f0, sunI: 0.85, amb: 0x5a72ac, ambI: 1.35, gnd: 0x1c2436, fog: 0x1d2c4c },
  { h: 4.6, zen: 0x121c40, hor: 0x3b4672, sun: 0x8fb0f0, sunI: 0.6, amb: 0x5f74ae, ambI: 1.25, gnd: 0x202838, fog: 0x303c62 },
  { h: 6.2, zen: 0x3d5f96, hor: 0xf0b184, sun: 0xffab66, sunI: 2.5, amb: 0x9aa6cc, ambI: 1.05, gnd: 0x5a4a44, fog: 0xc7a090 },
  { h: 8.5, zen: 0x3f7cc0, hor: 0xd8dcd0, sun: 0xffdca6, sunI: 3.4, amb: 0xaec6e0, ambI: 1.2, gnd: 0x6b6444, fog: 0xb4c4c4 },
  { h: 13, zen: 0x3576c4, hor: 0xc4dce2, sun: 0xfff0d2, sunI: 3.8, amb: 0xb4d0ea, ambI: 1.25, gnd: 0x74704c, fog: 0xaec8d2 },
  { h: 17, zen: 0x4576b0, hor: 0xecd0a0, sun: 0xffca84, sunI: 3.3, amb: 0xb0bcd4, ambI: 1.15, gnd: 0x6c5c42, fog: 0xc8b89c },
  { h: 19.2, zen: 0x394a88, hor: 0xf08a62, sun: 0xff8248, sunI: 2.2, amb: 0x9a90bc, ambI: 1.0, gnd: 0x4c3c40, fog: 0xb07e7c },
  { h: 20.6, zen: 0x182450, hor: 0x584878, sun: 0x8fb0f0, sunI: 0.6, amb: 0x6476ac, ambI: 1.25, gnd: 0x242a3c, fog: 0x3e3c64 },
  { h: 24, zen: 0x0b1430, hor: 0x24365c, sun: 0x8fb0f0, sunI: 0.85, amb: 0x5a72ac, ambI: 1.35, gnd: 0x1c2436, fog: 0x1d2c4c },
];
/** Day/night cycle, sky dome, key light with texel-snapped shadows, fog colour. */
export class Sky {
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  readonly dome: THREE.Mesh;
  readonly fog = new THREE.Fog(0xffffff, 1, 1000);
  readonly fogColor = new THREE.Color();
  readonly lightDir = new THREE.Vector3(0.4, 0.7, 0.2);
  /** 0 clear .. 1 storm; blight 0..1 near the Keep; interior overrides everything. */
  overcast = 0; mist = 0; blight = 0; /** Thins the violet curtain over the Keep. */ mend = 0; interior: null | { fog: number; density: number; amb: number; ambI: number } = null; dayness = 1;
  private c = Array.from({ length: 6 }, () => new THREE.Color());
  private range = 60;
  constructor(private scene: THREE.Scene) {
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...skyUniforms(), uBlight: { value: 0 }, uHaze: { value: new THREE.Vector4() } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform float uBlight; uniform vec4 uHaze; ${SKY_GLSL}
      void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d);
       if(uNight>.02&&d.y>0.){ vec3 q=floor(d*190.); float h=fract(sin(dot(q,vec3(12.99,78.23,37.72)))*43758.5); vec3 f=fract(d*190.)-.5;
        c+=step(.9925,h)*smoothstep(.36,.0,length(f))*uNight*(.7+.5*sin(uTime*2.+h*900.))*vec3(.85,.92,1.2);
        vec2 mw=d.xz/(d.y+.35); c+=vec3(.10,.10,.2)*uNight*smoothstep(.55,.0,abs(mw.x*.7+mw.y*.5-.1+fbm(mw*3.)*.4-.2))*fbm(mw*5.); }
       float s=dot(d,uSunDir); c+=mix(uSunCol*14.,vec3(1.5,1.7,2.1),uNight)*smoothstep(mix(.99925,.99955,uNight),mix(.9996,.9997,uNight),s);
       c=skyClouds(d,c);
       // The Hush: a slow violet curtain hanging over the Keep in the north.
       float north=smoothstep(.35,.98,dot(normalize(d.xz+1e-4),vec2(.04,-1.))); float cur=fbm(vec2(d.x*7.+uTime*.03,uTime*.05)+fbm(d.xy*3.)*1.5);
       float band=smoothstep(.02,.16,d.y)*smoothstep(.72,.12,d.y+cur*.22); c+=vec3(.42,.2,.85)*north*band*cur*cur*uBlight*(.5+.9*uNight);
       c=mix(c,uHaze.rgb,uHaze.w*exp(-max(d.y,0.)*mix(9.,2.6,uHaze.w)));
       if(d.y<0.)c=mix(c,uHorizon*.7,smoothstep(0.,-.2,d.y));
       gl_FragColor=vec4(c,1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    scene.add(this.dome, this.sun, this.sun.target, this.hemi); scene.fog = this.fog;
  }
  setQuality(q: QualityProfile) {
    const s = this.sun.shadow, c = s.camera; this.range = q.shadowRange; s.mapSize.set(q.shadow, q.shadow); s.map?.dispose(); s.map = null as never;
    c.left = c.bottom = -q.shadowRange; c.right = c.top = q.shadowRange; c.near = 1; c.far = 340; c.updateProjectionMatrix(); s.radius = 2.2;
  }
  update(hours: number, focus: THREE.Vector3, underwater = false) {
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= hours) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = smoothstep(a.h, b.h, hours), mix = (k: number, x: number, y: number) => this.c[k].setHex(x).lerp(this.c[5].setHex(y), t);
    const zen = mix(0, a.zen, b.zen), hor = mix(1, a.hor, b.hor), sun = mix(2, a.sun, b.sun), amb = mix(3, a.amb, b.amb), fog = mix(4, a.fog, b.fog);
    const night = clamp(1 - smoothstep(5.0, 6.2, hours) + smoothstep(19.6, 20.6, hours)); this.dayness = 1 - night;
    const ang = night > 0.5 ? ((hours + (hours < 12 ? 24 : 0) - 19) / 11) * Math.PI : ((hours - 5.4) / 14.4) * Math.PI;
    // East to west, leaning south so the northern vista is lit from behind the player.
    this.lightDir.set(Math.cos(ang) * 0.95, Math.max(0.16, Math.sin(ang) * 0.95), 0.42).normalize();
    const oc = this.overcast, sunK = 1 - oc * 0.8; G.sunCol.set([sun.r * sunK, sun.g * sunK, sun.b * sunK]);
    const grey = this.c[5].setHex(0x8c98a4).multiplyScalar(lerp(0.12, 0.85, this.dayness)); zen.lerp(grey, oc * 0.85); hor.lerp(grey, oc * 0.72); fog.lerp(grey, oc * 0.6);
    if (this.blight) { const v = this.c[5].setHex(0x6d5c98).multiplyScalar(lerp(0.3, 0.8, this.dayness)); fog.lerp(v, this.blight * 0.45); hor.lerp(v, this.blight * 0.35); amb.lerp(v, this.blight * 0.25); }
    G.zenith.set([zen.r, zen.g, zen.b]); G.horizon.set([hor.r, hor.g, hor.b]); G.night[0] = night; G.cloud[0] = 0.38 + oc * 0.62;
    G.sunDir.set([this.lightDir.x, this.lightDir.y, this.lightDir.z]);
    const inn = this.interior;
    if (inn) { fog.setHex(inn.fog); amb.setHex(inn.amb); G.fogA.set([inn.density, 0, 0, 0]); this.sun.intensity = 0; this.hemi.intensity = inn.ambI; this.hemi.groundColor.setHex(inn.amb).multiplyScalar(0.5); }
    else {
      const dawn = Math.exp(-Math.pow((hours - 6.4) / 1.8, 2));
      G.fogA.set([0.0022 + dawn * 0.0009 + this.mist * 0.011 + oc * 0.0022 + this.blight * 0.0015, 0.03, 4, lerp(0.34, 0.08, night) * sunK]);
      this.sun.intensity = lerp(a.sunI, b.sunI, t) * sunK; this.hemi.intensity = lerp(a.ambI, b.ambI, t) * (1 + oc * 0.24) * lerp(1.15, 1.75, this.dayness); this.hemi.groundColor.setHex(a.gnd).lerp(this.c[5].setHex(b.gnd), t).lerp(amb, 0.38 * this.dayness);
    }
    if (underwater) {
      fog.setHex(0x237882); amb.setHex(0x8de8db);
      G.fogA.set([0.072, 0, 0, 0]); this.sun.intensity *= 0.53;
      this.hemi.intensity = Math.max(1.93, this.hemi.intensity);
    }
    this.sun.visible = !inn; this.dome.visible = !inn; this.sun.color.copy(sun); this.hemi.color.copy(amb); this.fog.color.copy(fog); this.fogColor.copy(fog); this.scene.environmentIntensity = inn ? 0.12 : lerp(0.1, 0.42, this.dayness);
    (this.dome.material as THREE.ShaderMaterial).uniforms.uBlight.value = (0.75 + this.blight * 0.7) * (1 - oc * 0.6) * (1.1 - this.mend); (this.dome.material as THREE.ShaderMaterial).uniforms.uHaze.value.set(fog.r, fog.g, fog.b, clamp(0.12 + this.mist * 0.8 + oc * 0.25));
    // Snap the shadow frustum to texels so shadows do not shimmer as the player moves.
    const tex = (this.range * 2) / this.sun.shadow.mapSize.x, z = this.lightDir, x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const px = Math.round(focus.dot(x) / tex) * tex, py = Math.round(focus.dot(y) / tex) * tex, pz = focus.dot(z);
    this.sun.target.position.set(0, 0, 0).addScaledVector(x, px).addScaledVector(y, py).addScaledVector(z, pz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(z, 170); this.sun.target.updateMatrixWorld();
  }
}
