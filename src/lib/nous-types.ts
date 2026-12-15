// Nous's types and the dock's helpers come from @space/contracts (vendor/, scripts/sync-contracts.mjs); values only by module path.
import { NOUS_ATTACHMENTS_MARKER, nousModelLabel, type NousDecision, type NousDecisionAction, type NousOverview as ContractNousOverview, type NousState as ContractNousState } from '@space/contracts/nous';

export type {
  NousAttachment, NousAway, NousAwayGrant, NousDecision, NousDecisionAction, NousDecisionAnswerInput, NousDecisionCategory, NousLoad, NousLoadAverage, NousLoadRange, NousMessage,
  NousPlanHold, NousPlanHolds, NousProviderOption, NousSettings, NousStatus, NousTurnReason,
} from '@space/contracts/nous';
export type { NousGoal, NousGoalEditInput, NousGoalHistoryEntry, NousGoalHistoryKind, NousGoalHistoryPage, NousGoalsView } from '@space/contracts/nous-goals';
export type { NousPaneBoard, NousPaneBoardAnswerInput, NousPaneBoardAnswerResult, NousPaneBoardPane, NousPaneWaitsOn } from '@space/contracts/nous-pane-board';
export type {
  NotificationAnswerInput, NotificationAnswerResult, NotificationSource, PushDeviceRegistration, SpaceNotification,
} from '@space/contracts/notifications';
export type {
  AntigravityUsageAccountList, ApiProviderAccountList, Artifact, ClaudeUsageAccountList, CliAccountBalance, ClipboardItem, CodexResetCreditRedemptionResponse, CodexUsageAccountList, Room, TaskRun, TaskRunListResponse, TaskRunStatus, UserSettings,
} from '@space/contracts/schemas';
export type { DeployQueueTicket } from '@space/contracts/deploy-queue';

/** One row of GET /api/nous/shared-files (apps/api/src/nous/shared-files.ts, not in @space/contracts): an Agent File Nous shared for a while. */
export interface NousSharedFile {
  shareId: string; artifactId: string; name: string; folder: string | null; mime: string; size: number; note: string | null; sharedAt: string; expiresAt: string;
}
/** One row of GET /api/nous/requests (packages/contracts NousOperatorRequest in Bob's worktree wt-mvvt7d1a, not yet in @space/contracts). */
export interface NousOperatorRequest {
  messageId: string; createdAt: string; text: string; status: 'DONE' | 'ANSWERED' | 'IN_PROGRESS' | 'WAITS_FOR_YOU' | 'NOT_DONE' | 'NOT_ANSWERED';
  /** DONE: the Done record's summary, where it is live and its merge-queue tickets. */
  doneSummary?: string; where?: 'stable' | 'dev' | 'no code'; tickets?: string[];
  /** The plan it is linked to and its progress. */
  planId?: string; planPercent?: number;
  /** The first answer of Nous that covered it. */
  answeredAt?: string;
}
export { nousDecisionKind as decisionKind } from '@space/contracts/nous';
export { NOUS_GOAL_HISTORY_KINDS, parseNousGoalCommand } from '@space/contracts/nous-goals';
export { needsYouAsk, NOTIFICATION_SOURCE_LABELS, OPERATOR_UPDATE_KIND, operatorUpdatePayloadSchema, requestDonePayloadSchema } from '@space/contracts/notifications';

export type NousDecisionAnswer = import('@space/contracts/nous').NousDecisionAnswerInput;
export type NousPaneTarget = import('@space/contracts/nous-pane-board').NousPaneBoardAnswerInput['target'];
export type NousPlanRow = import('@space/contracts/nous').NousOverview['plans'][number];
/** A resume condition of a parked plan (Space feat/plans-closed-incomplete 630f954a69, operator nous_msg:8076f33e). */
export interface NousParkCondition { who: string; what: string; at: string | null; state: 'OPEN' | 'MET'; metAt: string | null }
export type NousClosedPlanRow = Omit<NousPlanRow, 'parked'> & { parked?: { reason: string; met: number; total: number; conditions?: NousParkCondition[] } };
/** `closedPlans`: plans closed with work left (Space dev 4d2babd6af); an older server leaves it out. */
export type NousOverview = ContractNousOverview & { closedPlans?: NousClosedPlanRow[] };

// Additive API provenance, also accepted by app builds whose vendored contracts predate it.
export type NousState = ContractNousState & { execution?: {
  turnId: string; model: string; effort: string | null; phase: 'starting' | 'responding' | 'completed';
} | null };

// What the API answers and the contracts do not declare.
/** GET /api/nous/progress (apps/api/src/nous/progress.ts NousScorecard), the parts the app shows. */
export interface NousScorecard {
  baselineDate: string; window: { turns: number }; enoughData: boolean;
  overall: number; baselineOverall: number; changePoints: number; changePercent: number;
}
/** GET /api/nous/decisions/:id/files. */
export interface NousDecisionFile { ref: string; text: string | null; total: number | null; truncated: boolean; error?: string }
/** GET /api/auth/google/accounts. */
export interface GoogleAccount { id: string; email: string; displayName: string | null; isPrimary: boolean }
/** GET /api/clipboard-items. */
export interface Paginated<T> { data: T[]; pagination: { page: number; pageSize: number; totalItems: number; totalPages: number } }

// The dock's words (apps/web/src/features/nous/NousDock.tsx).
export const STATUS_LABELS: Record<NousState['status'], string> = {
  OFF: 'Off: answers you only', IDLE: 'On: watching every room', THINKING: 'Thinking…', PAUSED_MODEL: 'Paused: its model is not available',
  WAITING_QUOTA: 'Waiting for quota: your messages are still answered', UNAVAILABLE: 'Unavailable: it cannot run here now',
};
export const REASON_LABELS: Record<NonNullable<NousState['running']>['reason'], string> = {
  OPERATOR: 'Answering you', INBOX: 'Reading news from the rooms', DECISION: 'Acting on your answer', HEARTBEAT: 'Checking every room',
  STANDING: 'Standing orders: finished panes and stalled plans', REVIEW: 'Daily self-review', GOAL: 'Working on your goals',
};
export const CATEGORY_LABELS: Record<NousDecision['category'], string> = {
  RELEASE: 'Release', DESTRUCTIVE: 'Irreversible', EXTERNAL: 'Third parties or money', DIRECTION: 'Direction',
};

/** The operator's own words: the server appends the files' block for Nous's turn after a marker the dock does not show. */
export function operatorText(content: string): string {
  const at = content.indexOf(NOUS_ATTACHMENTS_MARKER);
  return (at === -1 ? content : content.slice(0, at)).trim();
}

// contracts' label (dock 30d93520f2): Space provider ids read "Claude Opus 5.5 · Claude" or "Auto: best model, Gateway order".
/** The model that actually runs the turn, for the header and Settings: never the configured "Auto" (operator 3/11, nous_msg:b9829c8e). */
export function executionLabel(state: NousState, t: (text: string) => string = (text) => text): string {
  const actual = state.execution;
  if (!actual || actual.model.startsWith('auto')) return t('Waiting for the first model response');
  return `${nousModelLabel(actual.model)}${actual.effort ? ` · ${actual.effort}` : ''}${actual.phase === 'starting' ? ` · ${t('Connecting…')}` : ''}`;
}
export function messageModelLabel(meta: Record<string, unknown>): string | null {
  return typeof meta.model === 'string' && !meta.model.startsWith('auto') ? nousModelLabel(meta.model) : null;
}

/** The web dock's describeAction: what Space runs on Approve, in the operator's language (dock d045fa4df1); the text it sends stays as written. */
export function describeAction(action: NousDecisionAction, t: (text: string, vars: Record<string, string>) => string, textLimit = 160): string {
  if (action.type === 'PANE_TEXT') return action.mode === 'ANSWER' ? t('answer “{text}” to the pane\'s prompt', { text: action.text }) : t('send “{text}” to the pane', { text: action.text.slice(0, textLimit) });
  if (action.type === 'RELEASE_APPROVE') return t('approve the {product} release at its candidate commit', { product: action.product });
  if (action.type === 'SPACE_CONTROL') return t('run in Space Control: {actions}', { actions: action.actions.map((entry) => [entry.kind, entry.operation].filter(Boolean).join(' ')).join(', ') });
  if (action.type === 'VAULT_BROKER_REINSTALL') return t('rebuild the Vault broker from stable\'s code and restart it, as root', {});
  // MAIL_SEND (SpaceApp 011eb4e290) is newer than the synced contracts; any type this build does not know gets a plain line, never a crash (1/12: the conversation closed the app).
  const other = action as { type: string; mail?: { account?: string; to?: string[]; subject?: string; text?: string } };
  if (other.type === 'MAIL_SEND' && other.mail) return t('send this mail from {account} to {to}: “{subject}” {text}', { account: other.mail.account ?? '', to: (other.mail.to ?? []).join(', '), subject: other.mail.subject ?? '', text: (other.mail.text ?? '').slice(0, textLimit) });
  if (action.type !== 'COPILOT') return t('an action this version of Nous cannot show ({type}); update Nous to see it', { type: other.type });
  return t('{decision} the {copilot} copilot\'s {item}', { decision: action.decision, copilot: action.copilot.toLowerCase(), item: action.item.toLowerCase() });
}

/** A plan's screen: /plan/<id> without the "clipboard:" every plan id starts with. */
export const planHref = (id: string) => `/plan/${encodeURIComponent(id.replace(/^clipboard:/, ''))}` as const;
export const planIdOf = (param: string) => (param.includes(':') ? param : `clipboard:${param}`);
export const planIdsIn = (content: string) => [...new Set(content.match(/clipboard:[A-Za-z0-9_-]+/g) ?? [])];
/** A decision an allowance holds runs by itself once its condition clears (dev bc8d9922bf, operator 31/10 17:00 BKK): no buttons, no count, not in Needs you. */
export const runsWhenOf = (decision: NousDecision) => (decision as NousDecision & { runsWhen?: string | null }).runsWhen || null;
/** An open decision the operator is asked to answer. */
export const isAsked = (decision: NousDecision) => decision.status === 'OPEN' && !runsWhenOf(decision);
export const statusText = (status: string) => status.replace(/_/g, ' ').toLowerCase();
