import { createHash } from 'node:crypto';
import { build, defineConfig, type UserConfig } from 'vite';
import type bake from './tools/vale-entry';

// Only stream builds need Playwright. The ordinary game still builds and runs
// on its own, and has no dependency on a map service during play.
async function streamAssets(): Promise<UserConfig> {
  const { chromium } = await import('playwright-core');
  const result = await build({
    configFile: false, publicDir: false, logLevel: 'error',
    build: { write: false, lib: { entry: 'tools/vale-entry.ts', name: 'bake', formats: ['iife'] } },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!('output' in output) || output.output.length !== 1 || output.output[0].type !== 'chunk')
    throw Error('Expected one world builder script');
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: output.output[0].code });
    const { data, terrainMs, mapMs } = await page.evaluate(() => (globalThis as unknown as { bake: typeof bake }).bake());
    const source = Buffer.from(data, 'base64'), hash = createHash('sha256').update(source).digest();
    const fileName = 'assets/vale-' + hash.toString('hex').slice(0, 20) + '.bin';
    const ref = { url: './' + fileName, integrity: 'sha256-' + hash.toString('base64') };
    console.info('Prepared terrain in ' + terrainMs + ' ms and map in ' + mapMs + ' ms');
    return {
      define: { __PREPARED_VALE__: JSON.stringify(ref) },
      plugins: [{
        name: 'prepared-vale',
        generateBundle() { this.emitFile({ type: 'asset', fileName, source }); },
      }],
    };
  } finally { await browser.close(); }
}

export default defineConfig(async ({ command, mode }) => ({
  base: './', cacheDir: process.env.VITE_CACHE || undefined,
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  // The separate streaming demo has its own dependencies and is not a game entry.
  optimizeDeps: { entries: ['index.html'] },
  server: { port: 5199, hmr: !process.env.NO_HMR },
  preview: { port: 5198 },
  ...(command === 'build' && mode === 'stream' ? await streamAssets() : {}),
}));
