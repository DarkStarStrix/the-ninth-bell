// Exercise the public UI in a fresh browser profile. No developer mode or existing saves.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = process.argv[2] ? null : await preview({
  configFile: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 },
});
const site = new URL(process.argv[2] ?? 'http://127.0.0.1:' + server.httpServer.address().port + '/?cool');
assert.ok(site.pathname.endsWith('/') && !site.searchParams.has('dev'), 'Use a directory URL without developer mode');
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  page.setDefaultTimeout(60000);
  const errors = [], assets = new Set();
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    const u = new URL(r.url());
    if (!['http:', 'https:'].includes(u.protocol)) return;
    if (u.origin !== site.origin || !u.pathname.startsWith(site.pathname) || r.status() >= 400) {
      errors.push(r.status() + ' ' + u.origin + u.pathname);
    }
    if (u.pathname.endsWith('.glb') && r.ok()) assets.add(u.pathname);
  });
  page.on('requestfailed', r => {
    if (r.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(r.url().slice(0, 120));
  });
  const visit = async () => {
    await page.goto(site.href);
    await page.locator('[data-a=new]').waitFor();
    assert.equal(await page.evaluate(() => 'game' in window), false);
    assert.equal(assets.size, 13);
    assert.equal(await page.locator('#view').evaluate(c => !!c.getContext('webgl2')), true);
  };
  const readSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('ninthbell.save.auto')));
  const move = async () => {
    const before = await readSave();
    await page.keyboard.down('w');
    try {
      await page.evaluate(() => new Promise(resolve => {
        let frames = 12;
        const draw = () => --frames ? requestAnimationFrame(draw) : resolve();
        requestAnimationFrame(draw);
      }));
    } finally { await page.keyboard.up('w'); }
    await page.keyboard.press('F5');
    await page.waitForFunction(stamp => JSON.parse(localStorage.getItem('ninthbell.save.auto')).savedAt > stamp, before.savedAt);
    const after = await readSave();
    assert.ok(Math.hypot(...[0, 2].map(i => before.world.pos[i] - after.world.pos[i])) > 0.05, 'No movement recorded');
    assert.equal(after.world.zone, 'vale');
    return after;
  };
  await visit();
  assert.equal(await page.locator('[data-a=cont]').count(), 0);
  await page.click('[data-a=new]');
  await page.click('[data-d=story]');
  await page.click('[data-a=go]');
  await page.waitForFunction(() => !!localStorage.getItem('ninthbell.save.auto'));
  await page.keyboard.press('l');
  const start = await move();
  assert.ok(start.quests.m1);
  await visit();
  await page.click('[data-a=cont]');
  await page.locator('[data-a=cont]').waitFor({ state: 'detached' });
  const resumed = await move();
  assert.equal(resumed.player.name, start.player.name);
  assert.ok(resumed.quests.m1);
  assert.deepEqual(errors, []);
  console.log('PASS title, 13 models, WebGL 2, new game, movement, save, reload, Continue and movement');
} finally {
  await browser?.close();
  await server?.close();
}
