// Greek for the Nous app's own strings in this area that SpaceApp's table (ui-text-space-el.ts) lacks; keyed by the exact English the
// app passes to t(). {name} slots take t()'s vars. Same voice as SpaceApp's Greek: informal (σου), short.
export const EL_NEEDS: Record<string, string> = {
  // The header's "Under Nous" mark (Space b51bcd352b's Greek).
  'Under Nous {label}': 'Υπό τον Nous {label}', 'This Nous answers to Nous {label}:': 'Αυτός ο Nous αναφέρεται στον Nous {label}:', 'Since {time}': 'Από {time}',
  'Your answer could not be sent.': 'Η απάντησή σου δεν στάλθηκε.', 'It could not be dismissed.': 'Δεν αφαιρέθηκε.',
  // A card with nowhere to go in Space (dock 0896e3e292, its Greek).
  'Done, all good': 'Το έκανα, όλα καλά', 'There is a problem': 'Υπάρχει πρόβλημα',
  // The appointment reminder's channel and button (operator 17/11, nous_msg:e58363a2).
  Appointments: 'Ραντεβού', Join: 'Μπες',
  // The card said once (dock 33b60a668d): its labels and the translation toggle, the dock's own Greek.
  Why: 'Γιατί', Unblocks: 'Ξεμπλοκάρει', Deadline: 'Προθεσμία', Steps: 'Βήματα', overdue: 'εκπρόθεσμο',
  'Show original': 'Δες το πρωτότυπο', 'Show translation': 'Δες τη μετάφραση',
  // The card's files and its language line (plan clipboard:T2uboz26Oh3q S4, S6; the web's Greek, dev 17a45eb3e7).
  Translated: 'Μετάφραση', Original: 'Πρωτότυπο', 'No longer available': 'Δεν υπάρχει πια', 'Choose this': 'Διάλεξε αυτό',
  // The pane a card brought the operator to (dock 9346dbd951 FocusBar).
  'Why you are here': 'Γιατί είσαι εδώ',
  // Server-written card titles and questions (apps/api: pane-reports, mail-copilot/notify, copilots' wiring; contracts makeNeedsYouAsk).
  '{who} needs you ({where})': '{who}: σε χρειάζεται ({where})', '{who} needs you': '{who}: σε χρειάζεται',
  'What should Mail Copilot do with this mail?': 'Τι να κάνει το Mail Copilot με αυτό το μήνυμα;', 'What should happen next?': 'Τι να γίνει μετά;',
  // Decisions and the decision card.
  'Earlier decisions could not be loaded.': 'Οι παλαιότερες αποφάσεις δεν φορτώθηκαν.', 'Your answer could not be saved.': 'Η απάντησή σου δεν αποθηκεύτηκε.',
  'Always approve: every time Nous asks to {kind}.': 'Πάντα έγκριση: κάθε φορά που ο Nous ζητά να {kind}.',
  'A note for Approve, or answer in your words': 'Σημείωση για την Έγκριση, ή απάντησε με δικά σου λόγια',
  'The files could not be read.': 'Τα αρχεία δεν διαβάστηκαν.', 'The file could not be read.': 'Το αρχείο δεν διαβάστηκε.',
  'the first {count} of {total} characters': 'οι πρώτοι {count} από {total} χαρακτήρες',
  'You could have decided this': 'Μπορούσες να το αποφασίσεις μόνος σου', 'Your feedback could not be saved.': 'Το σχόλιό σου δεν αποθηκεύτηκε.',
  // The header, shared controls, sign-in, update and lock.
  'Nous keeps its notes and decisions; the messages leave the conversation and Load earlier messages still shows them.':
    'Ο Nous κρατά τις σημειώσεις και τις αποφάσεις του· τα μηνύματα φεύγουν από τη συζήτηση και το «Φόρτωσε παλαιότερα μηνύματα» τα δείχνει ακόμα.',
  'The conversation could not be cleared.': 'Η συζήτηση δεν καθαρίστηκε.', 'Connecting to SpaceApp…': 'Σύνδεση στο SpaceApp…',
  'under 5% left: {what}': 'απομένει κάτω από 5%: {what}', 'Lists the choices': 'Δείχνει τις επιλογές', 'Close the list': 'Κλείσε τη λίστα',
  'Open Settings': 'Άνοιξε τις Ρυθμίσεις', 'Your session ended: it expired, was revoked in SpaceApp Settings, or you signed out everywhere.':
    'Η σύνδεσή σου έληξε: έληξε, ανακλήθηκε στις Ρυθμίσεις του SpaceApp ή αποσυνδέθηκες παντού.',
  'Set the server and the tunnel, then sign in to talk to Nous.': 'Όρισε τον server και το tunnel, μετά συνδέσου για να μιλήσεις με τον Nous.',
  'The update could not be installed.': 'Η ενημέρωση δεν εγκαταστάθηκε.', 'New version {version}': 'Νέα έκδοση {version}',
  'Android’s installer is open: tap Update there. The first time, Android asks you to allow installs from Nous.':
    'Ο εγκαταστάτης του Android είναι ανοιχτός: πάτα Ενημέρωση εκεί. Την πρώτη φορά το Android σού ζητά να επιτρέψεις εγκαταστάσεις από το Nous.',
  'Downloading… {percent} %': 'Λήψη… {percent} %', 'Update now': 'Ενημέρωσε τώρα', Later: 'Αργότερα',
  'Unlock Nous': 'Ξεκλείδωσε το Nous', 'Turn off the lock': 'Απενεργοποίησε το κλείδωμα', 'Approve: {title}': 'Έγκριση: {title}',
  'Nous is locked': 'Το Nous είναι κλειδωμένο', Unlock: 'Ξεκλείδωμα', 'This decision was already answered.': 'Αυτή η απόφαση έχει ήδη απαντηθεί.',
  'Your approval could not be saved.': 'Η έγκρισή σου δεν αποθηκεύτηκε.',
  // Plans wherever they show (plan card, plan chip: plan-logic.ts planTone); a plan or pane is neuter in Greek.
  'Plan: {title}': 'Πλάνο: {title}', '{title} progress': 'Πρόοδος: {title}', 'next: {step}': 'επόμενο: {step}',
  'Plan not found': 'Το πλάνο δεν βρέθηκε', 'Loading the plan…': 'Φορτώνει το πλάνο…', 'Close the plan': 'Κλείσε το πλάνο', 'Open the plan': 'Άνοιξε το πλάνο',
  Blocked: 'Μπλοκαρισμένο', blocked: 'μπλοκαρισμένο', 'Not running': 'Δεν τρέχει', Planned: 'Σχεδιασμένο',
  'Waits on you': 'Περιμένει εσένα', 'Waits on a third party': 'Περιμένει τρίτο', 'Waits for a date': 'Περιμένει ημερομηνία', 'Waits for the promote': 'Περιμένει το promote',
  // The linked SpaceApps' decisions (dock LinkedNousDecisions, Nous 15/11).
  'From linked SpaceApps': 'Από συνδεδεμένα SpaceApp', 'From {label}': 'Από {label}',
  // Approving or answering a linked Nous's decision asks the operator's own step-up first (Space 7d72e55c49, the web's Greek in this app's voice).
  'Your SpaceApp password': 'Ο κωδικός σου στο SpaceApp',
  // Google first, the password only the other way (operator 17/11, web StepUpConfirm 046a6aea7e).
  'Confirm it is you; then your answer is sent.': 'Επιβεβαίωσε ότι είσαι εσύ· μετά στέλνεται η απάντησή σου.',
  'Confirm with Google': 'Επιβεβαίωση με Google',
  'Google did not confirm it is you. Try again, or type your password.': 'Η Google δεν επιβεβαίωσε ότι είσαι εσύ. Δοκίμασε ξανά ή πληκτρολόγησε τον κωδικό σου.',
  // Or a link by mail, the password behind a link (operator 17/11, dock 22b7c3c6c5; the web's Greek, the phone pastes the link).
  'Email me a link': 'Στείλε μου σύνδεσμο με email', 'Use my password instead': 'Χρήση του κωδικού μου',
  'A link is on its way to {address}. Copy it from the mail within 15 minutes and paste it here.': 'Ένας σύνδεσμος έρχεται στο {address}. Αντίγραψέ τον από το email μέσα σε 15 λεπτά και επικόλλησέ τον εδώ.',
  'A link is on its way to your address. Copy it from the mail within 15 minutes and paste it here.': 'Ένας σύνδεσμος έρχεται στη διεύθυνσή σου. Αντίγραψέ τον από το email μέσα σε 15 λεπτά και επικόλλησέ τον εδώ.',
  'Link from the mail': 'Σύνδεσμος από το email', 'Paste the whole link from the mail.': 'Επικόλλησε ολόκληρο τον σύνδεσμο από το email.',
  'Send a new link': 'Στείλε νέο σύνδεσμο',
  // The unified «Εισερχόμενα» (web 650021d8d7, brief asevt:rwRmWU6xxGnd): its pills as the brief names them. 'Completed' is SpaceApp's «Ολοκληρώθηκε» (the card's one tap, 0.6.4).
  'Updates & alerts': 'Ενημερώσεις & ειδοποιήσεις', 'Archive & search': 'Αρχείο & Αναζήτηση',
  'Mark all read': 'Σήμανση όλων ως αναγνωσμένα', 'Loading the inbox': 'Φόρτωση εισερχομένων', 'Nothing completed yet': 'Τίποτα ολοκληρωμένο ακόμα',
  'The inbox could not be loaded. Try again.': 'Τα εισερχόμενα δεν φόρτωσαν. Δοκίμασε ξανά.',
  'Waits on Nous': 'Περιμένει τον Nous', 'Waits on the server': 'Περιμένει τον server', 'Waits on another plan': 'Περιμένει άλλο πλάνο',
  // The simple card (SpaceApp 606715dd2a): the web's Greek; the live lines are the server's (ask-live.ts).
  'Go to the page': 'Πάμε στη σελίδα', 'I already did it': 'Το έκανα ήδη', 'Close without answering': 'Κλείσιμο χωρίς απάντηση',
  'Close without answering?': 'Κλείσιμο χωρίς απάντηση;', 'What it asks is cancelled without an answer.': 'Ό,τι ζητά ακυρώνεται χωρίς απάντηση.',
  'Closed without answering': 'Έκλεισε χωρίς απάντηση', 'More': 'Περισσότερα', 'Other answers': 'Άλλες απαντήσεις',
  'Go and ask for it again': 'Πήγαινε και ζήτα το ξανά', 'Open it again': 'Άνοιξέ το ξανά', 'Tell the agent': 'Πες το στον agent',
  'Problem? write it to the agent': "Πρόβλημα; γράψ' το στον agent", 'Is there a problem? write it': "Υπάρχει πρόβλημα; γράψ' το",
  'The page is open and waits for you until {time}.': 'Η σελίδα είναι ανοιχτή και σε περιμένει ως τις {time}.', 'The handoff ran out at {time}.': 'Η παράδοση έληξε στις {time}.',
  'The agent moved on:': 'Ο agent προχώρησε:', 'The pane was closed.': 'Το pane έκλεισε.', 'The page is no longer open.': 'Η σελίδα δεν είναι πια ανοιχτή.',
  'The page is open and waits for you.': 'Η σελίδα είναι ανοιχτή και σε περιμένει.', 'The pane is open and waits for you.': 'Το pane είναι ανοιχτό και σε περιμένει.',
  'The handoff ran out.': 'Η παράδοση έληξε.', '1 more answer': '1 ακόμη απάντηση', '{count} more answers': '{count} ακόμη απαντήσεις',
};
