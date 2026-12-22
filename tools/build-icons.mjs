// Extracts only the icons the game references from the game-icons.net set (CC BY 3.0) into src/data/icons.json.
import fs from 'node:fs'; import path from 'node:path';
const set = JSON.parse(fs.readFileSync('node_modules/@iconify-json/game-icons/icons.json', 'utf8')), used = new Set(), missing = [];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.ts$/.test(e.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/icon(?:: ?|\(|=)\s*'([a-z0-9-]+)'/g)) used.add(m[1]); });
walk('src'); const out = {};
for (const n of [...used].sort()) { const i = set.icons[n] ?? set.icons[set.aliases?.[n]?.parent]; if (i) out[n] = i.body.replace(/fill="[^"]+"/g, 'fill="currentColor"'); else missing.push(n); }
fs.writeFileSync('src/data/icons.json', JSON.stringify(out)); console.log(Object.keys(out).length, 'icons;', 'missing:', missing.join(' ') || 'none');
if (missing.length) process.exitCode = 1;
