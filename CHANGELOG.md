# Nous for Android: versions

The scheme is in docs/versions.md. Newest first.

## 0.7.1 (2026-12-13, versionCode 701)

- The WireGuard tunnel carries Nous alone (operator 13/12, nous_msg:f95ae2aa, engproj:WcKqrCAp-Kwo): with 0.7.0 a config with
  AllowedIPs 0.0.0.0/0 took every app's traffic while Nous was open. Now the native config gets IncludedApplications = the app's
  own package, so every other app keeps the phone's own internet; Settings › WireGuard › "Send the whole phone through the tunnel"
  (off by default) carries every app, and toggling it reconnects an up tunnel.
- A full tunnel is probed after its handshake (a handshake alone proved nothing): https://1.1.1.1 by IP and
  connectivitycheck.gstatic.com by name, 5 s each. No internet or no DNS through it turns it off (stays off at the next start) with
  a message. The log writes `wireguard: probe internet= dns= latencyMs=`, and `connect` names its routes and apps.
- PersistentKeepalive from the config reaches the tunnel again (0.6.x dropped it).
- YouTube plays with the tunnel up (operator nous_msg:79e72adb, 516357f0): with Nous alone on a full-tunnel file, the routes narrow to
  the addresses of SpaceApp's host (looked up on the phone before connecting; native `resolve`), so the player and Google leave by
  the phone's own network and YouTube no longer sees the server's address (its "confirm you're not a bot" wall). The whole-phone
  switch, a file with several peers, or a host that does not resolve keep the file's routes (and the internet probe). The log's
  `connect` line names `routes` and the file's own as `fileRoutes`.

## 0.7.0 (2026-12-13, versionCode 700)

- WireGuard no longer takes the phone's internet with it (operator 13/12, nous_msg:771c8e64): a tunnel turned on (the switch, the
  fallback or the start) has to make its handshake within 12 s (Nous sends one packet into it, since WireGuard waits for traffic),
  else it goes down, stays off at the next start, and the card says why. Up and in front, or when a request finds SpaceApp out of
  reach, a handshake older than a session (3 min) is probed the same way. Cause, read from the code: since 478a6bc the tunnel is
  Android's VpnService (SpaceApp Android 0.1.25's userspace wireproxy could never hold the phone's traffic), the config's
  AllowedIPs and DNS reach it as written, and nothing checked that the server answered: a config with 0.0.0.0/0, or with a DNS
  inside a tunnel whose server never answers, held every app's traffic until another VPN app revoked ours.
- Settings › Diagnostics (operator 13/12, engproj:Kuz22BfEgXOC): a rolling diagnostic log (1 MB, newest kept) of connections,
  failed requests, crashes, screens, settings changes, Live, alarms, notifications and the WireGuard tunnel in detail (import with
  AllowedIPs/DNS/endpoint, connect, handshake ok or failed, timeouts, the phone's network before and after), with version, device
  and Android on every line and keys, tokens, passwords and cookies redacted. Send to support posts it to the person's own SpaceApp
  (POST /api/app-diagnostics/support-reports); out of reach, it waits and goes on its own later, or goes out through the share sheet.
- A config whose AllowedIPs take all of the phone's traffic (0.0.0.0/0, ::/0 or a /1) shows a warning on the tunnel card (also
  after a Shared .conf Import), and the out-of-reach fallback never brings it up; only the operator's switch does.
- A DNS server outside the tunnel's AllowedIPs is left out (and listed under "Left out on the phone"); with no server left, its
  search domains go too.
- Disconnect always reaches the running tunnel: the WireGuard backend is one per process, so a module made again (a JS reload)
  no longer sees the running tunnel as off.
- Panes › Open pane offers and defaults to Auto only on the CLIs SpaceApp balances (cli:copilot, cursor, kimi); other CLIs
  default to their first account or send none (engevt:lOqXcx7gaPse, 942ee16).
- YouTube's "confirm you're not a bot" wall names its cause (the connection's exit address, usually an active VPN) and, with
  Nous's own full-tunnel WireGuard up, names it and the fix (operator nous_msg:79e72adb, 7386c36).
- Search in the conversation (operator nous_msg:c591996d): a search button; every word, case- and accent-free, over the operator's and
  Nous's messages and folded steps; matched rows marked, older/newer with a counter, older pages load while it looks back (cda956b).
- Quotas: a reset a day or more away names its date, not its weekday: week "resets 20/12 17:00" (dd/MM HH:mm, the phone's time);
  the 5h window keeps "in 2h 10m · 15:40" (operator nous_msg:3c8544d3).

## 0.6.12 (2026-12-07, versionCode 612)

- Panes: Rooms, Delete room and Close pane are labelled buttons (operator nous_msg:2a248577, nous_msg:04acac63, decision A): 'Rooms' on
  the Panes toolbar, 'Delete room' on each room, 'Close pane' in the pane header and on each pane row; one shared close keeps SpaceApp's
  «Close anyway?» (feat/rooms-panes-labels 177ba69).
- Appointments: Add and Edit in the tab (operator nous_msg:919141ec); Edit sends only the changed fields; the paired-phone channel shows
  neither (feat/appointments-add-edit-0.6 b1d6b4b).

## 0.6.11 (2026-12-05, versionCode 611)

- Alarms: the tab reads the list on each visit, on return to the front and every 30 s (operator nous_msg:8a245df7 / 00cae830): the tab
  stays mounted, so it showed only its first read and never the 15:00/16:00 alarms Nous set later (fix/alarms-tab-refresh 3b30554).

## 0.6.10 (2026-12-04, versionCode 610)

- English UI is all English (0.6.8 report by the Inbox follow-up pane): the Inbox's «Search all Θέματα…», «Back to the Εισερχόμενα»,
  the «Ε» avatar and seven more Inbox lines said Θέμα/Εισερχόμενα in English; they now say thread/Inbox and the operator's avatar is
  «Y» («Ε» in Greek). ui-text.check.ts fails on any English key with a Greek letter.
- A Thread row whose body opens with its title shows it once (contracts `inboxRowTitle`, SpaceApp e4d6e68150, also on the web
  Thread); contracts synced from that commit.

## 0.6.9 (2026-12-02, versionCode 609)

- Inbox: one more prompt under a request (operator 2/12, SpaceApp plan g4ym6_9tFv5J «Θέλω να μπορώ να προσθέσω ενα επιπλέον prompt»): a
  request's Θέμα (Done or still open) has a field and Send above «Seen it» / «Not for me». Send is `FOLLOW_UP` on
  `POST /api/inbox/threads/:id/act` (no signature: it answers no ask): SpaceApp reopens the request and Nous gets the prompt tied to it.
  The prompt shows in the timeline at once with In progress; a failure gives the text back with the reason; Nous's answer lands in the
  same Θέμα. Built on v0.6.8 with this change only; needs a SpaceApp with FOLLOW_UP (an older one answers 400).
- English inbox reads English (Nous decision d11a1b90, operator «Προχώρησε τα όλα»): «Search all Θέματα…», «Back to the Εισερχόμενα»,
  the needs peek's «Open the Εισερχόμενα» and the operator's «Ε» avatar were Greek words in English keys; they say thread, Inbox and «Y»
  (Greek unchanged). Guard: `ui-text.check.ts` refuses an English key with a Greek letter.

## 0.6.8 (2026-12-01, versionCode 608)

- Fix: the app closed a second after it opened (operator bug report 1/12, SM-S938B Android 17): the conversation's DecisionCard read
  `action.copilot.toLowerCase()` for any action type it did not know, and SpaceApp 011eb4e290 (30/11) added MAIL_SEND decisions. MAIL_SEND
  now reads as on the web dock («send this mail from … to …»); any other unknown type gets a plain line instead of a crash.
  Guard: `src/lib/ui-language.check.ts` (MAIL_SEND and unknown type). Built on v0.6.7 with this fix only.

## 0.6.7 (2026-11-29, versionCode 607)

- Plans: delete a plan (operator 29/11 nous_msg:fc0a97db): «Delete plan» on a plan's screen asks first, then removes it with
  DELETE /api/clipboard-items/:id; on a paired phone the call is signed with the decide key over the plan's id and text (kind plan-delete,
  SpaceApp planDeleteSignature, q-20261129-060502-9ea5). Guard: `src/lib/mobile-vectors.check.ts` (plan-delete vector).
- Task runs: a USER leaves Task runs on 404 too, once /me said not ADMIN (SpaceApp answers the ownership check with 404 before the route).
  Guard: `src/lib/task-runs-logic.check.ts`.
- Resources › Nous Cloud (ADMIN, operator 27/11 telemetry order): every Nous Cloud install's status, app, sandbox, models, tokens, cost,
  sign-ins and latest error from SpaceApp GET /api/admin/nous-cloud.

## 0.6.6 (2026-11-27, versionCode 606)

- Tablet: «Under Nous …» in the side rail wraps between words instead of running past the rail's edge (release preview 900x1440). The demo
  Inbox opens any tab with `?state=needs|done|updates|requests|archive` for previews. Contracts synced from /srv/space-dev at 08a32c188f (no type changes).
- Needs you, the simple card (SpaceApp 606715dd2a, b4f3134d85): one More fold for what is not needed to answer (translation, steps, mail,
  links, since then, what was checked, the generic answers, History), a ⋯ menu (Completed, Always, Open, Go to pane, then Close without
  answering, which confirms; in the Inbox it is the Θέμα's «Not for me», elsewhere the outbox's Got it, since a phone has no unified-inbox act
  scope), the hands ask's live line, numbered answers (a hands card: Go or what its live state offers, then «I already did it»), panes named
  by their board name, and a question that holds the whole body said once. The menu sits inside the card, so a narrow phone keeps it on
  screen. In the Inbox a Θέμα with one ask shows that ask's card. Guard: `src/lib/needs-logic.check.ts`, `src/lib/needs-ids.check.ts`.
- Needs you, Completed on a Mail Copilot flag (SpaceApp 6b263a10fe): it sends «I handled it» (never "Done, all good" as a fix job), also from
  the Inbox; a typed note goes with Completed. Guard: `src/lib/needs-logic.check.ts`.
- Needs you, Go to pane when the card's page is gone (SpaceApp c0af802bc6): the place route resolves the card, so Go now is not sent and the
  card's own pane opens (Needs you and the Inbox's Go now). SpaceApp 85ec85ee16 (mail text trim) does not apply: the app has no mail body
  renderer with that regex.
- Conversation, the yellow last-read band (SpaceApp c497395d72): it keeps moving as the operator reads, also after the ⇈ jump; it moves
  through the unbroken run of rows the view showed to their end, so rows that shift out of view after the jump no longer freeze it.
  ⇈ goes first to where the band ends (the first unread row), the next presses to the operator's messages above it (SpaceApp 101636c23c).
  Guard: `src/lib/read-mark-logic.check.ts`.
- Inbox in tabs, as the web dock (SpaceApp bfdef4de91, f426883907, dde70d8fce, b333ba6a92, 5d943e75cb, c343f52afb, ca987b7491): Needs you,
  Done, Updates, Requests with SpaceApp's counters (summary.tabs), then Archived: every closed Θέμα of any kind, with Load earlier. The tab
  he picks is remembered; else the first with a count opens. A Done card shows its report with its «Checked:» line, where it went (Stable,
  Dev, No code) and its merge-queue tickets. Updates shows every counted Θέμα as a card, a request's news first; only the INFO alerts that
  do not count fold. «Seen all» on Done and Updates (500 ids a call); a report's or a request's news button reads «Seen it». A Θέμα's
  events render as Markdown, so an update's report links open. An ask's files are chips; one already in Agent Files opens its preview.
  Not ported: the web's «All requests» list under Requests, and filing a workspace path into Agent Files on a chip's tap.
  Guard: `src/lib/inbox-logic.check.ts`.
- Header (SpaceApp 4e9a1cbb97, f6d9f97a19, 8ee875d32c): on a narrow screen Nous, the model and the status stay whole (the hero wraps, the
  buttons move under it; model and status wrap between words); the tab strip keeps following the chosen tab while tabs before it widen.
- Inbox (SpaceApp 57913b1bc5): Nous's own round queue is one fold under «Σε εξέλιξη», a plain line each with its whole text behind a tap,
  never among what waits for the operator.
- Plans (SpaceApp c541f14156): a parked plan, or one closed with steps left or under 100%, reads Parked (grey, «Σε αναμονή») with what it
  waits on and why, never Done, through the contracts' planShownStatus, on the plan card, Plans, Overview, Live and Goals. The open plan
  card has no "Close the plan" button any more (the screen's Back leaves the plan). Guard: `src/lib/plan-logic.check.ts`.
- Plans completed and Closed with work left (SpaceApp 35308ee4e9, 6e3339c633, 51b41fe908): completed = all plans − unfinished ones
  (`unfinished=true`: open, or closed parked/under 100%); Plans' Closed with work left lists only plans closed under 100%; Live lists them
  under «Closed with work left N», and one whose pane is still open counts under On a pane. The pane plan button of ad010e7af3/3098283815
  has no app equivalent (a pane row shows its plan's title and %).
- Appointments (SpaceApp ffbd6a520d, ae9d2c7e13): an upcoming or completed record (tab and Overview's card) has Post-call notes (they
  replace its «ΣΗΜΕΙΩΣΕΙΣ ΜΕΤΑ ΤΗΝ ΚΛΗΣΗ» section) and Recontact, a day typed in the Settings date pattern: Set recontact copies the whole
  record as a FLEXIBLE call that day within the Appointment hours, completes the old one, links both (ΕΠΑΝΕΠΙΚΟΙΝΩΝΙΑ / ΣΥΝΕΧΕΙΑ ΤΟΥ) and
  opens the new one. Day headings, the detail line and the week/month titles follow the Settings date pattern. A recurring one shows
  "Weekdays/Every day until …" and Completed on it asks first (the whole series). Guard: `src/lib/appointments-logic.check.ts`.
- Startup programs (SpaceApp aacb805844, 66a673fdfd): a Program usage chip (In use / Not in use / Usage unknown, «Σε χρήση» /
  «Εκτός χρήσης» / «Άγνωστη χρήση») and Program amounts chips (> 10,000 · 5,000–10,000 · 1,000–5,000 · < 1,000, several at once) join
  the status and Money & credits filters; each chip's count follows the other filters. Usage counts only evidence: a verified check,
  spend or allocations on an active line, or every line measured at 0 or expired; else unknown. Each startup row carries its usage tag
  and an opened row the check's evidence. Guard: `src/lib/programs-logic.check.ts`.
- Settings › Provider and models (SpaceApp 1ee88504e7): a connected provider whose model list has not loaded yet can still be chosen
  (its preferred models are kept) and the model pickers stay usable while it has models; Gemini's preferred model is Gemini 4 Neon (High).
  Guard: `src/lib/nous-models-logic.check.ts`.
- Task runs (SpaceApp e753a7faa3): a non-ADMIN brought back to a remembered Task runs tab leaves it for the conversation once the server
  refuses the list (403), instead of staying on the refusal.
- Appointments on a paired phone: Post-call notes and Recontact are shown only, with one line saying where to change them (the Google
  sign-in or a computer); the SpaceApp channel takes only an appointment's status (statusOnly) and no POST /api/appointments, by design
  (Nous decision, option a).

## 0.6.5 (2026-11-21, versionCode 605)

- The floating needs-you window's close ✕ sits in the card's own title row, top-right (44dp + 4dp hitSlop), instead of a dark strip
  under the card (operator nous_msg:74386d93, «Το x για το κλείσιμο είναι σε λάθος σημείο!!»). The "N more wait for you" row shows only when
  more than one Θέμα waits.
- Live: every voice provider in Settings › Live is selectable; relayed voices (Vercel AI Gateway, Local PC) open on the phone's Space, and when
  one cannot start, the fallback voice and its reason are shown (operator nous_msg:85541f3e, SpaceApp e1de70e631).

## 0.6.4 (2026-11-20, versionCode 604)

- Completed in one tap (operator 20/11 18:24 BKK, web 2fc7472e7c): an open card in a pane or off Space that is not an approval, a code,
  a typed answer, a signature or a question answered here shows «Ολοκληρώθηκε» (Completed) beside its first answer and among its answers
  under Details. It sends "Done, all good" through POST /api/notifications/:id/answer, as the dock does. Off Space cards that already offer
  "Done, all good" keep only that. The Greek for Completed is now SpaceApp's «Ολοκληρώθηκε» (the old Inbox pill's «Ολοκληρωμένα» is gone).
  The Inbox's cards (Εισερχόμενα, where the cards are read) show the same «Ολοκληρώθηκε» on a pane («hands») or off Space ask; it answers
  "Done, all good" through the card's own POST /api/notifications/:id/answer (scope act), so a phone paired without decide sends it too
  (the Inbox's act route needs decide: the lab emulator, holding read and act, got MOBILE_SCOPE_DENIED there). Guards: `src/lib/needs-logic.check.ts` (completed),
  `src/lib/inbox-logic.check.ts` (askOffersCompleted).

## 0.6.3 (2026-11-20, versionCode 603)

- Push close (plan clipboard:aE7U1J_gU9OV step 5): SpaceApp's silent `{threadId, clear:"1"}` also takes the notification whose id is the
  bare thread id (the server's FCM tag, which Expo uses as the post's id) from the shade, so an answer from the dock removes it too.
  The same id fixes a double post: when the app posts a Θέμα's card itself, Expo's bare copy (under that tag, not the FCM message
  id) now goes, so one card is one notification in the shade (lab: two plus Android's group summary before).
- Conversation opens at the newest message every time (operator nous_msg:ad2b3a6a, dock 6994121ce2): back on the tab or from the background
  it sticks to the end again and follows images, step groups and history pages as they settle; scrolling up stops the follow.
  On a cold start that restores another tab, the first look at the Conversation no longer stops one bottom inset short of the
  end: the screen takes the app's insets instead of measuring its own when it is first shown.
- The Live tiles open the Panes tab on their own filter (same request): Running, Idle and Waiting filter it to that state (new options
  beside the waits, counted as the server counts the tiles), Rooms opens every pane by room, On a plan every pane by plan (a new
  "Group by plan" button). The tapped tile's filter wins over the remembered one. Guard: `src/lib/panes-logic.check.ts`.
- A paired phone with notifications on no longer re-sends its push token in a loop: Expo's token request also fires the token
  listener, which asked for the token again (since 0.6.1's direct registration over the channel; lab: ~85 POST push-devices a second,
  answered 429, which also held back the Inbox refresh). The listener now sends the token it was given.
- Teleport: a tap on a page's text field opens the phone keyboard and a tap elsewhere lets it go, like a phone browser (operator
  nous_msg:115184c7). The server says after each tap whether a text field took the focus (Space ticket q-20261120-081904-883c, dev
  3a563b8ece); a server without that answer leaves the keyboard to the toolbar's T button, as before.
- Inbox: Go now (Πήγαινε τώρα) sends the answer and opens the card's page (the browser pane holding it, found at the tap), else its pane;
  with nowhere to go it shows an error instead of a silent tap (server side: Space ticket q-20261120-075911-cd54).
- Update check (operator 19/11: 0.6.1 heard nothing of 0.6.2): the banner and Settings › Check for updates read Agent Files only to the
  first page with a release (one request instead of 17, ~25 s), and the background check sends the release notice before, and
  independently of, its other reads.

## 0.6.2 (2026-11-19, versionCode 602)

- Appointments («Ραντεβού») is a tab again (operator nous_msg:b4fb6958, plan clipboard:ZLZgTYU1O-RD): app 0.2.34 had it, but 0.2.35 was
  built from GitHub's 0.2.33, so 0.2.35 to 0.6.1 shipped without it. It matches the fullscreen dock's Appointments: List / Week / Month,
  Upcoming / Past, "Show by final deadline", a search over title, place, notes, source, kind and format (case- and accent-free), the
  format, "⏰ Strict time", "⏳ until …" and "⚠️ Outside 11:00–20:00" badges from the owner's Appointment hours, countdowns as
  "in 2 d 4 h", a month of only its own weeks, a swipe to the previous or next week or month, a week chip that opens its appointment,
  the detail with the notes by section (WHAT IT IS, HOW TO JOIN, ...), the join button and the mail thread, Completed / Cancel / Restore.
  List and detail side by side from 600 dp. Overview's card is the same component. Settings › Tabs can hide it.
- `src/lib/views.check.ts` (in `npm run check`): the header's tabs, `(views)/_layout.tsx` and the route files agree, and the dock's tabs
  (Appointments among them) are listed and have their Settings › Tabs switch, so a build from an older checkout fails the check instead of losing a tab.

## 0.6.1 (2026-11-16, versionCode 601)

- Inbox Approve reacts at once (operator nous_msg:ebfdb6b0, fix/inbox-approve b8e7930): the card leaves the flow the moment the act is
  sent and comes back with SpaceApp's reason on it if the server refuses; an ask answered elsewhere reads «Έχει ήδη απαντηθεί.» as the
  note, not an error at the top of the list.
- Startup's file cleanups (clearFetched, clearInstalledApk) run only on native: on web they threw and broke every web preview since 0.3.3.
- Nous Live voice picker (operator nous_msg:7f739948, plan clipboard:f5TgJ4IIJF1m A7, SpaceApp `GET /api/nous/live/voice`): provider,
  model, voice and spoken language in the Live sheet (the voice chip in its header) and in Settings › Live voice, saved per person on
  the server. Device voice (free) stays one option; a provider without room is shown disabled with its reason; nothing paid is picked
  silently. A realtime provider (Gemini Live through SpaceApp's one-use token) talks with its own voice and can be talked over (new
  native module `nous-live-audio`: echo-cancelled 16 kHz microphone, 24 kHz call-audio playback), while Nous keeps the context,
  tools, handoff and signed cards. The sheet keeps earlier turns on screen, shows a level ring, the device voice uses the phone's best
  voice for the language, and a realtime voice that cannot start falls back to the device voice with the reason.
- Conversation: a run of news from the rooms (INBOX) folds into ONE entry «Από τα δωμάτια και τις ειδοποιήσεις · N» that opens to every
  text in time order with its time; any other entry ends the run (operator 16/11 05:24Z, dock 156fadbbec). The dock's scroll fix
  (dev 4e9a6e0662) needs no port: the app's chips and reply links scroll only their own ScrollView.
- Media › YouTube search: every result shows when it was published («Κανάλι · πριν από 2 χρόνια · 1:02:03», also in its accessibility
  label); a Greek interface asks YouTube in Greek (hl=el), so the dates come in Greek (operator; brief asevt:dX-FN5jqka1z).
- The publish date is a calendar date, 16/11/2026, in the phone's own time zone (operator nous_msg:b3744e80): only the rows on screen read
  an exact time, from the channel's feed (its 15 newest, ~5 KB) or else the watch page (~150 KB), each once per app run. YouTube's own
  «Nov 15, 2026» is a Pacific date (a day off in Athens or Bangkok for much of the day), so without an exact time the row keeps «πριν από …».

## 0.6.0 (2026-11-15, versionCode 600)

- Nous Live (plan clipboard:f5TgJ4IIJF1m, operator nous_msg:c5520e65, decision ab7b76db): the round radio button beside the mic opens a
  hands-free talk with Nous. The phone hears (its own recognizer, EL/EN chip) and speaks (expo-speech, sentence by sentence); each turn
  is one short call to SpaceApp's `/api/nous/live/turns`, answered by the Gateway's free pools. Real work goes to Nous as a normal turn
  and its answer is read aloud when it comes; a release, destructive or external decision shows its card to sign. When no pool answers,
  "Send to Nous" sends the words as a message. Full screen on a phone, a side panel on a tablet; the screen stays on while it is open.
  Going to the background pauses it; nothing retries by itself.
- The conversation marks Live lines with 🎙 and folds each Live session into one line, «Live · 4′ · 6 turns», opened to read it.
- Hold-to-talk ignores recognizer results it did not start (Live runs its own).
- Not in this version: barge-in by voice, a speaker/earpiece switch (expo-speech has neither), Live with the screen locked (needs a
  foreground service, not approved).

## 0.5.0 (2026-11-15, versionCode 500)

- SpaceApp Inbox G.3 (fc59a06c53, brief asevt:aKH_9Fa7P3Nl; nous_msg:9019890f, 2c5ee00c, 8fbb56f8): SpaceApp's Greek synced from
  fc59a06c53, so Live stats read «Το pane έκλεισε» and «Όχι σε pane N» as the dock; the bell tab is «Άνοιξε τα Εισερχόμενα, N» to
  a screen reader; the YouTube page in the WebView carries `<html lang="el">` in a Greek app. One Inbox stays the only list of what waits.
- Plans › «Κλειστά, μη ολοκληρωμένα · N» (operator nous_msg:8076f33e, brief asevt:jFcm3wKed6J3): the overview's `closedPlans`
  (Space dev 4d2babd6af; missing on an older server = none). Each card shows «Έκλεισε στο N%», «Γιατί: …» and the conditions to
  reopen (pill Εκκρεμεί/Τηρήθηκε, who · what · date, «τηρήθηκε …»), or «Δεν καταγράφηκε λόγος ούτε όρος…» as the web does. A
  finished plan (100%, not parked) never shows; the search finds closed plans too. Conditions need Space 630f954a69.
- Go to pane opens the pane (operator 15/11 nous_msg:8f6f7226), as SpaceApp Android does: a CLI or copilot pane shows its screen
  live inside the pane screen, read every 3 s while it is in front and following the bottom unless you scroll up. A browser pane
  opens in the teleport. The Inbox's «Open the pane» now leads there too. Space's phone rule is paneContent (POST
  /api/control/v1/inspect, section CONTENT and one paneId); keys and commands stay off the phone.
- «Εισερχόμενα» v2 (plan clipboard:aE7U1J_gU9OV step 4, spec v2 artifact:WuJnJpclqzgf, mockups 04-07; briefs asevt:RFbW_3VBblJb,
  asevt:M2O5eEgl487a, asevt:Q0XFRZNJtNVx): one tab for every request, plan, decision and needs-you card. Each is one Θέμα, and the
  flow groups the Θέματα as Περιμένει εσένα, Νέα, Σε εξέλιξη and Κλειστά. No pills or tabs. The Decisions tab, the «Inbox 17»
  header and the dockTabs.decisions switch are gone. One badge, the server's (GET /api/inbox, Space 9f58cfaa9a).
- Phone: flow → Θέμα. Tab S10 FE+ in landscape: the flow and the Θέμα side by side. The Θέμα shows its timeline, folds runs of
  Nous's notes, puts the open asks in place and has an answer field at the bottom. Nothing changes the screen without a tap, and
  INBOX_UPDATED only reads the data again.
- Five verbs through POST /api/inbox/threads/:id/act (Space 9b090bbb73): Έγκριση, Απόρριψη, Απάντηση, Εντάξει and Δεν με αφορά.
  A paired phone signs risky asks with the fingerprint, as with decisions. An unsigned «Έγκριση» passes the phone's lock first.
  «Δεν με αφορά» asks for a confirm. «Πάντα έγκριση» is offered only to a direct sign-in, because a paired phone may not send
  `always`; the rules stay in SpaceApp's Settings. No record is deleted: a closed Θέμα stays under Κλειστά.
- Push (§7, client side): one notification per Θέμα, identifier `thread:<id>`, replaced on a new event. It notifies when the
  Θέμα waits for you, or is new at ATTENTION or higher. INFO never notifies, and 23:00-09:00 only URGENT does (by the phone's clock).
  Answers from the notification shade go to the same act. A Θέμα that stops waiting, or the silent push
  `{threadId, clear:"1"}`, removes the notification on every phone. A SpaceApp without /api/inbox keeps one notification per
  decision and card.
- The Peek above the message field shows the first Θέμα that starts waiting for you, from the same data, with its buttons.
- Known: SpaceApp's own FCM per Θέμα (spec §7 step 4: tag, clear push, the 09:00 summary) is not on dev yet; until then the app
  posts its notifications from its own checks.

## 0.4.4 (2026-11-15, versionCode 404)

- Settings > Nous: "Never buy: take the free route" (`neverBuy`, default off, Space 05f893de5b, brief asevt:_ZAJb9Oao_eM), written
  like "Work on my behalf"; a refusal shows the server's message under the row. A SpaceApp whose settings have no `neverBuy` shows
  no row.
- Media: back from another tab while YouTube plays, the player follows the tab's scroll again (0.4.3 known issue 4δ, operator
  answer asevt:XX94bor0ngrJ); the Media tab's return re-links the scroll like a return from Home.

## 0.4.3 (2026-11-15, versionCode 403)

- "Under Nous {label}" under Nous's status in the header, as the dock's NousRemoteMark (Space b51bcd352b, Space Link step 9a, brief
  asevt:nuHo1D4ia1UA): when this SpaceApp's Nous answers to a superior Nous over a nous link. It reads `superior` from
  GET /api/instance-links/status (the phone route; Space 804858fd32 adds it on dev) now and every 30 s while the app is in front; a
  tap shows whom it answers to, its host, since when and what it may do. No superior, an older SpaceApp or a failed read: no mark.
  Taking nous back stays on a computer (Settings > Account > Devices), as the dock says.
- Affiliate view under Work, next to Startup programs (operator nous_msg:26d7e059): the APPROVED/APPLIED affiliate programs.
- Decisions: "From linked SpaceApps" (nous_msg:26d7e059) lists the decisions of SpaceApps linked to this one; Approve/Answer go
  to /api/instance-links/:id/decisions/:decisionId/answer, signed like local decisions (Space 812bc1ea51). A 401
  STEP_UP_REQUIRED asks the SpaceApp password inline and sends the answer again; that 401 no longer signs the app out (Space
  7d72e55c49).
- Media (operator nous_msg:3c5f2e0d): YouTube search inside the tab (it reads the results page on the phone) and a tapped
  result plays in the tab's player; Previous/Next walk the playlist, then the list it came from. No YouTube app hand-off: My
  YouTube playlists and Open in YouTube are gone, and a page that would open the YouTube app (intent://, vnd.youtube:) plays in
  the app or goes nowhere. Back from Home the player sits in its own slot again.
- The tab strip scrolls to the chosen tab only when the tab changes, not when a count or quota % moves it (a swipe was yanked
  back, nous_msg:3c5f2e0d).
- Known issue (fix in 0.4.4): after switching to another tab and back while YouTube plays, the player no longer follows the
  Media tab's scroll until the app goes to Home and back; the sound is not affected.

## 0.4.2 (2026-11-15, versionCode 402)

- YouTube keeps playing outside the app like Code Radio (operator nous_msg:62ac06b9, Home paused it at once on their phone). Cause,
  seen on VM222 with 0.4.1: Home hides the app's window, the YouTube WebView marks its page hidden, YouTube reports PAUSED within
  4 s and a Play from the notification does nothing until the app is back. The player now sits in `KeepShown`
  (nous-media-session's `NousKeepShownView`), which tells it the window stays shown; the media service and notification stay as
  they were. The video picture may stop outside the app; the sound goes on.
- The notification's Pause, Play, Next and Previous work for YouTube while the app is out of sight. React Native holds the
  player's injectJavaScript until the app is back (Fabric pauses view commands on host pause); `KeepShown.run` runs the script in
  the page at once. The next item (also when a video ends and the list goes on) loads in the page that plays (`loadTarget`), as a
  new page would also wait until the app is back.

## 0.4.1 (2026-11-14, versionCode 401)

- Code Radio and YouTube keep playing when you switch tabs or open another page (nous_msg:8ecb6655). The tabs took an inactive view
  out of the window, which stopped the YouTube player inside it. Both players now live above every tab
  (`src/ui/media-player.tsx`), and the Media tab only shows the YouTube player in its place. Anywhere else the player stays loaded
  but out of sight at YouTube's smallest size (200×200, so YouTube streams its lowest quality): you hear the sound and no visible
  video is drawn. The one WebView moved with it; masvs.check.ts pins the new file.
- The YouTube player goes full screen inside the app (nous_msg:b366ac76): from its full-screen button, or by turning the phone on its
  side on the Media tab. The system bars hide, and Back or turning the phone upright returns to the tab while the video plays on.
  YouTube is no longer handed to its own app.
- Code Radio and YouTube play on when you leave the app without closing it (Home, another app, screen off). While something plays, a
  media notification runs as a foreground service (mediaPlayback), so Android keeps the app awake. On pause it stays as a notification
  you can swipe away. Closing the app from Recents stops everything (`modules/nous-media-session`).
- Media controls in the notification, on the lock screen and from Bluetooth or headset buttons: play/pause, and next and previous
  through the YouTube playlist and then through the list the video came from (the presets or the Music library), with the title and the
  video's thumbnail. A list item that ends moves on to the next one.
- The Resources tab reads fully in Greek when the app is in Greek. The server sends its load, pressure, CLI panes and service lines in
  English (Nous reads them that way). `src/lib/resources-text.ts` now rewords them through the app's Greek table, and a process state
  ("Ssl") shows as a word. resources-text.check.ts tests it.

## 0.4.0 (2026-11-14, versionCode 400)
- Header tabs always show their label, with a gap between them, and the row scrolls sideways when it is wider than the screen
  (plan clipboard:SBll2Q0UViFo; nous_msg:0ede061f, nous_msg:ee0a6f31).
- A Resources tab, like SpaceApp's Resources drawer: system load and PSI pressure, latency (warning at 300 ms, alert at 425 ms),
  server health (services, requests, errors, p95) and the top processes by memory and CPU (ADMINs), beside CPU, RAM, swap, disks,
  CLI sessions (ADMINs) and load averages. Each source reads on its own, so a refused one leaves the rest on screen. AI quotas stay in
  their own tab, as the operator asked. A paired phone reads them since q-20261114-163804-86f1 (on stable since q-20261114-164642-48b6).
- A Media tab with SpaceApp's Code Radio and YouTube in one view (nous_msg:4a3c135d): the radio with its now-playing song and
  listeners; YouTube presets Lofi, Synthwave, Focus and Beats; the YouTube links of your SpaceApp Music library, every page
  (q-20261114-164120-fa54, on stable); any YouTube video or playlist link; «My YouTube playlists» opens your playlists in the
  signed-in YouTube app, since Google refuses its sign-in inside an app's web view. Starting one pauses the other.
- The YouTube player is the app's only WebView, an accepted MASVS PLATFORM-2 deviation pinned in masvs.check.ts: its page is built
  from constants and validated ids, every navigation goes through embedNavigation (the player's own page stays, other https pages go
  through the link confirm, everything else is blocked; frames inside it only from youtube.com, youtube-nocookie.com, googlevideo.com
  and ytimg.com over https), no file access, no extra windows. Nous's decision 37138 accepted it (option A). It needs this new APK
  (react-native-webview 14.0.1).
- Greek for every new word; Settings › Tabs names Resources and Media among the tabs that always show (SpaceApp stores no switch for them).

## 0.3.6 (2026-11-14, versionCode 306)
- Quotas, for ADMINs: SpaceApp's Resources accounts panel (q-20261114-090634-f3ca, nous_msg:b25f1b9e). Under the provider cards an
  «Accounts» list shows every Codex, Antigravity and Claude account (never an e-mail) with its state, its 5h and weekly share left and
  when each resets next, available first. Codex and Claude accounts carry «Resets N»; it moved here from the Claude card. Only you
  spend a reset: the button asks first, an unknown result keeps its request for «Retry reset», and a paired phone only shows the counts.
  On a provider's own screen the list holds only that provider's accounts. Other roles see the provider cards as before.
- Reset times inside a day also name the clock, «in 5h 37m · 21:53», as SpaceApp's formatUntil (q-20261114-093206-2da8); the
  clock is the phone's own time zone.
- Quotas accounts as in SpaceApp's Nous dock (q-20261114-093206-2da8, q-20261114-094131-c1fa): provider tabs that share the row and
  wrap, the four availability counts (All, Available, Back soon, Exhausted) two by two and each a filter, reset times that wrap instead
  of being cut.
- Captcha mode reaches about 15 fps (emulator, TestUFO, 12 lanes: 4.5 before) with SpaceApp's served-once frame handout
  (q-20261114-094704-01b6, stable since 14/11 10:00). The app's frame polls are unchanged: asking ahead of the page added nothing on top.

## 0.3.5 (2026-11-14, versionCode 305)
- Claude limit resets (SpaceApp f08e447ae5, operator nous_msg:2cdc2f9a): the Claude card in Quotas lists each Space Gateway account
  that holds a Claude profile with its state and a «Resets N» button, as the Claude cards in SpaceApp's Resources › Accounts & quotas.
  Only you spend a reset (nous_msg:734436b0): the button asks first, and nothing in the app or Nous presses it. An unknown result
  keeps its request, so «Retry reset» checks the same one instead of spending another credit. A paired phone only shows the counts.
- A spent week with a reset credit at hand reads «Limit reached», not «Week exhausted», and each credit counts as a week of room
  when the rows are ordered (quotaCapacity, as the web). The rows appear once the server carries the credits (SpaceApp after
  f08e447ae5 is promoted).

## 0.3.4 (2026-11-14, versionCode 304)
- Captcha mode (operator 14/11 nous_msg:6345d547): in the Teleport, the frame rate in the top bar (shield and «N fps») is a switch.
  On, twelve frame polls are out at once instead of two on a paired phone (its channel carries 16 requests at once; four on a direct
  connection, where Android opens at most five to one host), so 16.7 fps measured where a round trip takes 670 ms (2.8 before), and
  every move of the finger goes with the time it was made: the server (SpaceApp, teleport input `at`) plays them on the page with the
  same gaps and in order, a little behind the finger, never all at once and none dropped. Off, as before: moves a newer one passed drop.

## 0.3.3 (2026-11-14, versionCode 303)
- Go to pane (operator 14/11 nous_msg:8596b29a): Go to pane on the board and a decision's Take me there open a browser or copilot
  browser pane live in the Teleport, the page in its mobile version (phone size, Android user agent, touch), driven by touch and the
  phone keyboard. Any other pane opens its details as before.
- A browser the idle reaper closed starts again from the phone, as it was with its tabs, then teleports (SpaceApp 15f03a1807; an
  older SpaceApp says the browser is closed). A failed Go stays on the Teleport and says why: an agent holds the browser, or the
  browser is closed. It never moves you to another screen.
- Teleport frames: two long polls are out at once, staggered, so the next frame is already asked for while one travels: up to twice
  the frames on a slow link. A still page's change still travels once.
- Inbox (dock 38717eb601, operator nous_msg:eb36261e): the header's Inbox count opens the list of the lines waiting for Nous's next
  round, oldest first (`GET /api/nous` `inboxItems`).
- Panes: a saved Waits on filter no pane has any more reads as Any wait instead of an empty board (dock 38717eb601).
- Score: the rows under the graph follow the chosen range, 24 hours, 7 days or 30 days (dock 68fdb34d60, operator nous_msg:cf45a823;
  `NousScore.periods`). The headline and graph stay the 7 days' score.
- A media download that fails shows the error and Try again instead of spinning for ever (0.3.2 emulator checks).
- What the app downloads (files, media, updates) goes to its files, no longer its cache, which Android empties when storage runs low;
  each start clears the last run's (0.3.2 emulator checks).
- Needs you: a card unblocks its own plan, times its own ask, and Since then skips another plan's report (fix/needs-you-own-plan,
  nous_msg:832a500e).
- The oll4.com funding tab is gone, as from the dock on 7/11 (nous_msg:e9c06cd8). Contracts and Greek synced with SpaceApp stable.

## 0.3.2 (2026-11-13, versionCode 302)
- Marketing: installs by the launcher's --ref channel and the visit-to-active-install funnel, as in SpaceApp (68ef830cf6).
- Battery: the WireGuard status read (every 2 s while the tunnel is up) runs only with the app in front; Settings left open behind the app no longer wakes it.
- Battery (13/11, measured on the emulator): Nous's emblem is one still frame at rest and loops only while Nous thinks. The loop at rest
  kept the phone drawing about 30 frames a second for as long as the app was open. Reduce motion now also stops it while the app runs
  (the image read the setting only when it loaded).

## 0.3.1 (2026-11-13, versionCode 301)
- Battery (13/11: 0.3.0 drained the phone and made it stall): nothing runs while the app is behind other apps. The live event
  stream, every screen's timed reads (goals, task runs, quotas, operations, programs, applications, crypto, marketing, a held
  pairing, waiting uploads) and Teleport's frames and heartbeat stop in the background and read at once on return; notifications
  come from the push wake and the 15-minute background check as before. The paired phone's channel closes 10 s after its last
  background request and reopens in front only, after 5 s, 10 s, 20 s ... up to 5 minutes for drops in a row (it reopened every
  5 s, all day). The WireGuard tunnel leaves out PersistentKeepalive (a packet every 25 s on a tunnel that outlives the app).

## 0.3.0 (2026-11-13, versionCode 300)
- Downloads over 32 MiB on a paired phone (13/11: «SpaceApp answered 413» saving the 0.2.38 APK from Shared on 0.2.37): Save to
  Downloads and the update (banner Update now, Settings › Updates) read the file over the channel in 16 MiB byte ranges written to
  disk, with "Downloading… N %". The update resumes from the part on disk and checks SHA-256 as before; SpaceApp still refuses any
  single answer over 64 MiB. A paired phone's update no longer sends the channel token as a cookie (it was refused with HTTP 401).
- The APK keeps its native libraries compressed: about 48 MiB instead of 69 MiB, so Nous 0.2.37 can save it from Shared in one answer.

## 0.2.38 (2026-11-13, versionCode 238)
- Files tab (operator nous_msg:0093b06f): the Shared tab is now Files, with Agent Files and Shared side by side. Agent Files lists
  every file with its folder, size and date, filters by folder and refreshes on a pull. Tapping a file opens it full screen: photos
  zoom, videos and audio play in the player, PDFs are drawn page by page, text and Markdown are shown as text; anything else opens
  with an app of the phone. Open with… and Download are on every preview.
- Upload to Agent Files: pick any files (videos too, several at once), a room and a folder (or a new one), then Upload. The sheet
  closes at once; each file waits on the phone and goes to SpaceApp in 4 MiB pieces in the background, with a progress bar, so a
  large video never sits in memory. Offline, after an app kill or a lost answer it resumes where SpaceApp stopped. Needs a
  SpaceApp with the Agent Files chunks route (POST /api/rooms/:id/agent-files/chunks); an older one shows why and Try again works
  after it is updated.
- Uploads over WireGuard (Cody, 13/11): a file sent while SpaceApp was out of reach directly no longer fails with "the WireGuard
  tunnel is up now. Send it again.": once the tunnel is up, the upload (an attachment or an Agent Files piece) goes again on its own.
  Its time limit grows with its size (two minutes plus a second per 32 KiB) instead of a fixed two minutes that cut big videos off.

## 0.2.37 (2026-11-13, versionCode 237)
- Teleport (operator nous_msg:6d87d2a6, 3bbf77d1): Go now on a Needs you card whose target is a Space browser pane opens that
  pane's page live and full screen on the phone, with real touch: tap, scroll and swipe go to the page as touch, the phone keyboard
  types into the page's fields (Enter and Backspace too), plus Back, Reload, Photo from the gallery or Take a photo into the page's
  file field, and Open on the phone for a "continue on your phone" link. No chat box. While teleported the pane is a phone (its
  viewport, mobile user agent and touch) and goes back on close; only changed frames come, sized to the phone, with an fps label.
  A browser pane's details have "Open the page live" too. An agent holding the browser gets a "using this browser now" notice.

## 0.2.36 (2026-11-13, versionCode 236)
- Every change is instant (operator nous_msg:b6803eac, nous_msg:acccb43f): Settings › Tabs, Models (provider, models, effort,
  fallback), History, Work on my behalf, Away, Got it, Mark read, "It no longer needs me", the Needs peek's Later and Shared's
  Remove change on tap and save through the outbox that Send uses (saved on the phone, survives no network and a kill, the last tap
  wins). Only SpaceApp's refusal puts the switch back, with "Not saved, tap to retry" (or Dismiss). Signed answers, signatures,
  goals, pane replies, Stop and Clear still wait for SpaceApp: a signature and Play Integrity are valid only for a short time, and
  a new goal needs SpaceApp's id.

## 0.2.35 (2026-11-13, versionCode 235)
- Send always works (operator nous_msg:acccb43f): no offline banner; Send is enabled whenever there is text or a file. The message
  shows at once with a clock, waits in an outbox saved on the phone (survives a kill), and goes oldest first as soon as SpaceApp is
  reachable (poll, tunnel up, app in front). Each carries a clientId, so a retry never makes a second message on SpaceApp. A message
  SpaceApp refuses shows "Not sent - tap to retry" (or Remove). Files upload after Send, with the message.
- Instant actions: Got it (Done), Mark read (Updates) and "You could have decided this" show at once and save in the background (a
  refusal puts them back); a plan's answer goes through the outbox.
- Shared (operator nous_msg:a101d8a1): Save to Downloads on every share; a WireGuard .conf share has Import, which stores it as the
  tunnel (asks before replacing one) and opens the tunnel page.

## 0.2.34 (2026-11-09, versionCode 234)
- Settings › Tabs (operator nous_msg:5b21060a, brief asevt:ReQosViXazjB): one switch per tab of the top row, the same dockTabs as
  SpaceApp's Settings › Nous › Dock tabs (keys read from the contract; Conversation and Signature always show, oll4.com funding is
  gone). A paired phone's refusal (400 MOBILE_BODY) says where to change them.
- Tablets (Galaxy Tab S10 FE+), same APK: a window 600 dp or wider shows the tabs in a side rail with their names and each view in a
  readable column (840 dp at most); tablets turn to landscape and back, phones stay portrait and look as before.

## 0.2.33 (2026-11-08, versionCode 233)
- Every provider outside Space Gateway in full (operator nous_msg:d818e183, brief asevt:IjGDZonB7-q1): vercel-gateway, jev-typesafe,
  make-... open their account card with everything Space keeps (status, balance, used so far, limit, left, models, last checked) above
  "not reached through Space Gateway". A failed re-read keeps each source's last answer, so a provider's screen never empties; when
  Space has no answer for the provider yet, the screen says so. Models show the first three and "+N", so a pool's token usage stays
  on the first screen. Check: src/lib/ui-text.check.ts.

## 0.2.32 (2026-11-08, versionCode 232)
- Every provider in full (operator nous_msg:d818e183, brief asevt:RFBMj2AW8b3M): the Gemini card (`google-gemini`) opens Gemini's token usage
  (GOOGLE_AI), and every free or granted Space Gateway pool (`gateway-<provider>`: Azure OpenAI, Groq, NVIDIA NIM, Inception, Adaption, AMD
  Token Lab, Jina, Mixedbread, AgentRouter, Free.ai, Z.AI, SiliconFlow, OVHcloud, Mistral, Bedrock, Vertex...) opens its own usage instead of
  "not reached through Space Gateway": the server names those rows from its own provider list, newer than the app's vendored one.
  Check: src/lib/token-usage.check.ts.

## 0.2.31 (2026-11-08, versionCode 231)
- A provider in full (operator nous_msg:d818e183, 9/11 00:01 BKK): every card in Quotas (Claude, Codex, Antigravity, Copilot, Kimi Code,
  each API provider) opens its own screen with its quota windows or balance and its token usage by day, week or month: tokens, requests
  and cost against the span before, the daily graph, by process and by model, for the provider only, never an account. Needs SpaceApp
  dc3b089c19 (`provider` on /api/nous/token-usage); an older one says it does not break usage down by provider yet. A provider not reached
  through Space Gateway (Vercel, Make, jev) shows its balance only. Token usage in Quotas also lists By model. Check: src/lib/token-usage.check.ts.

## 0.2.30 (2026-11-08, versionCode 230)
- Pairing in the release build (operator decision 29a5afd6, plan clipboard:kTV3y2lwO-99 step 14): Settings › Paired SpaceApps (signed in)
  and Or pair with a code (signed out) open the QR scanner (Scan the code) in every build, not only in test builds made with
  EXPO_PUBLIC_PHONE_CHANNEL=1; Nous Pro stays test-build only. Check: src/lib/settings-rows.check.ts.
- Code from an SMS in the Needs you window (operator nous_msg:45826986, 8/11): the card's code field takes the card's whole width (Send
  beside it, Details under it) instead of a "Typ…" stub, opens the number pad (sms-otp autofill stays), and the window stays above the
  keyboard its own field raised instead of hiding while the keyboard is up; it no longer folds after 20 s once he taps the field.

## 0.2.29 (2026-11-06, versionCode 229)
- Update download survives a longer break (brief asevt:e_N9qF4-tJCN, operator nous_msg:18474de7): 8 resumes with growing pauses (about
  70 s without network) instead of 3 (about 12 s), and the part already on disk stays, so Update now after an error continues from its %
  instead of 0; the SHA-256 check still decides (a wrong file is deleted).
- Settings › Operations over the paired channel (brief asevt:nt6_Xeb2wwbw, SpaceApp c94082d547): every POST carries the decide signature
  over `spaceapp-admin-op-v1` (method, path, exact body; biometric prompt), the four bodiless ones send no body (`{}` signed differently and
  was refused with DECIDE_SIGNATURE); the block is hidden on a phone paired without decide.

## 0.2.28 (2026-11-06, versionCode 228)
- Operator 6/11 (nous_msg:2f11fa870829443daadecea4, nous_msg:18474de7f88f41ccb4fbc848, brief asevt:48yN9ZTXoke8):
  - Quotas per provider only: no count or list of accounts anywhere. Gone: «0/1 ready», «6/10 ready», the availability bar, «Every account
    has quota» / «N back soon» / «N not connected», «(10 accounts)», «N without a 5h window», «N of M accounts report no quota», Copilot/Kimi
    «N accounts» and «over N subscription accounts». One card per provider: left now for 5h and the week, each with its next reset, and the
    share at reset with the pace. Claude's card counts the gateway pool's accounts (it showed no figures with only the gateway). The summary
    says «the least of N providers»; the «Under 5% left» banner names the provider.
  - Update download: straight into a file (DownloadTask) that resumes from the bytes on disk after a dropped connection, up to 3 times;
    the SHA-256 is read from the file in 64 KB pieces by the new local module `nous-file-hash` (Kotlin MessageDigest). The whole APK is
    never read into memory (FileHandle.readBytes of 72 MB threw OutOfMemoryError updating to 0.2.27).
- Requests: search by keywords over every request, open and closed (operator nous_msg:82daac31, dock 8071d44597): any word, accents
  folded, combined with the status filter, the counts follow it. Stable before 8071d44597 refuses it: «Η αναζήτηση θέλει νεότερο SpaceApp.»
- Settings › Operations (operator nous_msg:7f3a38f5 / 5249d11d, dock 122de4d701): promote, push to GitHub and Gitea, clean disk, clean
  worktrees, restart a service; each confirms first; ADMIN only, hidden where SpaceApp has no such routes.
- Requests: an answer is not completion (operator nous_msg:2c610048, dock 14e83bb1ef): a task without a confirmed Done shows the new red
  status «Δεν ολοκληρώθηκε» / "Not done" (NOT_DONE), in the filter with its count, and counts in the Requests tab badge with In progress.
  «Απαντήθηκε» stays for pure questions (the server derives it).
- Settings › Operations follows the Interface language (dock b085c589a9): service states and the server's answers (with their numbers and
  ids) show in Greek when the app is in Greek; Greek from SpaceApp's table (ui-text-space-el.ts synced from b085c589a9).

## 0.2.27 (2026-11-05, versionCode 227)
- Quotas › Token usage (dock c14a6a8dfa, operator 5/11 17:26 BKK, brief asevt:7AQMDfHnQYC-): Day/Week/Month, a graph per day, totals with the
  change against the span before, by process and provider (tokens, share, requests, tokens a request, $), the top risers; days in
  the owner's zone. Hidden while SpaceApp has no `/api/nous/token-usage` (stable before c14a6a8dfa).
- By process shows categories (App Studio, Freelance Copilot, CLI panes, Closed or removed panes, Nous · <kind> turns), never room or pane
  names, as the server groups them since dev 84c81a44c1 (brief asevt:0CyR2xfesyGH); name and value on one line, bar and detail below.
- Operator 5/11 18:15 UTC (nous_msg:781819c5ba0440fbbee8682c, brief asevt:uSmuQNed-Sfw):
  - Quotas: per provider only, never an account: no "By account" rows in Token usage, the low-quota line names the provider
    ("Codex: 3% left (weekly)") and the card's "Next back" has no account.
  - All Nous tabs on ONE row: it scrolls sideways (about 8 visible on a 411 dp (1440×3120) phone), keeps the chosen tab in view and keeps 44 pt targets.
  - Sign badge: the number was App Studio's test request; the server no longer counts test requests (stable 5286d8d0d0), and the app reads the
    board again after a signing.
  - Signatures: My signatures lists every saved signature (default mark, Rename, Make default, Delete, each also in Agent Files › Signatures) and
    draws and saves a new one with an optional name; signing a document picks the signature for every spot, or one per spot, or draws a new one
    (kept in my signatures unless switched off). Reads `/api/signatures*` (contracts a3d5a0b497); the old `/api/signature` routes are gone.

## 0.2.26 (2026-11-05, versionCode 226) — release-signed (fd4581c0), from 9123683, released 5/11 14:04 UTC, Agent Files › Apps/Android (artifact:RIMUNvz7XvQc, APK artifact:0Eeqa6bf0QUA)
- Crash reports with Sentry (plan clipboard:vK0t_Fa5yrBR step 6, brief asevt:FPtHkAO_gar5): no DSN in the app; after the app knows its server
  it asks `/api/mobile/sentry/nous` and starts only with the DSN it gives (none, an error or no answer: nothing starts, nothing is sent). An
  allowlist keeps the code location, release, environment, phone model and app version; messages, prompts, mail, tokens, URLs, the user, the
  request, extras, tags and attachments go, in JS (`sentry-scrub.ts`, self-check) and for Android's own reports (modules/nous-sentry, set
  before the SDK starts). Release builds upload the Hermes source maps and the R8 mapping only with SENTRY_AUTH_TOKEN.
- Quotas shows only what this installation has (dev 520b8ba95c, brief asevt:-Jx0SHcLS1DS): API providers with a key, pools and Copilot/Kimi
  cards with an account (a runtime switched off has none), one empty state for a clean install.
- Screenshots allowed (operator 5/11 13:02 BKK, brief asevt:bmguzEKw12SW step 1): FLAG_SECURE only with the new Settings switch «Απόκρυψη
  οθόνης από screenshots», off by default; an accepted MASVS PLATFORM-3 deviation (masvs.check.ts, masvs-l2.md).
- Parity with SpaceApp stable since 0.2.25 (brief asevt:bmguzEKw12SW step 2, ~/agent-workspace/nous/app-parity/nous-app-gap.md):
  - Score tab (96fe0c6f5c, 2a0b63d675; variables Marketing d03b244e5f, Lost tokens 4801850247, Browsers 3daad95dc7): the score with its 24 h
    and 7 d change, the graph (1 h to 30 days), one list with costs first and their share, a thin bar and the details on a tap.
  - Marketing tab (43711d39df): score and trend, each platform's score, stats sources, every post numbered, filter by platform, search, a
    post opens on a tap.
  - Jobs (2000ce064e): Rejected and Invited follow the company's latest outcome; the search also finds the status and the outcome.
  - Self-hosted (b9a5a876a4): tabs the server's `settings.dockTabs` switches off (Startup, funding, Crypto on a new install) are hidden.
- MASVS L2 self-check of 0.2.25 (plan clipboard:kTV3y2lwO-99 step 7, brief asevt:pzGesC0RRqie, `masvs-l2-0.2.25.md`):
  - STORAGE-2: sign-out and unpair cleared only the `downloads` cache folder, so images and texts read over the channel (`media`, `text`,
    since 0.2.17) and the PDFs to sign with their drawn pages (`signatures`, 0.2.25; the pages sat loose in the cache, a new file each open)
    stayed on the phone. Now every fetchToCache folder (one typed list) and expo-image's disk and memory cache go; the pages are drawn beside
    their PDF under one name per page.
  - AUTH-3: «Sign all spots» and Save signature asked only for a confirm. Now fingerprint, face or PIN every time (a phone with no screen
    lock keeps only the confirm).

## 0.2.25 (2026-11-04, versionCode 225) — release-signed (fd4581c0), from 49093a1, released 4/11 16:43 UTC, Agent Files › Apps/Android (artifact:CW6Q4KXrjXSx, APK artifact:UF_aCl9tM6D4)
- Signature in Me (operator 4/11 18:38 BKK, plan clipboard:2qSLIT_csvPm step 4; API on stable 41810db18e): the documents waiting for the
  operator's signature (a count on the tab, «Open to sign» from the needs-you card and its notification), their pages drawn on the phone (Android
  PdfRenderer, modules/nous-pdf) with the spots and fields marked, the phone and date fields, the saved signature or a new one drawn with a
  finger (kept as the saved one unless turned off), «Sign all spots» after a confirm; the -signed copy is in Agent Files beside the original.
- MASVS L2 self-check of 0.2.24 (plan clipboard:kTV3y2lwO-99 step 7, brief asevt:EwEAnWpZph7b, `masvs-l2-0.2.24.md`):
- Android 10 is the floor (minSdk 29, was 24; operator asevt:Eh35DCKNihMo): TLS 1.3 by default, file-based encryption, BiometricPrompt and
  scoped storage on every phone that runs Nous. Android 7-9 phones cannot install this version; StrongBox stays optional (TEE otherwise).
- A risky needs-you ask and a RELEASE, DESTRUCTIVE or EXTERNAL decision are no longer answered with words from the notification: the
  shade passes neither the lock nor the fingerprint signature. Their notification opens the card (a decision keeps Approve, which opens
  the app, and Decline).
- Firebase no longer makes an FCM token at first start for every install (`firebase_messaging_auto_init_enabled` false); Nous asks for one
  only when notifications are turned on.

## 0.2.24 (2026-11-04, versionCode 224) — release-signed (fd4581c0), from c2cf230, released 4/11 05:31 UTC, Agent Files › Apps/Android/Nous-Android-0.2.24.apk (artifact:3yoGcwOXsutA, sha256 d3980a52…)

- The header names the model that actually runs the turn and each answer names its model (605a1ee); core dbf7429c09 is on stable
  1556cbb224.
- Settings names that model too, never "Auto" (Nous card Model, Provider and models row; operator nous_msg:b9829c8e).
- Overview's Appointments show date and time in Settings › Date & time (zone, 12/24 h, date pattern), like the dock (nous_msg:33855799).
- Jobs and Crypto keep their last filter, as every other Nous tab does (nous_msg:40a252b1).

## 0.2.23 (2026-11-04, versionCode 223) — release-signed, from e8e74e6, released 4/11 04:17 UTC, Agent Files › Apps/Android/Nous-Android-0.2.23.apk (artifact:6pGOTB3CkHzk)

- Needs you pushes carry buttons by place, as the dock: off Space "Done, all good" / "There is a problem" (with words), here the
  recommended answer (only when it carries no risk) + Answer, in a pane none; answered from the notification itself. The background task
  read a local notification's data from the wrong field (dataString), so every answer from the shade, also a decision's Decline/Reply,
  did nothing. A push to a closed app now runs its task (entry index.ts defines the tasks before the router; the 15-minute check ran
  closed neither). A tap opens the card first and open in Needs you, never the pane, also on a cold start (brief asevt:AmFHESNi7TV3,
  proven over FCM on the lab; check in notify-logic.check.ts).
- Job applications and Crypto tabs, as the dock (stable d2ea450350, 94db0aa607): funnels in the phone layout, filters with counts,
  search; stages, verdicts and reason groups stay the server's (briefs asevt:NCSKkOtEy1U9, asevt:b9NuDFI3kNkn).

- Two new tabs beside Goals, as the dock (stable 74ad07733b, plan clipboard:17yLAnH5ZpyF): "Startup programs" and "oll4.com funding" read
  GET /api/nous/programs: counts that filter (approved, in progress, waiting, rejected, to re-apply, other; kept per page), the approved total
  per currency, search, group by parent or project, one card per program (status, amount, next date or an overdue reply, re-apply); its details
  and mails, with Open in Gmail, open only on a tap. Hide sensitive data covers the programs' words. With Task runs (15 tabs) the tab rows are
  three of five, so each tab keeps 44 pt on a 360 pt phone; the chosen tab takes more room for its name (brief asevt:ZXj_PHNLr5N5;
  check in programs-logic.check.ts). A paired phone reads them after core q-20261103-154827-1033 (dev).
- "This phone is unpaired" no longer deletes a pairing: SpaceApp's 4403, the relay's 4503 and a reply without the pinned key are not
  signed by that key, so a hostile relay could have said them. The red screen shows as before; the pairing keeps its keys and offline copy,
  Settings > Paired SpaceApps marks it, Use tries it once more, and a completed new pairing with the same SpaceApp replaces it
  (MASVS P3-3, brief asevt:bKNaDfLjYe00; check in pairing-hold.check.ts).
- Nous Pro reaches up to 5 SpaceApps through the relay: past that the relay (oll4-cloud 640267b) closes 4402 and Nous says so and
  how to free a place, instead of "SpaceApp closed the channel (4402)" (plan clipboard:kTV3y2lwO-99 step 5, brief asevt:onIvut17ilH_).
- Quotas "Under 5% left … · N more" counts each subscription account and window once: the Space Gateway's pool lists the connected
  Claude accounts again, so "· 1 more" was the same window twice (brief asevt:Adu9o95_y5Gp; check in quota-logic.check.ts).
- Nous Pro: the subscription button shows Play's free trial ("14 days free, then $6.00 a month"); Play Billing takes the free-trial
  offer when this account may still have one, else the base plan (plan clipboard:kTV3y2lwO-99 step 6, brief asevt:x0LLY70wQ2fX).
- A relay-only phone shows the red re-pair screen when SpaceApp removes its pairing, and the update screen below the floor: the relay
  (oll4-cloud ca5f986) passes SpaceApp's own 4400-4499 close as 4500-4599, the code only (plan steps 5/6, brief asevt:DT0xMgQOQeNX).
- MASVS L2 self-check of 0.2.22 (step 7, `masvs-l2-0.2.22.md`): Settings › This phone also warns when a debugger or Frida is attached
  or the app is not signed by oll4.com; cleartext is off in the manifest (Android 7-8.1 allowed it by default) and the server field
  refuses http:// with its reason.

## 0.2.22 (2026-11-02, versionCode 222) — released 3/11 01:59 BKK, Agent Files › Apps/Android/Nous-Android-0.2.22.apk

- The red Quotas icon and its "Under 5% left" line count only subscription windows (Claude, Codex, Antigravity); API providers never
  turn it red (operator 2/11, brief asevt:anx6Kfb39Pjc). The API cards keep their own colours.
- Parity with the stable Nous dock (SpaceApp 4feaf8b43e, brief asevt:ycORKua78C-2, parity.md rows 36-48): Clear keeps decisions in
  Needs you and Decisions and out of the conversation (clearedAt), NOTHING_NEW answers hidden; steps, decision bodies and the Needs you
  card's own words in the agents' language; card facts Mail, Page, Site, "What the agent checked" and "Last try failed"; Go now sends its
  answer once; "Always answer like this"; one-time code answers with SMS autofill; Codex reset credits on Quotas; an Appointments card on
  Overview; the Greek table re-synced. Expo SDK 58 patch updates (expo 58.0.22, expo-router 58.0.29).
- MASVS L2 core gaps, the app's side (plan clipboard:kTV3y2lwO-99 step 7, brief asevt:eF4AW4AJthdu, SpaceApp be031ca0ab): a SpaceApp
  that answers 426 APP_UPDATE_REQUIRED (any request) or closes the channel 4426 (pairing or connect) shows a blocking "Update required"
  screen with its minimum version, the Agent Files update over the Google sign-in (still served to an old app) or the browser path, and Try
  again; the pairing stays. Play Integrity: with EXPO_PUBLIC_PLAY_CLOUD_PROJECT_NUMBER set (none yet), a standard integrity token bound to
  SpaceApp's request hash goes with the pair request and, as the req frame's `int`, with every signed answer; without it, or when Play
  gives none, nothing is sent and pairing goes on. Contracts synced from SpaceApp dev at be031ca0ab. New self-checks:
  update-required.check.ts and integrity.check.ts; the channel e2e also covers 4426 and the token fields against SpaceApp's own code.
- MASVS L2 (plan clipboard:kTV3y2lwO-99 step 7, brief asevt:MfSuSMKrBmqc): FLAG_SECURE whenever signed in, by Google too, so no
  screenshot, recording or Recents thumbnail shows decisions, files or the conversation; the lock on open cannot be turned off while a
  SpaceApp is paired; a link in Nous's answers or a request opens only after a dialog shows its whole address and real host (http and https
  only, a `user@` prefix cannot hide the host); the launcher-badge (Samsung, HTC, Sony, Huawei, Oppo, ShortcutBadger) and install-referrer permissions are blocked. New self-checks:
  links.check.ts and masvs.check.ts (backup and transfer rules, blocked permissions, no cleartext, no tokens in logs, no WebView, links
  through the confirm, FLAG_SECURE, the lock). The audit is in the plan's masvs-l2.md.
- Nous Pro 2b (plan clipboard:kTV3y2lwO-99 phase 2b, brief asevt:hWDP_Z8F8QR3): Settings > Nous Pro. Free or "Nous Pro until …", the
  subscription through Google Play Billing 9.1 (modules/nous-billing: products, the purchase sheet, acknowledge, Restore), and the
  purchase token turned into the licence service's SAL1 licence (Ed25519, 7 days, bound to this phone's licence key, renewed with under 4
  days left, at most once per 10 minutes after a refusal). With a licence the instance channel also runs over the SpaceApp relay
  (rendezvous id in the QR and the Noise prologue, 64 KiB frames, the same Noise channel on top): a relay-only code pairs, and a pairing
  whose own address cannot be reached goes through the relay. When Pro ends the phone is Free again and keeps its pairings, conversation
  copy and settings; a relay-only SpaceApp then says it needs Nous Pro. No production licence key is pinned yet (EXPO_PUBLIC_LICENSE_KEYS),
  so release builds stay Free; test builds with EXPO_PUBLIC_FAKE_BILLING=1 buy for nothing from a lab licence service. The relay's and the
  licence service's refusals read in Greek on the pairing and Pro screens. Dev's operator-safe mail fact line reads in Greek.
- Nous Pro 1c (plan clipboard:kTV3y2lwO-99 step 4, brief asevt:CvJ8-UZgVfNC): every SpaceApp on the phone keeps its own space. Its offline
  conversation, what was already notified and what was opened sit in their own folder (the Google sign-in's stay where they were), so
  switching under Settings > Paired SpaceApps no longer wipes anything, and removing a pairing drops its folder. The Google sign-in is the
  list's first row. The red screen (design §1, ADR-013) blocks the app when a pairing ends: 4403 means its key changed or this phone was
  removed or not allowed in time; IK's message 2 not proving the pinned key means a wrong key answered. Its keys are already gone, Back
  does nothing, and the only ways out are Pair again or the Google sign-in. A rotation the pinned identity did not sign keeps the old pin and
  warns. "Always approve" is not offered on a paired phone (contract §5). A paired SpaceApp's decision notifications carry no Decline/Reply
  buttons, as those answer over the Google sign-in.
- Account facts never reach the operator (dock 71805a8c56, operator 2/11 09:49 BKK, brief asevt:J-CoLeJDMvuD): decisions, Needs you cards,
  pane rows and the phone's notifications drop Space's sign-ins, connected Google accounts and Vault logins, also from bodies stored before.
- Goal delete signed (C9, dev q-20261101-221652-d16a, brief asevt:unvaDoLisKn9): from a phone that may decide, Delete asks for the
  fingerprint (the goal's text as the title, Delete as the answer) and sends `x-space-mobile-sig` over the goal's id and text; contracts
  synced from dev (cdeabd3281) for `mobileGoalContentHash`.
- X-Space-Client on every /api/nous request (plan clipboard:4TXfIZzj8ITW step 5, 908c5bb): the phone channel's req frame carries it as
  `x-space-client` (left out while the synced contracts refuse it), and so do attachment and image reads, by cookie or over the channel.
- Needs you as the dock (operator 1/11 «στην γλώσσα που εχω ορισει … επεξηγηματικα», brief asevt:wo9unZd80wf2; web 33b60a668d, 5717a10290):
  cards in the operator's language from the server's own translation (`payload.translated`, also for older cards) with Show original;
  each card says its question, why, what it unblocks and by when, links and steps once, with what Nous checked folded; a card whose
  body starts with its clipped question takes that whole line as its heading. docs/parity.md has the yes/no per item.
- Artifacts on Needs you (dock R23-3, 4a6a2e4650, brief asevt:atOevtNG05sq): a card that names `artifact:<id>` shows each one above its
  answers (image, video, else a button that opens it), captioned with the option that names it.
- Space's facts on a decision (dock 78a190f367): Vault logins, sign-ins, connected Google accounts and mail one line each, in Greek.
- Real cards read once and in Greek (dock d045fa4df1, brief asevt:icy68eUpuZt3): an agent card in the old layout (Needs:/Options:/Report:)
  says its ask and its why once, also translated; a question clipped mid-list takes the whole list as its heading. On a decision, what
  Nous checked folds away and the action line is in Greek.
- Space ids on Needs you read as what they name (dock 70c07280e6, brief asevt:GS1KA2qSsQLV): «flq:…» is «ερώτηση freelance», qm:207 is
  VM 207, a plan named next to its id loses the id; tickets, code and links stay; Show original shows the ids. Since then says the pane
  board's line in the operator's language.
- Security review fixes (Nous Pro MASVS-L2 internal review, rows A1-A7; brief asevt:4uDgEq9rPla7):
  A1 `android.allowBackup: false`, secure-store's `fullBackupContent` kept for Android 11 and lower; A5 the cached downloads folder goes on unpair
  and sign-out; A4 the decide key sets `setInvalidatedByBiometricEnrollment(true)` explicitly; A6 the biometric prompt's subtitle is the
  answer it signs (Approve, the option, the words); A2 one channel response is capped at 64 MiB, beyond it the request is refused;
  A7 Settings > This phone warns (only) when the phone looks rooted or the decide key is in software; A3 noted where the Noise key is made.
  Lab emulator builds (EXPO_PUBLIC_LAB_CAPTURE=1) add "Lab: test the decide key" there, to prove A4/A6 without a SpaceApp that grants decide.
- Nothing leaves the phone by backup or device-to-device transfer (brief asevt:2u5OP9UFM0AQ, review A1 follow-up): Android 12+ ignores
  allowBackup=false for device transfer on some phones (a dry run on the lab emulator exported 9 shared-preferences files), so
  `plugins/data-extraction-rules.js` points `android:dataExtractionRules` at rules that exclude every domain from both cloud backup and
  device transfer.

## 0.2.21 (2026-11-01, versionCode 221) — test build, not released

- Nous Pro 1c (plan clipboard:kTV3y2lwO-99 step 4, brief asevt:fQTbTlpkaMdc): while a SpaceApp is paired over the phone channel the app's window is FLAG_SECURE
  (no screenshots, screen recordings or Recents thumbnail; nous-decide-key `secureScreen`); the Google sign-in screens are unchanged.
  Lab emulator builds made with EXPO_PUBLIC_LAB_CAPTURE=1 stay capturable for proofs.
- Hide sensitive data (Settings > This phone, kept on the phone; brief asevt:rcL5Wo3BIcqW, SpaceApp web b7bd840143 and
  q-20261101-123356-ff19): for screenshots, a cover hides only the requests' and goals' own words. On Needs you that is the question,
  room/pane, details, Since then, the title line, options, the answer field, errors and the filters, and decision cards are covered whole.
  On Goals it is the head line, text, criteria, plans, waits, last move, evidence, work history words, the add/edit fields and the loop
  line. Space's labels, Go to pane, Dismiss, status, rank, %, bar, Limit, Next turn and Cost stay readable. Taps pass through. Must ship
  in the next release.

## 0.2.20 (2026-11-01, versionCode 220) — not released yet

- The whole app in the chosen language (plan clipboard:32etNsBgtbI- step 3, brief asevt:SZbc5UteKIHw): with SpaceApp's Settings > Language
  on Ελληνικά every tab, card, button, filter, empty state, dialog, error and Settings page reads in Greek; English stays the default and
  the fallback. Greek comes from SpaceApp's own table first (scripts/sync-ui-text.mjs copies it, here from f0a767c290, which contains dev
  6d53aa4952), the app's own lines are in src/lib/el/. On Needs you the producers' fixed lines read in Greek too ("Mail Copilot needs you
  (…)", "What should Mail Copilot do with this mail?"), options and (Recommended) included; answers still send the original option. The
  chosen language is remembered across restarts. `npm run check` fails when a t() line has no Greek or a Greek line loses a {slot}.
  Uppercase labels drop the Greek tonos (ΑΠΟΜΕΝΕΙ ΤΩΡΑ), as Greek capitals are written.

## 0.2.19 (2026-11-01, versionCode 219) — not released yet

- Needs you in the chosen language (plan clipboard:32etNsBgtbI- step 3, brief asevt:40rqIpk0iTu6, SpaceApp dev 98e79fffb1): the lines
  Space writes into a card (Recommended "…" by your rule / by your last N answers, Since your answer, answers the …'s question, Space's
  account facts) read in Greek when SpaceApp's Settings > Language is Ελληνικά (`uiLanguage`, unset follows Voice input's Greek: SpaceApp's
  own uiLanguageOf, read from /api/auth/me), older cards included; English stays the default. The app has no Go now banner. Must ship in
  the next release.

## 0.2.18 (2026-11-01, versionCode 218)

Released 1/11 06:24 UTC on Nous's order (briefs asevt:SqSiEUhxU0fL, asevt:rOMRjubSCtPg): Agent Files › Apps/Android/
Nous-Android-0.2.18.apk (artifact:psg7IC9cCKH7), release key; every item proven first on the lab emulator (versionName 0.2.18).

Release build (brief asevt:SqSiEUhxU0fL): everything since 0.2.16 below (goals % only with a limit, History period, Task runs, attachment
preview, X-Space-Client header). Nous Pro 1c's phone channel stays in the code but Settings shows it only in builds made with
EXPO_PUBLIC_PHONE_CHANNEL=1, as its brief (asevt:Fm_J6RF9R7LE) is test-build only; a phone already paired in a test build still sees it.

## 0.2.17 (2026-11-01, versionCode 217) — test build

- Nous Pro phase 1c (plan clipboard:kTV3y2lwO-99 step 4, brief asevt:Fm_J6RF9R7LE): Settings > Paired SpaceApps pairs this phone with a
  SpaceApp by its QR code (Settings > Account > Mobile app), after the fingerprint is compared: Noise XXpsk3, then Noise IK sessions on
  wss /api/mobile/channel with SpaceApp's own contracts vendored unchanged (@noble/*; the Cacophony and fixed vectors pass in
  `npm run check`). Every request of the paired SpaceApp goes over the channel as frames (chunked bodies, uploads, events, ping, rekey,
  scope changes, rotation re-pin); nothing is kept before `paired`; held phones read only and check every 10 s until Allow; 4403 wipes
  the pairing and says so. The decide key is a P-256 Keystore key (StrongBox, else TEE) with attestation over the handshake hash and a
  strong biometric per use (native module nous-decide-key); RELEASE, DESTRUCTIVE and EXTERNAL decisions and risky needs-you asks are
  signed over the content shown. The Google sign-in keeps working beside it; push stays on it (phase 2).
- History period (plan clipboard:8riKjb1krKyL step 4, brief asevt:6fbJXmhj9jgN): Settings > History picks 7, 14, 30, 60 or 90 days
  (`history.periodDays`, as SpaceApp's Settings > Personal > History; read from /api/auth/me, saved with PATCH /api/user-settings); the
  Load tab offers no range longer than it. SpaceApp already filters every history answer to it. Read-only on a paired phone.
- Phone channel: at most 16 requests in flight per session (the rest wait); the pairing code field has no suggestions or autofill.

## 0.2.16 (2026-11-01, versionCode 216)

Released 1/11 00:01 UTC on Nous's order (brief asevt:5ZRFHR67jJQe, every item since 0.2.14 in): Agent Files › Apps/Android/
Nous-Android-0.2.16.apk (artifact:wy2gnd1LJRre), release key; proven first on the lab emulator (versionName 0.2.16 read back).

- Goals: "Work history" replaces the log (operator 1/11 03:35 BKK, plan clipboard:jNDx8l-vMEl9, brief asevt:cNadF-wQNXSY): what was
  done for the goal, newest first and whole, read when opened from GET /api/nous/goals/:id/history; filter chips per kind with their
  counts, "Load earlier" pages back, "Open plan" and the pane's link on each entry; open state per goal kept.
- Goals show a percentage and its bar only with a limit, a deadline or a measurable target, shown as "Limit" (plan
  clipboard:ESIzQb7rHGQM).
- Task runs tab, ADMIN only as its route (plan clipboard:GA__W4qBxSPR): every run of the scheduled tasks with how it ended, status
  and task filters with counts, tap a task to see only its runs, "Load earlier runs"; read every 20 s while in front. With it the
  tabs sit seven and six.

## 0.2.15 (2026-10-31, versionCode 215)

- Attachments: a sent .docx, PDF or code file shows its text in the preview (the server's `?text=1`, as the dock), PDFs and other
  files keep Open and Download; code files on the phone read as text, and a .ts file (Android calls it video/mp2ts) goes up as text
  (plan clipboard:h90wb7l2Ns7q step 3, brief asevt:UBvwkZ4XclbI).
- Requests: the tab carries a badge with the number of requests In progress, like Needs you (operator 1/11 03:41 BKK, brief
  asevt:LgIhZFUS09aC); read with the other badges from GET /api/nous/requests?limit=1 `counts`, none at 0.

## 0.2.14 (2026-10-31, versionCode 214)

Released 31/10 19:02 UTC on the operator's order (22:05 BKK): Agent Files › Apps/Android/Nous-Android-0.2.14.apk (artifact:BfWyGHiMWVpN),
release key; proven first on the lab emulator (space-app-studio-apk-proof.mjs, versionName 0.2.14 read back).

- Goals: a goal's log pages back through every event with "Load earlier" (dock d86f5f1273, brief asevt:137lDCW9aksH); the view sends
  the newest 10.

## 0.2.13 (2026-10-31, versionCode 213)

- Fix: files attached on the phone never uploaded ("SpaceApp could not be reached"): SDK 58's fetch (expo/fetch) refuses React
  Native's {uri} form parts, so the phone's file now goes as a part that reads its own bytes, under its own name and type.
- Attachments go up one at a time (dock d900fb6069, brief asevt:QdercILyuVfT): the files after the first read "Waiting to upload", the
  one going up "Uploading…", each failure stays on its file; Send waits for all of them. A file removed while it waits is never sent.
- Load keeps each range's last answer across restarts; Load and Requests compile under the React Compiler again (0 skipped).

## 0.2.12 (2026-10-31, versionCode 212)

- Quotas (brief asevt:Yinu4R5ciyQ2, Bruno/Zoe's patch taken by hand over 0.2.11): the "free at reset" figure is SpaceApp's own
  quotaLeftAtReset / subscriptionQuotaAtReset from the contracts (no copy), the usage route's `atReset` when SpaceApp sends it;
  a provider with no figure says why ("unknown (no weekly usage reported)"); "Left now" over the 5h/Week averages.
- From today's dock changes: files upload one at a time (SpaceApp refused a 5th at once), no cap on files per message; Needs you
  reads every page; Decisions, All: "Load earlier decisions" past the newest 50 answered; plan cards and Agent Files read every page.

## 0.2.11 (2026-10-31, versionCode 211)

- Needs you as in the web dock: Nous's open decisions are listed with the needs-you requests (newest first) and counted in the
  tab's badge; filters by Room, Pane, Source, Kind and Plan, each choice with its count, and Clear.
- Requests: a Status filter with the count of each status (All, Done, Answered, In progress, Waits for you, Not answered yet).
- Done: Got it removes the entry at once. Done lists, as before, only completed requests still open or read (acknowledged ones
  never come back), like the web's Done tab.
- Quotas (dock d648d61866, 1b5bf00a75, feat/nous-quotas-left): every provider card says what will be left at its reset at the current pace,
  "56% free at Fri 01:00 · under pace", the same figure and colour as SpaceApp's account menus (quotaLeftAtReset over the same accounts);
  Antigravity per model group; Copilot and Kimi Code from their account balances, or "unknown" with the server's reason; API providers
  show the balance or budget left, else "Unknown" with why. Under 5% left on any account or API budget the Quotas tab turns red and the
  tab names the lowest one.
- Load: a new tab (dock 16b5a50b6e): the share of the server's and the token pools' capacity in use as a flowing graph with no numbers on
  it (1 h, 24 h, 7 days, 30 days), the parts as bars, the averages with their trend; read every 10 s and moving only while it is shown.
- The view tabs wrap to a second row on a phone instead of scrolling, each count inside its tab; the order is the dock's (Requests before Shared).
- An opened plan fills the screen with "Back to <view>" (Android's back closes it too) and "What it needs from you" at the top: its
  needs-you cards and decisions to answer there, or a reply to Nous with the plan's id.
- A decision an allowance holds shows no Approve or Not now and is not counted: only "Runs by itself when this clears: …".
- Remembered across restarts: an open plan and the Requests status filter, with the tab, sections and filters remembered since 0.2.7.
- Every request carries X-Space-Client (app=NOUS_ANDROID, version, PHONE/TABLET, the screen, the window size), so Nous knows where you
  write from.
- Fix: a tap could close the app after Android started a second window of it (SpaceApp Android 0.2.3's crash): every screen uses its
  own router (useRouter); npm run check refuses the global one.
- docs/parity.md: every list with the web's route and filter next to the app's.

## 0.2.10 (2026-10-31, versionCode 210)

- Plans and Overview: plans a pane works on come first under "Running now · N" (green), then "Waits on you · N" (amber), then the rest
  grouped by what they wait on; a row of three coloured counts at the top of Plans. A plan counts as running while it is active, or
  while it is in progress, waits on nothing and its pane reported less than 15 minutes ago (a pane between two turns). Live stats
  orders its plans the same way.
- Overview starts with the app's version ("Nous 0.2.10").

## 0.2.9 (2026-10-31, versionCode 209)

- Plan colours you cannot miss, wherever a plan shows (Plans, Overview, Live stats, plan cards in the conversation, a goal's plans): a
  plan a pane works on right now is green (tinted card, green bar on the left, green progress, a pulsing dot and Running); the others
  are grey and say what they wait on; blocked is amber, failed red.
- Settings shows the version at the top, large, with the app's icon.

## 0.2.8 (2026-10-31, versionCode 208)

- Attachment preview: a tap on any attachment, before you send it and in sent messages, shows it: images full screen with pinch zoom,
  drag and double tap, video and audio in the player, text files as text, a PDF in your PDF app, anything else Open with or Download.
- Voice input in Greek and English: an EL/EN switch beside the mic (remembered); the phone recognizes your voice on the phone itself when
  it has that language's offline pack, else with the phone's own speech recognition. Free: no key and no tokens (Bruno/Finn's
  feat/voice-el-en).

## 0.2.7 (2026-10-31, versionCode 207)

- The app icon you picked: the brain in the geometric owl style (icon v3 B, GPT Image), on the home screen, in the round and themed
  icons, in notifications and on the splash.
- Nous remembers what you opened or closed and shows it the same after you close and reopen the app: the tab you were on, open goal
  cards and their logs, Live stats, the Panes filters and collapsed rooms, Plans' dates, the Decisions filter, Show everything on a
  decision, Needs you details, and the steps and room-news rows in the conversation. Goals, decisions and rooms that are gone are
  forgotten; a damaged setting goes back to the default.
- Requests tab next to Shared: every message you sent Nous, oldest to newest, with Done / Answered / In progress (with the plan's %) /
  Waits for you / Not answered yet; a Done row opens to where it is live and its summary; Load earlier requests.
- New version on every open and return: "New version X.Y.Z" with Update now and Later, and one notification per new version.
- Plans list colours like SpaceApp's Nous dock: running, waiting / paused / planned, blocked or failed, done.
- Latest stable libraries for Expo SDK 58 (expo 58.0.21, react-native 0.88.1, expo-router 58.0.28 and the rest); expo-doctor clean.
- Released 31/10 06:58 UTC: the test build the operator checked and approved («All good: release 0.2.7», 13:01 BKK), unchanged (build apk-20261031-043651-2d470c from 8593ef1, sha256 cb80cbf4…): Agent Files › Apps/Android/Nous-Android-0.2.7.apk artifact:AU0xyajs7kKp, room Media artifact:gnC2Tcc4ojd5, tag v0.2.7. Check for updates offers it from 0.2.4 on.

## 0.2.6 (2026-10-31, versionCode 206)

- Quotas tab, as in SpaceApp's Nous dock: one card per AI provider (accounts ready, 5-hour and weekly quota left on average, when
  the next one is back) and the API providers with their balances; it reads again every minute while shown.
- Done tab, as in the dock: the requests Nous finished, with the plan and the merge-queue ticket, each until you tap Got it.
- Tabs in the dock's order: Conversation, Needs you, Done, Shared, Decisions, Overview, Panes, Plans, Goals, Quotas.
- The bottom bar in the style of the ChatGPT and Claude apps: + in a round button, the round Send only once there is something to
  send (Stop while Nous thinks), else the mic.
- Older messages and the up arrow now use SpaceApp's paging (live on stable); Clear conversation only clears the screen.
- The icon is unchanged: it waits for your pick of the new set.
- Built 31/10 02:27 UTC from 60aa1bc (build apk-20261031-021059-fe6c50, room Media artifact:E-9CG1dmLgLw); the build tool copied it to
  Agent Files › Apps/Android/Nous-Android-0.2.6.apk (artifact:Mks6eHpDbpvh). The operator installed it; everything after it is 0.2.7.

## 0.2.5 (2026-10-31, versionCode 205)

- Shared is a tab next to Needs you, with its count, as in SpaceApp's Nous dock (no longer an icon in the header). Until SpaceApp
  serves it, it says Nothing shared.
- Older messages: Load earlier messages at the top of the conversation, and on scrolling to the top; Go to my last message walks
  every one of your messages, loading older pages as it goes, after the oldest the newest again (needs SpaceApp's paging; until
  then it works over the loaded messages). Clear conversation keeps them reachable through Load earlier messages.
- Goals start collapsed: one line per goal; a tap opens the full card, another closes it.
- The icon is unchanged: the new options wait for your pick.
- Release-signed (same certificate). APK artifact:80w1emnwDUx0 (build apk-20261031-011453-1e7959, tag v0.2.5); Agent Files ›
  Apps/Android/Nous-Android-0.2.5.apk artifact:tvkcQ94wKRAY (sha256 2896acc4…). From 0.2.4: Settings › Check for updates finds it.

## 0.2.4 (2026-10-30, versionCode 204)

- Settings › Check for updates: the newest Nous-Android-X.Y.Z.apk in Agent Files › Apps/Android; Update to X.Y.Z downloads it with
  the app's session, checks its SHA-256 and opens Android's installer (the first time Android asks to allow installs from Nous).
  Works from this version on.
- Shared with you: an icon with a count beside delete lists the Agent Files Nous shared for a while (for approvals); images and text
  open in the app, PDF and the rest in an app of the phone; Remove ends only the share. Shows once SpaceApp has the route.
- Go to my last message goes one of your messages further back on every press (it kept showing the newest).
- The icon is unchanged: new options are on the way.
- Release-signed (same certificate), installs over 0.2.3. APK artifact:TMv9J6akMq6U (build apk-20261030-180203-8dcbbb, tag v0.2.4);
  Agent Files › Apps/Android/Nous-Android-0.2.4.apk artifact:qlf9ULwvNh9K (sha256 df1685c0…).

## 0.2.3 (2026-10-30, versionCode 203)

- The first load no longer hangs for a minute or two after the tunnel comes up: every request gives up after 8 s (uploads after
  2 minutes) and counts as out of reach, so the WireGuard fallback runs and a read tries once more (also when the tunnel is
  already up); a write is never sent twice. The tunnel coming up reloads the conversation and the board at once.
- The message field stays above the keyboard on every screen (it hid under it inside the views).
- Header: SpaceApp's own Nous brain (NousBrain3D), turning, with sparks along its links while Nous thinks; a status dot. The
  On/Off switch moved to Settings ("Work on my behalf", unchanged).
- Conversation in the look of the ChatGPT and Claude apps: your messages in round bubbles, Nous's answers as plain text the full
  width, one rounded composer with + (Take a photo, Attach files), Go to my last message, the mic and a round Send that turns
  into Stop while Nous thinks; a round "to the latest" button while reading further up; the brain on the empty conversation.
- Settings shows the version and versionCode under its title.
- Release-signed (Vault key, same certificate), installs over 0.2.2. APK artifact:O9SrZFhd8QJq (build apk-20261030-163905-6143d6,
  tag v0.2.3).

## 0.2.2 (2026-10-27, versionCode 202)

- Settings shows the installed version, versionCode and package (read from the installed APK), as SpaceApp Android tells its version.
- WireGuard falls back on its own, as SpaceApp Android does: when a request finds SpaceApp out of reach, the saved tunnel comes up
  (only once Android allowed the VPN, at most once a minute) and a read tries again; a write is never sent twice. Switch in
  Settings > WireGuard tunnel, on by default.
- Release-signed (Vault key), installs over 0.2.1 / 0.2.0 release builds. APK artifact:4dSdd5AqyHRw (build apk-20261027-200339-4b4014,
  tag v0.2.2).

## 0.2.1 (2026-10-27, versionCode 201)

- Release-signed with the app's kept Vault key, like the release-signed 0.2.0; installs over it (not over a debug build). APK
  artifact:YFQ8tZ19UWJH (build apk-20261027-193610-96bb64, tag v0.2.1).
- Ordered lists in Nous's answers and plans count from their first number (a plan's "1. 1. 1." reads 1, 2, 3, as on the web).
- Pane board: the dock's words (Go to pane, Task: …, Review in the pane); the board keeps updating when only Needs you fails to load.
- An image waiting to be sent shows its thumbnail, as in the dock.
- Take a photo beside Attach files: the phone's camera, the photo goes like an attached file (SpaceApp Android's file chooser does
  the same).

## 0.2.0 (2026-10-27, versionCode 200)

- The dock's header and its seven views in its order and words: Conversation, Needs you, Decisions, Overview, Panes, Plans, Goals;
  Settings in the header. New: Needs you (answer a pane's question here), Plans (holds, Unblock first, dates, every plan by what it
  waits on), Goals (add, edit, reorder, pause, drop, reopen, delete), the plan view and plan cards, Live stats, the streaming draft,
  sent files full size, video and Download.
- Push (FCM): SpaceApp's own push wakes the app, which posts its notifications with Approve, Decline and Reply.
- TypeScript 7 (typecheck), React Compiler on every component, types from @space/contracts.
- Version scheme: versionCode = MAJOR × 10000 + MINOR × 100 + PATCH.
- Two APKs of the same commit (tag v0.2.0): debug-signed (artifact:_lQlgN3kBIFZ, installs over 0.1.0) and release-signed with
  the app's Vault key (artifact:P4LTIjM-kgdr, build apk-20261027-190454-08eee8; needs the debug build uninstalled once).

## 0.1.0 (2026-10-24, versionCode 1)

- Conversation, decisions, operator cards, pane board, overview; WireGuard tunnel, Google sign-in (PKCE app handoff), local
  notifications, hold-to-talk, share target, biometric lock, offline copy. Debug-signed (App Studio).
