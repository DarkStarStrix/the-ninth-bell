import {afterEach, expect, it, vi} from 'vitest';
import {Vector3} from 'three';
import type {Ctx} from '../src/core/Ctx';
import {CameraController} from '../src/rendering/CameraController';

afterEach(()=>vi.unstubAllGlobals());

function scene() {
  vi.stubGlobal('innerWidth',1280);
  vi.stubGlobal('innerHeight',720);
  const camera=new CameraController(), player={
    model:{root:{visible:true}}, x:0, y:0, z:0, aiming:false, submerged:false, swimming:false, speedNow:0,
  };
  const enemy={def:{kind:'dragon'},active:true,engaged:false,dead:false};
  let wall=20;
  const ctx={
    player, enemies:[enemy], combat:{lock:null}, world:{zone:'vale',waterAt:()=>0},
    settings:{fov:58,shake:false,sensitivity:1,invertY:false},
    phys:{groundAt:()=>-8,sweep:(...args:number[])=>Math.min(wall,args.at(-1)!)},
  } as unknown as Ctx;
  camera.snap(0,0,0,Math.PI);
  const settle=()=>{
    const at=new Vector3(player.x,player.y,player.z);
    for(let i=0;i<180;i++)camera.update(1/60,ctx,at);
    return {rear:camera.cam.position.z,vertical:camera.cam.getWorldDirection(new Vector3()).y};
  };
  return {camera,player,enemy,ctx,settle,limit:(m:number)=>{wall=m;}};
}

it('backs up for a fighting dragon in free look and keeps the wall sweep and aim zoom',()=>{
  const {camera,player,enemy,settle,limit}=scene();
  const base=settle();
  enemy.engaged=true;
  expect(settle().rear).toBeGreaterThan(base.rear+2.8);
  expect(camera.yaw).toBe(Math.PI);
  limit(2);expect(settle().rear).toBeLessThanOrEqual(2);
  limit(20);player.aiming=true;
  expect(settle().rear).toBeLessThan(2.2);
  player.aiming=false;enemy.dead=true;
  expect(settle().rear).toBeCloseTo(base.rear,3);
  enemy.active=false;enemy.dead=false;
  expect(settle().rear).toBeCloseTo(base.rear,3);
});

it('keeps the chosen angle in open water and restores it after seeing the lake bed',()=>{
  const {camera,player,ctx,settle}=scene();
  player.swimming=true;player.submerged=true;
  camera.look(0,41,0,ctx);
  const pitch=camera.pitch;
  player.y=-2.5; const open=settle();
  player.y=-7.64;
  expect(settle().vertical).toBeLessThan(open.vertical-.25);
  expect(camera.pitch).toBeCloseTo(pitch,6);
  player.submerged=false;player.y=-1.22;
  expect(settle().vertical).toBeCloseTo(open.vertical,3);
  expect(camera.pitch).toBeCloseTo(pitch,6);
});
