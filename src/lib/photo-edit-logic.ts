/**
 * Media › Photos (plan clipboard:JES79C3K6kk7, operator nous_msg:b2b98095): the library's filters and the editor's recipe. The editor draws
 * the recipe with React Native styles and saves what it shows as a new version (POST /api/nous/media?parentId), so the screen is the result.
 */

/** One photo of SpaceApp's Media library (GET /api/nous/media). */
export interface MediaPhoto {
  id: string; messageId: string | null; filename: string; mimeType: string; byteSize: number; width: number | null; height: number | null;
  createdAt: string; origin: 'SENT' | 'AGENT' | 'EDITED'; parentId: string | null;
}
export type MediaFilter = 'ALL' | MediaPhoto['origin'];

/** The grid's sections: one per day, newest first (the list comes newest first). */
export function byDay(photos: MediaPhoto[], dayOf: (iso: string) => string): Array<{ day: string; photos: MediaPhoto[] }> {
  const sections: Array<{ day: string; photos: MediaPhoto[] }> = [];
  for (const photo of photos) {
    const day = dayOf(photo.createdAt);
    const last = sections.at(-1);
    if (last?.day === day) last.photos.push(photo); else sections.push({ day, photos: [photo] });
  }
  return sections;
}

/** A page after the ones already read: new ids only, in order. */
export const withPage = (current: MediaPhoto[], page: MediaPhoto[]) => {
  const seen = new Set(current.map((photo) => photo.id));
  return [...current, ...page.filter((photo) => !seen.has(photo.id))];
};

/** The outbox's way to send a library photo again: SpaceApp copies it (POST /api/nous/media/:id/copy) instead of the phone uploading it. */
export const MEDIA_URI = 'nous-media:';
export const mediaIdOf = (uri: string) => (uri.startsWith(MEDIA_URI) ? uri.slice(MEDIA_URI.length) : null);

export type Aspect = 'original' | '1:1' | '4:5' | '16:9' | '9:16';
export type Look = 'none' | 'mono' | 'sepia' | 'warm' | 'cool' | 'vivid' | 'fade';
export type TextFont = 'sans' | 'serif' | 'mono' | 'condensed' | 'hand';
export interface PhotoText {
  id: string; text: string;
  /** The text's centre in the frame, 0..1 of its width and height. */
  x: number; y: number;
  /** Font size as a share of the frame's width, so the saved photo keeps what the screen shows. */
  size: number; color: string; font: TextFont; box: boolean;
}
export interface PhotoEdit {
  rotate: 0 | 90 | 180 | 270; flipX: boolean; flipY: boolean;
  aspect: Aspect;
  /** 1..4 over the smallest cover; pan -1..1 of the room the zoom leaves on each axis. */
  zoom: number; panX: number; panY: number;
  /** 0.5..1.5, 1 = unchanged. */
  brightness: number; contrast: number; saturation: number;
  look: Look;
  texts: PhotoText[];
}

export const NO_EDIT: PhotoEdit = { rotate: 0, flipX: false, flipY: false, aspect: 'original', zoom: 1, panX: 0, panY: 0, brightness: 1, contrast: 1, saturation: 1, look: 'none', texts: [] };
export const LOOKS: Look[] = ['none', 'vivid', 'warm', 'cool', 'mono', 'sepia', 'fade'];
const LOOK_FILTER: Record<Look, string> = {
  none: '', vivid: 'saturate(1.5) contrast(1.1)', warm: 'sepia(0.3) saturate(1.3)', cool: 'saturate(0.75) contrast(1.05) brightness(1.05)',
  mono: 'grayscale(1)', sepia: 'sepia(0.85)', fade: 'contrast(0.8) brightness(1.1) saturate(0.7)',
};

/** The CSS filter React Native draws (and the capture keeps); empty when nothing changes the colours. */
export function filterOf(edit: Pick<PhotoEdit, 'brightness' | 'contrast' | 'saturation' | 'look'>): string {
  const parts = [edit.brightness !== 1 ? `brightness(${round(edit.brightness)})` : '', edit.contrast !== 1 ? `contrast(${round(edit.contrast)})` : '',
    edit.saturation !== 1 ? `saturate(${round(edit.saturation)})` : '', LOOK_FILTER[edit.look]];
  return parts.filter(Boolean).join(' ');
}
const round = (value: number) => Math.round(value * 100) / 100;
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The photo's size once turned. */
export const turned = (width: number, height: number, rotate: PhotoEdit['rotate']) => (rotate % 180 ? { width: height, height: width } : { width, height });

/** The crop frame's width / height. */
export function frameRatio(width: number, height: number, edit: Pick<PhotoEdit, 'aspect' | 'rotate'>): number {
  if (edit.aspect === 'original') { const size = turned(width, height, edit.rotate); return size.width / size.height; }
  const [w, h] = edit.aspect.split(':').map(Number);
  return w! / h!;
}

/**
 * Where the photo goes in a frame `frameWidth` wide: the (unturned) image's drawn size and its offset from the frame's centre, so it covers
 * the frame at zoom 1; and the crop's size in the photo's own pixels (the most a saved version can hold).
 */
export function layoutOf(width: number, height: number, edit: PhotoEdit, frameWidth: number) {
  const frameHeight = frameWidth / frameRatio(width, height, edit);
  const size = turned(width, height, edit.rotate);
  const scale = Math.max(frameWidth / size.width, frameHeight / size.height) * edit.zoom;
  const roomX = (size.width * scale - frameWidth) / 2;
  const roomY = (size.height * scale - frameHeight) / 2;
  return {
    frameWidth, frameHeight, drawWidth: width * scale, drawHeight: height * scale, roomX, roomY,
    offsetX: edit.panX * roomX, offsetY: edit.panY * roomY,
    sourceWidth: Math.round(frameWidth / scale), sourceHeight: Math.round(frameHeight / scale),
  };
}

// The saved version's longest side: the crop's own pixels, but no more than this (one bitmap of this size is ~37 MB on the phone); a larger
// photo saves smaller. shortcut: raise it, or save in tiles, if the operator wants full-size versions of very large photos.
export const MAX_SAVE_SIDE = 3072;
export function saveSize(sourceWidth: number, sourceHeight: number): { width: number; height: number } {
  const factor = Math.min(1, MAX_SAVE_SIDE / Math.max(sourceWidth, sourceHeight));
  return { width: Math.max(1, Math.round(sourceWidth * factor)), height: Math.max(1, Math.round(sourceHeight * factor)) };
}

/** Undo/redo over whole recipes; a slider adds one step when it is let go. */
export interface History { past: PhotoEdit[]; present: PhotoEdit; future: PhotoEdit[] }
export const historyOf = (present: PhotoEdit): History => ({ past: [], present, future: [] });
export const commit = (history: History, next: PhotoEdit): History =>
  (JSON.stringify(next) === JSON.stringify(history.present) ? history : { past: [...history.past, history.present], present: next, future: [] });
export const undo = (history: History): History => (history.past.length
  ? { past: history.past.slice(0, -1), present: history.past.at(-1)!, future: [history.present, ...history.future] } : history);
export const redo = (history: History): History => (history.future.length
  ? { past: [...history.past, history.present], present: history.future[0]!, future: history.future.slice(1) } : history);

/** Turns a quarter right (or left); a 16:9 crop turns with the photo into 9:16 and back. */
export function turn(edit: PhotoEdit, right: boolean): PhotoEdit {
  const rotate = ((edit.rotate + (right ? 90 : 270)) % 360) as PhotoEdit['rotate'];
  const aspect: Aspect = edit.aspect === '16:9' ? '9:16' : edit.aspect === '9:16' ? '16:9' : edit.aspect;
  return { ...edit, rotate, aspect, panX: 0, panY: 0 };
}

/** A version's file name: the original's name with "-edited" (once) and the saved type's extension. */
export function versionName(filename: string): string {
  const base = filename.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/-edited(-\d+)?$/, '');
  return `${base || 'photo'}-edited.jpg`;
}
