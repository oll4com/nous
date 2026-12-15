// Settings › Provider and models (web NousSettingsCard NousModelsRows, the same rules as SpaceApp Android's settings-b-logic): the provider,
// model and Space route rules apart from React, so nous-models-logic.check.ts runs them in Node. Values only from @space/contracts/nous.
import { NOUS_LOW_SPEND_KINDS, NOUS_TURN_KINDS, nousCheaperModel } from '@space/contracts/nous';
import type {
  NousLowSpendSettings, NousModelChoice, NousModelsSettings, NousProvider, NousProviderModel, NousProviderOption, NousSettings, NousSpaceRouteState, NousTurnKind,
} from '@space/contracts/nous';

type Say = (text: string, vars?: Record<string, string | number>) => string;
const say: Say = (text, vars) => text.replace(/\{(\w+)\}/g, (all, key: string) => (vars && key in vars ? String(vars[key]) : all));

export const TURN_KIND_LABELS: Record<NousTurnKind, { label: string; detail: string }> = {
  operator: { label: 'Answering you', detail: 'Turns your messages start.' },
  decision: { label: 'Acting on your answers', detail: 'Turns your decision answers start.' },
  inbox: { label: 'Reading news from the rooms', detail: 'Inbox turns: pane events, reports and notifications.' },
  standing: { label: 'Standing orders', detail: 'Finished panes and stalled plans every tick, the Away round and the daily self-review.' },
  helper: { label: 'Helpers', detail: 'The helper turns of space_subagents.' },
  goal: { label: 'Working on your goals', detail: "The goal loop's turns: the strongest model and effort by default, never downgraded in low-spend mode." },
};

const CRITICAL_EFFORTS = ['none', 'low', 'medium'];
/** The catalog models a kind may pick; CRITICAL turns only those with a cheap effort. */
export const modelChoices = (models: NousProviderModel[], critical = false) => (critical ? models.filter((m) => m.efforts.some((e) => CRITICAL_EFFORTS.includes(e))) : models);
export const effortChoices = (models: NousProviderModel[], choice: NousModelChoice, critical = false) =>
  (modelChoices(models, critical).find((m) => m.id === choice.model)?.efforts ?? [choice.effort]).filter((e) => !critical || CRITICAL_EFFORTS.includes(e));

/** The web's pickCatalogModel: the preferred model when the catalog has it (else its first), with the preferred effort when that model offers it. */
export function pickCatalogModel(models: NousProviderModel[], preferred: NousModelChoice, critical = false): NousModelChoice {
  const options = modelChoices(models, critical);
  const model = options.find((m) => m.id === preferred.model) ?? options[0];
  if (!model) return preferred;
  const efforts = critical ? model.efforts.filter((e) => CRITICAL_EFFORTS.includes(e)) : model.efforts;
  return { model: model.id, effort: (efforts.includes(preferred.effort) ? preferred.effort : efforts[0] ?? 'none') as NousModelChoice['effort'] };
}

const PREFERRED: Record<NousProvider, string> = { space: 'auto', codex: 'gpt-6-astra', claude: 'claude-opus-5-5', gemini: 'gemini-4-neon-high' };
/**
 * The web's changeProvider: every kind on the provider's preferred model, low-spend and CRITICAL on its cheaper ones; null when it cannot be
 * chosen. An available provider whose catalog did not load yet is still chosen, its preferred models kept (SpaceApp 1ee88504e7).
 */
export function providerPatch(settings: NousSettings, next: NousProviderOption | undefined): Partial<NousSettings> | null {
  if (!next?.available) return null;
  const provider = next.id as NousProvider;
  const normal = pickCatalogModel(next.models, { model: PREFERRED[provider] ?? next.models[0]!.id, effort: 'high' });
  const low = pickCatalogModel(next.models, nousCheaperModel(provider));
  const critical = pickCatalogModel(next.models, nousCheaperModel(provider, true), true);
  return {
    provider, models: Object.fromEntries(NOUS_TURN_KINDS.map((kind) => [kind, normal])) as NousModelsSettings, fallbackModel: 'none',
    lowSpend: { ...settings.lowSpend,
      models: Object.fromEntries(NOUS_LOW_SPEND_KINDS.map((kind) => [kind, low])) as NousLowSpendSettings['models'],
      criticalModels: Object.fromEntries(NOUS_LOW_SPEND_KINDS.map((kind) => [kind, critical])) as NousLowSpendSettings['criticalModels'] },
  };
}

/** A provider's line in the picker: subscription pools lead with "54% free at Tue 10:00", API keys keep their balance (web providerRoomText). */
export function providerLine(item: NousProviderOption, when: (resetAt: string) => string, t: Say = say): string {
  if (!item.available) return `${item.name} (${t('unavailable: {reason}', { reason: item.reason ?? t('not connected') })})`;
  if (item.atReset === undefined) return item.room ? `${item.name} · ${item.room}` : item.name;
  if (!item.atReset) return `${item.name} · ${t('Unknown free at reset (no current weekly window)')}`;
  return `${item.name} · ${t('{percent}% free {when}', { percent: item.atReset.percent, when: when(item.atReset.resetAt) })}`;
}

/** A Space route at a glance (operator 3/11: a provider without tokens shows plainly): off in the order, ready, or out with its reason. */
export const routeTone = (route: NousSpaceRouteState): 'off' | 'ready' | 'out' => (!route.enabled ? 'off' : route.available ? 'ready' : 'out');
/** A Space provider route's line (web NousSettingsCard "Space routes", dock 30d93520f2): runtime, then off / ready / why, then when it is back. */
export function spaceRouteLine(route: NousSpaceRouteState, when: (resetAt: string) => string, t: Say = say): string {
  const state = { off: t('off in the order'), ready: t('ready'), out: route.reason ?? t('unavailable') }[routeTone(route)];
  return `${route.runtime} · ${state}${route.resetAt ? ` · ${t('back {when}', { when: when(route.resetAt) })}` : ''}`;
}
/** The web's cliResetWhen from quota-logic's untilText, English (`raw`) and shown: "in 3h" and "now" stand alone, a date takes "at". */
export const resetWhen = (raw: string | null, shown: string | null, t: Say = say) =>
  !raw || !shown ? t('at reset') : raw === 'now' || raw.startsWith('in ') ? shown : t('at {time}', { time: shown });
