import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CliSessionStats, HostMemoryDetails } from '@space/contracts/schemas';
import type { SystemHealthSnapshot } from '@space/contracts/system-health';

import { messageOf } from '@/lib/busy';
import { useForegroundPoll } from '@/lib/foreground';
import { useT } from '@/lib/i18n';
import { loadPartDetail } from '@/lib/load-logic';
import { linkedCount, linkedRows, linkedStatus, type LinkedLoad } from '@/lib/linked-load';
import type { NousCloudReport } from '@/lib/nous-cloud';
import type { NousLoad } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { partDetail, processState, serviceDetail } from '@/lib/resources-text';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { clock, dateClock } from '@/lib/when';
import { Card, Notice, text } from '@/ui/kit';
import { SignedOut } from '@/ui/signed-out';

/**
 * The Resources tab (plan clipboard:SBll2Q0UViFo), like SpaceApp's Resources drawer: the server's CPU, RAM, swap, disk, system load and PSI
 * pressure, the latency, the services and requests, the top processes, its CLI sessions and the load averages. AI quotas stay in their own tab (operator: «Το ai quotas έχουμε ήδη pane μη προσθέσεις αλλο»).
 */
const POLL_MS = 10_000;
type Read<T> = { value?: T; error?: string };
// Binary units, so labelled GiB (230.6 GiB is 247.6 GB).
const gb = (bytes: number | null | undefined) => (bytes == null ? '–' : `${(bytes / 1024 ** 3).toFixed(1)} GiB`);
const usd = (value: number | null) => (value == null ? '–' : `$${value.toFixed(2)}`);
const whole = (value: number | null | undefined) => (value == null ? '–' : `${Math.round(value)}%`);
type Status = SystemHealthSnapshot['services'][number]['status'];
const statusColor: Record<Status, string> = { healthy: colors.success, warning: colors.warning, critical: colors.danger, unavailable: colors.muted, disabled: colors.muted };
// SpaceApp's toolbar RTT thresholds (getToolbarRttPresentation): warning from 300 ms, alert from 425 ms.
// A disk this full is the 90% at which Space's disk-guard pauses the deploy queues, minus a margin.
const DISK_WARN_PERCENT = 85;
const rttStatus = (ms: number): Status => (ms >= 425 ? 'critical' : ms >= 300 ? 'warning' : 'healthy');

export default function ResourcesScreen() {
  const { conn, client } = useSession();
  const { admin } = useNous();
  const t = useT();
  const [health, setHealth] = useState<Read<SystemHealthSnapshot>>({});
  const [cli, setCli] = useState<Read<CliSessionStats>>({});
  const [load, setLoad] = useState<Read<NousLoad>>({});
  const [memory, setMemory] = useState<Read<HostMemoryDetails>>({});
  const [rtt, setRtt] = useState<number>();
  const [linked, setLinked] = useState<LinkedLoad[]>([]);
  const [cloud, setCloud] = useState<NousCloudReport | null>(null);
  // Each source on its own: one refused or failed route still leaves the others on screen.
  const readServer = useCallback(() => {
    if (!conn) return;
    // shortcut: the round trip is timed on the system-health read (server work included), not a bare ping; a paired phone has no /healthz.
    const started = Date.now();
    void client.systemHealth(conn).then((value) => { setRtt(Date.now() - started); setHealth({ value }); },
      (failure: unknown) => { setRtt(undefined); setHealth({ error: messageOf(failure, t('The server figures could not be read.')) }); });
    // The CLI sessions route is ADMIN-only on the server.
    if (admin) void client.cliSessions(conn).then((value) => setCli({ value }),
      (failure: unknown) => setCli({ error: messageOf(failure, t('The CLI sessions could not be read.')) }));
    // So is the host memory route with the top processes.
    if (admin) void client.hostMemory(conn).then((value) => setMemory({ value }),
      (failure: unknown) => setMemory({ error: messageOf(failure, t('The processes could not be read.')) }));
    void client.load(conn, '1h').then((value) => setLoad({ value }),
      (failure: unknown) => setLoad({ error: messageOf(failure, t('The load could not be read.')) }));
    // A SpaceApp without linked SpaceApps, or one from before the route, shows no card: the tab stays as it was.
    void client.linkedLoads(conn).then((value) => setLinked(linkedRows(value)), () => setLinked([]));
    // Nous Cloud installs (ADMIN): a SpaceApp without the route or the oll4.com key, or a paired phone, shows no card.
    if (admin) void client.nousCloud(conn).then(setCloud, () => setCloud(null));
  }, [conn, client, admin, t]);
  useForegroundPoll(readServer, POLL_MS);

  if (!conn) return <SignedOut />;
  const snapshot = health.value;
  const metric = (id: string) => snapshot?.metrics.find((entry) => entry.id === id);
  const disks = ['root', 'app'].flatMap((id) => {
    const used = metric(`disk-${id}`), free = metric(`disk-${id}-free`);
    return used && free?.total != null && free.value != null ? [{ id, path: used.detail, percent: used.value, total: free.total, free: free.value }] : [];
  });
  const sessions = cli.value?.summary;
  const part = (key: string) => load.value?.parts.find((entry) => entry.key === key);
  const panes = part('panes'), systemLoad = part('load'), pressure = part('pressure');
  const statusText = (status: Status) => ({ healthy: t('Healthy'), warning: t('Warning'), critical: t('Critical'), unavailable: t('Unavailable'), disabled: t('Disabled') })[status];
  const requests = snapshot?.requests;
  const used = memory.value?.memory.usedBytes;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Card title={t('Server')}>
          {health.error ? <Notice text={health.error} tone="muted" /> : null}
          {snapshot ? (
            <>
              <Meter label={t('CPU')} percent={metric('cpu')?.value ?? null} detail={t('{count} cores', { count: snapshot.coreCount })} />
              <Meter label={t('RAM')} percent={metric('memory')?.value ?? null} detail={t('{used} of {total}', { used: gb(metric('memory-used')?.value), total: gb(metric('memory-used')?.total) })} />
              <Meter label={t('Swap')} percent={metric('swap')?.value ?? null} detail={t('{used} of {total}', { used: gb(metric('swap-used')?.value), total: gb(metric('swap-used')?.total) })} />
              {disks.map((disk) => <Meter key={disk.id} label={t('Disk')} percent={disk.percent} warnAt={DISK_WARN_PERCENT}
                detail={t('{path}: {used} of {total}, {free} free', { path: disk.path, used: gb(disk.total - disk.free), total: gb(disk.total), free: gb(disk.free) })} />)}
              <Text style={text.muted}>{t('Updated {at}', { at: clock(snapshot.sampledAt) })}</Text>
            </>
          ) : null}
          {systemLoad ? <Meter label={t('Load')} percent={systemLoad.percent} detail={loadPartDetail(t, systemLoad.detail)} /> : null}
          {pressure ? <Meter label={t('Pressure')} percent={pressure.percent} detail={loadPartDetail(t, pressure.detail)} /> : null}
        </Card>

        <Card title={t('Latency')}>
          {rtt != null ? <Count label={statusText(rttStatus(rtt))} value={t('{ms} ms', { ms: rtt })} color={statusColor[rttStatus(rtt)]} /> : null}
          <Text style={text.muted}>{t('Round trip from this phone to Space; warning at 300 ms, alert at 425 ms.')}</Text>
        </Card>

        {snapshot ? (
          <Card title={t('Server health')}>
            {requests ? <Text style={text.body}>{t('{count} requests in 5 min · {errors} errors · p95 {p95}', { count: requests.requestCount, errors: requests.errorCount,
              p95: requests.p95Ms == null ? '–' : t('{ms} ms', { ms: Math.round(requests.p95Ms) }) })}</Text> : null}
            {snapshot.services.map((service) => (
              <Line key={service.id} name={t(service.label)} detail={serviceDetail(t, service.detail)} value={statusText(service.status)} color={statusColor[service.status]} />
            ))}
          </Card>
        ) : null}

        {admin ? (
          <Card title={t('Top processes')}>
            {memory.error ? <Notice text={memory.error} tone="muted" /> : null}
            {memory.value ? (
              <>
                <Text style={styles.sub}>{t('By memory')}</Text>
                {memory.value.topProcesses.map((proc) => (
                  <Line key={`m${proc.pid}`} name={proc.taskTitle ? `${proc.name} · ${proc.taskTitle}` : proc.name} detail={processState(t, proc.state)}
                    value={used ? `${gb(proc.rssBytes)} · ${Math.round((100 * proc.rssBytes) / used)}%` : gb(proc.rssBytes)} />
                ))}
                <Text style={styles.sub}>{t('By CPU')}</Text>
                {memory.value.topCpuProcesses.map((proc) => (
                  <Line key={`c${proc.pid}`} name={proc.taskTitle ? `${proc.name} · ${proc.taskTitle}` : proc.name} detail={processState(t, proc.state)} value={whole(proc.cpuPercent)} />
                ))}
              </>
            ) : null}
          </Card>
        ) : null}

        <Card title={t('CLI sessions')}>
          {cli.error ? <Notice text={cli.error} tone="muted" /> : null}
          {sessions ? (
            <View style={styles.row}>
              <Count label={t('Running')} value={sessions.running} />
              <Count label={t('Attached')} value={sessions.attached} />
              <Count label={t('Detached')} value={sessions.detached} />
            </View>
          ) : null}
          {panes ? <Text style={text.muted}>{t('{label}: {detail}', { label: t(panes.label), detail: partDetail(t, 'panes', panes.detail) })}</Text> : null}
        </Card>

        {linked.length ? (
          <Card title={t('Linked SpaceApps')}>
            <Text style={styles.sub}>{linkedCount(t, linked)}</Text>
            {linked.map((row) => (
              <View key={row.id} style={styles.linked}>
                <Line name={row.host && row.host !== row.label ? `${row.label} · ${row.host}` : row.label} detail={!row.answering && row.error ? row.error : ''}
                  value={linkedStatus(t, row, dateClock)} color={row.answering ? undefined : colors.warning} />
                {row.answering ? row.parts.map((entry) => (
                  <Meter key={entry.key} label={t(entry.label)} percent={entry.percent}
                    detail={entry.key === 'load' || entry.key === 'pressure' ? loadPartDetail(t, entry.detail) : partDetail(t, entry.key, entry.detail)} />
                )) : null}
              </View>
            ))}
          </Card>
        ) : null}

        {cloud?.installs.length ? (
          <Card title={t('Nous Cloud')}>
            {cloud.installs.map((row) => {
              const box = row.sandbox, total = row.totals;
              const status = { running: t('Running'), asleep: t('Asleep'), revoked: t('Revoked') }[row.status];
              return (
                <View key={row.person} style={styles.linked}>
                  <Line name={row.name || row.email} detail={[row.email, row.app.version, row.app.device].filter(Boolean).join(' · ')}
                    value={t('{status} · seen {at}', { status, at: row.lastSeen ? dateClock(row.lastSeen) : '–' })} color={row.status === 'running' ? colors.success : undefined} />
                  <Text style={text.muted}>{t('{requests} requests · {errors} errors · {tokens} tokens · models {cost}', { requests: total.requests, errors: total.errors,
                    tokens: total.tokens >= 1e6 ? `${(total.tokens / 1e6).toFixed(2)}M` : String(total.tokens), cost: usd(total.modelCostUsd) })}</Text>
                  {row.models.length ? <Text style={text.muted}>{t('Models: {list}', { list: row.models.map((m) => `${m.model} ${m.requests}${m.free ? ` (${t('free')})` : ` ${usd(m.costUsd)}`}`).join(', ') })}</Text> : null}
                  {box ? <Text style={text.muted}>{t('Sandbox {version} · up {hours} h · {cost} for {used} h · DB {db} · disk {disk} · RAM {ram}', {
                    version: box.version ?? '–', hours: box.uptimeSeconds == null ? '–' : (box.uptimeSeconds / 3600).toFixed(1), cost: usd(total.sandboxCostUsd),
                    used: (total.sandboxSeconds / 3600).toFixed(1), db: box.dbBytes == null ? '–' : `${(box.dbBytes / 1e6).toFixed(0)} MB`,
                    disk: box.disk ? `${gb(box.disk.used)} / ${gb(box.disk.size)}` : '–', ram: box.memory ? `${gb(box.memory.used)} / ${gb(box.memory.total)}` : '–' })}</Text> : null}
                  {row.logins != null ? <Text style={text.muted}>{t('Sign-ins: {count}, last {at}', { count: row.logins, at: row.lastLogin ? dateClock(row.lastLogin) : '–' })}</Text> : null}
                  {row.lastError ? <Text style={[text.muted, { color: colors.warning }]}>{t('Latest error {at}: {text}', { at: dateClock(row.lastError.at), text: row.lastError.text })}</Text> : null}
                </View>
              );
            })}
          </Card>
        ) : null}

        <Card title={t('Load averages')}>
          {load.error ? <Notice text={load.error} tone="muted" /> : null}
          {load.value ? (
            <View style={styles.row}>
              <Count label={t('Last hour')} value={whole(load.value.averages.hour.value)} />
              <Count label={t('Today')} value={whole(load.value.averages.today.value)} />
              <Count label={t('7 days')} value={whole(load.value.averages.week.value)} />
              <Count label={t('30 days')} value={whole(load.value.averages.month.value)} />
            </View>
          ) : null}
        </Card>

      </ScrollView>
    </SafeAreaView>
  );
}

function Meter({ label, percent, detail, warnAt }: { label: string; percent: number | null; detail: string; warnAt?: number }) {
  return (
    <View style={styles.meter} accessibilityLabel={`${label}: ${whole(percent)}${detail ? `, ${detail}` : ''}`}>
      <View style={styles.meterHead}>
        <Text style={styles.meterLabel}>{label}</Text>
        <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }, warnAt != null && percent != null && percent >= warnAt ? { backgroundColor: colors.warning } : null]} /></View>
        <Text style={styles.meterValue}>{whole(percent)}</Text>
      </View>
      {detail ? <Text style={text.muted}>{detail}</Text> : null}
    </View>
  );
}

function Count({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <View style={styles.count} accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.countValue, color ? { color } : null]}>{value}</Text>
      <Text style={text.muted}>{label}</Text>
    </View>
  );
}

function Line({ name, detail, value, color }: { name: string; detail: string; value: string; color?: string }) {
  return (
    <View style={styles.line} accessibilityLabel={`${name}: ${value}${detail ? `, ${detail}` : ''}`}>
      <View style={styles.lineName}>
        <Text style={text.body} numberOfLines={1}>{name}</Text>
        {detail ? <Text style={text.muted} numberOfLines={2}>{detail}</Text> : null}
      </View>
      <Text style={[styles.lineValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  meter: { gap: 2 },
  meterHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meterLabel: { color: colors.text, fontSize: 14, fontWeight: '600', width: 72 },
  bar: { flex: 1, height: 8, borderRadius: radius.sm, backgroundColor: colors.soft, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.accent },
  meterValue: { color: colors.text, fontSize: 14, fontWeight: '700', minWidth: 44, textAlign: 'right' },
  count: { minWidth: 64 },
  countValue: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lineName: { flex: 1 },
  linked: { gap: space.xs, paddingTop: space.sm },
  lineValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
});
