import assert from 'node:assert/strict';
import {preview} from 'vite';
import {chromium} from 'playwright-core';

const server=await preview({configFile:false,logLevel:'error',build:{outDir:process.argv[2]||'dist'},preview:{host:'127.0.0.1',port:0}});
const url='http://127.0.0.1:'+server.httpServer.address().port+'/?dev';
let browser;
try{
 browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
 // Full regeneration here is a reference check and never runs in the player.
 const cases=[
   ['vale',{gate_open:1,root_open:1}],
   ['vale',{gate_open:1}],
   ['vale',{root_open:1}],
   ['undercroft',{inner_gate:1,crack:1}],
   ['rootvault',{gate_open:1,root_open:1,inner_gate:1,crack:1}],
   ['vale',{}],
   ['undercroft',{inner_gate:1,crack:1,gate_open:1,root_open:1},true],
 ];
 for(const [zone,flags,warm=false] of cases){
   const page=await browser.newPage({viewport:{width:1280,height:720}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    const id=setInterval(()=>{const p=window.game?.pipeline;if(!p)return;p.render=()=>{};clearInterval(id)},10);
   });
   try{
     await page.goto(url);
     await page.waitForFunction(()=>window.game?.mode==='menu',null,{timeout:45000});
     const result=await page.evaluate(async ({zone,flags,warm})=>{
       const g=window.game, world=g.world, old=world.buildNav.bind(world), bins=[], samples=[];
       const hash=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),n=>n.toString(16).padStart(2,'0')).join('').slice(0,16);
       world.buildNav=function(){const start=performance.now();old();bins.push(Math.round(performance.now()-start))};
       const resample=world.nav.resample.bind(world.nav);
       world.nav.resample=(x,z,r)=>{const start=performance.now();resample(x,z,r);samples.push(+(performance.now()-start).toFixed(2))};
       const original=world.nav.block.slice();
       if(warm)world.interior(zone);
       const save=g.save;
       Object.assign(save.world.flags,flags);save.world.zone=zone;
       save.world.pos=zone==='vale'?[-60.5,31,206.5]:[zone==='rootvault'?1800:1000,0,0];
       g.screens.close();g.enter(save);
       for(let k=0;k<10;k++)await new Promise(r=>requestAnimationFrame(r));
       const state=world.nav.block.slice(), area=world.here?.nav.block.slice();
       const t=performance.now();old();const fullMs=Math.round(performance.now()-t);
       const diff=(a,b)=>a.reduce((s,v,i)=>s+(v!==b[i]),0);
       const delta=diff(state,world.nav.block),dungeonDelta=area?diff(area,world.here.nav.block):0;
       return {zone:world.zone,warm,flags,cache:world.gen.prepared,bins,samples,fullMs,outdoor:state.length,indoor:area?.length??0,opened:diff(original,state),delta,dungeonDelta,hash:await hash(state),dungeon:area?await hash(area):null};
     },{zone,flags,warm});
     console.log(JSON.stringify({...result,errors}));
     assert.equal(result.zone,zone);
     assert.equal(result.bins.length, warm ? 1 : 0, 'unexpected full walkability rebuild during load');
     if (!warm) assert.equal(result.samples.length, Number(!!flags.gate_open) + Number(!!flags.root_open));
     if (flags.root_open) assert.ok(result.opened > 0);
     if (zone !== 'vale') assert.ok(result.indoor > 0);
     assert.equal(result.delta+result.dungeonDelta,0);
     assert.deepEqual(errors,[]);
   }finally{await page.close()}
 }
}finally{await browser?.close();await server.close()}
