import * as THREE from 'three';
import type { WorldGen } from './WorldGen';
import { HALF } from '../data/locations';
import { G, NOISE_GLSL, live } from '../rendering/Uniforms';

/** Ground palette shared by terrain and grass so blades melt into the soil they grow from. */
export const GROUND_GLSL = `${live('uMend')}
/** Hoar frost left by the Hush. It lies in patches, thickest near the Keep, and draws back north as the Vale mends. */
float frost(vec2 p){ return smoothstep(.58,.8,vnoise(p*.075+21.)*.62+vnoise(p*.9+5.)*.3+.34*smoothstep(60.,-190.,p.y)-uMend*.6)*step(uMend,.99); }
vec3 meadow(vec2 p, vec4 s){
 float a=vnoise(p*.045), b=vnoise(p*.21+9.);
 vec3 c=mix(vec3(.105,.185,.032),vec3(.235,.255,.055),smoothstep(.25,.8,a*.7+b*.35));
 c=mix(c,vec3(.29,.235,.07),smoothstep(.62,.9,vnoise(p*.028+31.))*.55);
 c=mix(c,vec3(.052,.105,.034),s.g*.75);
 return mix(c,vec3(.115,.105,.165)*(.7+b*.6),s.b*.85);
}`;
const CHUNK = 40, SEGS = [40, 20, 10, 5];
export class Terrain {
  readonly group = new THREE.Group();
  readonly heightTex: THREE.DataTexture; readonly splatTex: THREE.DataTexture;
  private chunks: { cx: number; cz: number; lods: (THREE.Mesh | null)[]; cur: number }[] = [];
  readonly material: THREE.MeshStandardMaterial;
  constructor(private gen: WorldGen) {
    const n = gen.n, hf = new Uint16Array(n * n); for (let i = 0; i < n * n; i++) hf[i] = THREE.DataUtils.toHalfFloat(gen.h[i]);
    this.heightTex = new THREE.DataTexture(hf, n, n, THREE.RedFormat, THREE.HalfFloatType); this.splatTex = new THREE.DataTexture(gen.splat, n, n, THREE.RGBAFormat);
    for (const t of [this.heightTex, this.splatTex]) { t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; }
    const m = (this.material = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 })); m.defines = { ...m.defines, PUDDLES: '' };
    m.onBeforeCompile = s => {
      s.uniforms.uCaustic = { value: G.time }; s.uniforms.uSplat = { value: this.splatTex }; s.uniforms.uMend = { value: G.mend };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vWP; varying vec3 vWN; uniform sampler2D uSplat; ${live('uCaustic')}float gRough, gPud, gAsh; vec3 gBump; ${NOISE_GLSL} ${GROUND_GLSL}
       float rockH(vec3 p){ return vnoise(vec2(p.x+p.z,p.y*2.6)*.55)*.6+vnoise(vec2(p.x-p.z*.7,p.y*1.3)*1.7)*.4; }`)
        .replace('#include <color_fragment>', `
        vec2 p=vWP.xz; vec4 s=texture2D(uSplat,(p+${HALF}.5)/${HALF * 2 + 1}.); float up=normalize(vWN).y; float n1=vnoise(p*.8), ro=smoothstep(.80,.64,up+(n1-.5)*.14), far=length(cameraPosition-vWP), n2=vnoise(p*3.7), n3=vnoise(p*11.);
        vec3 grass=meadow(p,s)*(.72+.35*n2+.2*n3)*.92;
        vec3 dirt=mix(vec3(.235,.155,.085),vec3(.33,.235,.14),n1)*(.75+.35*n2+.15*n3); float peb=smoothstep(.74,.84,vnoise(p*9.7)*.8+n3*.2); dirt=mix(dirt,vec3(.34,.30,.25)*(.75+.4*n3),peb*.45); if(far<30.&&s.r>.15)dirt*=mix(1.,.88+.24*smoothstep(.3,.7,vnoise(p*23.)),smoothstep(30.,18.,far));
        dirt=mix(dirt,vec3(.20,.185,.21)*(.7+.5*n2),s.b*.8);
        vec3 litter=mix(vec3(.115,.075,.035),vec3(.20,.115,.04),n2)*(.7+.5*n3);
        float rh=0.; vec3 rock=vec3(0.); if(ro>.002){ rh=rockH(vWP); rock=mix(vec3(.15,.145,.15),vec3(.36,.335,.30),rh); if(far<120.){ vec2 f=abs(normalize(vWN).xz); f.x=smoothstep(.35,.65,f.x/(f.x+f.y+.001)); vec2 rx=vWP.zy, rz=vWP.xy; float r1=mix(vnoise(rz*vec2(1.7,5.3)+rh*2.),vnoise(rx*vec2(1.7,5.3)+rh*2.),f.x), r2=mix(vnoise(rz*vec2(8.,11.)),vnoise(rx*vec2(8.,11.)),f.x); rock*=mix(1.,.72+.36*r1+.26*r2,smoothstep(120.,70.,far)); } rock=mix(rock,vec3(.155,.18,.075),smoothstep(.62,.9,up)*smoothstep(.35,.6,n1)*.7*(1.-s.b)); rock=mix(rock,rock*vec3(.78,.74,1.02),s.b*.7); }
        vec3 sand=mix(vec3(.40,.33,.21),vec3(.52,.44,.29),n2)*(.85+.2*n3);
        vec3 c=mix(grass,litter,smoothstep(.45,.95,s.g+n1*.25-.12)*.6*(1.-s.b));
        c=mix(c,dirt,smoothstep(.25,.7,s.r+(n2-.5)*.35));
        float wet=smoothstep(1.7,.5,vWP.y+n1*.7)*step(-120.,-abs(vWP.y)); c=mix(c,sand,wet); c=mix(c,vec3(.10,.115,.085)*(.8+.4*n2),smoothstep(.1,-2.2,vWP.y));
        c=mix(c,rock,ro);
        // Moving bands of refracted light on the bed, projected in world space.
        if(cameraPosition.y<0. && vWP.y<-.1 && far<32.) {
          vec2 q=p*1.7 + uSunDir.xz*vWP.y*.4;
          float w=uCaustic*.64;
          q+=.58*sin(vec2(q.y*.9+w,q.x*.84-w))+.19*sin(q.yx*2.2-w*.81);
          float ridge=abs(sin(q.x+w*.32)+sin(q.y-w*.56)+.54*cos(q.x+q.y-w*.38));
          float light=(1.-smoothstep(.015,.27,ridge))*smoothstep(.02,.6,uSunDir.y);
          c+=vec3(.13,.19,.14)*light*(1.-smoothstep(17.,32.,far))*(1.-uRainB.z*.8);
        }
        float snow=smoothstep(58.,72.,vWP.y+n1*12.)*smoothstep(.5,.78,up+n2*.1); c=mix(c,vec3(.78,.82,.92),snow);
        c=mix(c,vec3(.46,.52,.60),frost(p)*(.18+.4*n3)*smoothstep(.7,.9,up)*(1.-smoothstep(.2,.6,s.r)*.8)*(1.-snow)*(1.-uRainB.z*.8)*smoothstep(1.,2.5,vWP.y));
        gAsh=smoothstep(.1,.5,s.b); gPud=uRainB.z<.2?0.:(mix(vnoise(p*.37+3.)*.62+vnoise(p*1.45+8.)*.3+.2*smoothstep(.2,.7,s.r),vnoise(p*.62+3.)*.5+vnoise(p*1.9+8.)*.34+n2*.2+n3*.06+.09,gAsh))*smoothstep(.95,.985,up)*(1.-ro)*(1.-snow);
        gRough=mix(.97,.55,smoothstep(.55,.0,vWP.y)*(1.-ro)); gBump=vec3(0.);
        if(far<90.){ const float e=.12; vec2 h=vec2(0.); if(ro<.998)h=(vec2(n3*.5+n2)-vec2(vnoise((p+vec2(e,0.))*11.)*.5+vnoise((p+vec2(e,0.))*3.7),vnoise((p+vec2(0.,e))*11.)*.5+vnoise((p+vec2(0.,e))*3.7)))*(1.-ro);
         if(ro>.002)h+=(vec2(rh)-vec2(rockH(vWP+vec3(e,0.,0.)),rockH(vWP+vec3(0.,0.,e))))*4.*ro; gBump=vec3(h.x,0.,h.y)*mix(.25,.45,ro)*smoothstep(90.,20.,far); }
        diffuseColor.rgb=c;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gBump,0.)).xyz);');
    };
    for (let cz = -HALF; cz < HALF; cz += CHUNK) for (let cx = -HALF; cx < HALF; cx += CHUNK) this.chunks.push({ cx, cz, lods: [null, null, null, null], cur: -1 });
  }
  private make(cx: number, cz: number, segs: number) {
    const st = CHUNK / segs, w = segs + 3, pos = new Float32Array(w * w * 3), nor = new Float32Array(w * w * 3), idx: number[] = [];
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      // Outermost ring is a skirt that hides cracks between levels of detail.
      const sk = i === 0 || j === 0 || i === w - 1 || j === w - 1, x = cx + Math.min(segs, Math.max(0, i - 1)) * st, z = cz + Math.min(segs, Math.max(0, j - 1)) * st, k = (j * w + i) * 3;
      pos[k] = x; pos[k + 1] = this.gen.height(x, z) - (sk ? st * 1.2 + 0.4 : 0); pos[k + 2] = z; const nn = this.gen.normal(x, z); nor.set(nn, k);
      if (i < w - 1 && j < w - 1) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.material); m.receiveShadow = true; m.castShadow = segs === 40; m.matrixAutoUpdate = false; return m;
  }
  update(cam: THREE.Vector3) {
    for (const c of this.chunks) {
      const d = Math.max(0, Math.max(Math.abs(cam.x - c.cx - 20), Math.abs(cam.z - c.cz - 20)) - 20), l = d < 45 ? 0 : d < 110 ? 1 : d < 230 ? 2 : 3;
      if (l === c.cur) continue; if (c.cur >= 0) c.lods[c.cur]!.visible = false;
      if (!c.lods[l]) { c.lods[l] = this.make(c.cx, c.cz, SEGS[l]); this.group.add(c.lods[l]!); }
      c.lods[l]!.visible = true; c.cur = l;
    }
  }
}
