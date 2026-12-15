// What an attachment's preview shows, apart from the screen so preview-logic.check.ts runs it in Node. No imports.

export type PreviewKind = 'image' | 'video' | 'audio' | 'text' | 'pdf' | 'other';
export function previewKind(name: string, mime: string): PreviewKind {
  const type = mime.toLowerCase();
  if (type.startsWith('image/') && type !== 'image/svg+xml') return 'image';
  if (type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(name)) return 'video';
  if (type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(name)) return 'audio';
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (type.startsWith('text/') || type === 'application/json' || type.endsWith('+json') || type.endsWith('/xml') || /\.(txt|md|csv|tsv|log|json|xml|ya?ml|ini|conf|toml|env|sql|sh|js|jsx|mjs|cjs|ts|tsx|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|css|scss|html?)$/i.test(name)) return 'text';
  return 'other';
}

