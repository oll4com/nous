# Nous app: parity with the web Nous dock and SpaceApp Android

## 21/11/2026: one-tap Completed in the Notifications dock, one push per card (SpaceApp 33183fdac0, dev; plan clipboard:aE7U1J_gU9OV step 5)

| # | SpaceApp | Nous app | Parity |
|---|---|---|---|
| 1 | A waiting needs-you row in the Notifications dock (Nous hidden) has Completed: `POST /api/notifications/:id/answer` with `needsYouCompletedAnswer` (contracts; none for code, review or typed cards), the same rule as the Needs you card | no Notifications dock; Completed is on the Inbox and the card since 0.6.4 (e278158, 6bf007f) | n/a (covered by 0.6.4) |
| 2 | An answer from anywhere clears the card's push (`clearThreadPush`, silent `{threadId, tag, clear:"1"}`); one push per thread tag; quiet 23:00-09:00 | `notify.ts` dismisses the thread's post on the clear push; local quiet hours in `notify-logic.ts` | Yes, once 0.6.4 is installed (the operator's) |

## 17/11/2026: no password-only step-up, email-only reset (SpaceApp 046a6aea7e web, e2a372ec54 server on dev; brief 20261117-nous-app-port-password-stepup)

Operator rule «σε όλα τα nous παντού»: no Current password field and email-only reset in every Nous. The app has one password place (grep
`password` in src): the step-up on a linked SpaceApp's decision. It has no reset form and no change-password form.

| # | SpaceApp | Nous app | Parity |
|---|---|---|---|
| 1 | StepUpConfirm.tsx (22b7c3c6c5): "Confirm with Google" and "Email me a link" first (no mail button where `canMail` is false); the mailed link pasted with Confirm / "Send a new link"; the password only behind "Use my password instead" (none for an account without one), with Back | decision-card.tsx: the same three modes. Google is the R10b ticket in the system browser (back to `com.oll4.spaceapp.nous:/oauth2redirect?stepUp=done&state=`, `stepUpDone` self-check); the mail link is pasted (the phone's browser is another session), `mailedStepUpToken` self-check; `canMail`/`hasPassword` from `GET /api/auth/password` | Yes |
| 2 | step-up-resume.ts: the held answer is sent once after the step-up | the held answer (`pending`) is sent once after Google, the mailed link or the password; Cancel drops it | Yes |
| 5 | Settings › Login password and Pair a phone: the same StepUpConfirm, no Current password field | no such screens in the app: it has no password form, and Pair a phone runs in SpaceApp (the app only pastes the code, no step-up) | n/a |
| 3 | The dock lists the linked SpaceApps' decisions under its Inbox (NousDock LinkedNousDecisions) | `src/ui/linked-decisions.tsx` at the Inbox's end; it had left the app with the old Decisions tab in 0.5.0, so the step-up was unreachable | Yes |
| 4 | Email-only password reset | no reset form in the app | n/a |

Server (e2a372ec54 and fac4b4917d, dev): the mail step-up routes (decide) and `GET /api/auth/password` (read) reach the Nous app of an ADMIN over its channel too; the step-up start route accepts the Nous app's session (ADMIN, the device's own) and the channel (scope decide);
Google's return goes to the Nous app's redirect. A paired phone opens the server's address in its browser, so Google needs the server
reachable there (WireGuard); otherwise the mailed link or the password. Previews (demo export, 412x915, `/inbox?state=step-up`):
`docs/previews/stepup-en-412x915.png`, `docs/previews/stepup-el-412x915.png`.

## 14/11/2026: Inbox list, Pane board fallback, Score rows per range (SpaceApp 38717eb601 + 68fdb34d60, on stable e50aba5656; operator nous_msg:eb36261e, nous_msg:cf45a823; Nous app 0.3.3)

Operator rule «σε όλα τα nous παντού» (memory 0513b2bb); rule nous_msg:6c7059de: no app release without them.

| # | SpaceApp | Nous app | Parity |
|---|---|---|---|
| 1 | 38717eb601: the Inbox count (bottom left) opens the queued inbox lines (NousInboxQueue.tsx, `GET /api/nous` `inboxItems`) | The header's Inbox count under the status opens `src/app/(views)/inbox.tsx` (no tab, as the dock's) | Yes |
| 2 | 38717eb601: the Pane board falls back to "Any wait" when the saved filter has 0 panes while others exist (NousPaneBoard.tsx) | `panes.tsx` `waits` | Yes |
| 3 | 38717eb601: the Rooms dock shows each CLI's logo | none | n/a (web Rooms dock) |
| 4 | 68fdb34d60: Score rows follow the range 24 h / 7 days / 30 days (NousScore.tsx, `NousScore.periods`) | `score.tsx` reads `periods[range]` and names its total; headline and graph stay 7 days' | Yes |
| 5 | 7/11 nous_msg:e9c06cd8: the oll4.com funding tab left the dock | the funding tab, its Settings › Tabs row and its view are removed | Yes |

Emulator (VM222, emulator-5554, lab 0.3.3 x86_64 build of 9632934 against a lab SpaceApp running stable 778936346f's build in memory; its Score
answers stable's real `nous-score` read, 14/11 05:30-05:41 UTC; screenshots in `~/agent-workspace/reports/20261114-nous-teleport-go/` on vm208):
- 1: the header's "Inbox 24" opens the 24 queued lines, as `GET /api/nous` `inboxItems` (01, 02).
- 4: 24 h shows "Over the last 24 hours: +150.6 pts" and Daily Nous errors −169 with no Daily tasks row; 7 days −446 and a Daily tasks row;
  30 days "+164.9", stable's own periods (03-05).
- 2: not reachable in the lab: without the summary model every pane reads "Waits on nothing", so no saved wait drops to 0 while others
  exist. Code only.
- Go to pane (nous_msg:8596b29a): the board's Go on a browser pane opens the live Teleport, DuckDuckGo in its mobile layout; a touch on its
  field, the phone keyboard and Enter give the results; swipes scroll (06-12). 2-4 frames/s while the page moves over the lab's ssh tunnel,
  none at rest.
- 0.3.2 bug 1: a preview with SpaceApp unreachable shows "SpaceApp could not be reached." and Try again; Try again loads it (13, 14).
- 0.3.2 bug 2 (files, not cache): code only; the build is not debuggable, so its storage cannot be listed. No crash in logcat.

## 14/11/2026: Needs you › a card unblocks its own plan, times its own ask, and Since then skips another plan's report (SpaceApp 4b41b93412 + 033f903614, dev; operator nous_msg:832a500e)

Operator rule «σε όλα τα nous παντού»; the operator: «Είναι λάθος το περιεχόμενο του needs you». `report.planId` is not in the vendored
contracts (a3d5a0b497), so `needs.tsx` adds it to `BoardPane` until the next sync. The plan page keeps its pane's cards, as the web's.

| # | SpaceApp (NousNeedsYou.tsx, NeedsYouCard.tsx) | Nous app (`src/lib/needs-logic.ts`, `src/app/(views)/needs.tsx`) | Parity |
|---|---|---|---|
| 1 | 4b41b93412: "Unblocks" lists only a plan the card names (`payload.planId`, item refs) or whose wait names the card (`namesPlan`), never the pane's other plans; the card's time, its place in the list and "Since then" start at its own ask (`needsYouAskedAt`: `payload.alertAt`, else `createdAt`) | `noticePlans` without the pane tie; `askedAt` for the row's `at`, the meta time and Since then | Yes: needs-logic.check.ts; emulator VM222 14/11 04:21 UTC, one card from a pane holding two plans (plan B asked 04:19:38 and again 04:20:43, then plan A reported): LAB32 shows `04:19 UTC` and Unblocks `TEST plan B · TEST plan A`, this build (x86_64 lab APK of df40052, sha256 9c47a1a7…) `04:20 UTC` and `TEST plan B` (~/agent-workspace/reports/20261114-nous-needs-you-own-plan/before.png, after.png, needs.json) |
| 2 | 033f903614: "Since then" skips a pane report whose `report.planId` is another plan than the card's `payload.planId` | `sinceReport(item, pane.report)` | Yes: needs-logic.check.ts; emulator VM222 14/11 04:21 UTC, same card: LAB32 shows Since then `04:20 UTC: TEST plan A moved on …`, this build shows no Since then (~/agent-workspace/reports/20261114-nous-needs-you-own-plan/before-texts.txt, after-texts.txt) |

## 13/11/2026: Marketing › installs by launcher --ref channel (SpaceApp 68ef830cf6 + dca91521d1, on stable; plan clipboard:UoygRDurSshE step 2.4)

Operator rule «σε όλα τα nous παντού». The fields are not in the vendored contracts (a3d5a0b497), so `nous-marketing.tsx` declares them
locally as it does `conversations`. No release for this alone.

| # | SpaceApp (NousMarketing.tsx) | Nous app (`src/ui/nous-marketing.tsx`) | Parity |
|---|---|---|---|
| 1 | "Visit to active install (history period)": `report.funnel` as bars (site views to active a second day) | The same heading and bars (`Bar`, top = the largest step), after Stats sources | Yes: previews on the 10 phones and both tablet orientations, English and Greek |
| 2 | "Installs by channel (--ref)": `report.funnelByRef`, one row per --ref code, "No channel" for `none`; started, completed, first CLI pane, active a second day | A `Section` with the same title, count and five-column `Table` (scrolls sideways on phones) | Yes: same previews, table opened |
| 3 | `SiteFunnel` (788d6a6121): `report.site` | Not in the app yet | No |

## 6/11/2026: Settings › Operations (stable 122de4d701 + c94082d547; operator nous_msg:7f3a38f5 / 5249d11d; brief asevt:nt6_Xeb2wwbw)

| # | SpaceApp (dock NousServerOperations.tsx; ~/agent-workspace/active/20261106-nous-ops/PORT-nous-app.md) | Nous app (`src/ui/server-operations.tsx`) | Parity |
|---|---|---|---|
| 1 | Promote, push to GitHub + Gitea, clean disk, clean worktrees, restart (browser-host / pane-hosts), each confirmed, ADMIN only | The same five rows and confirm texts, the state line from `GET /api/admin/server-ops` and `/api/admin/releases`, the answer below | Yes |
| 2 | Phone channel: ADMIN + decide + P-256 signature over `mobileAdminOpSigningInput(method, path, body ?? null)` | `adminOpSig` (mobile-link.ts) signs with the decide key; bodiless POSTs send no body; the input is pinned to SpaceApp's bytes in mobile-vectors.check.ts | Yes (needs a phone paired with decide; not tried on a real phone) |
| 3 | Hidden on public installs (404/403) and without decide | Hidden on 404/403 and on a pairing without decide | Yes |

## 6/11/2026: per provider only, one tab row, saved signatures (stable 5286d8d0d0, contracts a3d5a0b497; operator nous_msg:781819c5ba0440fbbee8682c; brief asevt:uSmuQNed-Sfw, Nous app 0.2.27)

Operator 5/11 18:15 UTC «Δεν θέλω στα tokens να εμφανίζει ξεχωριστούς λογαριασμούς μόνο ανα provider … σε μια στήλη όλα τα εικονίδια … να
αποθηκεύω μία ή περισσότερες υπογραφές … να επιλέξω ποια υπογραφή θα περάσει στο αρχείο». The rows below are also the checklist for the
SpaceApp Android port (Iris): the same server routes, the same words.

| # | SpaceApp (stable 5286d8d0d0) | Nous app 0.2.27 | Parity |
|---|---|---|---|
| 1 | Token usage: by process and by provider, no account rows | "By account" gone, also when an answer still carries `accounts`; the contract type comes from `@space/contracts/token-usage-breakdown` | Yes: sample data with 3 accounts shows only anthropic/openai/google (APK artifact:6MwBDrqeFUIP) |
| 1a | Low-quota line and cards per provider | `lowQuotaText` names the provider, never an account ("Codex: 3% left (weekly)"); the card's "Next back in …" has no account (`quota-logic.ts`, self-check) | Yes |
| 2 | Dock tabs | All Nous tabs on ONE row that scrolls sideways, the chosen tab kept in view, 44 pt targets (`nous-header.tsx`); about 8 show at once on a 411 dp (1440×3120) phone | Yes (one row, no wrap; the rest by scrolling): APK artifact:IHPz4oLm2bdR at 1440×3120 |
| 3 | Sign count: only PENDING requests that are not tests (`list(…, tests=false)`, migration 0301 cancelled the waiting tests) | The Sign tab shows the board's count, read again after each signing | Yes: 1 with one waiting request (APK artifact:IHPz4oLm2bdR), gone after signing (APK artifact:w9XRlQPXR2yO), against stable's own code (pane tools/mobile-test-server.mjs) |
| 4 | Signature library `GET/POST/PATCH/DELETE /api/signatures`, `GET /api/signatures/:id/image`; each a PNG in Agent Files › Signatures | Signature tab › My signatures: list with the default marked, Rename, Make default, Delete (confirm), New signature with an optional name; writes need the biometric step-up | Yes: two saved (APK artifact:DZcXneQnaX7b), renamed + default (artifact:uGcIs0eRLCka), delete confirm (artifact:k76JU_oFTYjq), one left (artifact:qE5zBE43Gdqx); Agent Files › Signatures had a PNG each, a delete removes it. A rename keeps the old PNG name (server side) |
| 4a | Sign with `signatureId` or `spotSignatures` (per spot, `drawn` = the one drawn now), `remember` | Picker of the saved ones + "Draw a new one", "Choose per spot" when a document has more than one spot, "Keep it in my signatures" switch | Yes: per spot (APK artifact:xdS1fJ10NT8i); the signed PDF has Full signature on page 1 (artifact:b6NGxaop0qGz) and Initials on page 3 (artifact:OwNsT_daROT_) |
| 4b | The old `/api/signature`, `/image` (one signature) | Not used any more (the phone channel never allowed them) | — |

## 5/11/2026: Quotas › Token usage per day, week and month (dev c14a6a8dfa, ticket q-20261105-104359-5a0a, plan clipboard:qH5emwVaV6yO; brief asevt:7AQMDfHnQYC-; categories dev 84c81a44c1, ticket q-20261105-130136-9741, brief asevt:0CyR2xfesyGH)

Operator 5/11 17:26 BKK «θελω να βλεπω στατιστικα ανα ημερα βδομαδα μηνα ποιες διαδικασίες καταναλώνουν περισσότερα tokens». Not on stable
yet: the app reads the same `GET /api/nous/token-usage?period=` and shows nothing while the server answers 404 (only what the installation
reports). The contract is copied into `src/lib/token-usage.ts` until stable carries it. No release for this alone.

| # | Dock / web (NousTokenUsage.tsx, c14a6a8dfa) | App (`src/ui/token-usage.tsx` at the end of Quotas) | Parity |
|---|---|---|---|
| 1 | Day / Week / Month chips (offered when Settings › History keeps that span), remembered | Same chips (`rangeFits` on History days), remembered (`tokenUsage.period`) | Yes |
| 2 | Graph per day in the Load style (LoadWave, top = the biggest day) | `LoadWave` with bounds 0..top | Yes |
| 3 | Total tokens, requests, $ value, ▲/▼ % against the same span before, input / cache re-read / output | Same lines and words (`token-usage.ts`, self-check) | Yes |
| 4 | By process (Nous turn kinds, panes with room/plan, copilots, tasks), by provider, by account: tokens, share bar, req, tokens/req, $ | Same rows, a thin share bar under each, detail line under it; biggest first as the server sorts | Yes |
| 4a | 84c81a44c1: By process shows categories only, never a room or pane name or id (App Studio, Freelance Copilot, CLI panes, Browser, Closed or removed panes, Nous · <kind> turns, (no project tag)); detail "N panes"; risers by category. The API groups them | The app shows the labels and detail the API sends, so it shows the categories with no app change; preview sample data rewritten to categories | Yes |
| 4b | 84c81a44c1: each row has name and value on one line, bar and detail full width below (`.nous-token-usage` in nous-load.css) | Already so since 076cf36 (`line` row, then `track` and `detail` full width); the name wraps to two lines instead of an ellipsis | Yes |
| 5 | Top risers against the span before, "Nothing grew." | Same list | Yes |
| 6 | Footer: Space Gateway request logs · days in the owner's zone · Updated | Same | Yes |
| 7 | Read every minute while Quotas is shown | Every minute while Quotas is focused and the app in front | Yes |
| 8 | Row tooltip with cache writes | No hover on a phone; the detail line shows the rest | Partly (no cache-write figure) |

## 5/11/2026: Resources shows only what this installation has (dev 520b8ba95c, stable 25c8dd25e1, plan clipboard:sJpyQIBFGszW steps 2-3; briefs asevt:-Jx0SHcLS1DS, asevt:das4xbojbBj3)

Operator rule «σε όλα τα nous παντού» (memory 0513b2bb). App 037b282 on master (after c30e025), shown in web previews only: no APK built and no release (the brief says no
Nous app version before this is in; the next release carries it). The web previews use sample answers, with no real accounts.

| # | Dock / web (520b8ba95c on dev) | App | Parity |
|---|---|---|---|
| 1 | `configuredApiProviders`: an API provider without a key (UNCONFIGURED) is not in this installation; `computeApiProviderMetrics` counts only the configured ones (1/2 → 1/1) | `configuredApiProviders` in `quota-logic.ts` (self-check), the Quotas list and its `apiTotals` read it; the "No key" row is gone | Yes: Mistral (no key) is gone, "API providers · 2/2 connected · $18.40" (web artifact:CBual-jzN4HV, 360 pt) |
| 2 | NousQuotas: the API providers header and list only when a provider has a key | Same; "No API providers configured." removed | Yes (artifact:CBual-jzN4HV; empty install below) |
| 3 | NousQuotas: one empty state for a clean install, "No AI accounts or API keys are connected in this installation yet." (instead of "No AI accounts reported yet.") | Same words, with Greek; shown when there is no provider card, no API key and no Copilot/Kimi account | Yes: artifact:tlyI-o1Iz4oA (360), artifact:4WyH-EkrBJwp (412), artifact:bH5L6qXskU0v (402), artifact:_eF0MjUuGOpN (440) |
| 4 | Rail quota tile: only pools this installation has (`list.data.length`), the tile only when a pool exists | `quotaPools` leaves out a provider with no account (self-check); the Quotas "AI quota left" card shows only when a pool exists; the header's Quotas % already shows only with a pool | Yes: "the least of 3 pools" with three pools (artifact:GiqPehvXXACm); no card and no % on an empty install (artifact:tlyI-o1Iz4oA) |
| 5 | Accounts & quotas: a runtime switched off (CLI_RUNTIME_DISABLED / CODEX_MASTER_DISABLED) is absent, not a failure; a real failure still shows | The app's own Copilot and Kimi Code cards (pane account menus' balance): shown for an account or a real failure; a 409 CLI_RUNTIME_DISABLED or no account means no card (`installedBalance`, `nous-store.tsx` `reason`) | Yes: Copilot (1 account) is shown, Kimi Code (switched off) is not (artifact:CBual-jzN4HV) |
| 6 | Views 12 → 8, provider tabs only for present providers, the Agents Dashboard below the title bar | The app has no Resources views, provider tabs or Agents Dashboard | Not applicable |
| 7 | eb62a639e2 (q-20261105-054104-fe38): the provider card's availability ring keeps its 44 px chart size (web CSS) | The app draws no ring (bars and a count badge) | Not applicable |
| 8 | 5fa33a10a5: a failed Anthropic bill read without an Admin key is UNCONFIGURED, so the Claude API card stays hidden on a clean install | Server side; the app hides UNCONFIGURED (`configuredApiProviders`, row 1) | Yes, follows the server |

Shipped in 0.2.26 with the Sentry crash reports (brief asevt:FPtHkAO_gar5: "ship both in the next Nous app version together").

## 4/11/2026: R73 Updates and program use (SpaceApp ccf142dc6e, on stable; brief asevt:HRiEd_gL3LBf, plan clipboard:1NF6u6gcCwtj step 4)

Operator 4/11 15:04 / 15:09 BKK (nous_msg:0bbd988a, 31067224). App 6bb0716, test build only (no release, rule b5146b7c). Contracts and Greek from stable.

| # | Dock (ccf142dc6e) | App | Parity |
|---|---|---|---|
| 1 | Nous › Me: Updates between Done and Requests (`NousUpdates.tsx`, tab `updates`, Megaphone), unread count on the chip | `src/app/(views)/updates.tsx`, tab between Done and Requests (bullhorn icon), count = OPEN updates (`nous-header.tsx`) | Yes |
| 2 | Feed: NOUS `OPERATOR_UPDATE` notices with a valid `operatorUpdatePayloadSchema`, every page, newest first, read ones stay | `api.operatorUpdates` (the Done paging loop, shared), `isUpdate` in `nous-store.tsx` | Yes |
| 3 | Card: New/Seen, time, title, body; "Full report" opens the report and its links only on a tap; "Mark read" per unread entry | Same; links through the "Open host?" confirm (MASVS PLATFORM-3); report and body under Hide sensitive data | Yes |
| 4 | A click on an update's toast or pop-up opens Updates (`requestUpdatesView`) and marks it read | A local notification of a card whose link target is `updates` opens `/updates` and marks it read (`notify-logic.ts`, check) | Yes |
| 5 | Program card: What it is / How we use it first; both searched | `nous-programs.tsx` facts first, `programs-logic.ts` search (check) | Yes |
| 6 | Settings › dock tabs switch `updates` | The app has no tab switches (every tab shows) | n/a |
| 7 | Server: reports, required fields, duplicate guard, backfill, `space_operator_update` | Server only | n/a |

Seen: with Updates the header has 17 tabs (18 with Task runs) in three rows of six, as with Task runs before; on a 360 pt phone the chosen
tab's name is cut ("Upd…"), as "Job applicat…" already was; its full name stays in its accessibility label. APK proof: x86_64 R8 lab build of 6bb0716 (`builds/apks/nous-r73-6bb0716-lab.apk`, cleartext and capture mode only in that
build) on VM 222, signed in to a read-only replay of the operator's stable snapshot of 4/11 10:4x UTC (18 real updates, all read on the dock): Updates
between Done and Requests, the operator's Greek titles and bodies, Full report on each (APK artifact:Nv749ElOZLKp, operator data); a tap opened the full
report. Web previews of the samples (unread count, Mark read, an opened report with its link, a program card with What it is / How we use it):
artifact:XrvNIaB7HkAp, artifact:j63lYDNGxnFX, artifact:dHeeOzZDwXrZ, artifact:N9xUyn7XXqqT.
Re-proof for the duplicate brief asevt:lb6b-JewkSgW (4/11 11:38 UTC, same APK, fresh read-only snapshot, 18 updates): artifact:k3DrwQuWOhy9;
web: artifact:ljFs7biM-h0U (unread count), artifact:Qd0MKB5D6iVw (report open), artifact:v0Y3DHxOd--u (What it is / How we use it).
On the installed build (brief asevt:hsuxzbeC-fQx, same APK sha256 15128edb…, 4/11 12:20 UTC, operator data): collapsed artifact:_cHDsvZiRzwj;
Help Scout opened by a tap, report artifact:w9dYiETHkdoG and its link artifact:usitG7BMZcvB; Sentry for Startups opened, What it is / How we use it
first artifact:xOHfLJ-8dvtU (tapped screens filed with pane tools/apk-file-shot.mjs, the proof script's upload). VM 222 stopped.

## 4/11/2026: operator asks for the Nous app since 0.2.22, checked before 0.2.24 (brief asevt:PUbdO6FQPoFF)

Every operator message in nous_messages since 0.2.22 (2/11 18:59 UTC, 107 messages) that touches the Nous dock or app, with whether the
app has it. "No" rows are in 0.2.24.

| Ask (nous_msg, UTC) | What he asked | Dock | App |
|---|---|---|---|
| 15e7b144 (3/11 05:36) | remove the Needs you filters | f8b8617cab | yes (139e64b) |
| 7b522b66, 491b5130, 8ca90d9a, 04ad4f4f (3/11 05:40-12:30) | no wrong focus; info opens on select | 0896e3e292 | yes (closed cards, nothing moves without his tap) |
| fffddec1 (3/11 05:43) | calendar view, better UI | Appointments pane List/Week/Month (5ca0536af6) | n/a: SpaceApp's Appointments pane (attachment shows the pane "Nik"), not Nous |
| 40a252b1 (3/11 05:51) | filters keep the last choice, on every Nous tab | 014f30d5f2 | partly: every tab but Jobs and Crypto. **No → 0.2.24**: Jobs (`jobs.filter`) and Crypto (`crypto.filter`) remember theirs |
| 33855799 (3/11 09:51) | Nous card Appointments: date and time per Settings | 279c1d4b30 (zone, 12/24 h, date pattern) | **No → 0.2.24**: the card showed the phone's zone and "4 Nov 12:00 GMT+7"; now "Wed, 04/11/2026 12:00" from Settings › Date & time (`settingsDateClock`, `when.check.ts`) |
| db9428f0 (3/11 10:30) | dock redesign | dock only | n/a |
| f2bf6960 (3/11 11:30) | updates always in the app's updates | process | yes (every release in Agent Files › Apps/Android) |
| f4744db5 (3/11 13:09) | Startup tab | yes | yes |
| 3a782871 (3/11 14:41) | program benefit lines and tiers | c91b7c41c2 | yes (df18205) |
| e39eba86 (3/11 15:01) | maximized Load/Pane board gutter | c684f83fee | n/a (web stage only) |
| 02714c13, b8e6f13c (3/11 15:24-15:27) | Eleven under the OpenAI umbrella | server data | yes (group by parent) |
| e7349940 (3/11 15:33) | Jobs and Crypto tabs | yes | yes |
| c85c7a41 (3/11 15:36) | programs: Money & credits filter | 6b60331518 | yes |
| 7c5ae4e4 (3/11 15:42) | quota icon: the pool with least room, no APIs | 6dc3e9577d | yes (55d75ca) |
| 44e3fd48, 5e5d7526, c9ec2d1a (4/11 00:11-00:20) | Score precached; negative points for goals, jobs, crypto | f8c94abb9d, 3bdf84a232, e6f70b4107 | yes for the score itself (server; the Overview line shows its total); the per-variable tiles are the dock's Score tab, in the app since 0.2.26 (4d9f93d) |
| b9829c8e (4/11 00:38) | back to Claude when it recovers; show the real model, never "Auto" | dbf7429c09 (on stable 1556cbb224) | the failback is the server's. Header and per-answer model: yes (605a1ee). **Settings: No → 0.2.24**: the Nous card's Model and the Provider and models row showed the configured "Auto: best model, Gateway order · high"; now `executionLabel` (the turn's model, or "Waiting for the first model response"), `modelLabel` removed |

The other messages are not about the dock or the app (mail labels, servers, Reddit, job runs, plans).

## 4/11/2026: release 0.2.23 proven on the installed release APK (brief asevt:MgU-MsHznO2B)

Release-signed universal APK (arm64-v8a + x86_64) of 5d42228 (e8e74e6 + version bump), signer fd4581c0 (kept key), sha256 066d7c5b...,
installed on VM 222 and signed in over HTTPS (Let's Encrypt, temporary A record) to a read-only replay of the operator's stable snapshot (4/11 02:59 UTC),
pushes sent by SpaceApp's own FCM sender. Items 1-4 of 4/11 hold on the release: buttons by place (HERE «Τα έπαιξα, όλα καλά» + Answer, PANE
none), Answer with text reached `POST .../answer`, a push to the closed app posted its own card with buttons, a tap opens the card first and
open (warm and cold), read sent, no pane. Published as Agent Files › Apps/Android/Nous-Android-0.2.23.apk (artifact:6pGOTB3CkHzk), the same file.
Seen: a READ card (readAt set) gets only Expo's bare copy (newPosts skips read cards, as designed); after sign-in the This phone switch can show
off for ~10 s on the 2 GB emulator while push is already on; the emulator's SystemUI keeps a replied notification's row after the app cancels it.

## 4/11/2026: Needs you push on the phone, proven over FCM (plan clipboard:ytwWl09xNH0Z step 4, brief asevt:AmFHESNi7TV3)

Lab: VM 222's emulator (Android 14, Google Play system image, Play services 26.40.32, no Google account) got an FCM token (142 chars) for the
test APK (0.2.22/222, x86_64, no version bump). The pushes are SpaceApp's own: `apps/api` `notifications/fcm.js` with its service account
(project spaceapp-mobile), the data exactly as `service.ts` `sendPush` builds it, for his real cards from the stable snapshot of 3/11 22:56 UTC
replayed over HTTPS (`tools/replay-server.mjs`, `tools/fcm-push.mjs`). A card is "raised" by holding it back from the replay until the app had
its first look, then putting it back and pushing.

| # | Dock / design §3.6 | App | Parity |
|---|---|---|---|
| 1 | Push buttons by place: off Space Done / There is a problem (with words), here the recommended + Answer, in a pane none | `cardActions` (notify-logic.ts, self-check): the same; the recommended only when answering it carries no risk (`needsYouAskRisk` NONE), an approval (COPILOT_DECISION) none; words in his interface language, the answers in the card's | Yes: his HERE card «oll4.com invite v2» shows «Τα έπαιξα, όλα καλά» + «Answer» (uiLanguage en), his PANE card (CAPTCHA, browser handoff) none: APK artifact:BR-EClWI9d7k. Off Space: none of his cards is (self-check; web artifact:9RZUiKBt7Urm, artifact:HNgqaI44zICa) |
| 2 | Answered from the notification, as the card answers (`POST /api/notifications/:id/answer`, an option the ask lists, else his words) | same; fixed: the background task gets a local notification's data as `dataString`, so every shade answer (also a decision's Decline/Reply) did nothing | Yes: «Answer» with text → `POST …/notification:5e5a…/answer {"text":"lab test from the notification"}`, the notification closed (the reply field: APK artifact:PhBiWev28fsq) |
| 3 | A push about another pane's card | the app reads it (`GET /api/notifications/:id`) and posts it with its buttons; Expo's bare copy goes | Yes |
| 4 | A push to a closed phone | fixed: entry `index.ts` defines the tasks before the router (headless, no route loads: "No task registered for key expo-task-manager", only Expo's bare copy showed; the 15-minute check never ran closed either) | Yes: closed app woken, task ran, his PANE card read by id and posted, Expo's copy gone: APK artifact:iVjTN5VTcXAJ |
| 5 | Tap on the body opens the card in Needs you, never the pane; `/pane/<id>?card=` only from a PANE card's Go | same; the tapped card now comes first and open (scrolling to it in its group missed on a cold start) | Yes: warm APK artifact:Pezq9wZadZNZ, cold APK artifact:UAPixzH8IuTN; read sent, no pane request |

Seen, not changed: the first load after sign-in keeps the main thread busy for many seconds on the 2.5 GB emulator (two ANR dialogs during
swipes; one background ANR kill); a push wake also reads the 10 Agent Files pages for the update check; headless requests carry no
X-Space-Client header; a periodic check that posts a card before its push leaves Expo's bare copy too.

## 3/11/2026: Job applications and its phone fix (d2ea450350, c9130eff88, f103d6f9c7, on stable aa6ad7aff2; brief asevt:NCSKkOtEy1U9)

| # | Web | App | Parity |
|---|---|---|---|
| 1 | Job applications tab (NousJobs.tsx): funnel, pending tests and interviews, by platform, by week, not sent, unmatched mails, filters with counts, search, rows that open their company's mails and the copilot's events | Jobs tab after oll4.com funding (`src/ui/nous-jobs.tsx`, `jobs-logic.ts`, self-check); tables scroll sideways inside their section | Yes |
| 2 | Below 40rem the note goes under its bar, after the rules it overrides, so number and note stay inside a 412 px phone | always that layout (a phone): label, bar, number, the note under the bar | Yes (APK on his stable data: 3,404 / 1,297, nothing cut) |
| 3 | One stage per step mailed several times; a merged step keeps its known date (698b8313d7, e5bae2cefe) | server's report (`GET /api/nous/job-report`); the app computes no stage | Yes (server) |
| 4 | Crypto tab (NousCrypto.tsx): final table, counts by result, reason groups that filter, by category, its notes, filters, search, methods with registry facts and source files; reason groups fixed on stable 94db0aa607 | Crypto tab after Jobs (f950c01, `src/ui/nous-crypto.tsx`, `crypto-logic.ts`, self-check), the same funnel layout; verdicts, categories and reason groups are the server's | Yes (APK on his stable data 22:23Z: 189 rows, 177 methods, 12 second checks, 127 failed or skipped, reasons 9 and 7) |
| 5 | Paired phone (channel) | the channel lists no job-report or crypto-report route yet | Lacks |

## 3/11/2026: AI quota, the pool with the least room (6dc3e9577d, on stable 541946e42d; brief asevt:Yb-3QsaZLjn7)

| # | Web (6dc3e9577d) | App | Parity |
|---|---|---|---|
| 1 | `windowShare` counts only the accounts that report a window (an account without a 5h window at its weekly); a pool is null only when none reports | `quotaPools` in `quota-logic.ts`, same weights (Codex plan, Antigravity tier); check: an Antigravity account without the Gemini group still counts | Yes |
| 2 | Claude Max: Claude Code profiles + the gateway's pool, each once (`claudeSubscriptionAccounts`); `lowQuotaText` uses it | same function; `lowQuotaText` uses it | Yes |
| 3 | Rail tile: tag and % of the least-room pool, tone red ≤5 % / amber ≤20 % / red when any window is under 5 %; API budgets never | Quotas tab chip «CLAUDE 19%» (only «19%» with seven tabs to a row; none on Quotas itself, the card below shows it), same tones | Yes |
| 4 | Tooltip: «AI quota left: …, the least of N pools» + every pool's 5h / week with next reset, what is partial, «No data (reason)» | «AI quota left» card at the top of Quotas with the same lines (next reset as the cards' «in 3h 14m» / «Thu 11:38») | Yes |
| 5 | Codex «off in Settings» and the load balancer's fallback % (environment) | the app does not read the environment | Lacks |

## 4/11/2026: Needs you / Nous focus against stable a47506d216 (plan clipboard:ytwWl09xNH0Z step 4, brief asevt:KyKrh11QNRQy)

The redesign below (dev dd375c4698) is in the app since 0.2.23. Stable's Needs you changes after it, row by row:

| Stable | What changed | The app | Same |
|---|---|---|---|
| a015016879 | A card put off with Later stays out of the window when a late copy of the same alert lands; an alert again (new `alertAt`) shows it | the window offers each alert once (`alertKey` in needs-logic.ts, checked); before, a card that alerted again never came back into the window | Yes (this commit) |
| 2cdcbd19cd | Card layout over the kept `.nous-decision` CSS | web CSS only | n/a |
| 91741857f5 | Files a card names open their Agent File in the window | the app has no Agent File mentions anywhere yet: a separate port (nous_msg:8e7e6c25) | No (not this brief) |
| ab55d2861d | Push level per device (HANDS/NOUS/ALL) | not in the app: a separate port (N2/R6) | No (not this brief) |
| 0896e3e292 | No auto focus: only his click moves the screen | the app navigates only on his tap of a notification (`useLastNotificationResponse`) or a Go press; a new card shows only in the window | Yes |

Fresh web previews: Needs you artifact:ZcoXJ5b4AzRs, artifact:YtkbTR2AwdLE, artifact:4DfDWwM4KOox; the window artifact:0Fz2oihU5-qy, artifact:8a4u6Xr5QWZB.

## 3/11/2026: Needs you redesign (dev dd375c4698, brief asevt:d_UOsnYaLYsp)

Plan clipboard:ytwWl09xNH0Z step 4; spec and mockups in agent-workspace/active/20261103-needs-you-redesign (approved by the operator 3/11 ~19:53
BKK). Contracts and Greek from stable 541946e42d (holds dd375c4698); `needs-you-place` added to the vendored value modules.

| # | Dock / web (dd375c4698) | App | Parity |
|---|---|---|---|
| 1 | `needsYouPlace` / `needsYouGroup` / `NEEDS_YOU_GROUPS` (contracts) decide where the work is: off Space, here, in a pane | the same functions, vendored; `needs-logic.check.ts` checks a phone card OFF_SPACE, an own-options question on a TERMINAL pane HERE, a handoff PANE, a review APPROVALS | Yes |
| 2 | Closed card: title (2 lines), one line kind · due · source · room / pane · time, ONE answer, Details | same (`NeedsYouCard`); the one answer: code field, Go to pane (PANE), Review and approve (opens), the recommended option, else Answer | Yes |
| 3 | OFF_SPACE: «Το έκανα, όλα καλά» (recommended) / «Υπάρχει πρόβλημα» + «Τι πήγε στραβά;», sent as `{option}` only when the ask lists it, else as his words; never a Go | same | Yes |
| 4 | Details in a fixed order: what it needs, steps (5, then "N more steps"), Mail, Page, Site, Unblocks, Deadline, Links, Since then, previews, what Nous checked (folded, remembered), answers, field, footer | same order; opens in place in the list (the brief allows a sheet or in place), answers full width | Yes (in place, not a sheet) |
| 5 | Footer: Open the mail / Open the page / Go to pane (HERE only), Show original, It no longer needs me | same; Open the mail opens the thread in Gmail (the app has no mail view), Open the page the page, Go to pane the pane without `?card=` | Yes |
| 6 | List: groups Off Space, Questions (with Nous's decisions), Approvals, In a pane; nearest deadline then newest; one open at a time; "N due today · N wait for you" | same | Yes |
| 7 | Small window (peek) instead of the banner: newest card, "N more wait for you · Open Needs you", 20 s then the counter, × Later (read), never focused, waits while he types | same, above the message field on every Nous tab but Needs you; waits while the keyboard is up; nothing navigates | Yes |
| 8 | A notification's click opens the card in Needs you, never the pane | a tap opens `/needs?card=<id>` (the card open, scrolled to); was `/pane/<id>?card=` | Yes |
| 9 | `/pane/<id>?card=` only from a PANE card's Go; R27-2 Go now sent only on that tap | same | Yes |
| 10 | Pane visit: a closed bar (Back to Nous, the card closed, × Stay here), no way back by itself; Done once the card is answered | the pane screen's "Why you are here" is that bar: Back to Nous fills and «✓ Έγινε» shows once the card is no longer waiting | Yes |
| 11 | Push buttons by place (off Space: Done / Problem with Reply; here: the recommended + Reply; pane: none), answered from the notification | `cardActions` (see 4/11/2026 above) | Yes (4/11/2026, FCM on the lab) |

## 3/11/2026: nothing moves the screen without his tap; no Go where Space has nothing to do (stable 0896e3e292, brief asevt:C78G4O7R4qaK)

Operator 3/11 19:25 BKK «γιατι μου ηρθε το focus να παω που??? αφου απλα το κινητου μου επρεπε να ελενξω!!!» and 19:30 BKK (a phone-only update
card had gone by itself to another room's Google Calendar). Ported from the App Studio pane of SpaceApp Android (pane:M0fEApNLtfdQ), which
takes `needs.tsx` and `el/needs.ts` from here unchanged; contracts vendored from stable 0896e3e292.

| # | Dock / web (0896e3e292) | App | Parity |
|---|---|---|---|
| 1 | NousFocus: no auto-go, no auto-back; only his Go click moves the screen | the app never navigates on its own for a card: a pane opens only from Go now / Go to pane or a notification he taps | Yes (nothing to remove: the app had no focus banner) |
| 2 | A NOUS or AGENT card with no `url:`/`tab:`/`thread:` target, no `browserPage` and a pane that is not a browser, copilot browser or VM (`needsYouHasPlace`, the server's `payload.paneMode`) offers no Go now and no Go to pane; its Go now answer becomes «Το έκανα, όλα καλά» / «Υπάρχει πρόβλημα» (`NEEDS_YOU_DONE_ANSWERS`), sent as his words (`POST /api/notifications/:id/answer`, with the typed note after a colon), no Always answer | same (`needs.tsx`, contracts `needsYouHasPlace` with the board pane's mode) | Yes |
| 3 | Go appears only for real hands work in a pane, and only on his tap | a card with a place keeps Go now and Go to pane | Yes |

APK proof (an off-Space card on the lab emulator) is written for the device owner; the web previews show the card.

## 2/11/2026: account facts never reach the operator (dev 71805a8c56, brief asevt:J-CoLeJDMvuD)

Operator 2/11 09:49 BKK «γιατι βλεπω ολα αυτα τα εμαιλ!!». Dev only. Seen in the APK on the real Ivy card (452531708d, Google Workspace
olla.example) and the open partner decision (6e9572b4) of a read-only snapshot of stable, before (0877291) and after (e42ebdd).

| # | Dock (71805a8c56) | App | Parity |
|---|---|---|---|
| 1 | `decisionMarkdown` drops the account facts (Vault logins, Sign-ins for, Connected Google accounts) through contracts `withoutAccountFacts`; the mail facts stay as list items | same (`ui-language.ts`, contracts synced from dev d3a00371f1) | Yes |
| 2 | Needs you cards: the API strips stored bodies on read (`fromRow`), so a card's translation no longer matches and the clean original shows until the server translates it again | the card strips its own body before `needsYouTranslation`, so a stable that still sends the facts reads the same; answers are signed over the server's own body | Yes. On stable until dev ships, such a card shows its original (Ivy's is Greek) |
| 3 | (server) pane board cards, decisions and phone pushes carry the stripped bodies | pane rows and the phone's own notifications strip them too | Yes |

## 1/11/2026: Space ids on a card read as what they name (dev 70c07280e6, brief asevt:GS1KA2qSsQLV)

Dev only (q-20261101-182428-c876, not on stable yet). Seen in the APK on the real Dana card (9e39e296) of a read-only snapshot of stable.

| # | Dock (70c07280e6) | App | Parity |
|---|---|---|---|
| 1 | `labelIds(text, language)` (needs-you-ids.ts): Space's record ids read as what they name in the operator's language (flq: «ερώτηση freelance», mailrev:, clipboard:, …; qm:/pct: → VM/CT N); a word that already names the id keeps the sentence and the id goes; "(pane:…)" after a name goes; tickets, code spans, links and unknown prefixes stay | `src/lib/needs-ids.ts`, a copy of the dock's file; its test as `needs-ids.check.ts` | Yes |
| 2 | The card's question, body (Why, Steps, links, What Nous checked) and Since then go through it, translated or not; Show original shows the ids as written and appears when the ids changed the body, also without a translation | the same on the Needs you card (`named()` before `cardParts`), on Needs you and on a plan's screen | Yes |
| 3 | Since then: the pane board's line written since the report, when it is in the operator's language (else the report's words) | same rule (`pane.summary`, the board's `settings.language`); a board without settings shows the report | Yes |
| 4 | Toasts of a translated card read the translation (NotificationToastHost) | the app has no in-app toasts; its phone notifications post Nous's own open cards and decisions, not needs-you cards (notify-logic.ts) | Not ported (no such surface) |

## 1/11/2026: real cards read once and in Greek (dev d045fa4df1, brief asevt:icy68eUpuZt3)

Dev only (not on stable yet). The server half (translate.ts keyed by place, pane-reports.ts `NEEDS_YOU_QUESTION_MORE`) reaches the app
through the API; the app ports what the operator sees. Guards: the commit's own cases (Dana and Finn old layout, decision 6e9572b4) in
`needs-logic.check.ts` and `ui-language.check.ts`. Seen on a read-only snapshot of stable (1/11 21:3x UTC) with the real cards 9e39e296
(Dana), 232928ba (Finn), a1346c26 (Hugo) and decision 6e9572b4, web preview and the lab emulator.

| # | Dock (d045fa4df1) | App | Parity |
|---|---|---|---|
| 1 | NousNeedsYou.tsx: an agent card in the old layout (a clipped summary the report repeats, `Needs:`, `Options:`, `Report:`) says its ask and its Why once: the repeats and labels go (the translation's lines at the same places too), the `Needs:` line is the heading; a question ending with `NEEDS_YOU_QUESTION_MORE` takes the rest of its numbered list as the heading | `cardParts` (needs-logic.ts) is the dock's code line for line; `QUESTION_MORE` is a local copy of the contracts constant until the contracts are synced from a stable that has it | Yes. Finn's real card has a 9-item list, so its heading is long, as on the dock |
| 2 | NousDock.tsx: on a decision, "Checked first" folds like a card's (What Nous checked); Show everything keeps it in place; the action line in the operator's language, the text it sends as written | decision card (Needs you and Decisions): `splitChecked` and a folded "Τι έλεγξε ο Nous" (remembered per decision); `describeAction` takes the app's `t`; Everything unchanged (whole body) | Yes |
| 3 | ui-language.ts: six EL strings for the action line | `scripts/sync-ui-text.mjs d045fa4df1` (SpaceApp's whole Greek table at that commit) | Yes |

## 1/11/2026: artifacts on Needs you and Space's facts on a decision (brief asevt:atOevtNG05sq)

Both commits are on dev only (not on stable yet); checked against their diffs. Operator rule «σε όλα τα nous παντού».

| # | Dock (commit) | App | Parity |
|---|---|---|---|
| 1 | R23-3: a Needs you card whose question, body or options name `artifact:<id>` shows each one above its answers (image, video muted with controls, else a link), captioned with the option that names it, else the id (4a6a2e4650) | `namedArtifacts` (needs-logic.ts, self-check) with the same pattern as contracts `artifactIdsIn`; `ArtifactPreview` reads `/api/artifacts/:id/metadata`: image (not SVG) as a picture, video paused and muted with native controls, else a button that opens the Agent Files preview; caption = the option's shown (translated) label, else the id; Hide sensitive data covers the artifact and its caption | Yes. `artifactIdsIn` is a local copy until the contracts are synced from a stable that has it |
| 2 | Space's account and mail facts on a Nous decision (Vault logins, Sign-ins, Connected Google accounts, Mail from/with … in N days) one line each, in the operator's language (78a190f367) | `decisionMarkdown` (ui-language.ts, self-check with the dock's cases): each fact line becomes its own list item, translated through the app's server-line table; decision card (inline and Everything) | Yes |

Preview: part 2 on a read-only snapshot of stable with `uiLanguage: el` (a decision with all four facts); part 1 on the lab emulator with a
sample card (fixture: two images, a video and a Markdown file) served by tools/replay-server.mjs, since no real card names an artifact yet.

## 1/11/2026: Needs you in the operator's language, explained once (brief asevt:wo9unZd80wf2)

Checked against `apps/web/src/features/nous/NousNeedsYou.tsx` on stable (33b60a668d parts 1-2, 5717a10290 part 3; both promoted). The app
reads the same field the API serves, so there is no second translation path. Preview: web export against a read-only snapshot of stable with
the operator's `uiLanguage: el` (tools/snapshot-api.mjs, 1/11 18:0x UTC; 19 of the 20 waiting cards carried `payload.translated`).

| # | Dock (commit) | App | Parity |
|---|---|---|---|
| 1 | Cards in the operator's language: the server translates a card when it is raised, and older cards (raised before the language was chosen, or whose translation failed) when Needs you is read; the dock shows `needsYouTranslation(item, language)` for title, question, body and options, with Show original / Show translation (33b60a668d) | the same contracts function on the same `payload.translated` (vendored contracts), same fields, same toggle; source labels and Space's own words through the app's Greek tables as before | Yes |
| 2 | Explained once: question; Why; Unblocks and Deadline (the earliest due plan); Links; Steps (one run of numbered lines, `Step`/`Βήμα`); What Nous checked folded; time beside room and pane; no title line (33b60a668d) | same order and rules (`needs-logic.ts` `cardParts`, `splitSteps`; self-check); Unblocks are the plans the Plan filter ties to the card | Yes. Not ported: the dock's Mail / Page / Site facts (it reads the mail thread and page; the app makes no such reads) and its Markdown in Why/Steps (the app shows them as text with their line breaks) |
| 3 | A card whose original body (before `\n\nChecked first:\n`) starts with the ask's question (a clipped copilot or Space question): the heading is that whole first line and the rest is the why; else the heading is the question (5717a10290) | same rule on the original text, also when the translation is shown (`cardParts`; self-check with a clipped Security Copilot question in English and Greek) | Yes |

Seen in the preview: Job Copilot cards' bodies start with "Needs you: <question>", so the question shows in the heading and again in Why, the
same in the dock (the rule only matches a body that starts with the question). Outside this brief: the dock's "Always answer like this" and
"Last try failed" are not in the app yet.

## 31/10/2026: every list, its route and filter (brief asevt:jr5JA26dwoBb)

Checked 31/10/2026 against `apps/web/src/features/nous` on stable (promote 16b5a50b6e). A row is in parity when the app reads the same
route with the same filter, shows the same records and counts the same badge. "Fixed in 0.2.11" rows were gaps until then.

| Tab / list | Web route and filter | App route and filter | Badge (web = app) | Parity |
|---|---|---|---|---|
| Done | `GET /api/notifications?status=ALL&source=NOUS&kind=REQUEST_DONE&limit=200` (paged with `before`), kept: status OPEN or READ and a complete REQUEST_DONE payload (NousDone.tsx `visible`) | same route, same pages, same filter (`nous-store.tsx` `isDone`) | OPEN + READ shown | Yes. Got it: `POST /api/notifications/:id/ack`, same as the web; the card leaves at once since 0.2.11 (before, after the board refresh) |
| Needs you | `GET /api/notifications?status=NEEDS_YOU&limit=200` (server: OPEN or READ needs-you on a pane still open) **plus Nous's OPEN decisions**, newest first; filters Room, Pane, Source, Kind, Plan with counts and Clear | same route, plus OPEN decisions from `GET /api/nous/decisions`, same filters (`needs-logic.ts`, ported) | needs-you + open decisions | Fixed in 0.2.11 (before: no decisions, no filters, badge without decisions) |
| Requests | `GET /api/nous/requests?before=&status=` → `requests, hasMore, counts`; status filter with a count per status | same route and query; Status filter with counts | none | Fixed in 0.2.11 (before: no filter). The app lists oldest → newest like the conversation (operator 31/10 09:55) |
| Decisions | `GET /api/nous/decisions`, filtered by category/status on the client | same | OPEN decisions | Yes |
| Task runs (ADMIN) | `GET /api/tasks/runs?before=&status=&taskId=` → `runs, hasMore, counts, tasks` (NousTaskRuns.tsx), Status and Task filters with counts, read every 20 s | same route and filters, Load earlier runs, tap a task to filter; 404 "Task runs need a newer SpaceApp.", 403 "Task runs are for the ADMIN role." | none | Yes since 0.2.16 |
| Goals | `GET /api/nous/goals`; percent and bar only when `goal.limit` (DATE or TARGET), with a Limit row; Work history `GET /api/nous/goals/:id/history` | same (no percent anywhere without a limit) | active goals | Yes since 0.2.16 |
| History period | Settings > Personal > History: `history.periodDays` 7/14/30/60/90, `PATCH /api/user-settings`; range pickers no longer than it | Settings > History, read from `/api/auth/me` settings, same write; Load ranges no longer than it | — | Yes since 0.2.17 |
| Shared | `GET /api/nous/shared-files` | same | files listed | Yes |
| Nous cards (conversation) | notification store: `GET /api/notifications?status=ALL&limit=100` + pending; Nous cards OPEN | `GET /api/notifications?status=OPEN&source=NOUS&limit=100` | none | Yes for what shows (open Nous cards) |
| Overview / Plans / Live stats | `GET /api/nous/overview` (`plans`, `needsHands`, `panes`, `planHolds`) | same | Panes: overdue panes | Yes; the app orders plans running → waits on you → the rest (operator 31/10 15:57, app only) |
| Panes | `GET /api/nous/pane-board` | same | overdue panes | Yes |
| Goals | `GET /api/nous/goals` | same | active goals | Yes |
| Quotas | AI Quota widget admin routes (`/api/admin/*-usage-accounts`, `/api/admin/api-provider-accounts`), Copilot/Kimi `/api/cli/runtimes/:id/account-balance` | same | red icon under 5 % | Yes since 0.2.11: share left at the reset per provider (`quotaLeftAtReset`), red Quotas tab under 5 % (`lowQuotaText`), Copilot/Kimi unknown with the server's reason |
| Load | `GET /api/nous/load?range=1h\|24h\|7d\|30d` (NousLoad, stable 31/10) | same | none | Yes since 0.2.11 |

0.2.11 was checked against a read-only snapshot of the operator's live answers (App Studio pane P0SdxtiCR4wU, parity.md there, row by
row with the commits since 0.2.6) and on the lab emulator with the APK itself.

The sections below are the first check (27/10); their gaps are closed unless the table above says otherwise.

Plan clipboard:3ehZgZQhxvio, step 1 (2026-10-27). Compared against `/srv/space` at `b23bf56e61` (stable, read only):
`apps/web/src/features/nous/` (NousDock, NousNeedsYou, NousGoals, NousPlanMap, NousFiles, NousLiveStats, NousPaneBoard) and
`apps/mobile` (SpaceApp Android 0.1.24). App state compared: `0.1.0`, commit `3fb531f`.

Legend: **Has** = in the app and matching; **Differs** = in the app, not like the dock; **Lacks** = missing.

## 1. The dock's views (tabs, order, labels)

The dock is one header (brain, "Nous", model · effort, status line, "Work on my behalf" switch, the view's actions) over one row
of icon tabs; the chosen tab shows its name. Order and labels (`NousDock.tsx:287-292`):

| # | Tab | Count badge | App today |
|---|---|---|---|
| 1 | Conversation | — | Differs: bottom tab "Nous" |
| 2 | Needs you | needs-you requests | **Lacks** |
| 3 | Decisions | open decisions | Differs: badge adds unread cards; no Unanswered/All filter |
| 4 | Overview | — | Differs: own bottom tab, 4th |
| 5 | Panes | overdue pane checks | Differs: 3rd; badge counts panes that need me; has a "Needs me" filter the dock dropped (2026-10-27) |
| 6 | Plans | — | **Lacks** |
| 7 | Goals | active goals | **Lacks** |

The app has a five-item bottom bar (Nous, Decisions, Panes, Overview, Settings). Parity: the dock's header and its seven tabs
in the dock's order and words; Settings moves to a header button.

## 2. Per view

### Conversation
| Dock | App |
|---|---|
| Status labels incl. `UNAVAILABLE` ("Unavailable: it cannot run here now"), `state.unavailable` replacing "Last problem" | **Lacks** UNAVAILABLE (types stop at PAUSED_MODEL) |
| Running line: reason label + elapsed (fullscreen rail) | **Lacks** (reasons REVIEW, GOAL also missing from types) |
| Streaming draft: `state.running.draft` shown as an answer with "Nous is writing…", polled every 1.5 s | **Lacks** |
| Tool steps folded into one line, helpers, "N steps failed", "N steps held back" | Has |
| Quotes of the answered message (`meta.replyTo`), Queued / Nous is answering… | Has |
| Decisions placed where they were asked; a decision about a plan carries its plan card | Has the placement; **Lacks** plan cards |
| Plan cards for `clipboard:<id>` named in answers; "Open the plan" opens the plan view (steps, text, its decisions) | **Lacks** |
| Clear the conversation (trash, confirm "Clear the conversation?") | **Lacks** |
| Stop, Attach files, Go to my last message / latest message | Has |
| `/goal` alone or `/goals` opens Goals; `/goal <text>` sends, then opens Goals (`parseNousGoalCommand`) | **Lacks** |
| Placeholder "Message Nous, or paste a screenshot" | Differs on purpose: "Message Nous, or hold the mic" (no paste on a phone) |

### Files (NousFiles)
| Dock | App |
|---|---|
| Pending files with per-file upload, size limits (images 20 MB, videos 100 MB, files 25 MB) checked before upload, image preview | Has upload/remove; **Lacks** the limits and the size line |
| Sent files: image thumbnails that open full size, video player with poster, documents with name, size, duration and Download | Differs: thumbnails and names only; no full-size view, no video, no size, no download |

### Needs you (NousNeedsYou) — **Lacks** the whole view
`GET /api/notifications?status=NEEDS_YOU&limit=200`; each card asks its ONE question (`needsYouAsk`), source label, room · pane,
Details, "Since then (time): …" from the pane board's newest report, the options (recommended first, "(Recommended)"), a text
answer (`POST /api/notifications/:id/answer`, answer `display` shown after), a review/rule takes a note then Approve/Decline,
"Go to pane", "Dismiss" (`POST /api/notifications/:id/ack`). Empty: "Nothing waits for you".

### Decisions
| Dock | App |
|---|---|
| "Unanswered N" / "All N" filter | **Lacks** |
| Card: category, title, body, recommendation, "On approval Space runs", Show everything (files), answers, Always approve, Not now/Decline, feedback | Has |

### Overview
| Dock | App |
|---|---|
| Live stats: Plans completed X / Y NN% bar (`/api/clipboard-items` counts), Rooms/Running/Idle/Waiting/On a plan, plans on a pane (active dot) then "Not on a pane" | Has the counts; **Lacks** the completion bar and the plan rows |
| Open plans, Needs your hands, Plan map (Nous's text) | Has |
| "How Nous is doing" (`/api/nous/progress`) | Extra in the app (from the spec, not in the dock today) |

### Panes (NousPaneBoard)
| Dock | App |
|---|---|
| Room and "Waits on" dropdowns with counts, clear-filters icon, refresh | Differs: chips incl. "Needs me" (dock dropped it 2026-10-27) |
| Rooms collapsible, "N need you", pane rows, reply box with targets Prompt / Question / Nous, prompt options, Nous's check line | Has |

### Plans (NousPlanMap) — **Lacks** the whole view
Summary ("N open plans", "N wait on you", "N overdue"), "Holding every plan", Unblock first (kind, what, Holds chips, "N plans"),
Dates (Due/Resumes, overdue, "Show all N dates"), All plans grouped by wait (Waits on you … No wait recorded), each row opening
the plan. The Diagram is desktop only (hidden under 40rem): the phone shows the list, as the narrow dock does.

### Goals (NousGoals) — **Lacks** the whole view
`GET /api/nous/goals` (every 10 s), add (`POST`), edit text / pause / resume / drop / reopen (`PATCH`), reorder (`POST /reorder`),
delete (`DELETE`, confirm "Delete this goal?"); loop line (held / running / next goal turn); card: status, #priority, %, bar,
Criteria, Plans, Waits on, Last move, Next turn, Evidence, Cost today / this month, Log.

## 3. Types

The app hand-copies a subset of the contracts (`src/lib/nous-types.ts`) and is behind: no `UNAVAILABLE`, `REVIEW`/`GOAL`,
`running.draft`, `state.goals`, `planHolds`, `hold`, `dependsOn`, `dueAt`, `overdue`, goals, needs-you asks. Parity: types and the
dock's helpers (`nousDecisionKind`, `needsYouAsk`, `parseNousGoalCommand`, `NOTIFICATION_SOURCE_LABELS`, `NOUS_ATTACHMENTS_MARKER`)
from `@space/contracts`, vendored from the built package and imported by module so the app does not bundle all 86.

## 4. SpaceApp Android (apps/mobile) against the app

| Area | SpaceApp Android | Nous app | Gap |
|---|---|---|---|
| Shell | WebView of the whole site | Native screens, only Nous, no site loaded | — (the operator's ask) |
| Versions | semver `0.1.N`, `versionCode = 100 + N`, bumped by hand in six files; `version.json` `components.mobile` | `0.1.0`, no versionCode, no scheme | **Lacks** a scheme → step 4 |
| Release signing | own release keystore (alias `spaceapp`, outside the repo, v1+v2+v3) | debug keystore from the App Studio builder | **Lacks** a release key → step 4 |
| FCM push | firebase-messaging 26.0.0; `POST /api/notifications/push-devices {token, platform:"ANDROID", appVersion}` while "Push notifications on this device" is on; data-only `{notificationId, title, body}`; one channel; tap opens the notification | local notifications from the open event stream only | **Lacks** FCM → step 3. Needs a Firebase Android client for `com.oll4.spaceapp.nous` in project `spaceapp-mobile` (today it has only `com.oll4.spaceapp`): the operator's step |
| WireGuard | `wireproxy` child process, one fixed config baked in, no switch | official tunnel library over `VpnService`, imported config (file, text, QR), per-app split tunnel, switch and state | Has (beyond SpaceApp Android) |
| Sign-in | Google via `?mobile=true&desktopHandoff=…` → `spaceapp://auth/callback?token=` — **broken on today's server** (400 `DESKTOP_HANDOFF_UNBOUND`, `auth-routes.ts:335-339`) | PKCE app handoff (`?app=nous`, S256, redeem `POST /api/auth/app-handoff`), token in the secure store, sent as the session cookie | Has (the server's flow for this app) |
| Other | file chooser with camera, downloads to Downloads, back closes dialogs | share target, biometric lock, hold-to-talk, offline copy | Lacks downloads of sent files (see Files) |

## 5. Routes a device session calls

The device session from `/api/auth/app-handoff` is an ordinary operator session token (`apps/api/src/app-signin.ts:119-123`),
sent as the `space_session` cookie with the CSRF header for writes, so every route above is open to it: nothing to report as
uncallable. Limits that stay: the session lasts 30 days with no renewal; only the ADMIN user can sign in while multi-user is off.

## 6. After step 6 (2026-10-27)

Done in the app: the dock's header (Nous, model · effort, status, Away, "Work on my behalf", Clear the conversation) over its seven
views in its order and words (Conversation, Needs you, Decisions, Overview, Panes, Plans, Goals; the chosen tab shows its name,
the row scrolls on a narrow phone; counts as the dock's); Settings moved to the header. Needs you with options, recommended,
text answers, Go to pane, Dismiss; Decisions Unanswered / All; Overview's Live stats (Plans completed, counts, plans on and off a
pane); Panes with the Room and Waits on dropdowns; Plans (holds, Unblock first, Dates, All plans by wait; list only, as the narrow
dock); Goals (add, edit, reorder, pause, resume, drop, reopen, delete, loop line, cost, log); plan cards in answers and decisions and
the plan view; the streaming draft ("Nous is writing…", read every 1.5 s); sent files (full-size image, video player, size and
duration, Download through the share sheet) and the upload limits; `/goal` and `/goals`; UNAVAILABLE and `state.unavailable`.
Types and helpers from `@space/contracts` (docs/toolchain.md).

Left on purpose: the 3D brain (the app icon stands in, ringed while Nous thinks), the fullscreen command center (a desktop
layout), the Plans diagram (hidden under 40rem on the web too), paste and drag-and-drop of files (the share target and the file
picker do it on a phone). "How Nous is doing" stays in Overview (from the spec).

## 7. Re-check with SpaceApp Android (2026-10-27, stable f86767cdea, dev 3e27923e21)

Nothing changed since the check above in `apps/mobile`, `apps/web/src/features/nous` or the Nous contracts (stable and dev).
Each SpaceApp Android row now:

| Area | Now in the Nous app |
|---|---|
| Versions | scheme and bump script (docs/versions.md), 0.2.0 = versionCode 200 |
| Release signing | own key in the Vault; 0.2.0 release-signed by App Studio (artifact:P4LTIjM-kgdr) |
| FCM push | Firebase app com.oll4.spaceapp.nous; token to `/api/notifications/push-devices` while notifications are on |
| WireGuard | official tunnel library, imported config, per-app routes (beyond SpaceApp Android's fixed wireproxy) |
| Sign-in | PKCE app handoff (SpaceApp Android's own flow is broken on today's server) |
| Downloads | sent files through the share sheet (Files, Drive, another app) |
| File chooser with camera | **added now**: "Take a photo" beside "Attach files" (the phone's camera, expo-image-picker); native only, so it needs the next APK |
| Back closes dialogs first | every modal closes on Android's back (`onRequestClose`) |

Left: nothing from SpaceApp Android. Its WebView-only parts (the site itself, page capture, cookie injection) do not apply to a
native app that loads no site.
