import * as THREE from 'three';
/**
 * Global shader state. three.js clones uniform vectors per material but passes typed arrays by reference,
 * so registering Float32Arrays on the built-in shaders gives every material live, shared values.
 */
export const G = {
  time: new Float32Array([0]), wind: new Float32Array([1, 0.3, 0.6]) /* dir.xz, strength */,
  sunDir: new Float32Array([0.4, 0.6, 0.3]), sunCol: new Float32Array([1, 0.9, 0.7]),
  fogA: new Float32Array([0.0032, 0.035, 0, 0.6]) /* density, height falloff, base height, sun scatter */,
  zenith: new Float32Array([0.2, 0.4, 0.7]), horizon: new Float32Array([0.8, 0.8, 0.7]), night: new Float32Array([0]), cloud: new Float32Array([0.45]),
  player: new Float32Array([0, 0, 0]), /** How far the Vale has mended, 0 to 1. */ mend: new Float32Array([0]),
  /** Rain map: centre x and z, 1 / size, base height. */ rainA: new Float32Array([0, 0, 1 / 88, 0]), /** Drift per metre fallen x and z, wetness, rainfall. */ rainB: new Float32Array([0.17, 0.05, 0, 0]), rainT: new Float32Array([0]),
};
/**
 * Declares shared scalars. three.js skips uploading a float whose value is the same object as last time, so a one-element array given to a plain
 * float would stay at its first value for ever. Declared as an array of one, it is sent on every draw; the define keeps the plain name in the code.
 */
export const live = (...names: string[]) => names.map(n => `\nuniform float ${n}[1];\n#define ${n} ${n}[0]\n`).join('');
/** Highest solid (red) and canopy (green) above `rainA.w` for each column of rain. See world/Rain.ts. */
export const rainMap = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
// Built-in materials clone their uniforms, and three.js refuses to clone a render target's texture. This one is shared by everything, so it hands out itself.
(rainMap.texture as { isRenderTargetTexture: boolean }).isRenderTargetTexture = false; rainMap.texture.clone = () => rainMap.texture;
/** Reads the rain map: how open a point is to the rain, and rings where drops hit standing water. */
export const RAIN_GLSL = `
uniform sampler2D uRainMap; uniform vec4 uRainA,uRainB; ${live('uRainT')}float rainOpen(vec3 p){ vec2 uv=(p.xz+uRainB.xy*p.y-uRainA.xy)*uRainA.z+.5, q=abs(uv-.5); if(max(q.x,q.y)>.495)return 1.; vec2 t=texture2D(uRainMap,uv).rg; float y=p.y-uRainA.w;
 return (t.r<.01?1.:1.-smoothstep(.14,.5,t.r-y))*(1.-.4*smoothstep(1.,2.5,t.g-y)); }
float rainHash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 rainRings(vec2 p){ vec2 g=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(i==0?2.1:3.3)+float(i)*17.3, c=floor(q); float s=uRainT*1.5+rainHash(c)*7., n=floor(s), f=s-n; if(rainHash(c+n*1.31+5.)>uRainB.w*.85)continue;
 vec2 d=fract(q)-.28-.44*vec2(rainHash(c+n*1.7+3.),rainHash(c+n*2.3+11.)); float l=length(d), e=l-f*.27; g+=d/max(l,.01)*sin(e*70.)*smoothstep(.07,.0,abs(e))*(1.-f); } return g; }`;
const shared = () => ({ uTime: { value: G.time }, uWind: { value: G.wind }, uSunDir: { value: G.sunDir }, uSunCol: { value: G.sunCol }, uFogA: { value: G.fogA }, uHorizon: { value: G.horizon }, uZenith: { value: G.zenith }, uRainMap: { value: rainMap.texture }, uRainA: { value: G.rainA }, uRainB: { value: G.rainB }, uRainT: { value: G.rainT } });
for (const k of ['standard', 'physical', 'lambert', 'basic', 'phong', 'points', 'sprite'] as const) Object.assign(THREE.ShaderLib[k].uniforms, shared());
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogRay;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec3 vFogRay;
 uniform vec4 uFogA; uniform vec3 uSunDir; uniform vec3 uSunCol;
 vec3 applyFog(vec3 c, vec3 ray){
  float d = length(ray); vec3 v = ray / max(d, .001);
  float a = uFogA.x * exp(-max(cameraPosition.y - uFogA.z, 0.) * uFogA.y), k = v.y * uFogA.y;
  float od = a * (abs(k) > 1e-4 ? (1. - exp(-d * k)) / k : d);
  float f = 1. - exp(-max(od, 0.) - d * uFogA.x * .35);
  float s = pow(max(dot(v, uSunDir), 0.), 6.) * uFogA.w;
  return mix(c, fogColor + uSunCol * s, clamp(f, 0., 1.));
 }
#endif`;
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogRay);\n#endif';

// Wet surfaces. Whatever the rain can reach darkens, turns glossy and picks up the sky; materials that define PUDDLES also collect standing water where `gPud` allows.
THREE.ShaderChunk.lights_physical_pars_fragment += `
#ifdef USE_FOG
 ${RAIN_GLSL} uniform vec3 uHorizon,uZenith;
 #ifndef PUDDLES
 const float gAsh=0.;
 #endif
 void soak(inout vec3 col, inout float rough, inout vec3 n, inout vec3 glow, float pool){
  vec3 p=cameraPosition+vFogRay, N=inverseTransformDirection(n,viewMatrix), L=normalize(vec3(-uRainB.x,1.,-uRainB.y)); float face=dot(N,L), open=face<-.1?0.:rainOpen(p+N*.12+vec3(sin(p.z*5.3+p.y*3.),0.,sin(p.x*4.7+p.y*2.))*.07); if(open<.01)return;
  float w=uRainB.z*open*smoothstep(-.05,.45,face)*smoothstep(.1,.6,rough), d=length(vFogRay), s=smoothstep(1.17-uRainB.z*.51,1.31-uRainB.z*.51,pool)*open*smoothstep(.02,.2,uRainB.z);
  col*=mix(vec3(1.),.5+.3*col,w); rough=mix(rough,.36,w*.8); vec3 G=N;
  if(s>.01){ col*=1.-mix(.62,.86,gAsh)*s; rough=mix(rough,.34,s); G=vec3(0.,1.,0.); if(uRainB.w>.02&&d<24.)G.xz+=rainRings(p.xz)*.3*(1.-d/24.); G=normalize(mix(N,G,s)); n=normalize(mat3(viewMatrix)*G); }
  vec3 V=vFogRay/max(d,.001), R=reflect(V,G); float F=.03+.97*pow(1.-max(dot(-V,G),0.),5.);
  vec3 sky=mix(fogColor,uZenith,smoothstep(.0,.8,R.y));
  #ifdef PUDDLES
  // Broken cloud in standing water. The ash round the Keep lies under a pale, even sky, and a plain mirror of it would look like ice.
  if(s>.01)sky*=mix(1.,.1+.72*smoothstep(.42,.8,vnoise(R.xz/(R.y+.22)*2.6+p.xz*.22+G.xz*3.)),s*gAsh);
  #endif
  glow+=sky*F*(w*.2*smoothstep(-.1,.3,R.y)+s*mix(.36,.8,smoothstep(.0,.3,R.y)));
 }
#endif`;
THREE.ShaderChunk.lights_physical_fragment = `#ifdef USE_FOG
 if(uRainB.z>.004){
  #ifdef PUDDLES
   soak(diffuseColor.rgb,roughnessFactor,normal,totalEmissiveRadiance,gPud);
  #else
   soak(diffuseColor.rgb,roughnessFactor,normal,totalEmissiveRadiance,0.);
  #endif
 }
#endif
` + THREE.ShaderChunk.lights_physical_fragment;
THREE.ShaderChunk.lights_lambert_pars_fragment += '\nuniform vec4 uRainB;';
THREE.ShaderChunk.lights_lambert_fragment = 'diffuseColor.rgb*=1.-.26*uRainB.z;\n' + THREE.ShaderChunk.lights_lambert_fragment;

export const NOISE_GLSL = `
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+vec2(7.1,3.7);a*=.5;}return s;}`;
/** Analytic sky shared by the dome and water so reflections always match. */
export const SKY_GLSL = `${NOISE_GLSL}
uniform vec3 uZenith,uHorizon,uSunDir,uSunCol; ${live('uNight', 'uTime', 'uCloud')}vec3 skyBase(vec3 d){
 float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-pow(1.-h,2.6));
 float s=max(dot(d,uSunDir),0.); c+=uSunCol*(pow(s,7.)*.22+pow(s,90.)*.5)*(1.-uNight*.8);
 return c;}
vec3 skyClouds(vec3 d,vec3 c){
 if(d.y<.015)return c; vec2 p=d.xz/(d.y+.2)*1.25+uTime*vec2(.006,.003);
 vec2 w=p*1.35+.55*vec2(vnoise(p*.8+3.7),vnoise(p*.8+19.1)); float n=fbm(w)+(vnoise(p*11.)-.5)*.05, th=mix(.66,.2,uCloud);
 float m=smoothstep(th,th+.2,n)*smoothstep(.015,.2,d.y);
 float lit=clamp((n-fbm(w+uSunDir.xz*.26))*3.4+.55,0.,1.);
 vec3 dark=mix(uHorizon,uZenith,.45)*mix(.82,.5,uNight), bright=mix(uHorizon,vec3(1.),.35)+uSunCol*.55;
 float s=max(dot(d,uSunDir),0.); vec3 cc=mix(dark,bright*mix(1.,.16,uNight),lit)+uSunCol*pow(s,14.)*.7*(1.-m);

 // A full sky closes into one low, uneven deck.
 vec3 deck=mix(uHorizon,mix(uZenith,uHorizon,.6)*.74,smoothstep(.0,.45,d.y))*(.76+.36*n); return mix(mix(c,cc,m*.92),deck,smoothstep(.66,.95,uCloud)*smoothstep(.0,.1,d.y));}
`;
export const skyUniforms = () => ({ uZenith: { value: G.zenith }, uHorizon: { value: G.horizon }, uSunDir: { value: G.sunDir }, uSunCol: { value: G.sunCol }, uNight: { value: G.night }, uTime: { value: G.time }, uCloud: { value: G.cloud } });
