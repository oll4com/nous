// Self-check: node src/lib/chat-attachments.check.ts.
// Covers ANSWER message image attachments: image-only answers, inline aspect-ratio card,
// authenticated preview fallback, fullscreen zoomable viewer, and Save-to-Gallery / Share actions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { answerImageMaxWidth, attachmentSaveTarget, inlineImageFrame, isInlineAnswerImage, nextImageSourceMode, shouldShowChatMessage } from './chat-attachments.ts';
// @ts-ignore: Node needs the extension.
import { snapshotOf } from './offline-cache.ts';

const stripNothingNew = (content: string) => content.replace(/^\s*NOTHING_NEW\s*$/u, '').trim();

// 1. ANSWER messages with image attachments always render (even image-only replies); the app has no Simple mode.
assert.equal(shouldShowChatMessage({ kind: 'ANSWER', content: 'Here is your edited photo!' }, 1, stripNothingNew), true);
assert.equal(shouldShowChatMessage({ kind: 'ANSWER', content: '' }, 1, stripNothingNew), true, 'image-only ANSWER stays visible');
assert.equal(shouldShowChatMessage({ kind: 'ANSWER', content: 'NOTHING_NEW' }, 1, stripNothingNew), true, 'attachment overrides empty NOTHING_NEW');
assert.equal(shouldShowChatMessage({ kind: 'ANSWER', content: '' }, 0, stripNothingNew), false, 'empty text-only ANSWER stays hidden');
assert.equal(shouldShowChatMessage({ kind: 'OPERATOR', content: '' }, 1, stripNothingNew), true, 'photo-only OPERATOR message stays visible');
assert.equal(shouldShowChatMessage({ kind: 'TOOL', content: 'space_nous_image_edit' }, 0, stripNothingNew), true, 'TOOL steps stay');

// 2. Inline image detection & aspect-ratio-preserving card sizing.
assert.equal(isInlineAnswerImage({ kind: 'IMAGE', mimeType: 'image/png', filename: 'edited.png' }), true);
assert.equal(isInlineAnswerImage({ kind: 'IMAGE', mimeType: 'image/jpeg', filename: 'edited.jpg' }), true);
assert.equal(isInlineAnswerImage({ kind: 'IMAGE', mimeType: 'image/webp', filename: 'edited.webp' }), true);
assert.equal(isInlineAnswerImage({ kind: 'FILE', mimeType: 'image/png', filename: 'edited.png' }), true);
assert.equal(isInlineAnswerImage({ kind: 'IMAGE', mimeType: 'image/svg+xml', filename: 'icon.svg' }), false, 'SVG stays out of inline image cards');
assert.equal(isInlineAnswerImage({ kind: 'DOCUMENT', mimeType: 'application/pdf', filename: 'doc.pdf' }), false);
assert.equal(isInlineAnswerImage({ kind: 'VIDEO', mimeType: 'video/mp4', filename: 'clip.mp4' }), false);

assert.deepEqual(inlineImageFrame(768, 1024), { width: 270, height: 360, fit: 'cover' }, 'portrait 3:4 selfie preserves aspect ratio');
assert.deepEqual(inlineImageFrame(1024, 1536), { width: 240, height: 360, fit: 'cover' }, 'portrait 2:3 selfie preserves aspect ratio');
assert.deepEqual(inlineImageFrame(1024, 1024), { width: 280, height: 280, fit: 'cover' }, 'square image preserves 1:1');
assert.deepEqual(inlineImageFrame(1600, 900), { width: 280, height: 158, fit: 'cover' }, 'landscape 16:9 preserves ratio');
assert.deepEqual(inlineImageFrame(3000, 400), { width: 280, height: 120, fit: 'contain' }, 'extreme panorama clamps height and switches to contain');
assert.deepEqual(inlineImageFrame(300, 2400), { width: 140, height: 360, fit: 'contain' }, 'extreme tall strip clamps width and switches to contain');
assert.deepEqual(inlineImageFrame(null, null), { width: 260, height: 195, fit: 'cover' }, 'unknown dimensions start at clean 4:3 placeholder');
assert.equal(answerImageMaxWidth(1), 280, 'single edited image gets full card width');
assert.equal(answerImageMaxWidth(2), 160, 'multiple images fit side-by-side');

// 3. Authenticated preview -> full-file fallback (never stuck on a broken preview).
assert.equal(nextImageSourceMode('preview'), 'full');
assert.equal(nextImageSourceMode('full'), null);

// 4. Save target routing: images go to phone gallery (Pictures/Nous), other files to Downloads.
assert.equal(attachmentSaveTarget({ mime: 'image/png', name: 'edited.png' }), 'gallery');
assert.equal(attachmentSaveTarget({ mime: 'image/jpeg', name: 'selfie.jpg' }), 'gallery');
assert.equal(attachmentSaveTarget({ mime: 'image/webp', name: 'edit.webp' }), 'gallery');
assert.equal(attachmentSaveTarget({ mime: 'image/svg+xml', name: 'logo.svg' }), 'downloads');
assert.equal(attachmentSaveTarget({ mime: 'application/pdf', name: 'report.pdf' }), 'downloads');
assert.equal(attachmentSaveTarget({ mime: 'video/mp4', name: 'clip.mp4' }), 'downloads');

// 5. Offline snapshot retains attachments for BOTH OPERATOR and ANSWER messages.
const now = new Date('2026-11-30T10:20:00.000Z');
const opMsg = { id: 'nous_msg:op1', kind: 'OPERATOR', status: 'DONE', content: 'Make my hair blonde', meta: {}, turnId: null, createdAt: '2026-11-30T10:19:00.000Z', updatedAt: '2026-11-30T10:19:00.000Z' } as never;
const ansMsg = { id: 'nous_msg:ans1', kind: 'ANSWER', status: 'DONE', content: 'Done!', meta: {}, turnId: null, createdAt: '2026-11-30T10:19:30.000Z', updatedAt: '2026-11-30T10:19:30.000Z' } as never;
const att = (id: string, messageId: string) => ({
  id, messageId, kind: 'IMAGE', filename: `${id}.png`, mimeType: 'image/png', byteSize: 42_000, width: 768, height: 1024, durationSeconds: null, readable: null, createdAt: '2026-11-30T10:19:30.000Z',
}) as never;
const snap = snapshotOf([opMsg, ansMsg], { 'nous_msg:op1': [att('nous_file:in1', 'nous_msg:op1')], 'nous_msg:ans1': [att('nous_file:out1', 'nous_msg:ans1')] }, now);
assert.deepEqual(Object.keys(snap.attachments).sort(), ['nous_msg:ans1', 'nous_msg:op1'], 'offline cache keeps both OPERATOR and ANSWER attachments');

// 6. Component & native wiring guards (inline ANSWER render, fullscreen viewer, Save/Share actions, gallery MediaStore).
const root = join(import.meta.dirname, '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

const indexSrc = read('src/app/(views)/index.tsx');
assert.match(indexSrc, /shouldShowChatMessage\(/, 'ConversationScreen uses shouldShowChatMessage');
assert.match(indexSrc, /case 'ANSWER':[\s\S]*<MessageFiles files=\{files\} conn=\{conn\} onError=\{onError\} role="answer"[^>]*\/>/, 'ANSWER bubble renders MessageFiles inline');

const filesSrc = read('src/ui/message-files.tsx');
assert.match(filesSrc, /function AnswerImageCard\(/, 'MessageFiles renders AnswerImageCard for ANSWER images');
assert.match(filesSrc, /function AuthenticatedImage\(/, 'MessageFiles uses AuthenticatedImage with loading/fallback/retry');
assert.match(filesSrc, /saveToGallery\(/, 'AnswerImageCard saves directly to phone gallery');
assert.match(filesSrc, /<AttachmentPreview\b/, 'tapping an inline image opens AttachmentPreview');

const previewSrc = read('src/ui/attachment-preview.tsx');
assert.match(previewSrc, /<Zoomable>[\s\S]*<Image\b/, 'AttachmentPreview renders fullscreen zoomable image');
assert.match(previewSrc, /saveToGallery\(/, 'AttachmentPreview Save action writes images to phone gallery');
assert.match(previewSrc, /label=\{savedNotice \? t\('Saved'\) : t\('Save'\)\}/, 'AttachmentPreview shows visible Save button and Saved feedback');
assert.match(previewSrc, /label=\{t\('Share'\)\}/, 'AttachmentPreview shows visible Share button');

const ktSrc = read('modules/nous-file-hash/android/src/main/java/expo/modules/nousfilehash/NousFileHashModule.kt');
assert.match(ktSrc, /AsyncFunction\("saveToGallery"\)/, 'native module exposes saveToGallery');
assert.match(ktSrc, /MediaStore\.Images\.Media\.EXTERNAL_CONTENT_URI/, 'saveToGallery writes to Android MediaStore Images');

console.log('chat-attachments: ok');
