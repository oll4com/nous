import { NOUS_PROVIDER_NAMES, NOUS_TURN_KINDS, nousModelLabel, nousProvider } from '@space/contracts/nous';
import type { NousModelChoice, NousProviderModel, NousProviderOption, NousSettings } from '@space/contracts/nous';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { attempt, messageOf } from '@/lib/busy';
import { useT, type Translate } from '@/lib/i18n';
import { isChannel } from '@/lib/mobile-link';
import { TURN_KIND_LABELS, effortChoices, modelChoices, pickCatalogModel, providerLine, providerPatch, resetWhen, routeTone, spaceRouteLine } from '@/lib/nous-models-logic';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { untilText } from '@/lib/quota-logic';
import { DEMO, useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { Button, Card, Notice, text } from '@/ui/kit';
import { NotSaved } from '@/ui/not-saved';
import { useOpenLink } from '@/ui/open-link';
import { Select } from '@/ui/select';
import { SettingsPage } from '@/ui/settings-cards';

const TONE = { ready: colors.success, off: colors.muted, out: colors.danger } as const;
// The web preview (?state=providers) opens the provider list, so the capture shows each provider's state.
const DEMO_LIST = DEMO && /[?&]state=providers\b/.test(globalThis.location?.search ?? '');

/**
 * Settings › Provider and models (operator 3/11 «να μπορώ στο nous να επιλέξω αυτόν τον provider», rule 31/10: every Nous change in every
 * Nous; dock 30d93520f2): the provider (Space, all providers, or one) and each kind of turn's model, as the web's Settings → Nous. The Space
 * provider's routes show the Gateway's order read-only, each ready, off or out with why and when it is back. A paired phone only shows them.
 */
export default function ModelsScreen() {
  const { conn, client, server } = useSession();
  const { state, queueWrite } = useNous();
  const { open, dialog } = useOpenLink();
  const t = useT();
  const [providers, setProviders] = useState<NousProviderOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const readOnly = isChannel(conn);
  // The demo build's server is its own origin (''), so the preview shows the link too.
  const web = server || (DEMO ? globalThis.location?.origin ?? '' : '');
  const load = useCallback(async () => {
    if (!conn) return;
    const done = await attempt(() => client.providers(conn));
    if (done.ok) setProviders(done.value.providers ?? []);
    else { setProviders([]); setError(messageOf(done.error, t('The providers could not be read.'))); }
  }, [conn, client, t]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const save = (patch: Partial<NousSettings>) => { if (conn && !readOnly) queueWrite(changes.nousSettings(patch)); };

  const settings = state?.settings ?? null;
  const loading = providers === null;
  const provider = settings ? nousProvider(settings) : null;
  const selected = providers?.find((item) => item.id === provider);
  const routes = providers?.find((item) => item.id === 'space')?.routes ?? null;
  const catalog = selected?.models ?? [];
  const now = Date.now();
  const when = (resetAt: string) => resetWhen(untilText(resetAt, now), untilText(resetAt, now, t), t);
  const options = !provider ? [] : [
    ...(selected ? [] : [{ id: provider, label: `${NOUS_PROVIDER_NAMES[provider] ?? provider} (${t(loading ? 'checking…' : 'unavailable')})` }]),
    ...(providers ?? []).map((item) => ({ id: item.id, label: providerLine(item, when, t) })),
  ];

  return (
    <SettingsPage title="Provider and models">
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      {dialog}
      {!settings || !provider ? <Text style={text.muted}>{t('Reading Nous…')}</Text> : (
        <>
          <Card title={t('Provider and models')}>
            <Text style={text.muted}>{t('Choose a connected provider, then the model and effort for each kind of turn. Your saved choices are used for every new turn.')}</Text>
            {readOnly ? <Text style={text.body}>{t('On a paired phone this is shown only; change it with the Google sign-in or on a computer.')}</Text> : null}
            <Row label={t('Provider')} detail={loading ? t('Checking the providers connected to Space Gateway…') : t('Changing provider selects compatible models for normal and low-spend turns.')}>
              {readOnly || !providers?.length ? <Text style={text.body}>{options.find((option) => option.id === provider)?.label ?? provider}</Text>
                : <Select<string> label={t('Nous provider')} value={provider} options={options} defaultOpen={DEMO_LIST} onChange={(id) => { const patch = providerPatch(settings, providers.find((item) => item.id === id)); if (patch) save(patch); }} />}
              {selected && !selected.available ? (
                <Text accessibilityRole="alert" style={[text.body, styles.out]}>{t('{name} cannot run Nous now: {reason}', { name: selected.name, reason: selected.reason ?? t('not connected') })}</Text>
              ) : null}
            </Row>
            {NOUS_TURN_KINDS.map((kind) => (
              <Row key={kind} label={t(TURN_KIND_LABELS[kind].label)} detail={t(TURN_KIND_LABELS[kind].detail)}>
                <ModelFields choice={settings.models[kind]} models={catalog} label={t('Nous model for {kind} turns', { kind: t(TURN_KIND_LABELS[kind].label) })}
                  disabled={readOnly || (!selected?.available && !catalog.length)} loading={loading} t={t} onChange={(choice) => save({ models: { ...settings.models, [kind]: choice } })} />
              </Row>
            ))}
            {provider === 'claude' ? (
              <Row label={t('Fallback model')} detail={t('Claude Code uses this model when the selected model is unavailable. Off pauses Nous instead.')}>
                {readOnly ? <Text style={text.body}>{settings.fallbackModel && settings.fallbackModel !== 'none' ? nousModelLabel(settings.fallbackModel) : t('Off')}</Text>
                  : <Select label={t('Nous fallback model')} value={settings.fallbackModel ?? 'none'} onChange={(fallbackModel) => save({ fallbackModel: fallbackModel as NousSettings['fallbackModel'] })}
                    options={[{ id: 'none', label: t('Off') }, ...catalog.map((model) => ({ id: model.id, label: model.label }))]} />}
              </Row>
            ) : null}
            <NotSaved match={(key) => key.startsWith('nous-settings:') && key !== 'nous-settings:dockTabs' && key !== 'nous-settings:enabled'} />
          </Card>
          {routes ? (
            <Card title={t('Space routes')}>
              <Text style={text.muted}>{t('Auto models try these in order (Space Gateway → Settings → Routing) and each turn names the route that served it. A model with a route in its name runs only there; when that route has no room the turn says so instead of switching.')}</Text>
              <View accessibilityLabel={t('Space provider routes')} style={styles.routes}>
                {routes.map((route, index) => (
                  <Text key={route.route} style={text.body}>
                    {`${index + 1}. ${route.name} `}
                    <Text style={{ color: TONE[routeTone(route)] }}>{spaceRouteLine(route, when, t)}</Text>
                  </Text>
                ))}
              </View>
              <Text style={text.muted}>{t('The order changes in SpaceApp: Space Gateway → Settings → Routing.')}</Text>
              {/* SpaceApp's web has no address for the Gateway dialog; a paired phone has no web address at all. */}
              {!readOnly && web ? <Button label={t('Change the order in SpaceApp')} icon="external-link" onPress={() => void open(web)} /> : null}
            </Card>
          ) : null}
        </>
      )}
    </SettingsPage>
  );
}

function Row({ label, detail, children }: { label: string; detail?: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={[text.body, styles.bold]}>{label}</Text>
      {detail ? <Text style={text.muted}>{detail}</Text> : null}
      {children}
    </View>
  );
}

/** Model and effort of one kind of turn from the provider's catalog; a saved choice the catalog lacks stays named, "(unavailable)" once read. */
function ModelFields({ choice, models, label, disabled, loading, onChange, t }: {
  choice: NousModelChoice; models: NousProviderModel[]; label: string; disabled: boolean; loading: boolean; onChange(choice: NousModelChoice): void; t: Translate;
}) {
  const choices = modelChoices(models);
  const selected = choices.find((model) => model.id === choice.model);
  const efforts = effortChoices(models, choice);
  const gone = loading ? '' : ` (${t('unavailable')})`;
  if (disabled || !choices.length) return <Text style={text.body}>{`${selected?.label ?? nousModelLabel(choice.model)} · ${choice.effort}`}</Text>;
  return (
    <>
      <Select label={label} value={choice.model} onChange={(model) => onChange(pickCatalogModel(choices, { ...choice, model }))}
        options={[...(selected ? [] : [{ id: choice.model, label: `${nousModelLabel(choice.model)}${gone}` }]), ...choices.map((model) => ({ id: model.id, label: model.label }))]} />
      {selected ? (
        <Select<string> label={t('Effort')} value={choice.effort} onChange={(effort) => onChange({ ...choice, effort: effort as NousModelChoice['effort'] })}
          options={[...(efforts.includes(choice.effort) ? [] : [{ id: choice.effort, label: `${choice.effort}${gone}` }]), ...efforts.map((effort) => ({ id: effort, label: effort }))]} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.xs, paddingTop: space.sm },
  bold: { fontWeight: '700' },
  out: { color: colors.danger },
  routes: { gap: space.xs },
});
