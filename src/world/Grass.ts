import * as THREE from 'three';
import { mulberry32 } from '../core/math';
import { HALF } from '../data/locations';
import { G, NOISE_GLSL, live } from '../rendering/Uniforms';
import { GROUND_GLSL, type Terrain } from './Terrain';

/** GPU-placed grass and flowers. Instances wrap around the viewer; height and density come from the terrain textures, so there is no CPU cost per blade. */
export class Grass {
  readonly group = new THREE.Group(); private center = { value: new THREE.Vector2() }; private range = { value: 60 }; private meshes: THREE.Mesh[] = [];
  constructor(private terrain: Terrain) {}
  setQuality(count: number, range: number) {
    this.meshes.forEach(m => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.group.remove(m); }); this.meshes = [];
    this.range.value = range; this.add(this.tuft(), count, false); this.add(this.flower(), Math.round(count * 0.05), true);
  }
  private tuft() { // three curved blades; attribute "aB": x = side, y = height 0..1, z = blade index
    const p: number[] = [], idx: number[] = [];
    for (let b = 0; b < 3; b++) { const o = p.length / 3; for (const [s, y] of [[-1, 0], [1, 0], [-0.72, 0.45], [0.72, 0.45], [0, 1]]) p.push(s, y, b); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); return g;
  }
  private flower() {
    const p: number[] = [], idx: number[] = []; const o0 = 0; p.push(-0.12, 0, 0, 0.12, 0, 0, 0, 0.86, 0); idx.push(o0, 1, 2);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, o = p.length / 3; p.push(0, 0.86, 1, Math.cos(a - 0.42), 0.9, 1 + Math.sin(a - 0.42) * 0.001 + i * 0, Math.cos(a + 0.42), 0.9, 1); p[p.length - 4] = 2 + a - 0.42; p[p.length - 1] = 2 + a + 0.42; idx.push(o, o + 1, o + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); return g;
  }
  private add(g: THREE.InstancedBufferGeometry, count: number, flower: boolean) {
    const r = mulberry32(flower ? 77 : 7), a = new Float32Array(count * 4); for (let i = 0; i < count * 4; i++) a[i] = r();
    g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'grass' + flower;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uCenter: this.center, uRange: this.range, uHeight: { value: this.terrain.heightTex }, uSplat: { value: this.terrain.splatTex }, uPlayer: { value: G.player }, uMend: { value: G.mend } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
       attribute vec4 aI; uniform vec2 uCenter; uniform float uRange; ${live('uTime')} uniform vec4 uRainB; uniform vec3 uWind,uPlayer; uniform sampler2D uHeight,uSplat; varying vec3 vC; varying float vTip; ${NOISE_GLSL} ${GROUND_GLSL}
       float gh(vec2 p){ return texture2D(uHeight,(p+${HALF}.5)/${HALF * 2 + 1}.).r; }`)
        .replace('#include <beginnormal_vertex>', `
        vec2 gp=aI.xy*uRange; gp-=uRange*floor((gp-uCenter)/uRange+.5); vec4 sp=texture2D(uSplat,(gp+${HALF}.5)/${HALF * 2 + 1}.); float h0=gh(gp);
        vec3 gN=normalize(vec3(gh(gp-vec2(.8,0))-gh(gp+vec2(.8,0)),1.6,gh(gp-vec2(0,.8))-gh(gp+vec2(0,.8))));
        vec3 objectNormal=normalize(gN+vec3(0.,.6,0.));`)
        .replace('#include <begin_vertex>', `
        float dc=length(gp-uCenter)/(uRange*.5), patchN=vnoise(gp*.13+4.); float keep=step(${flower ? 'mix(.7,.28,uMend)' : '.12'}+aI.z*.6,sp.a*${flower ? '(.35+patchN*1.1)' : '(.75+patchN*.6)'})*(1.-smoothstep(.72,1.,dc+aI.w*.15));
        // Ribbon grass below the lake surface. Reuse the existing terrain instance budget.
        float kelp = ${flower ? '0.' : 'smoothstep(.55,1.6,-h0)'};
        keep = mix(keep,step(.42, patchN - aI.z * .18) * (1.-smoothstep(.72,1.,dc)),kelp);
        float ang=aI.z*6.283+position.z*2.1, H=${flower ? 'mix(.38,.7,aI.w)' : 'mix(.26,.62,aI.w)*(.6+patchN*.85)*(1.-sp.g*.25)'}*keep; vec3 transformed; float t;
        float gust=vnoise(gp*.09-uWind.xy*uTime*1.7), sw=(gust*1.25+.25*sin(uTime*2.6+gp.x*.9+gp.y*.7+aI.w*6.))*uWind.z;
        H *= 1. + kelp*(1.5 + 1.95*smoothstep(.58,.83,patchN));
        H = mix(H,min(H,-h0-.12),kelp);
        // The sightline runs from the swimmer to the lens. Keep the sides lush
        // and leave the floor readable, including objects just ahead of a dive.
        if (kelp > 0. && uPlayer.y < -.45) {
          vec2 line=cameraPosition.xz-uPlayer.xz, offset=gp-uPlayer.xz;
          float t=clamp(dot(line,offset)/max(.01,dot(line,line)),0.,1.);
          float d=length(offset-t*line);
          float clear=mix(2.32,.71,smoothstep(0.,.55,t));
          H *= mix(1.,.055+.945*smoothstep(clear,clear+1.6,d),kelp);
        }
        vec2 bend=uWind.xy*sw*.75/(1.+.7*abs(sw)); bend=mix(bend,vec2(.19*sin(.95*uTime+gp.x*.55),.11*cos(.8*uTime+gp.y*.56)),kelp); vec2 pd=gp-uPlayer.xz; float pl=length(pd); bend+=pd/max(pl,.05)*(1.-smoothstep(.2,1.05,pl))*1.1*step(abs(uPlayer.y-h0),1.5);
        ${flower ? `t=position.y; vec2 sd=vec2(cos(ang),sin(ang)); if(position.z<.5) transformed=vec3(gp.x+position.x*.12,h0+t*H,gp.y); else { float pa=position.z-2.; vec2 o=position.z>1.5?vec2(cos(pa),sin(pa))*mix(.04,.07,aI.w):vec2(0.); transformed=vec3(gp.x+o.x,h0+H*.86+(position.z>1.5?.03:0.),gp.y+o.y); }
          transformed.xz+=bend*t*t*H; if(keep<.05)transformed=vec3(gp.x,h0-1.,gp.y); vTip=position.z<.5?0.:1.; float k=fract(aI.z*7.+floor(vnoise(gp*.05)*4.)*.25); vC=position.z<.5?meadow(gp,sp)*.8:(k<.3?vec3(.85,.62,.10):k<.55?vec3(.62,.60,.72):k<.8?vec3(.46,.24,.70):vec3(.80,.26,.16)); if(position.z>.5&&position.z<1.5)vC=vec3(.5,.35,.05); vC=mix(vC,vec3(.35,.45,.95),sp.b*.8*vTip);`
        : `t=position.y; vec2 sd=vec2(cos(ang),sin(ang)); vec2 o=vec2(cos(ang*1.7+position.z*2.),sin(ang*2.3+position.z*3.))*.13; vec2 lean=vec2(-sd.y,sd.x)*(.18+.3*fract(aI.w*7.+position.z*.37));
          H*=.8+.35*fract(aI.w*13.+position.z*.43); vec2 b=(lean+bend)*t*t*H; float wd=(.02+.016*aI.z)*(1.+dc*1.3)*(1.+kelp*.76);
          transformed=vec3(gp.x+o.x+sd.x*position.x*wd+b.x,h0+t*H*(1.-min(.45,dot(b,b)*1.2))-.03,gp.y+o.y+sd.y*position.x*wd+b.y);
          vTip=t; vec3 mc=mix(meadow(gp,sp),mix(vec3(.018,.12,.10),mix(vec3(.09,.44,.33),vec3(.49,.58,.15),aI.w),t),kelp); vC=mc*mix(.72,1.35+gust*.45,t)*(.86+.28*aI.z); vC=mix(vC,vC*vec3(1.35,1.15,.7),step(.86,aI.w)*t*(1.-sp.b)); vC=mix(vC,vec3(.42,.48,.55),frost(gp)*(.15+.5*t)*(1.-uRainB.z*.8));`}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vC; varying float vTip; uniform vec3 uSunDir,uSunCol;'.replace('uniform vec3 uSunDir,uSunCol;', ''))
        .replace('#include <color_fragment>', 'diffuseColor.rgb=vC;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vC*uSunCol*vTip*(.10+.55*pow(max(dot(normalize(vFogRay),uSunDir),0.),4.));');
    };
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.layers.set(1); this.meshes.push(mesh); this.group.add(mesh);
  }
  update(cam: THREE.Vector3, dir: THREE.Vector3) { const l = Math.hypot(dir.x, dir.z) || 1, k = this.range.value * 0.36; this.center.value.set(cam.x + (dir.x / l) * k, cam.z + (dir.z / l) * k); }
}
