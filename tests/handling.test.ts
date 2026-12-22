import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_BINDS, loadSettings, saveSettings } from '../src/core/Settings';

afterEach(() => vi.unstubAllGlobals());
it('assigns spare controls when an old player was using a new default', () => {
  const { sheath, dispel, dive, ...old } = DEFAULT_BINDS;
  const binds = { ...old, forward: sheath, jump: dispel, dodge: dive };
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ binds, autoLoot: false }) });
  const loaded = loadSettings();
  expect(loaded.autoLoot).toBe(false);
  expect(loaded.binds).toMatchObject(binds);
  expect(new Set(Object.values(loaded.binds)).size).toBe(Object.keys(DEFAULT_BINDS).length);
});
it('enables collection for existing profiles with no pickup preference', () => {
  vi.stubGlobal('localStorage', { getItem: () => '{"fpsCap":30}' });
  expect(loadSettings()).toMatchObject({ autoLoot: true, fpsCap: 30 });
});
it('limits a low power launch without replacing saved graphics when a control changes', () => {
  let data = JSON.stringify({ quality: 'high', fpsCap: 60, autoLoot: false });
  vi.stubGlobal('localStorage', { getItem: () => data, setItem: (_: string, d: string) => { data = d; } });
  vi.stubGlobal('location', { search: '?x=2&cool' });
  const s = loadSettings();
  expect(s).toMatchObject({ quality: 'low', fpsCap: 30, autoLoot: false });
  s.autoLoot = true; saveSettings(s);
  expect(s).toMatchObject({ quality: 'low', fpsCap: 30 });
  vi.stubGlobal('location', { search: '' });
  expect(loadSettings()).toMatchObject({ quality: 'high', fpsCap: 60, autoLoot: true });
});
it('runs a stream at medium and 60 fps and preserves the usual graphics on save', () => {
  let data = JSON.stringify({ quality: 'high', fpsCap: 30, volMusic: 0.25 });
  vi.stubGlobal('localStorage', { getItem: () => data, setItem: (_: string, d: string) => { data = d; } });
  vi.stubGlobal('location', { search: '?stream&dev' });
  const s = loadSettings();
  expect(s).toMatchObject({ quality: 'medium', fpsCap: 60, volMusic: 0.25 });
  s.volMusic = 0.5;
  s.quality = 'low';
  saveSettings(s);
  expect(s).toMatchObject({ quality: 'low', fpsCap: 60 });
  vi.stubGlobal('location', { search: '' });
  expect(loadSettings()).toMatchObject({ quality: 'high', fpsCap: 30, volMusic: 0.5 });
});
it('preserves low detail and gives the cool link priority', () => {
  vi.stubGlobal('localStorage', { getItem: () => '{"quality":"low","fpsCap":30}' });
  vi.stubGlobal('location', { search: '?stream' });
  expect(loadSettings()).toMatchObject({ quality: 'low', fpsCap: 60 });
  vi.stubGlobal('location', { search: '?stream&cool' });
  expect(loadSettings()).toMatchObject({ quality: 'low', fpsCap: 30 });
});
