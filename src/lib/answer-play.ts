import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { answerToPlay } from './answer-play-logic';
import { parseYouTubeLink } from './media-logic';
import { useNous } from './nous-store';
import { useMediaPlayer } from '@/ui/media-player';

/** Nous's answer that put a video on (space_media_play) starts it in the player and shows the YouTube tab, with no tap (operator 1/12; its own tab since nous_msg:c9a15e7f). */
export function useAnswerPlay(): void {
  const { messages } = useNous();
  const { play } = useMediaPlayer();
  const router = useRouter();
  const played = useRef<string | null>(null);
  useEffect(() => {
    const next = answerToPlay(messages, played.current, Date.now());
    if (!next) return;
    played.current = next.id;
    const target = parseYouTubeLink(next.url);
    if (!target) return;
    play('link', target);
    router.navigate({ pathname: '/youtube', params: { at: next.id } });
  }, [messages, play, router]);
}
