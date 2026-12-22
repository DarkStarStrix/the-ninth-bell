import { expect, it } from 'vitest';
import { Physics } from '../src/physics/Physics';
import { AssetManager } from '../src/core/AssetManager';
import { Builder } from '../src/world/Builder';
import { dungeon } from '../src/world/dungeons';
import { Field, type Plan } from '../src/world/dungeons/Field';
import { Stage } from '../src/world/dungeons/Stage';
import { ROOTVAULT } from '../src/world/dungeons/rootvault.plan';

async function compare(plan: Plan) {
  const assets = new AssetManager(), phys = await Physics.create();
  try {
    const b = new Builder(assets,phys,()=>0);
    const stage = new Stage({assets,b,phys,def:dungeon('rootvault')!},plan,
      {rough:.1,course:2,paint:()=>0x847847});
    for(const _ of stage.shell()) void _;
    // Before the optimization the bake evaluated rock() independently
    // at the integer grid points, not at centres or rounded mesh vertices.
    const field = new Field(plan);
    const [x0,z0,x1,z1] = field.box;
    const expected = new Uint8Array((x1-x0)*(z1-z0));
    let k=0;
    for(let z=z0;z<z1;z++) for(let x=x0;x<x1;x++) {
      expected[k++] = Number(field.rock(x,z)<.6);
    }
    const sampled=Reflect.get(stage,'air') as Uint8Array;
    expect(sampled.length).toBe(expected.length);
    expect(sampled.findIndex((v,i)=>v!==expected[i])).toBe(-1);
  } finally { phys.world.free(); }
}
it('preserves the light mask across every Rootvault wall, pit and bridge',async()=>{
  await compare(ROOTVAULT);
},20000);
it('preserves full precision at the light threshold even without pits',async()=>{
  await compare({
    floors:[{k:'disc',x:0,z:0,y:0,h:6,r:4.400000001}],
    solids:[{k:'disc',x:1,z:-1,y:0,h:6,r:1.12}],
  });
});
