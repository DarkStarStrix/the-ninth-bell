import type { MeshKit } from '../MeshKit';
import type { Builder } from '../Builder';

const TAU = 2 * Math.PI;
const bronze = 0xbc814a, brass = 0xeab973, verdigris = 0x52949a, iron = 0x39282a;

/** The gate face and floor stay in the same opaque and unlit batches as the walls.
 * All raised details are within a pier's footprint or above the open arch. */
export function* gallery(b: Builder, k: MeshKit, glow: MeshKit, X: number, choir: boolean) {
  const metal = choir ? 0xc4af78 : bronze, ink = choir ? 0x183b50 : iron;
  // From the landing, the rose or wheel sits on the north wall over the gate.
  const y = 7.94, z = 62.42;
  const disc = (m: MeshKit, r: number, front: number, color: number) =>
    m.cyl(X, y, z + front - 0.11, r, r, 0.12, 32, color, {rx:Math.PI/2});
  disc(k, 2.46, 0, metal);
  disc(k, 2.29, .04, ink);
  disc(glow, 2.10, .08, choir ? 0x267db5 : 0xff5810);
  if (choir) {
    // Each two-colour kite is a pane, separated by dark ribs.
    for (let i=0;i<12;i++) {
      const a = i * TAU/12;
      glow.push(X, y, z+.1, 0, 0, a);
      const top = [0,2,.01], bottom = [0,.28,.01], left = [-.28,1.04,.01], right = [.28,1.04,.01];
      glow.quad(bottom,right,top,left, i%2 ? 0x7dedf8 : 0x73baff);
      glow.pop();
      k.push(X,y,z+.14,0,0,a+TAU/24).box(0,0,0,.07,2.18,.1,ink).pop();
      glow.cyl(X+Math.sin(a)*2.36,y+Math.cos(a)*2.36,z+.18,.065,.065,.02,6,0xffdd96,{rx:Math.PI/2});
    }
    disc(k,.54,.23,metal); disc(glow,.36,.29,0xeaffeb);
  } else {
    // A toothed wheel in front of the furnace mouth. Its glowing rim is visible
    // from both casting lanes without adding another transparent surface.
    disc(k,1.78,.18,iron); disc(k,1.54,.23,bronze); disc(glow,1.25,.27,0xffae36);
    for (let i=0;i<18;i++) {
      const a=i*TAU/18;
      k.push(X,y,z+.32,0,0,a);
      k.box(0,1.58,0,.38,.42,.31,bronze);
      if (!(i%3)) k.box(0,.25,0,.23,1.1,.16,iron);
      k.pop();
    }
    disc(k,.55,.44,iron); disc(k,.32,.52,brass);
    // Hammer beam and hanging chains.
    k.box(X,10.48,z,30,.88,1.06,iron);
    for (const dx of [-9,-3,3,9]) {
      for(let i=0;i<8;i++){
        k.box(X+dx,6.06+i*.54,z+.12,i%2 ? .24 : .1,.64,i%2 ? .14 : .29,bronze);
      }
    }
  }
  b.light(X, 6, z+2, choir ? 0x7beaff : 0xff893d, 96, 17, {flicker:!choir});
  yield;

  for (const sign of [-1,1]) {
    for (const wall of [32,61]) {
      // The north faces also carry a smaller echo of the pipes / furnace.
      if (choir) {
        for (let i=0;i<10;i++) {
          const x=X+sign*(5.38+i*.68), height=3.4+Math.abs(i-3)*1.08+(sign>0 ? .35 : 0);
          const z=wall+1.22, r=.31;
          k.cyl(x,.3,z,r,.28,height,8,i%2?verdigris:metal);
          k.cyl(x,height+.2,z,.36,.36,.28,8,metal);
          k.cyl(x,.45,z,.35,.35,.36,8,metal);
          glow.box(x,height-.76,z+.278,.32,.7,.034, i%2 ? 0x55b3db : 0x96f6f5);
          glow.box(x,1.14,z+.30,.14,.25,.034,0xffc476);
        }
        k.box(X+sign*8.42,0,wall+1.16,7.1,.46,1.03,ink);
      } else {
        for(const dx of [6.74,12.82]) {
          const x = X+sign*dx, z = wall+1.12;
          k.box(x,.05,z,4.4,6,.68,iron);
          k.box(x,5.8,z,4.57,1.04,.84,metal,{taper:.18});
          k.box(x,1.2,z+.36,3.43,3.6,.1,bronze);
          glow.box(x,1.38,z+.45,3.12,3.2,.02,0xf64b0f);
          glow.box(x,1.38,z+.48,3.12,1.04,.02,0xffb934);
          for(let i=-2;i<=2;i++) k.box(x+.57*i,1.05,z+.6,.2,3.9,.22,iron);
          for(const h of [1.26,3.6,4.7])k.box(x,h,z+.61,3.56,.22,.22,iron);
          k.box(x,.09,z+.55,3.93,.93,.9,metal,{taper:.12});
        }
      }
    }
    // Keep branches inside the navigable central aisle. They point toward
    // the gaps between the piers. Two bands mark the high pipe/east mould.
    const turn = !choir && sign>0 ? 66.1 : 78;
    for(let i=0;i<(sign>0?2:1);i++) {
      const z=turn+i*.68, x=X+sign*5;
      k.box(x,.016,z,5.2,.011,.3,metal);
      glow.box(x,.029,z,5.2,.006,.074,choir?0x81e2e8:0xff994a);
      for(const side of [-1,1]) {
        glow.box(x+sign*2,.026,z+side*.36,1.45,.012,.12,choir?0x91ecee:0xffae54,{ry:side*sign*.56});
      }
    }
    for (const dz of [33,62]) {
      const x=X+sign*4.58;
      for (let j=0;j<5;j++) {
        const z=dz+3+5.1*j;
        if(choir) {
          // Strips of enamel curve around the deep blue paving like ripples.
          for(let i=-1;i<=1;i++)k.box(x+sign*(i===0?.02:.4),.012,z+i*1.46,.09,.012,1.58,verdigris,{ry:sign*i*.5});
        } else {
          // Slotted, lit troughs lie flush beneath the iron walks.
          glow.box(x,.008,z,.76,.006,4.98,0xf16924);
          for(let i=-4;i<=4;i++)k.box(x,.016,z+.54*i,.99,.012,.39,iron);
          for(const q of [-1,1]) k.box(x+q*.49,.015,z,.09,.022,5.08,bronze);
        }
      }
    }
    yield;
  }
}
