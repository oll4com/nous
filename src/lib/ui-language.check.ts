// Self-check: node src/lib/ui-language.check.ts. SpaceApp's own case (apps/web/tests/ui-language.test.tsx, dev 98e79fffb1), unchanged.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { uiServerText } from './ui-language.ts';

const body = "• Pay the invoice (Recommended \"Approve\" by your rule [mem:1] \"Pay accountant\".) (Since your answer: the amount changed)\n\nSpace's account facts:\n• Vault: 1 login\n\nRecommended \"Approve\" by your last 6 answers.";
assert.equal(uiServerText('el', body), "• Pay the invoice (Προτείνεται «Έγκριση» από τον κανόνα σου [mem:1] «Pay accountant».) (Από την απάντησή σου: the amount changed)\n\nΣτοιχεία λογαριασμών του Space:\n• Vault: 1 login\n\nΠροτείνεται «Έγκριση» από τις τελευταίες 6 απαντήσεις σου.");
assert.equal(uiServerText('en', body), body);
assert.equal(uiServerText('el', '(answers the Mail Copilot\'s question)'), '(απαντά στην ερώτηση του Mail Copilot)');
// Space's account and mail facts on a decision, one item each, in Greek (dock 78a190f367, apps/web/tests/nous-decision-facts.test.tsx).
// @ts-ignore: Node needs the extension.
const { decisionMarkdown } = await import('./ui-language.ts');
const stored = ['Vault: 2 logins for partner.example: Partner (a@example.invalid), Partner 2', 'Sign-ins for partner.example: OTHER (0 successful)',
  'Sign-ins for shop.example: GOOGLE with a@example.invalid (3 successful); PASSWORD as admin (1 successful)',
  'Sign-ins for new.example: Space never signed in there (do not call it an existing account)', 'Connected Google accounts: a@example.invalid, b@example.invalid', '',
  '- Mail from partner.example in 30 days: a@example.invalid: 2 threads, newest 2026-10-28 "Re: Partner"', '- Mail with c@mail.example in 30 days: none',
  '- Mail from quiet.example in 30 days: unknown (the mail read failed)', '', 'Send the three partner applications.'].join('\n');
// Account facts are Nous's, never the operator's (operator 2/11 09:49 BKK, dock 71805a8c56): a stored body reads without them.
assert.equal(decisionMarkdown('el', stored), ['- Αλληλογραφία από partner.example τις τελευταίες 30 ημέρες: 2 νήματα σε συνδεδεμένο γραμματοκιβώτιο, νεότερο 2026-10-28 "Re: Partner"',
  '- Αλληλογραφία με c@mail.example τις τελευταίες 30 ημέρες: καμία', '- Αλληλογραφία από quiet.example τις τελευταίες 30 ημέρες: άγνωστο (η ανάγνωση της αλληλογραφίας απέτυχε)', '',
  'Send the three partner applications.'].join('\n'));
assert.equal(decisionMarkdown('en', stored).split('\n').filter((line) => line.startsWith('- ')).length, 3);
assert.ok(!decisionMarkdown('en', stored).includes('@example.com')); // none of the operator's own addresses (dev 304045a732)
assert.equal(uiServerText('el', "Space's account facts:\n• Vault: 1 login for upwork.com: Upwork\n• Connected Google accounts: a@example.invalid"),
  'Στοιχεία λογαριασμών του Space:\n• Vault: 1 σύνδεση για το upwork.com: Upwork\n• Συνδεδεμένοι λογαριασμοί Google: a@example.invalid');
// The phone's language (Nous Cloud, operator 27/11): a language the app has stays, any other reads English; the region never decides.
const { phoneLanguage } = await import('./ui-language.ts');
for (const [locale, language] of [['el-GR', 'el'], ['el-CY', 'el'], ['th-TH', 'th'], ['th-TH-u-nu-thai', 'th'], ['en-US', 'en'], ['de-DE', 'en'], ['en-GR', 'en'], ['zh-Hant-TW', 'en']]) assert.equal(phoneLanguage(locale), language, locale);
console.log('ui-language: ok');

// A decision (dock d045fa4df1, stable 1/11 6e9572b4): what Nous checked splits off to fold, the facts read in Greek, the action line is Greek
// while the text it sends stays as written.
const { splitChecked } = await import('./needs-logic.ts');
const { describeAction } = await import('./nous-types.ts');
const { SPACE_EL } = await import('./ui-text-space-el.ts');
const tEl = (text: string, vars: Record<string, string>) => Object.entries(vars).reduce((out, [key, value]) => out.replaceAll(`{${key}}`, value), SPACE_EL[text] ?? text);
const external = ['Vault: 2 logins for partners.example.com: Partners (Google account)', 'Sign-ins for partners.example.com: GOOGLE with someone@example.invalid (3 successful)', '',
  'Το Finn έγραψε το μήνυμα για την αίτηση συνεργασίας· περιμένει μόνο το ΟΚ σου για να το στείλει από τη φόρμα επικοινωνίας.'].join('\n')
  + '\n\nChecked first:\n• Space Memory: no rule about partner support messages or the partner programme\n• reports/finn/partner-message.md: the exact text, signed as the operator\n• Mail of 30 days: no answer from the partner team since the first form';
const parts = splitChecked(external);
assert.equal(parts.checked.split('\n').length, 3);
assert.ok(!parts.own.includes('Checked first') && !decisionMarkdown('el', parts.own).includes('someone@example.invalid') && !decisionMarkdown('el', parts.own).includes('Vault'));
assert.equal(`${tEl('On approval Space runs', {})}: ${describeAction({ type: 'PANE_TEXT', roomId: 'room:main00001', paneId: 'pane:finn000001', mode: 'PROMPT',
  text: 'Send the approved partner message through the contact form and report the confirmation page.' }, tEl)}`,
  'Με την έγκριση το Space εκτελεί: αποστολή «Send the approved partner message through the contact form and report the confirmation page.» στο pane');
assert.equal(describeAction({ type: 'VAULT_BROKER_REINSTALL' } as never, tEl), 'νέο build του Vault broker από τον κώδικα του stable και επανεκκίνησή του, ως root');
// 1/12: a MAIL_SEND decision (SpaceApp 011eb4e290) closed the app on open (copilot.toLowerCase of undefined); a type this build does not know never throws.
const tEn = (text: string, vars: Record<string, string>) => Object.entries(vars).reduce((out, [key, value]) => out.replaceAll(`{${key}}`, value), text);
assert.equal(describeAction({ type: 'MAIL_SEND', mail: { account: 'a@example.invalid', to: ['b@example.invalid'], subject: 'Port 25', text: 'Hello' } } as never, tEn),
  'send this mail from a@example.invalid to b@example.invalid: “Port 25” Hello');
assert.equal(describeAction({ type: 'SOMETHING_NEW' } as never, tEn), 'an action this version of Nous cannot show (SOMETHING_NEW); update Nous to see it');
// A Needs you card stored before 2/11 (real card, Ivy's Google Admin ask): the "Space's account facts:" block goes, the rest stays; so does
// the lock screen's text (notify-logic's plain).
{
  const { withoutAccountFacts } = await import('@space/contracts/nous');
  const card = "• Open admin.google.com and add the TXT record\n\nSpace's account facts:\n• Sign-ins for admin.google.com: GOOGLE with info@olla.example (2 successful)\n• Connected Google accounts: info@olla.example, operator@example.invalid\n• Vault: 2 logins for olla.example: Olla\n\nChecked first:\n• DNS: no TXT record yet";
  assert.equal(withoutAccountFacts(card), "• Open admin.google.com and add the TXT record\n\nChecked first:\n• DNS: no TXT record yet");
  const { newPosts } = await import('./notify-logic.ts');
  const { posts } = newPosts({ version: 1, answers: [], decisions: [], cards: [] }, { messages: [],
    decisions: [{ id: 'd1', title: 'Add the TXT record', body: 'Connected Google accounts: info@olla.example\nVault: 2 logins for olla.example: Olla\nAdd the TXT record.', recommendation: null, status: 'OPEN' }],
    cards: [{ id: 'c1', title: 'Ivy', body: card, paneId: 'pane:ivy' }] } as never);
  assert.deepEqual(posts.map((post: { body: string }) => post.body), ['Add the TXT record.', '• Open admin.google.com and add the TXT record Checked first: • DNS: no TXT record yet']);
}
console.log('ui-language decision: ok');
