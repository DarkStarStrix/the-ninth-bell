import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { Shoals } from '../src/world/Shoals';

describe('Fish under the surface of the lake', () => {
  const eye = new Vector3(-115,-3,40), player = new Vector3(-115,-4,44);
  function meshes(fish:Shoals) {
    return fish.group.children as InstancedMesh[];
  }
  it('does no terrain work on land or in a dungeon and leaves no stale instances after surfacing', () => {
    let probes=0;
    const fish=new Shoals({ height: () => {probes++; return -6;} });
    fish.update(0, eye, player, false);
    fish.update(0, new Vector3(1500,-1,40), player, true);
    expect(probes).toBe(0);
    expect(fish.group.visible).toBe(false);
    fish.update(1, eye, player, true);
    expect(probes).toBeGreaterThan(0);
    expect(meshes(fish)[0].count).toBeGreaterThan(0);
    fish.update(2, eye, player, false);
    expect(meshes(fish).map(m=>m.count)).toEqual([0,0]);
    expect(fish.group.visible).toBe(false);
  });
  it('avoids the shore, keeps moving tails attached and never uses more instances than allocated', () => {
    const height=(x:number,z:number)=> x< -114 ? -6.75+2*Math.sin(z*.24) : -.55;
    const fish=new Shoals({height}), matrix=new Matrix4(), body=new Vector3(),tail=new Vector3();
    const [main, fins]=meshes(fish);
    for(const t of [0,.17,1.81,6,14,68]) {
      fish.update(t, eye, player, true);
      expect(main.count).toBeGreaterThan(0);
      expect(main.count).toBeLessThanOrEqual(main.instanceMatrix.count);
      expect(fins.count).toBe(main.count);
      for(let n=0;n<main.count;n++){
        main.getMatrixAt(n,matrix);body.setFromMatrixPosition(matrix);
        fins.getMatrixAt(n,matrix);tail.setFromMatrixPosition(matrix);
        expect(body.y).toBeLessThan(-.5);
        expect(body.y).toBeGreaterThan(height(body.x,body.z)+.3);
        expect(body.distanceTo(tail)).toBeLessThan(.31);
        expect(body.distanceTo(tail)).toBeGreaterThan(.005);
      }
    }
  });
  it('repeats the same poses when the simulation clock is frozen',()=>{
    const fish=new Shoals({height:()=>-6});
    const read=(t:number)=>{
      fish.update(t,eye,player,true);
      return meshes(fish).map(m=>[...m.instanceMatrix.array.slice(0,m.count*16)]);
    };
    const a=read(2);
    expect(read(2)).toEqual(a);
    expect(read(2.25)).not.toEqual(a);
  });
});
