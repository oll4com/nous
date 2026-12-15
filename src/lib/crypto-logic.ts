// Crypto (dock NousCrypto.tsx, stable 94db0aa607): the verdict words, order and filters the dock shows. The rows, verdicts, categories and
// reason groups are the server's (apps/api nous/reports.ts); the app only reads them.
import type { NousCryptoRow, NousCryptoVerdict } from '@space/contracts/nous-reports';

export type CryptoFilter = 'all' | 'second' | NousCryptoVerdict;
export const VERDICTS: Record<NousCryptoVerdict, string> = { PASS: 'Positive (pass ≥70%)', FAIL: 'Failed', SKIP: 'Skipped (not tested)', INSUFFICIENT: 'Insufficient data',
  RESEARCH: 'Research only', PENDING: 'Pending', OTHER: 'Other' };
export const VERDICT_ORDER: NousCryptoVerdict[] = ['PASS', 'PENDING', 'FAIL', 'SKIP', 'INSUFFICIENT', 'RESEARCH', 'OTHER'];

/** Days from the registry's hours ("2.5 d"), under a day in hours ("0 d" would read like a method that never ran); null without hours. */
export const daysRun = (hours: number | null) => (hours === null ? null : hours > 0 && hours < 24 ? `${hours.toLocaleString()} h` : `${(Math.round((hours / 24) * 10) / 10).toLocaleString()} d`);

export const cryptoTest = (id: CryptoFilter) => (row: NousCryptoRow) => id === 'all' || (id === 'second' ? Boolean(row.retestOf || row.retests.length) : row.verdict === id);

/** Every word of the search in the id, the method, the category or where it ran. */
export function matchesMethod(row: NousCryptoRow, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((word) => [row.id, row.method, row.category, row.registry?.where ?? ''].some((field) => field.toLowerCase().includes(word)));
}

/** A registry column by its name, whatever its case. */
export const registryField = (row: NousCryptoRow, name: string) => Object.entries(row.registry ?? {}).find(([key]) => key.toLowerCase() === name)?.[1] || null;
