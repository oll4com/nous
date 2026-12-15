import { useState } from 'react';

import { messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { useConfirm } from '@/ui/confirm';
import { isAsk } from '@/ui/rooms-sheet';

/** Close a pane as SpaceApp: at once; its "Close anyway?" only when SpaceApp refuses because the pane waits for the operator. */
export function useClosePane(paneId: string, onClosed?: () => void) {
  const t = useT();
  const { conn, client } = useSession();
  const { refreshBoard } = useNous();
  const { confirm, dialog } = useConfirm();
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = async () => {
    if (!conn) return;
    setError(null);
    let done = await whileBusy(setClosing, () => client.closePane(conn, paneId));
    if (!done.ok && isAsk(done.error) && await confirm({ title: t('Close anyway?'), message: messageOf(done.error, ''), confirmLabel: t('Close anyway') }))
      done = await whileBusy(setClosing, () => client.closePane(conn, paneId, true));
    if (!done.ok && (done.error as { status?: number }).status !== 404) { setError(messageOf(done.error, t('The pane could not be closed.'))); return; }
    void refreshBoard().catch(() => undefined);
    onClosed?.();
  };
  return { close, closing, error, setError, dialog };
}
