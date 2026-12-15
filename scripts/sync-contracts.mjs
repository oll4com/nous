#!/usr/bin/env node
// Copies @space/contracts from SpaceApp's built package into vendor/space-contracts (read only on /srv/space).
// Every .d.ts goes (types are erased from the bundle); JavaScript only for the modules the app imports values from and what they
// import, so the app never bundles all of the contracts. Value imports use a subpath: `@space/contracts/nous`, never the root.
// Usage: node scripts/sync-contracts.mjs [path to packages/contracts]   (then npm install)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VALUE_MODULES = ['nous', 'nous-goals', 'nous-pane-board', 'notifications', 'plan-map', 'app-signin', 'gateway', 'mobile-noise', 'mobile-channel', 'history-period', 'ui-language', 'nous-programs', 'needs-you-place', 'unified-inbox', 'inbox', 'nous-live', 'appointments', 'appointment-content'];
const source = resolve(process.argv[2] ?? '/srv/space/packages/contracts');
const dist = join(source, 'dist');
const target = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'space-contracts');
if (!existsSync(join(dist, 'index.d.ts'))) throw new Error(`${dist} has no build; run its build first.`);

const pkg = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
const js = new Set();
const visit = (name) => {
  if (js.has(name)) return;
  js.add(name);
  const code = readFileSync(join(dist, `${name}.js`), 'utf8');
  for (const [, spec] of code.matchAll(/from\s+"\.\/([^"]+)\.js"/g)) visit(spec);
};
VALUE_MODULES.forEach(visit);

rmSync(target, { recursive: true, force: true });
mkdirSync(join(target, 'dist'), { recursive: true });
const types = readdirSync(dist).filter((file) => file.endsWith('.d.ts'));
for (const file of types) copyFileSync(join(dist, file), join(target, 'dist', file));
for (const name of js) copyFileSync(join(dist, `${name}.js`), join(target, 'dist', `${name}.js`));

// The checkout's root, found by hand: a CLI's GIT_CEILING_DIRECTORIES can stop git from looking up.
let root = source;
while (!existsSync(join(root, '.git')) && dirname(root) !== root) root = dirname(root);
let commit = 'unknown';
try { commit = execFileSync('git', ['-C', root, 'log', '-1', '--format=%h %cI', '--', join(source, 'src')], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
writeFileSync(join(target, 'package.json'), `${JSON.stringify({
  name: '@space/contracts', version: pkg.version, private: true, type: 'module',
  description: `Vendored from ${source} at ${commit} by scripts/sync-contracts.mjs; do not edit.`,
  exports: {
    '.': { types: './dist/index.d.ts' },
    './*': { types: './dist/*.d.ts', default: './dist/*.js' },
  },
  dependencies: { zod: pkg.dependencies.zod },
}, null, 2)}\n`);
console.log(`@space/contracts ${pkg.version} (${commit}): ${types.length} type files, ${js.size} modules (${[...js].sort().join(', ')})`);
