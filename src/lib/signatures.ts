// Signing on the phone (operator 4/11 18:38 BKK «δεν εχω εκτυπωτη», plan clipboard:2qSLIT_csvPm step 4; API on stable 41810db18e,
// ~/agent-workspace/reports/20261104-signature/api-contract.md). Placements and fields are PDF points, origin bottom left, pages from 1.
import type { SignatureField, SignaturePlacement, SignatureRequest } from '@space/contracts/signatures';

export type { SavedSignature, SignerDetails } from '@space/contracts/signatures';
/** A request as GET /api/signature-requests lists it: the PDF's name and folder beside it (null when the file is gone). */
export type PendingSignature = SignatureRequest & { document: { filename: string; folder: string | null } | null };
export type { SignatureField, SignaturePlacement };

export type Point = { x: number; y: number };
/** A page's size in PDF points. */
export type PageSize = { width: number; height: number };

/** The pages a request writes on (a signature or a field), in order: the only ones worth showing. */
export const markedPages = (request: Pick<SignatureRequest, 'placements' | 'fields'>): number[] =>
  [...new Set([...request.placements, ...request.fields].map((spot) => spot.page))].sort((left, right) => left - right);

/**
 * Where a signature lands on a page shown `shownWidth` wide: the server draws it from (x, y) up, `width` wide and width x the PNG's
 * height/width tall (`aspect`), so its top is page height - y - that height. Clamped into the page.
 */
export function placementBox(spot: SignaturePlacement, page: PageSize, shownWidth: number, aspect: number) {
  const scale = shownWidth / page.width;
  const height = spot.width * aspect;
  const left = Math.min(Math.max(spot.x, 0), page.width), top = Math.min(Math.max(page.height - spot.y - height, 0), page.height);
  return { left: left * scale, top: top * scale, width: Math.min(spot.width, page.width - left) * scale, height: Math.min(height, page.height - top) * scale };
}

/** A field's text box: `y` is its baseline, so the box rises one font size above it. */
export const fieldBox = (field: SignatureField, page: PageSize, shownWidth: number) =>
  placementBox({ page: field.page, x: field.x, y: Math.max(field.y - field.size * 0.25, 0), width: Math.max(field.size * 8, 40) }, page, shownWidth, (field.size * 1.25) / Math.max(field.size * 8, 40));

/** What a field starts as, as the server fills it: its value, else the saved phone (PHONE) or today dd.mm.yyyy (DATE). */
export function fieldStart(field: SignatureField, phone: string | null, today = new Date()): string {
  if (field.value) return field.value;
  if (field.kind === 'PHONE') return phone ?? '';
  if (field.kind === 'DATE') return `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${today.getFullYear()}`;
  return '';
}

/** One stroke as an SVG path; a tap without a move is a dot (round caps draw it). */
export function strokePath(points: readonly Point[]): string {
  if (!points.length) return '';
  const [first, ...rest] = points;
  const at = (point: Point) => `${Math.round(point.x * 10) / 10} ${Math.round(point.y * 10) / 10}`;
  return rest.length ? `M${at(first!)}${rest.map((point) => ` L${at(point)}`).join('')}` : `M${at(first!)} l0.1 0`;
}

/** A signature worth stamping: at least one stroke that moved, so a stray tap is never put on a document as his signature. */
export const hasInk = (strokes: readonly (readonly Point[])[]): boolean => strokes.some((stroke) => stroke.length > 1);

/**
 * The ink's box with a margin, inside the pad: the PNG is cut to it, so the stamp's height (width x its aspect) is the signature's own,
 * not the empty pad's.
 */
export function inkBox(strokes: readonly (readonly Point[])[], pad: PageSize, margin = 6) {
  const points = strokes.flat();
  if (!points.length) return { x: 0, y: 0, width: pad.width, height: pad.height };
  const xs = points.map((point) => point.x), ys = points.map((point) => point.y);
  const x = Math.max(Math.min(...xs) - margin, 0), y = Math.max(Math.min(...ys) - margin, 0);
  return { x, y, width: Math.max(Math.min(Math.max(...xs) + margin, pad.width) - x, 1), height: Math.max(Math.min(Math.max(...ys) + margin, pad.height) - y, 1) };
}
