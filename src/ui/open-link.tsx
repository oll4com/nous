import { createContext, useContext } from 'react';
import { Linking } from 'react-native';

import { useT } from '@/lib/i18n';
import { linkTarget } from '@/lib/links';
import { useConfirm } from '@/ui/confirm';

/** Opens a link once the confirm dialog showed its whole address and real host (MASVS-PLATFORM-3); render `dialog` once. */
export function useOpenLink() {
  const t = useT();
  const { confirm, dialog } = useConfirm();
  const open = async (raw: string) => {
    const target = linkTarget(raw);
    if (target && (await confirm({ title: t('Open {host}?', { host: target.host }), message: target.url, confirmLabel: t('Open') }))) await Linking.openURL(target.url);
  };
  return { open, dialog };
}

/** What a link inside Markdown opens with (its text cannot hold the dialog itself). */
export const OpenLinkContext = createContext<(url: string) => void>(() => undefined);
export const useLinkOpener = () => useContext(OpenLinkContext);
