import * as THREE from 'three';
import { WATER_Y } from '../data/locations';
import { smoothstep } from '../core/math';
import type { WorldGen } from './WorldGen';
import { MeshKit } from './MeshKit';

const spacing=14, size=6, search=2;
const limit=(2*search+1)**2*size;
const copper=0xfb994d;

// One silver-sided river fish and one forked tail. Both meshes are reused for
// all the shoals. Local +Z is the nose, just like the player.
function trout() {
  const body=new MeshKit(31), tail=new MeshKit(17);
  const rings=[
    [-.31,.029,.033,.01],[-.17,.072,.093,.014],[.045,.094,.123,0],
    [.21,.071,.09,.002],[.3,.041,.056,.012],[.355,.008,.01,.012],
  ];
  const flank=[0x326e72,0x53a399,0xffbc65,0xb2e0ce,0xfff6c8];
  for(let i=0;i<rings.length-1;i++){
    const at=(n:number,j:number)=>{
      const [z,a,b,h]=rings[n], t=j*Math.PI/5;
      return [Math.sin(t)*a,Math.cos(t)*b+h,z];
    };
    for(let j=0;j<10;j++)
      body.quad(at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1),flank[Math.min(j,9-j)],.07);
  }
  body.quad([0,.075,-.17],[0,.17,-.12],[0,.19,-.04],[0,.11,.03],0x488c89);
  for(const s of [-1,1]) {
    body.rock(s*.063,.023,.24,.024,0x193844,{detail:0,rough:0});
    body.quad([s*.067,-.04,.16],[s*.18,-.09,.03],[s*.146,-.06,-.054],[s*.073,-.037,.078],copper);
    tail.quad([0,.025*s,.02],[0,.135*s,-.208],[0,.075*s,-.201],[0,0,-.094],copper);
  }
  return [body.build(),tail.build()];
}

export class Shoals {
  readonly group = new THREE.Group();
  private body: THREE.InstancedMesh;
  private tail: THREE.InstancedMesh;
  private pose = new THREE.Object3D();

  constructor(private gen:Pick<WorldGen,'height'>) {
    const skin=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.53, side:THREE.DoubleSide});
    [this.body,this.tail]=trout().map(geometry=>new THREE.InstancedMesh(geometry,skin,limit));
    for(const m of [this.body,this.tail]){
      m.frustumCulled=false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    this.group.visible=false;
  }

  update(t:number,eye:THREE.Vector3,swimmer:THREE.Vector3,underwater:boolean) {
    // The lake is the only deep body of water. No animation or draw calls on land.
    this.group.visible=underwater && eye.y<WATER_Y && eye.x<0;
    this.body.count=this.tail.count=0;
    if (!this.group.visible) return;
    const u=Math.round(eye.x/spacing),v=Math.round(eye.z/spacing), pose=this.pose;
    let count=0;
    for(let i=u-search;i<=u+search;i++)for(let j=v-search;j<=v+search;j++){
      const cx=i*spacing, cz=j*spacing;
      if(Math.hypot(cx-eye.x,cz-eye.z)>28 || this.gen.height(cx,cz)>WATER_Y-2.8) continue;
      // The path and phase belong to the shoal's world cell, never the camera.
      const seed=i*71+j*59, dir=(i+j)%2===0?1:-1;
      const theta=seed+t*dir*(.37+.067*Math.sin(seed));
      for(let n=0;n<size;n++){
        const a=theta-dir*n*.221, r=3.22+.48*(n%3)+.23*Math.sin(n+t*.8);
        let x=cx+r*Math.sin(a), z=cz+r*Math.cos(a);
        const dx=x-swimmer.x,dz=z-swimmer.z, d=Math.hypot(dx,dz);
        const away=(1-smoothstep(.3,3.1,d))*1.6/Math.max(d,.1);
        x+=dx*away;z+=dz*away;
        const floor=this.gen.height(x,z);
        const distance=Math.hypot(x-eye.x,z-eye.z);
        const visibility=smoothstep(1.2,2.5,WATER_Y-floor)*smoothstep(.6,1.7,distance)*
          (1-smoothstep(15,21,distance));
        if(visibility<.04)continue;
        const depth=2.8+Math.sin(seed*1.3+n*.75)+.29*Math.sin(t*.9+a);
        const y=Math.max(floor+.62,WATER_Y-depth);
        const beat=Math.sin(t*11+seed+n*1.7), s=visibility*(.72+.09*(n%4));
        pose.position.set(x,y,z); pose.scale.setScalar(s);
        pose.rotation.set(.09*Math.cos(t*.9+a),a+dir*Math.PI/2+.073*beat,-.11*dir,'YXZ');
        pose.updateMatrix();
        this.body.setMatrixAt(count,pose.matrix);
        pose.translateZ(-.299*s); pose.translateY(.01*s); pose.rotateY(beat*.63);
        pose.updateMatrix();
        this.tail.setMatrixAt(count,pose.matrix);
        count++;
      }
    }
    this.body.count=this.tail.count=count;
    this.body.instanceMatrix.needsUpdate=this.tail.instanceMatrix.needsUpdate=true;
  }
}
