// Include notices in every static deployment, including subdirectory installs.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8').trim();
const bundled = ['three', '@dimforge/rapier3d-compat', '@fontsource/alegreya',
  '@fontsource/alegreya-sans-sc', '@fontsource/grenze-gotisch'];
const text = [
  read('ATTRIBUTION.md').split('## Development tools')[0].trim(),
  'The Ninth Bell • source code\n\n' + read('LICENSE'),
  ...bundled.map(name => name + '\n\n' + read('node_modules/' + name + '/LICENSE')),
];
writeFileSync(new URL('public/credits.txt', root), text.join('\n\n' + '─'.repeat(50) + '\n\n') + '\n');
