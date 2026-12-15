// Self-check: node src/lib/agent-files.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { downloadsMime, findAgentFileNames, indexAgentFiles } from './agent-files.ts';

const file = (id: string, name: string, createdAt: string, deletedAt: string | null = null) =>
  ({ id, mimeType: 'text/plain', metadata: { originalFilename: name }, createdAt, deletedAt });
const index = indexAgentFiles([
  file('a1', 'report.md', '2026-10-01T00:00:00Z'),
  file('a2', 'report.md', '2026-10-02T00:00:00Z'),
  file('a3', 'Q3 plan final.pdf', '2026-10-01T00:00:00Z'),
  file('a4', 'gone.txt', '2026-10-01T00:00:00Z', '2026-10-03T00:00:00Z'),
]);
const names = (text: string) => findAgentFileNames(text, index).map((hit) => `${hit.name}@${hit.artifact.id}`);
assert.deepEqual(names('See report.md and Q3 plan final.pdf.'), ['report.md@a2', 'Q3 plan final.pdf@a3']);
assert.deepEqual(names('old-report.md is another file'), []);
assert.deepEqual(names('gone.txt was deleted'), []);
assert.deepEqual(names('nothing here'), []);
// Shared's Save keeps the file's own name in Downloads: never "Nous-Phone.conf.txt".
assert.equal(downloadsMime('Nous-Phone-WireGuard-Singapore.conf', 'text/plain'), 'application/octet-stream');
assert.equal(downloadsMime('notes.TXT', 'text/plain'), 'text/plain');
assert.equal(downloadsMime('qr.png', 'image/png'), 'image/png');
assert.equal(downloadsMime('offer.pdf', 'application/pdf'), 'application/pdf');
console.log('agent-files: ok');
