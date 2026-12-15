// Self-check: node src/lib/preview-logic.check.ts. Operator 31/10 13:27: a tap on any attachment previews it.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { previewKind } from './preview-logic.ts';

assert.equal(previewKind('photo.jpg', 'image/jpeg'), 'image');
assert.equal(previewKind('logo.svg', 'image/svg+xml'), 'other', 'SVG is not drawn as a picture');
assert.equal(previewKind('clip.mov', 'application/octet-stream'), 'video', 'by extension when the type is generic');
assert.equal(previewKind('voice.m4a', 'audio/mp4'), 'audio');
assert.equal(previewKind('invoice.pdf', 'application/pdf'), 'pdf');
assert.equal(previewKind('build-log.txt', 'text/plain'), 'text');
assert.equal(previewKind('data.json', 'application/json'), 'text');
assert.equal(previewKind('notes.md', 'application/octet-stream'), 'text');
assert.equal(previewKind('archive.zip', 'application/zip'), 'other');
assert.equal(previewKind('main.ts', 'application/octet-stream'), 'text', 'code reads as text');
assert.equal(previewKind('report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'other', 'a document shows the server\'s text (readable), not its bytes');
console.log('preview-logic: ok');
