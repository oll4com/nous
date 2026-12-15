// Messenger-style reactions and Reply in the Conversation (operator nous_msg:b1e70172, SpaceApp plan clipboard:rffIa5wou-MH).
import type { NousMessage } from './nous-types';

/** The same six SpaceApp takes (NOUS_REACTIONS in @space/contracts nous.ts). */
export const REACTIONS = ['👍', '❤️', '😆', '😮', '😢', '😡'] as const;
/** How far right a message is swiped before letting go sends it to Reply; the row follows the finger up to SWIPE_MAX_PX. */
export const SWIPE_REPLY_PX = 64;
export const SWIPE_MAX_PX = 88;

/** Only Nous's answers take a reaction (SpaceApp refuses the rest). */
export const reactable = (message: NousMessage) => message.kind === 'ANSWER' && message.status === 'DONE';
export const reactionOf = (message: NousMessage): string | null => {
  const emoji = (message.meta.reaction as { emoji?: unknown } | undefined)?.emoji;
  return typeof emoji === 'string' ? emoji : null;
};
/** Tapping the reaction already there takes it away; another one replaces it. */
export const nextReaction = (current: string | null, picked: string): string | null => (picked === current ? null : picked);

export interface Quote { id: string; kind: string; text: string }
/** What an operator message replies to (meta.quote, written by SpaceApp from the quoted message). */
export const quoteOf = (message: NousMessage): Quote | null => {
  const quote = message.meta.quote as Partial<Quote> | undefined;
  return quote && typeof quote.id === 'string' && typeof quote.text === 'string' ? { id: quote.id, kind: String(quote.kind ?? 'ANSWER'), text: quote.text } : null;
};
export const swipeOffset = (dx: number) => Math.min(Math.max(dx, 0), SWIPE_MAX_PX);
