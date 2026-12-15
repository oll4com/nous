import type { NousMessage } from './nous-types';

/** How long after Nous's answer the app still starts its video (shortcut: an app restart within this replays it once; keep the played id if that bites). */
export const ANSWER_PLAY_FRESH_MS = 2 * 60_000;

/**
 * Operator 1/12 (nous_msg:4cf7e1db): Nous's newest answer with `meta.play` (space_media_play) starts in Media with no tap, once and only while fresh.
 * `played`: the answer id this app already started.
 */
export function answerToPlay(messages: ReadonlyArray<Pick<NousMessage, 'id' | 'kind' | 'createdAt' | 'meta'>> | null | undefined, played: string | null,
  now: number): { id: string; url: string; title: string } | null {
  const answer = messages?.findLast((message) => message.kind === 'ANSWER' && message.meta?.play);
  const play = answer?.meta?.play as { url?: unknown; title?: unknown } | undefined;
  if (!answer || answer.id === played || typeof play?.url !== 'string' || !(now - Date.parse(answer.createdAt) <= ANSWER_PLAY_FRESH_MS)) return null;
  return { id: answer.id, url: play.url, title: typeof play.title === 'string' ? play.title : '' };
}
