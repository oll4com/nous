#!/usr/bin/env node
// The app's version in one place (docs/versions.md): expo.version in app.json and package.json's version, MAJOR.MINOR.PATCH; the
// Android versionCode follows from it in app.config.js. In CHANGELOG.md the "## Unreleased" notes become the version's, else it
// adds the version's heading.
// Usage: node scripts/bump-version.mjs <MAJOR.MINOR.PATCH> | patch | minor | major
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appJson = join(root, 'app.json');
const app = JSON.parse(readFileSync(appJson, 'utf8'));
const current = app.expo.version.split('.').map(Number);
const wanted = process.argv[2];
const next = wanted === 'major' ? [current[0] + 1, 0, 0] : wanted === 'minor' ? [current[0], current[1] + 1, 0]
  : wanted === 'patch' ? [current[0], current[1], current[2] + 1] : (wanted ?? '').split('.').map(Number);
if (next.length !== 3 || next.some((part) => !Number.isInteger(part) || part < 0) || next[1] > 99 || next[2] > 99) {
  throw new Error('Give MAJOR.MINOR.PATCH (MINOR and PATCH under 100), or patch, minor or major.');
}
const code = (parts) => parts[0] * 10_000 + parts[1] * 100 + parts[2];
if (code(next) <= code(current)) throw new Error(`${next.join('.')} is not after ${app.expo.version}: Android installs only a higher versionCode over an older one.`);
const version = next.join('.');

app.expo.version = version;
writeFileSync(appJson, `${JSON.stringify(app, null, 2)}\n`);
const pkgPath = join(root, 'package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
pkg.version = version;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
const changelogPath = join(root, 'CHANGELOG.md');
const changelog = readFileSync(changelogPath, 'utf8');
const heading = `## ${version} (${new Date().toISOString().slice(0, 10)}, versionCode ${code(next)})`;
// What was collected under "## Unreleased" becomes this version's notes.
if (changelog.includes('\n## Unreleased\n')) writeFileSync(changelogPath, changelog.replace('\n## Unreleased\n', `\n${heading}\n`));
else if (!changelog.includes(`## ${version} `)) {
  const at = changelog.indexOf('\n## ');
  const entry = `\n${heading}\n\n- \n`;
  writeFileSync(changelogPath, at === -1 ? `${changelog.trimEnd()}\n${entry}` : `${changelog.slice(0, at)}\n${entry.trimStart().replace(/^/, '')}${changelog.slice(at)}`);
}
console.log(`version ${version}, versionCode ${code(next)}`);
