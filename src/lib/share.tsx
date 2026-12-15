import { useRouter } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

/** What another app shared: files stay on the phone until the operator taps Send. */
export interface SharedItems { text: string; files: Array<{ uri: string; name: string; mimeType: string; size: number | null }> }

const DEMO_SHARE: SharedItems | null = Platform.OS === 'web' && process.env.EXPO_PUBLIC_DEMO === '1'
  ? { text: 'Can you check why this build fails?', files: [{ uri: 'demo:1', name: 'build-log.txt', mimeType: 'text/plain', size: 18_400 }, { uri: '/api/nous/attachments/nous_file:demoimg1', name: 'Screenshot_20261023.png', mimeType: 'image/png', size: 412_000 }] }
  : null;

const SharedContext = createContext<{ shared: SharedItems | null; take(): SharedItems | null }>({ shared: null, take: () => null });
export const useShared = () => useContext(SharedContext);

function SharedReceiver({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [shared, setShared] = useState<SharedItems | null>(DEMO_SHARE);
  useEffect(() => {
    if (!hasShareIntent) return;
    setShared({
      text: [shareIntent.text, shareIntent.webUrl && !shareIntent.text?.includes(shareIntent.webUrl) ? shareIntent.webUrl : null].filter(Boolean).join('\n'),
      files: (shareIntent.files ?? []).map((file) => ({ uri: file.path, name: file.fileName, mimeType: file.mimeType || 'application/octet-stream', size: file.size })),
    });
    resetShareIntent();
    router.navigate('/');
  }, [hasShareIntent, shareIntent, resetShareIntent]);
  const take = useCallback(() => { const items = shared; setShared(null); return items; }, [shared]);
  return <SharedContext.Provider value={{ shared, take }}>{children}</SharedContext.Provider>;
}

/** Android's share sheet ("Share to Nous"): text, images and files open the conversation with them attached. */
export function ShareProvider({ children }: { children: ReactNode }) {
  return <ShareIntentProvider><SharedReceiver>{children}</SharedReceiver></ShareIntentProvider>;
}
