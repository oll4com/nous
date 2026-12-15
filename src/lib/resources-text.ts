// The Resources tab's server lines in the app's language. The API sends them in English (apps/api/src/nous/utilization.ts,
// system-health-wiring.ts), the way Nous reads them; the app rewords them through t(). Its only import is a type, so the check runs in Node.
import type { Translate } from './i18n';

// shortcut: the numbers are read back out of the API's own English wording; a line it words differently shows as sent. Upgrade to
// structured fields on NousLoadPart once the app's vendored contracts (synced from stable) carry them.
const LOAD = /^([\d.]+) on (\d+) cores \(5 min\)$/;
const PRESSURE = /^this VM: stalls cpu (\S+)%, memory (\S+)%, io (\S+)% · swap (\S+)%$/;
const PANES = /^(\d+) of (\d+) working$/;
const CORES = /^(\d+) cores$/;
const MEMORY = /^([\d.]+) of (\d+) GiB in use$/;
const LIMITED = /^(\d+) CLI task\(s\) are being limited to keep Space responsive\. Tasks remain running\.$/;
const REVIEW = /^Needs review: (.+)$/;

/** A Load part's detail ("10.2 on 16 cores (5 min)", "this VM: stalls …", "12 of 15 working", "8 cores", "8.1 of 16 GiB in use") in the app's language. */
export function partDetail(t: Translate, key: string, detail: string): string {
  let m: RegExpExecArray | null;
  if (key === 'load' && (m = LOAD.exec(detail))) return t('{load} on {cores} cores (5 min)', { load: m[1]!, cores: m[2]! });
  if (key === 'pressure' && (m = PRESSURE.exec(detail)))
    return t('this VM: stalls cpu {cpu}%, memory {memory}%, io {io}% · swap {swap}%', { cpu: m[1]!, memory: m[2]!, io: m[3]!, swap: m[4]! });
  if (key === 'cpu' && (m = CORES.exec(detail))) return t('{count} cores', { count: m[1]! });
  if (key === 'memory' && (m = MEMORY.exec(detail))) return t('{used} of {total} GiB in use', { used: m[1]!, total: m[2]! });
  if (key === 'panes' && (m = PANES.exec(detail))) return t('{working} of {open} working', { working: m[1]!, open: m[2]! });
  return t(detail);
}

/** A service's detail: its fixed sentences reworded piece by piece (" · "); names and versions stay as sent. */
export function serviceDetail(t: Translate, detail: string): string {
  let m: RegExpExecArray | null;
  if ((m = LIMITED.exec(detail))) return t('{count} CLI task(s) are being limited to keep Space responsive. Tasks remain running.', { count: m[1]! });
  if ((m = REVIEW.exec(detail))) return t('Needs review: {list}', { list: m[1]! });
  return detail.split(' · ').map((piece) => t(piece)).join(' · ');
}

// ps's STAT: the first letter is the state, the rest are flags (s, l, +, <, N).
const STATES: Record<string, string> = { R: 'Running', S: 'Sleeping', D: 'Waiting for disk', I: 'Idle', T: 'Stopped', t: 'Traced', Z: 'Zombie', X: 'Dead', W: 'Paging' };
/** A process state ("Ssl", "R+") as a word; an unknown one stays as sent. */
export const processState = (t: Translate, state: string): string => (STATES[state[0] ?? ''] ? t(STATES[state[0]!]!) : state);
