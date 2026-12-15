import * as Sentry from '@sentry/react-native';

import { NousSentry } from '../../modules/nous-sentry';
import { call, type Connection } from './http';
import { scrubSentryBreadcrumb, scrubSentryEvent, SENTRY_SERVICE } from './sentry-scrub';

let asked = false;

/**
 * Crash reports (plan clipboard:vK0t_Fa5yrBR step 6): no DSN in the app. Once per start, after the app knows its server, that server
 * says whether this installation reports and where; with no DSN, an error or no answer nothing starts and nothing is sent.
 */
export async function startSentry(conn: Connection): Promise<void> {
  if (asked || !NousSentry) return;
  asked = true;
  const answer = await call<{ dsn: unknown; environment: unknown }>(conn, '/api/mobile/sentry/nous').catch(() => null);
  if (typeof answer?.dsn !== 'string' || !answer.dsn.trim()) return;
  const dsn = answer.dsn.trim();
  const environment = answer.environment === 'dev' ? 'dev' : 'stable';
  // Android's SDK first, with its own scrubber in place before it reads the last run's stored reports.
  await NousSentry.start(dsn, environment, SENTRY_SERVICE);
  Sentry.init({
    dsn, environment, enableNative: true, autoInitializeNativeSdk: false, enableNdk: true, enableAutoSessionTracking: true,
    sendDefaultPii: false, attachScreenshot: false, attachViewHierarchy: false, tracesSampleRate: 0, tracePropagationTargets: [],
    beforeSend: (event, hint) => { hint.attachments = []; return scrubSentryEvent(event); },
    beforeBreadcrumb: scrubSentryBreadcrumb,
  });
}

/** Lab emulator builds only (EXPO_PUBLIC_LAB_CAPTURE=1): fake secrets on the scope and in the error, to prove both scrubbers drop them. */
export function labCrash(kind: 'js' | 'native'): void {
  Sentry.setUser({ id: 'lab-user', email: 'lab-mail@example.invalid', ip_address: '203.0.113.7' });
  Sentry.setExtra('prompt', 'Lab prompt: write my resignation letter to Maria');
  Sentry.addBreadcrumb({ category: 'fetch', data: { url: 'https://space.example/api/files?token=lab-query-secret' } });
  if (kind === 'native') Sentry.nativeCrash();
  else setTimeout(() => { throw new Error('Lab: Bearer sk-lab-0123456789abcdef, mail body «Dear Nikos», vault-value-Zq81xLmP'); });
}
