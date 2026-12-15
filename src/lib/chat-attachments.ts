// Pure logic for chat image attachments (both OPERATOR and ANSWER messages).
// No React Native imports so chat-attachments.check.ts runs directly in Node.

export interface ImageFrame {
  width: number;
  height: number;
  fit: 'cover' | 'contain';
}

export const DEFAULT_ANSWER_IMAGE_MAX_WIDTH = 280;
export const MULTI_ANSWER_IMAGE_MAX_WIDTH = 160;
export const DEFAULT_ANSWER_IMAGE_MAX_HEIGHT = 360;
const MIN_INLINE_WIDTH = 140;
const MIN_INLINE_HEIGHT = 120;

/** Whether a conversation message should appear in the timeline.
 *  An ANSWER carrying attachments (e.g. an edited photo) always stays visible even if its text is empty. */
export function shouldShowChatMessage(
  message: { kind: string; content: string },
  attachmentCount: number,
  stripNothingNew: (content: string) => string,
): boolean {
  if (message.kind !== 'ANSWER') return true;
  return Boolean(stripNothingNew(message.content)) || attachmentCount > 0;
}

/** Whether an attachment should render as an inline image card inside a Nous ANSWER bubble. */
export function isInlineAnswerImage(file: { kind?: string | null; mimeType: string; filename?: string }): boolean {
  const mime = file.mimeType.toLowerCase();
  if (mime === 'image/svg+xml') return false;
  if (file.kind === 'IMAGE') return true;
  return mime.startsWith('image/');
}

/** Where Save writes a file on Android 10+: images go to the phone's gallery (Pictures/Nous), other files to Downloads. */
export function attachmentSaveTarget(file: { mime: string; name?: string }): 'gallery' | 'downloads' {
  const mime = file.mime.toLowerCase();
  return mime.startsWith('image/') && mime !== 'image/svg+xml' ? 'gallery' : 'downloads';
}

/** Prominent single-image card width vs compact multi-image grid width inside an ANSWER bubble. */
export function answerImageMaxWidth(imageCount: number): number {
  return imageCount > 1 ? MULTI_ANSWER_IMAGE_MAX_WIDTH : DEFAULT_ANSWER_IMAGE_MAX_WIDTH;
}

/** Aspect-ratio-preserving display box for an inline ANSWER image card.
 *  Falls back to 4:3 until natural dimensions arrive, and switches to `contain` only when extreme panoramas/strips are clamped. */
export function inlineImageFrame(
  width: number | null | undefined,
  height: number | null | undefined,
  options?: { maxWidth?: number; maxHeight?: number },
): ImageFrame {
  const maxWidth = options?.maxWidth ?? DEFAULT_ANSWER_IMAGE_MAX_WIDTH;
  const maxHeight = options?.maxHeight ?? DEFAULT_ANSWER_IMAGE_MAX_HEIGHT;
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    const fallbackWidth = Math.min(260, maxWidth);
    return { width: fallbackWidth, height: Math.round(fallbackWidth * 0.75), fit: 'cover' };
  }
  const ratio = width / height;
  if (ratio >= 1) {
    let w = maxWidth;
    let h = Math.round(w / ratio);
    if (h > maxHeight) {
      h = maxHeight;
      w = Math.round(h * ratio);
    }
    if (h < MIN_INLINE_HEIGHT) return { width: w, height: MIN_INLINE_HEIGHT, fit: 'contain' };
    return { width: w, height: h, fit: 'cover' };
  }
  let h = Math.min(maxHeight, Math.round(maxWidth / ratio));
  let w = Math.round(h * ratio);
  if (w > maxWidth) {
    w = maxWidth;
    h = Math.round(w / ratio);
  }
  if (w < MIN_INLINE_WIDTH) return { width: MIN_INLINE_WIDTH, height: h, fit: 'contain' };
  return { width: w, height: h, fit: 'cover' };
}

/** Next image source mode after a load error: try full file once when `?preview=1` fails before showing retry UI. */
export function nextImageSourceMode(current: 'preview' | 'full'): 'full' | null {
  return current === 'preview' ? 'full' : null;
}
