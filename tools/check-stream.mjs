// Run after npm run build:stream, using temporary, empty browser contexts.
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const server = await preview({configFile:false,logLevel:'error',preview:{host:'127.0.0.1',port:0}});
const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/?dev';
let browser;
try {
  browser = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
  const run = async (mode, query = '') => {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    const failures = [], warns = [];
    page.on('pageerror', e => failures.push(e.message));
    page.on('console', m => {
      if (m.type() === 'warning' && m.text().includes('Preparing the Vale')) warns.push(m.text().slice(0,66));
      if (m.type() === 'error' && !/integrity|digest|Failed to load resource|Failed to fetch/i.test(m.text())) failures.push(m.text().slice(0,150));
    });
    let requests = 0;
    await page.route('**/vale-*.bin', async route => {
      requests++;
      if(mode==='missing') return route.fulfill({status:404,body:'missing'});
      if(mode==='damaged') {
        const r=await route.fetch(), data=await r.body();
        data[400000]^=1;
        return route.fulfill({response:r,body:data});
      }
      return route.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem('ninthbell.settings',JSON.stringify({quality:'high',fpsCap:30,volMusic:0.25}));
      // The smoke test only checks loading, world state and Canvas maps on the CPU VM.
      const watch = setInterval(() => {
        const game=window.game;
        if(!game?.pipeline) return;
        game.pipeline.render=()=>{};
        clearInterval(watch);
      },5);
    });
    try {
      await page.goto(url + query);
      await page.waitForFunction(() => window.game?.mode==='menu' || document.querySelector('#ui .screen h1')?.textContent.includes('will not ring'),null,{timeout:60000});
      const s = await page.evaluate(async () => {
        const elapsed=Math.round(performance.now()), gen=game.world.gen;
        const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
        const canvas=cv=>hash(cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data);
        const fog=await canvas(game.fogMask());
        game.save.world.seen.push(22,56,100,140);
        const changed=await canvas(game.fogMask());
        return {elapsed,prepared:gen.prepared,quality:game.settings.quality,fps:game.settings.fpsCap,
          stored:JSON.parse(localStorage.getItem('ninthbell.settings')).quality,
          data:{height:await hash(gen.h),splat:await hash(gen.splat),map:await canvas(game.mapImage),fog,changed}};
      });
      console.log(JSON.stringify({mode,query,requests,warns,failures,...s}));
      assert.equal(requests,1);
      assert.equal(s.prepared,mode==='cached');
      assert.equal(warns.length,mode==='cached'?0:1);
      assert.deepEqual(failures,[]);
      assert.equal(s.quality,query.includes('cool')?'low':'medium');
      assert.equal(s.fps,query.includes('cool')?30:60);
      assert.equal(s.stored,'high');
      assert.notEqual(s.data.fog,s.data.changed);
      return s.data;
    } catch(e) { console.log({failures,warns}); throw e; }
    finally { await page.close(); }
  };
  const reference = await run('missing');
  assert.deepEqual(await run('cached'),reference);
  assert.deepEqual(await run('damaged'),reference);
  assert.deepEqual(await run('cached','&cool'),reference);
} finally {
  await browser?.close();
  await server.close();
}
