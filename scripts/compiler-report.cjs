// React Compiler report: compiles every src file with the app's plugin and lists the functions it skipped (and why). Usage: npm run check:compiler
const path = require('path');
const fs = require('fs');
const root = process.argv[2] ?? path.resolve(__dirname, '..');
const babel = require(require.resolve('@babel/core', { paths: [root] }));
const files = [];
const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name) && !/\.check\.ts$/.test(e.name)) files.push(p); } };
walk(path.join(root, 'src'));
let ok = 0; const bad = [];
for (const file of files) {
  babel.transformFileSync(file, { cwd: root, babelrc: false, configFile: false, filename: file,
    presets: [[require.resolve('@babel/preset-typescript', { paths: [root] }), { isTSX: true, allExtensions: true }]],
    plugins: [[require.resolve('babel-plugin-react-compiler', { paths: [root] }), { target: '19', logger: { logEvent(f, e) {
      if (e.kind === 'CompileSuccess') ok++;
      else if (e.kind === 'CompileError' || e.kind === 'CompileDiagnostic' || e.kind === 'PipelineError') bad.push(`${path.relative(root, f)}: ${e.fnName ?? ''} ${e.kind} ${(e.detail?.reason ?? e.detail?.options?.reason ?? e.data ?? '').toString().slice(0, 140)}`);
    } } }]],
    parserOpts: { plugins: ['jsx', 'typescript'] } });
}
console.log(`compiled ${ok} functions; skipped ${bad.length}`);
for (const line of bad) console.log(' -', line);
