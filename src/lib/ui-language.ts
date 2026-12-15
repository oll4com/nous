// The lines SpaceApp's server writes into a Needs you card (pane-notices.ts, notifications/service.ts) in the operator's chosen language,
// as SpaceApp's dock shows them (apps/web/src/features/ui-language/ui-language.ts uiServerText, dev 98e79fffb1, plan clipboard:32etNsBgtbI-
// step 3). The rest of a card is the producer's text and stays as written; stored cards read the same way. Only the contracts are imported,
// so node runs ui-language.check.ts as is. The language itself is SpaceApp's own uiLanguageOf (@space/contracts/ui-language) over /api/auth/me settings.
import { withoutAccountFacts } from '@space/contracts/nous';

// Thai is the app's own (Nous Cloud, operator 27/11): SpaceApp's server and web know English and Greek; Thai reads as English there.
export type UiLanguage = 'en' | 'el' | 'th';
export const LANGUAGE_NAMES: Record<UiLanguage, string> = { en: 'English', el: 'Ελληνικά', th: 'ไทย' };
export const isUiLanguage = (value: unknown): value is UiLanguage => value === 'en' || value === 'el' || value === 'th';
/** The phone's own language when the app knows it, else English. */
export const phoneLanguage = (locale: string): UiLanguage => (/^el\b/i.test(locale) ? 'el' : /^th\b/i.test(locale) ? 'th' : 'en');

/** The options Space itself writes on cards (SpaceApp's EL table, "Options Space writes on cards"); anything else stays as written. */
const OPTIONS_EL: Record<string, string> = {
  Approve: 'Έγκριση', Decline: 'Απόρριψη', 'I handled it': 'Το χειρίστηκα', 'Ignore it': 'Αγνόησέ το', Failed: 'Απέτυχε', 'Need links/steps': 'Χρειάζομαι συνδέσμους/βήματα',
};
const option = (text: string) => OPTIONS_EL[text] ?? text;

const SERVER_LINES: Array<[RegExp, (...parts: string[]) => string]> = [
  [/\(Recommended "([^"]+)" by your rule \[([^\]]+)\] "([^"]*)"\.\)/g, (choice, id, title) => `(Προτείνεται «${option(choice)}» από τον κανόνα σου [${id}] «${title}».)`],
  [/Recommended "([^"]+)" by your last (\d+) answers\./g, (choice, count) => `Προτείνεται «${option(choice)}» από τις τελευταίες ${count} απαντήσεις σου.`],
  [/\(Since your answer: /g, () => '(Από την απάντησή σου: '],
  [/\(answers the (.+?)'s question\)/g, (source) => `(απαντά στην ερώτηση του ${source})`],
  [/^Space's account facts:$/gm, () => 'Στοιχεία λογαριασμών του Space:'],
  // The account and mail facts Space writes on decisions and cards (dock 78a190f367, nous_msg:40900116).
  [/\bVault: (\d+) logins? for (\S+):/g, (count, site) => `Vault: ${count} ${count === '1' ? 'σύνδεση' : 'συνδέσεις'} για το ${site}:`],
  [/\bSign-ins for (\S+): Space never signed in there \(do not call it an existing account\)/g,
    (site) => `Συνδέσεις στο ${site}: το Space δεν έχει συνδεθεί ποτέ εκεί (μην το λες υπάρχοντα λογαριασμό)`],
  [/\bSign-ins for (\S+): (.*)$/gm, (site, records) => `Συνδέσεις στο ${site}: ${records.replace(/ with /g, ' με ').replace(/ as /g, ' ως ')
    .replace(/\((\d+) successful\)/g, (_m, count: string) => `(${count} ${count === '1' ? 'επιτυχής' : 'επιτυχείς'})`)}`],
  [/\bConnected Google accounts: /g, () => 'Συνδεδεμένοι λογαριασμοί Google: '],
  [/\bMail (from|with) (\S+) in (\d+) days: (.*)$/gm, (way, target, days, rest) => `Αλληλογραφία ${way === 'from' ? 'από' : 'με'} ${target} τις τελευταίες ${days} ημέρες: ${
    rest === 'none' ? 'καμία' : rest === 'unknown (the mail read failed)' ? 'άγνωστο (η ανάγνωση της αλληλογραφίας απέτυχε)'
      : rest.replace(/^(\d+\+?) threads? in a connected mailbox, newest (\S+) /, (_m, count: string, date: string) => `${count} ${count === '1' ? 'νήμα' : 'νήματα'} σε συνδεδεμένο γραμματοκιβώτιο, νεότερο ${date} `)
        .replace(/: (\d+\+?) threads?, newest (\S+) /, (_m, count: string, date: string) => `: ${count} ${count === '1' ? 'νήμα' : 'νήματα'}, νεότερο ${date} `)}`],
];

export const uiServerText = (language: UiLanguage, text: string): string =>
  language === 'el' ? SERVER_LINES.reduce((out, [pattern, to]) => out.replace(pattern, (_match, ...parts: string[]) => to(...parts)), text) : text;

/** The mail facts the server writes above a decision's body (mail-context.ts). Account facts are Nous's and never shown (operator 2/11 09:49 BKK, dock 71805a8c56). */
const DECISION_FACT = /^Mail (?:from|with) \S+ in \d+ days: /;
/**
 * A decision's body as markdown in the operator's language (dock 78a190f367, nous_msg:40900116: the facts ran together in English): each fact
 * Space wrote is its own list item, also on records stored before the server wrote them as items; Nous's own text stays as written.
 */
export const decisionMarkdown = (language: UiLanguage, body: string): string =>
  uiServerText(language, withoutAccountFacts(body).split('\n').map((line) => (DECISION_FACT.test(line) ? `- ${line}` : line)).join('\n'));
