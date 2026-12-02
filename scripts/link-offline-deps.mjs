// Only for sandboxes without registry access: links preinstalled global packages into node_modules.
// On a normal machine run `npm install` instead.
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

const roots = (
  process.env.OFFLINE_MODULE_ROOTS ?? '/opt/npm-tools/node_modules:/opt/node-tools/node_modules'
).split(':');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const names = [...Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }), '@types/node', 'scheduler'];
const missing = [];
for (const name of new Set(names)) {
  const target = join('node_modules', name);
  if (existsSync(target)) continue;
  const found = roots.map((r) => join(r, name)).find((p) => existsSync(p));
  if (!found) {
    missing.push(name);
    continue;
  }
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(found, target);
}
console.log(missing.length ? `Not available offline: ${missing.join(', ')}` : 'All packages linked.');
