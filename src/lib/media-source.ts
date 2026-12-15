import { useEffect, useState } from 'react';

import { fetchToCache } from './mobile-link';

type Source = { uri: string; headers?: Record<string, string> };

/**
 * What an image or a player loads: a URL with its cookie as it is; a paired phone's `channel:` source comes over the channel to the
 * app's files first (null until then), as expo-image and expo-video cannot read the channel themselves. A failed read says why and can
 * be tried again (0.3.2 emulator checks: it was swallowed, the spinner stayed forever).
 */
export function useMediaLoad(source: Source | null): { media: Source | null; failed: unknown; retry(): void } {
  const channel = Boolean(source?.uri.startsWith('channel:'));
  const [local, setLocal] = useState<{ for: string; uri?: string; failed?: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const uri = source?.uri ?? null;
  useEffect(() => {
    if (!source || !channel || !uri) return;
    let live = true;
    setLocal(null);
    void fetchToCache(source, uri.replace(/[^A-Za-z0-9.]+/g, '_').slice(-120), 'media')
      .then((file) => { if (live) setLocal({ for: uri, uri: file }); }, (failed: unknown) => { if (live) setLocal({ for: uri, failed: failed ?? new Error() }); });
    return () => { live = false; };
  }, [uri, channel, attempt]);
  const retry = () => setAttempt((value) => value + 1);
  if (!source) return { media: null, failed: null, retry };
  if (!channel) return { media: source, failed: null, retry };
  const mine = local?.for === uri ? local : null;
  return { media: mine?.uri ? { uri: mine.uri } : null, failed: mine?.failed ?? null, retry };
}

export const useMediaSource = (source: Source | null): Source | null => useMediaLoad(source).media;
