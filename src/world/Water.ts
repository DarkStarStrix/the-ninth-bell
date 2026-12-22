import * as THREE from 'three';
import { HALF, WATER_Y } from '../data/locations';
import { G, RAIN_GLSL, SKY_GLSL, rainMap, skyUniforms } from '../rendering/Uniforms';
import type { Terrain } from './Terrain';
import type { WorldGen } from './WorldGen';

/** Lake with planar reflection, flowing river ribbon and waterfall sheet, all using the shared sky function. */
export class Water {
  readonly group = new THREE.Group(); private rt: THREE.WebGLRenderTarget | null = null; private cam = new THREE.PerspectiveCamera(); private mats: THREE.ShaderMaterial[] = []; private lake: THREE.Mesh; private frame = 0; private tm = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private view = new THREE.Frustum(); private span = new THREE.Box3(new THREE.Vector3(-240, WATER_Y - 1, -116), new THREE.Vector3(-10, WATER_Y + 1, 324));
  constructor(private terrain: Terrain, gen: WorldGen) {
    const lg = new THREE.PlaneGeometry(230, 440, 1, 1); lg.rotateX(-Math.PI / 2); lg.translate(-125, WATER_Y, 104); this.lake = new THREE.Mesh(lg, this.mat(0)); this.group.add(this.lake);
    const p: number[] = [], uv: number[] = [], idx: number[] = []; let L = 0; const R = gen.river;
    R.forEach((q, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, w = q.w + 1.6; if (i) L += Math.hypot(q.x - a.x, q.z - a.z); for (const s of [-1, 0, 1]) { p.push(q.x + nx * w * s, q.y, q.z + nz * w * s); uv.push(s, L); } if (i) { const o = i * 3; for (const k of [0, 1]) idx.push(o - 3 + k, o - 2 + k, o + k, o - 2 + k, o + 1 + k, o + k); } });
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); this.group.add(new THREE.Mesh(rg, this.mat(1)));
    // Falling sheet: rolls over the lip then drops.
    const e = R[R.length - 1], f: number[] = [], fu: number[] = [], fi: number[] = [], n = 14, W = 11; for (let i = 0; i <= n; i++) { const t = i / n, y = e.y - Math.pow(t, 1.7) * (e.y + 0.4), z = e.z + 0.4 + Math.sqrt(t) * 4.2; for (let j = 0; j <= W; j++) { const s = (j / W) * 2 - 1; f.push(e.x - 0.8 + s * (e.w + 0.4) * (1 + t * 0.12), y, z + Math.cos(s * 1.4) * 0.8); fu.push(s, t); if (i && j) { const o = i * (W + 1) + j; fi.push(o - W - 2, o - W - 1, o, o - W - 2, o, o - 1); } } }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(f, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2)); fg.setIndex(fi); const fm = new THREE.Mesh(fg, this.mat(2)); this.group.add(fm);
    this.group.children.forEach(c => { c.layers.set(1); c.renderOrder = 2; });
  }
  private mat(kind: 0 | 1 | 2) {
    const m = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: kind !== 2, fog: false, defines: { KIND: kind },
      uniforms: { ...skyUniforms(), uRainMap: { value: rainMap.texture }, uRainA: { value: G.rainA }, uRainB: { value: G.rainB }, uRainT: { value: G.rainT }, uHeight: { value: this.terrain.heightTex }, uRef: { value: null }, uTM: { value: this.tm }, uHasRef: { value: 0 }, uFogA: { value: G.fogA }, fogColor: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vW; varying vec2 vU; varying vec4 vR; uniform mat4 uTM; varying vec3 vFogRay; void main(){ vW=position; vU=uv; vR=uTM*vec4(position,1.); vFogRay=position-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vW; varying vec2 vU; varying vec4 vR; uniform sampler2D uHeight,uRef; uniform float uHasRef; ${SKY_GLSL} ${RAIN_GLSL} varying vec3 vFogRay; uniform vec3 fogColor; uniform vec4 uFogA;
       ${THREE.ShaderChunk.fog_pars_fragment.replace(/#ifdef USE_FOG|#endif/g, '').replace(/uniform[^;]+;/g, '').replace('varying vec3 vFogRay;', '')}
       vec2 wav(vec2 p){ float e=.15; float a=fbm(p); return vec2(fbm(p+vec2(e,0.))-a,fbm(p+vec2(0.,e))-a)/e; }
       void main(){ vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW); float h=texture2D(uHeight,(vW.xz+${HALF}.5)/${HALF * 2 + 1}.).r; float dep=max(vW.y-h,0.); vec2 g; float foam=0.;
        #if KIND==0
         if(dep<=0.001)discard; g=(wav(vW.xz*.32+uTime*vec2(.12,.07))+wav(vW.xz*.9-uTime*vec2(.10,.16))*.6)*mix(.16,.05,smoothstep(20.,160.,dist)); float sh=dep+fbm(vW.xz*.7+uTime*.12)*.5-.18; foam=smoothstep(.34,.05,sh)*(.35+.65*smoothstep(.35,.6,fbm(vW.xz*2.2-uTime*.2)));
        #elif KIND==1
         vec2 f=vec2(vU.x*3.5,vU.y*.55-uTime*1.15); g=(wav(f*1.4)+wav(f*3.1)*.6)*.24; foam=smoothstep(.52,.72,fbm(f*vec2(1.2,.7)+2.))*.75+smoothstep(.5,.0,dep)*.5; if(dep<=0.)discard;
        #else
         vec2 f=vec2(vU.x*6.,vU.y*3.4-uTime*1.9); float s=fbm(f*vec2(1.7,.8)); foam=smoothstep(.28,.62,s+vU.y*.22); g=vec2(s-.5)*.3; float a=smoothstep(1.,.82,abs(vU.x))*(.62+.38*foam); dep=1.5;
        #endif
        #if KIND<2
         if(uRainB.w>.02&&dist<34.)g+=rainRings(vW.xz)*.34*(1.-dist/34.)*rainOpen(vW);
        #endif
        vec3 N=normalize(vec3(-g.x,1.,-g.y)); vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 sky=skyClouds(R,skyBase(R));
        #if KIND==0
         if(uHasRef>.5){ vec2 q=vR.xy/vR.w+N.xz*vec2(.5,.35)*.35; sky=texture2D(uRef,clamp(q,.002,.998)).rgb; }
        #endif
        float F=.03+.97*pow(1.-max(dot(N,V),0.),5.); F=clamp(F,.0,.92); vec3 day=mix(vec3(1.),vec3(.16,.2,.34),uNight);
        vec3 deep=vec3(.012,.062,.07)*day, shal=vec3(.07,.21,.175)*day; vec3 c=mix(shal,deep,1.-exp(-dep*.42)); c+=uSunCol*vec3(.02,.05,.035)*max(uSunDir.y,0.);
        c=mix(c,sky,F); vec3 H=normalize(V+uSunDir); c+=uSunCol*(pow(max(dot(N,H),0.),420.)*7.+pow(max(dot(N,H),0.),60.)*.10);
        c=mix(c,(vec3(.52,.58,.58)+uSunCol*.22)*mix(1.,.18,uNight),clamp(foam,0.,1.)*.85);
        #if KIND==2
         gl_FragColor=vec4(c,a);
        #else
         gl_FragColor=vec4(c,clamp(1.-exp(-dep*1.5)+F*.6+foam*.6,0.,.97));
        #endif
        gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vFogRay); }` });
    this.mats.push(m); return m;
  }
  setQuality(on: boolean) { this.rt?.dispose(); this.rt = on ? new THREE.WebGLRenderTarget(Math.max(2, innerWidth * 0.55), Math.max(2, innerHeight * 0.55), { type: THREE.HalfFloatType }) : null; this.mats[0].uniforms.uRef.value = this.rt?.texture ?? null; this.mats[0].uniforms.uHasRef.value = on ? 1 : 0; }
  /** Mirrors the view about the lake and renders it at reduced size, every other frame, only when the lake is near. */
  reflect(r: THREE.WebGLRenderer, scene: THREE.Scene, main: THREE.PerspectiveCamera, fog: THREE.Color) {
    this.mats.forEach(m => m.uniforms.fogColor.value.copy(fog)); if (!this.rt || !this.group.visible) return;
    const near = main.position.x < 40 && main.position.x > -300; if (!near) return;
    // Not when the lake is out of view, and at once when it comes back into it.
    main.updateMatrixWorld(); if (!this.view.setFromProjectionMatrix(this.vp.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse)).intersectsBox(this.span)) { this.frame = 0; return; } if (this.frame++ % 2) return;
    const c = this.cam, y2 = 2 * WATER_Y; c.position.set(main.position.x, y2 - main.position.y, main.position.z);
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(main.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(main.quaternion); d.y *= -1; up.y *= -1; c.up.copy(up).negate().multiplyScalar(-1); c.lookAt(c.position.clone().add(d)); c.projectionMatrix.copy(main.projectionMatrix); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Oblique near plane clips everything under the surface out of the mirror image.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y + 0.05).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(cp.x) + P[8]) / P[0], (Math.sign(cp.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); cp.multiplyScalar(2 / cp.dot(q)); P[2] = cp.x; P[6] = cp.y; P[10] = cp.z + 1; P[14] = cp.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.shadowMap.autoUpdate = sh; r.setRenderTarget(null);
  }
}
