// The Resources tab's linked SpaceApps (operator nous_msg:766c70a6): each one's row from SpaceApp's GET /api/instance-links/load, read
// through its link (Load %, CPU, Memory, Load, Pressure, CLI panes as far as that SpaceApp answers). Its only import is a type, so
// linked-load.check.ts runs it in Node.
import type { Translate } from './i18n';

// shortcut: SpaceApp's NousLinkedLoad (packages/contracts/src/nous.ts), kept here until the vendored contracts are synced from a stable that has it.
export interface LinkedLoadPart { key: string; label: string; percent: number | null; detail: string }
export interface LinkedLoad { id: string; label: string; host: string | null; answering: boolean; answeredAt: string | null;
  overall: number | null; level: string | null; parts: LinkedLoadPart[]; error: string | null }

/** The rows of the route's answer; a SpaceApp without the route, or any malformed entry, gives none (the tab then stays as it was). */
export function linkedRows(body: unknown): LinkedLoad[] {
  const instances = (body as { instances?: unknown } | null)?.instances;
  return Array.isArray(instances) ? instances.map((entry) => (entry as { row?: LinkedLoad } | null)?.row)
    .filter((row): row is LinkedLoad => typeof row?.id === 'string' && typeof row.label === 'string' && Array.isArray(row.parts)) : [];
}

/** "3 linked · 2 connected". */
export const linkedCount = (t: Translate, rows: LinkedLoad[]) =>
  t('{linked} linked · {connected} connected', { linked: rows.length, connected: rows.filter((row) => row.answering).length });

/** "62% · BUSY · 02:00" while it answers, only the pieces it has (one built before /api/nous/load: just the time); else "not answering since …". */
export function linkedStatus(t: Translate, row: LinkedLoad, at: (iso: string | null) => string): string {
  if (!row.answering) return row.answeredAt ? t('not answering since {at}', { at: at(row.answeredAt) }) : t('not answering');
  return [row.overall === null ? null : `${Math.round(row.overall)}%`, row.level ? t(row.level) : null, row.answeredAt ? at(row.answeredAt) : null]
    .filter(Boolean).join(' · ');
}

/** The linked SpaceApp whose Nous this Nous answers to (the dock's "Under Nous", Space b51bcd352b), from GET /api/instance-links/status. */
export interface NousSuperior { deviceId: string; label: string; host: string; since: string; scopes: string[] }

/** Its superior, or null: none, a SpaceApp from before it (no field, or no route) and anything malformed show no mark. */
export function superiorOf(body: unknown): NousSuperior | null {
  const superior = (body as { superior?: Partial<NousSuperior> | null } | null)?.superior;
  return superior && typeof superior.label === 'string' && typeof superior.host === 'string' && typeof superior.since === 'string'
    && Array.isArray(superior.scopes) ? superior as NousSuperior : null;
}
