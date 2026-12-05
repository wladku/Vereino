# QA Scenarios — since 2026-11-27

Report window: **2026-11-27 → 2026-12-02** (routes for base `main`). Issue: [#1031](https://github.com/wladku/Vereino/issues/1031). Previous report: `qa-scenarios-2026-11-26` ([#843](https://github.com/wladku/Vereino/issues/843)).

## Executive Summary

- Reviewed **110 merged PRs**, all into `main`, none into another branch. 1 is excluded (the previous run of this report, #854). 3 were already open PRs in `qa-scenarios-2026-11-26` (Q1, Q3 and Q4 there) and are only listed here. The other **106** are new.
- The new PRs make up **35 scenarios** (14 P0, 16 P1, 5 P2) covering 48 of them; **58 PRs** need no manual check (docs, specs, tests, CI, dependency bumps). Some scenarios go beyond the window on purpose: the cash handover (merged on 26 November, re-run here for the pilot coaches) and **3 cards for the open SZSP PRs** (phases 2–4), marked "not yet merged".
- Riskiest theme: the pilot. Coaches of prospective clubs now test on staging in a seeded fictional club, so the first things they touch must work on a phone: the invitation link and QR code that activates their account, the installable app, Today, attendance, lifts, fees and the cash handover. Next to that the operator gets the pilot register, and the club administrator sees the pilot's end date and decision.
- Also new for members: parent lifts (switched on by the administrator), image consent with history and event photos shown publicly only with consent, section sign-up up to acceptance and a trial session, a coach moving one training of a series, and SZSP copy view phase 1.
- For the owner and operator: Google-only sign-in for staff, per-club keys in Vault, the Open Mercato 0.10.1 upgrade, and the VPS stack (TLS gate, deploy, backups, host check).
- 27 items could not be settled from the code; they are listed under "Unresolved items".

## How to use this report

- **Pilot coaches** test on **staging** in the pilot club made by `club_core seed-pilot` (profile `docs/ops/pilot-club.example.json`, fictional people only, `.example` e-mails). Use a phone, or a browser window 375 px wide, for every role except the club administrator and the treasurer's back-office pages, which run on the desktop (`/backend`).
- Use only the fictional example club data. Never type a real child's, guardian's or coach's name, e-mail or phone number on staging.
- The interface is in **Polish**. Every quoted label („…”) is the text of a Polish catalog (`pl.json`) on `main`; for the open SZSP PRs it is the text on the PR's branch. "…" or N stands for a value that changes.
- Operator scenarios run in a shell on staging or on a disposable database, never on production. The open SZSP PRs (Q-cards) run only for the owner, in a sandbox preview: `node ~/vereino-sandbox-env/sandbox.mjs preview <PR>`.
- Tick each "verify" bullet and file a new issue for anything under "what can go wrong" that you see. Scenario ids (Q1 …, S01 …) are stable within this report only.

## Recommended QA Order

| Id | Priority | Role | Scenario | PRs |
|---|---|---|---|---|
| S01 | P0 | coach (pilot account `trener@pilot.example`), then a section coordinator or a guardian of the same group | A group coach moves one training of a series from the phone | [#1011](https://github.com/wladku/Vereino/pull/1011) |
| S02 | P0 | coach (`trener@pilot.example`) on a phone; the treasurer, or the club administrator (holds `payments.cash.settle`), on a phone for „Dziś” and on the desktop for the back-office list | Cash handover: the coach sends, the treasurer or administrator confirms or rejects (regression) | [#795](https://github.com/wladku/Vereino/pull/795) |
| S03 | P0 | club administrator (desktop), guardian `rodzic@pilot.example` (phone) | The administrator switches parent lifts on; a guardian gives the lifts consent; switching off hides everything | [#926](https://github.com/wladku/Vereino/pull/926) |
| S04 | P0 | operator | Operator edits dates, marks a club paid, extends or ends the pilot | [#996](https://github.com/wladku/Vereino/pull/996), [#1001](https://github.com/wladku/Vereino/pull/1001), [#1013](https://github.com/wladku/Vereino/pull/1013) |
| S05 | P0 | club administrator, operator | Pilot-ending reminders, deciding status and the club administrator's view | [#1002](https://github.com/wladku/Vereino/pull/1002) |
| S06 | P0 | club administrator (desktop), guardian (phone, private window) | Personal invitation link and QR code: admin issues it, guardian activates the account | [#888](https://github.com/wladku/Vereino/pull/888), [#998](https://github.com/wladku/Vereino/pull/998) |
| S07 | P0 | coach (Marek, `trener@pilot.example`), second coach of another group, coordinator | Coach and coordinator hand out invitation links on the phone (scope) | [#888](https://github.com/wladku/Vereino/pull/888) |
| S08 | P0 | section coordinator, club administrator | Accepting an application: family is added, places, waiting list and season changes | [#891](https://github.com/wladku/Vereino/pull/891) |
| S09 | P0 | guardian (phone), club administrator (desktop) | Guardian's image consent with history; staff cannot grant it | [#896](https://github.com/wladku/Vereino/pull/896), [#1008](https://github.com/wladku/Vereino/pull/1008) |
| S10 | P0 | club administrator (desktop and phone), guardian (phone), anyone not signed in | Photos on club events: public only with consent | [#897](https://github.com/wladku/Vereino/pull/897), [#900](https://github.com/wladku/Vereino/pull/900), [#901](https://github.com/wladku/Vereino/pull/901) |
| S11 | P0 | guardian or adult member (not administrator), administrator | Member changes the password in the phone app | [#892](https://github.com/wladku/Vereino/pull/892) |
| S12 | P0 | club administrator (desktop), treasurer (phone), coach (phone, control) | Staff who connected Google can sign in only with Google | [#895](https://github.com/wladku/Vereino/pull/895) |
| S13 | P0 | operator (shell) | Per-club encryption keys in Vault: fail-closed writes and key deletion | [#916](https://github.com/wladku/Vereino/pull/916) |
| S14 | P0 | club administrator (desktop), parent, coach (phone) | Regression smoke after Open Mercato 0.9.0 → 0.10.1 | [#887](https://github.com/wladku/Vereino/pull/887), [#928](https://github.com/wladku/Vereino/pull/928), [#929](https://github.com/wladku/Vereino/pull/929), [#947](https://github.com/wladku/Vereino/pull/947) |
| S15 | P1 | guardian or coach (any member who sees the group thread); coach or administrator to produce the change | A moved training is headed „Zmiana terminu.” in its thread, a cancellation „Termin został odwołany.” | [#1007](https://github.com/wladku/Vereino/pull/1007) |
| S16 | P1 | two guardians of the same group (pilot parent plus a second guardian account, both with consent) | Guardians offer, ask for and agree a lift on the phone (guardian view fixes, notification links, write limit) | [#926](https://github.com/wladku/Vereino/pull/926), [#981](https://github.com/wladku/Vereino/pull/981), [#988](https://github.com/wladku/Vereino/pull/988), [#943](https://github.com/wladku/Vereino/pull/943) |
| S17 | P1 | coach (`trener@pilot.example`), plus a guardian to make a lifts write | The coach's Transport tab and „Bez transportu” counts (attendance answers, refresh after a write) | [#930](https://github.com/wladku/Vereino/pull/930), [#975](https://github.com/wladku/Vereino/pull/975), [#986](https://github.com/wladku/Vereino/pull/986) |
| S18 | P1 | operator (shell) | Operator seeds the fictional pilot club on staging (dry run, run, re-run, refusal outside staging) | [#991](https://github.com/wladku/Vereino/pull/991), [#1000](https://github.com/wladku/Vereino/pull/1000), [#1012](https://github.com/wladku/Vereino/pull/1012) |
| S19 | P1 | coach (test coach "Marek Trener (test)"), club administrator for activation | The test coach sees a living club on the phone after the seed | [#991](https://github.com/wladku/Vereino/pull/991), [#1000](https://github.com/wladku/Vereino/pull/1000), [#1012](https://github.com/wladku/Vereino/pull/1012) |
| S20 | P1 | operator | Operator signs in, lands on the pilot list and sees a new club | [#996](https://github.com/wladku/Vereino/pull/996), [#1013](https://github.com/wladku/Vereino/pull/1013) |
| S21 | P1 | operator (shell and desktop) | Monthly count of active players and size tier | [#1001](https://github.com/wladku/Vereino/pull/1001) |
| S22 | P1 | any member or guardian | Installing the club's app on a phone (Android Chrome, iPhone Safari) | [#882](https://github.com/wladku/Vereino/pull/882), [#907](https://github.com/wladku/Vereino/pull/907) |
| S23 | P1 | coach, administrator, parent (second phone, not signed in) | Group sign-up QR code for coaches | [#890](https://github.com/wladku/Vereino/pull/890) |
| S24 | P1 | section coordinator (phone), coach of the group (phone), applicant (e-mail, status page) | Trial session for an applicant (coordinator proposes, coach marks) | [#905](https://github.com/wladku/Vereino/pull/905) |
| S25 | P1 | club administrator (setting), coach (list) | Club sets a PZPN certification level and gets the "Do SZSP" list | [#1024](https://github.com/wladku/Vereino/pull/1024) |
| S26 | P1 | coach, coordinator/administrator | A session changed after marking asks to be re-marked | [#1024](https://github.com/wladku/Vereino/pull/1024) |
| S27 | P1 | platform superadmin (no person, no club grant), club administrator for comparison | No "Access denied" toast on the dashboard for a caller without the club grant | [#940](https://github.com/wladku/Vereino/pull/940) |
| S28 | P1 | operator (shell) | TLS gate `tls-ask` and VPS boot rules | [#948](https://github.com/wladku/Vereino/pull/948) |
| S29 | P1 | operator / owner (GitHub Actions + shell) | VPS deploy, rollback and restaging a release commit | [#949](https://github.com/wladku/Vereino/pull/949), [#958](https://github.com/wladku/Vereino/pull/958), [#979](https://github.com/wladku/Vereino/pull/979) |
| S30 | P1 | operator (shell) | Backups of uploaded files, restore, and the host check | [#957](https://github.com/wladku/Vereino/pull/957), [#973](https://github.com/wladku/Vereino/pull/973) |
| S31 | P2 | operator/administrator (shell), coach, coordinator | SZSP planning reminders (e-mail and notification) | [#1024](https://github.com/wladku/Vereino/pull/1024) |
| S32 | P2 | club administrator (back office), coach (member list) | Back-office training outlines and the outline part filter | [#883](https://github.com/wladku/Vereino/pull/883) |
| S33 | P2 | operator (shell), parent (phone, only with a Facebook test user) | Facebook sign-in pin and oversized deletion bodies | [#840](https://github.com/wladku/Vereino/pull/840), [#844](https://github.com/wladku/Vereino/pull/844) |
| S34 | P2 | developer / operator (shell) | Clean clone: `yarn setup` signs in, `yarn dev:mail` prints the code | [#914](https://github.com/wladku/Vereino/pull/914) |
| S35 | P2 | operator (shell) | One payments invariants heartbeat ping per sweep run | [#884](https://github.com/wladku/Vereino/pull/884) |
| Q1 | P1 | club administrator (dictionary), coach (session edit and list) | SZSP event type and subtype on a session, with rejection warnings (open PR, not yet merged) | [#1029](https://github.com/wladku/Vereino/pull/1029) |
| Q2 | P1 | coach, coordinator | Attendance in SZSP terms and the "copied" mark (open PR, not yet merged) | [#1025](https://github.com/wladku/Vereino/pull/1025) |
| Q3 | P2 | operator (shell), coach, coordinator | SZSP lock and outline reminders (open PRs, not yet merged) | [#1025](https://github.com/wladku/Vereino/pull/1025), [#1026](https://github.com/wladku/Vereino/pull/1026) |

## Scenarios

### P0 — Parent lifts, cash handover and moving one session

#### S01 · P0 — A group coach moves one training of a series from the phone

**Role:** coach (pilot account `trener@pilot.example`), then a section coordinator or a guardian of the same group · **Device:** phone 375 px · **Why P0:** priority-high, risk-high; access rule (who may edit a session) and notices to guardians about a changed time
**PRs:** [#1011](https://github.com/wladku/Vereino/pull/1011) · **Issues:** [#1003](https://github.com/wladku/Vereino/issues/1003)
**Route:** `/club/calendar` → session page → `/club/occurrences/<id>/edit` — „Edycja terminu”
**Before you start:** the pilot club has recurring trainings for „Żaki” (pon., śr.) and „Orliki” (wt., czw.). Sign in as the pilot coach of one of them. A second coach, or a coordinator of the section, is useful for step 6. Undo by the coach is NOT testable: the coach role has no undo permission today (open gap on the PR).

**Steps**

1. Open „Kalendarz” and the nearest planned training of your group that belongs to a series.
2. Tap „Edytuj”. The page „Edycja terminu” opens.
3. Check the place field and the note under the form.
4. Move the training to the next day and one hour later. Tap „Zapisz zmiany”.
5. Open the session page again, then the next training of the same series.
6. As the section coordinator (or a guardian of the group) open the app notifications. Then, as the coach of the OTHER group, open the edit address of a training of the first group directly.

**What to verify**

- [ ] The form offers only club places, with no „Inny adres” → no free-typed venue is possible
- [ ] The note says: „Ten trening należy do cyklu: zmiana dotyczy tylko jego, w miejscu klubu, a pozostałe treningi cyklu zostają bez zmian.”
- [ ] After saving → message „Termin zapisany. Powiadomione osoby: N.” with N above 0 when the group has guardians
- [ ] The moved training shows the new day and hour; the other trainings of the series keep the old time
- [ ] The coordinator (or guardian) gets an in-app notice about the changed time
- [ ] The coach of another group opening the edit address sees „To nie jest termin Twojej grupy ani Twojej sekcji, więc go nie edytujesz. …” and cannot save

**What can go wrong**

- The coach still sees the old refusal, or no „Edytuj” on a series training
- Moving to an hour when the coach or the place is already busy saves silently instead of a conflict message
- The whole series moves, not one training
- Nobody is notified, or „Powiadomione osoby: 0” although the group has guardians

#### S02 · P0 — Cash handover: the coach sends, the treasurer or administrator confirms or rejects (regression)

**Role:** coach (`trener@pilot.example`) on a phone; the treasurer, or the club administrator (holds `payments.cash.settle`), on a phone for „Dziś” and on the desktop for the back-office list · **Device:** phone 375 px (administrator also desktop) · **Why P0:** priority-high, risk-high; money (cash custody and receipts) and audit. Merged 26 Nov and covered once; this is a short regression run on staging
**PRs:** [#795](https://github.com/wladku/Vereino/pull/795) · **Issues:** [#791](https://github.com/wladku/Vereino/issues/791)
**Route:** `/club/coach/payments` — „Płatności moich grup”; `/club/cash-handovers` — „Przekazania do potwierdzenia”; `/backend/payments/cash-custody` — „Gotówka do rozliczenia”
**Before you start:** the pilot club has monthly fees (Żaki 120 zł, Orliki 150 zł), so charges exist. As the coach take cash for at least two children first (button „Przyjmij gotówkę”); every receipt gets a number KP/…. A second account with the treasurer role, or the club administrator, is needed. Staging sends no real e-mail unless configured: check the in-app bell.

**Steps**

1. As the coach open „Płatności moich grup”, take cash for two children, and look at „Gotówka u Ciebie”.
2. Tap „Przekaż gotówkę”. The held payments (with their KP receipts) are listed and preselected. Tap „Wyślij przekazanie”.
3. As the treasurer or administrator open „Dziś”: find the row „Przekazania do potwierdzenia” and tap it (page „Przekazania do potwierdzenia”).
4. Tap „Odrzuć”, leave the reason empty and try to send, then write a reason and tap „Odrzuć przekazanie”.
5. As the coach look at the page again, send the handover once more, then as the treasurer tap „Potwierdź”.
6. As the administrator on the desktop open the „Gotówka do rozliczenia” list and its history („Historia rozliczeń”).

**What to verify**

- [ ] After sending → „Przekazanie RG/… wysłane” (the number starts with RG) and the state „Czeka na potwierdzenie”; the cash still counts under „Gotówka u Ciebie”
- [ ] The treasurer gets a bell notice and a „Dziś” row with the count and the amount
- [ ] Rejecting without a reason is refused with „Opisz, co się nie zgadza.”
- [ ] After rejection the coach sees „… odrzucił(a) przekazanie … Wpłaty są znów u Ciebie.” with the reason, and can send again
- [ ] After „Potwierdź” → „Przekazanie … potwierdzone”; „Gotówka u Ciebie” drops by that amount
- [ ] The history shows the handover with the state „Potwierdzone” (and the earlier one as „Odrzucone”)
- [ ] The coach can withdraw a pending handover with „Wycofaj”, and the payments are free again
- [ ] While one handover is pending, the one-sided „Przyjmij rozliczenie” refuses the reserved payments

**What can go wrong**

- The same payment can be put into two pending handovers (it should answer 409)
- The treasurer's „Dziś” row or the page is missing for a treasurer who is not the administrator
- The coach's „Gotówka u Ciebie” falls at sending, not at confirmation
- Partial confirmation is offered (only the whole handover can be confirmed)

#### S03 · P0 — The administrator switches parent lifts on; a guardian gives the lifts consent; switching off hides everything

**Role:** club administrator (desktop), guardian `rodzic@pilot.example` (phone) · **Device:** desktop for the switch, phone 375 px for the guardian · **Why P0:** priority-medium, risk-medium (migrations, new module); personal data of families and children (names, phone), consent
**PRs:** [#926](https://github.com/wladku/Vereino/pull/926) · **Issues:** [#922](https://github.com/wladku/Vereino/issues/922)
**Route:** `/backend/club/settings` — „Ustawienia”, group „Przewozy rodziców”; `/club/profile` — „Profil i podopieczni”; session page `/club/occurrences/<id>`
**Before you start:** the pilot club with a guardian of a child in „Żaki” or „Orliki”. Lifts are off by default. Spec #920 and decision #917 are context only.

**Steps**

1. As the administrator open „Ustawienia” and find the switch „Przewozy rodziców” (group „Przewozy rodziców”). Switch it on and save.
2. As the guardian open a session of your child's group (from „Kalendarz”): the section „Przewozy” asks you to enable the consent.
3. Follow „Otwórz mój profil”, in „Przewozy rodziców” turn on „Biorę udział w przewozach”. A notice „Przewozy to prywatne ustalenia” may appear first: read it and tap „Rozumiem”.
4. Go back to the session: the section „Przewozy” now offers „Oferuję miejsca” and „Poproś o miejsce”.
5. Withdraw the consent in the profile (confirm „Zrezygnować z przewozów?” with „Rezygnuję”) and open the session again.
6. As the administrator switch lifts off: the dialog „Zamknąć przewozy?” shows the counts; confirm with „Wyłącz”. As the guardian reload the session page, Today and the coach's calendar.

**What to verify**

- [ ] With the switch off the guardian sees no „Przewozy” section on a session, no „Przewozy” row on Today, and the coach no „Transport” tab and no „Bez transportu” badge
- [ ] After switching on and before consent the guardian sees the consent prompt, not offers
- [ ] The consent hint says that other families and coaches see the name and the child's first name and initial, and the phone only the driver or the agreed parent
- [ ] After withdrawing consent the guardian's open offers and requests disappear, and agreed lifts are cancelled
- [ ] After „Wyłącz” open offers and requests are closed and the other side gets a notification „Przewozy wyłączone”
- [ ] Switching off and on again restores the feature without data of the cancelled lifts being revived

**What can go wrong**

- A lifts section, tab, badge or Today tile still shows with the switch off (also after a reload)
- The switch can be turned on without the information text being shown to the guardian
- The off-dialog counts are wrong or the other side is not notified
- A guardian of another club (or a minor) sees or changes lifts: a minor sees only „Przewozy ustala Twój opiekun.”

### P0 — Pilot programme: pilot club, pilot register, administrator's pilot view

#### S04 · P0 — Operator edits dates, marks a club paid, extends or ends the pilot

**Role:** operator · **Device:** desktop · **Why P0:** risk-medium; money (first paid month, agreed tier, guaranteed price) and an audit history
**PRs:** [#996](https://github.com/wladku/Vereino/pull/996), [#1001](https://github.com/wladku/Vereino/pull/1001), [#1013](https://github.com/wladku/Vereino/pull/1013) · **Issues:** [#993](https://github.com/wladku/Vereino/issues/993), [#994](https://github.com/wladku/Vereino/issues/994), [#999](https://github.com/wladku/Vereino/issues/999)
**Route:** `/backend/operator/pilots/<club>` — „Pilotaż klubu”; `/backend/operator/pilots/tiers` — „Progi wielkości”
**Before you start:** operator signed in (scenario S20); one club in the register; at least one size tier added („Dodaj próg”, e.g. name S from 0, M from 30) on the tiers page.

**Steps**

1. On the club's page click „Edytuj”, set „Start” and „Długość (miesiące)”, leave „Powód” empty and submit; then fill „Powód” and submit.
2. Click „Oznacz jako płatny”. Submit with no tier and no reason; then pick „Uzgodniony próg”, a „Pierwszy płatny miesiąc” and a reason.
3. On another club click „Przedłuż”, set „Ile miesięcy dodać” and a reason.
4. On a third club click „Zakończ” and confirm „Oznacz jako zakończony”.
5. Open the same club in two tabs, edit it in the first, then submit an edit in the second.
6. On the tiers page edit a tier name and try to add a tier with an existing name or number.

**What to verify**

- [ ] Empty reason → the form says „Podaj powód.” and nothing is saved; missing tier on mark paid → „Podaj uzgodniony próg.”, shown inside the dialog.
- [ ] After saving → toast such as „Pilotaż zapisany.”, the end date follows start plus length, status and dates in the list update.
- [ ] Mark paid → status „Płatny”, tier and first paid month shown; a first paid month before the start → „Pierwszy płatny miesiąc musi być pełnym miesiącem od startu lub później.”
- [ ] Extend and end → status and end date change; every change appears under „Historia” with the reason, the author and date.
- [ ] Stale second tab → „Ktoś inny zmienił w międzyczasie ten klub…”, fresh data loaded, nothing overwritten.
- [ ] Duplicate tier → „Inny próg ma już tę nazwę albo tę liczbę zawodników.”; deleting a tier keeps the stored monthly counts' tier.

**What can go wrong**

- A change saves without a reason or without an entry in the history.
- The mark-paid dialog fails with a raw error code instead of a localized message.
- The second tab silently overwrites the first one's change.
- A paid club still receives pilot-ending reminders.

#### S05 · P0 — Pilot-ending reminders, deciding status and the club administrator's view

**Role:** club administrator, operator · **Device:** desktop · **Why P0:** risk-medium; communicates a pilot end and a future fee to clubs, and must restrict nothing
**PRs:** [#1002](https://github.com/wladku/Vereino/pull/1002) · **Issues:** [#995](https://github.com/wladku/Vereino/issues/995)
**Route:** `/backend` (banner on every panel page), `/backend/club/settings` — „Ustawienia klubu”, section „Pilotaż”; operator list `/backend/operator/pilots`
**Before you start:** disposable database or staging with `VEREINO_OPERATOR_EMAIL` and `VEREINO_OPERATOR_CONTACT_EMAIL` set to `.example` addresses; a counted club with a start date, so its end falls in 29 days (set via „Edytuj”); the club's administrator account; outgoing mail captured.

**Steps**

1. Run `yarn mercato pilot_register daily --tenant <id> --org <id>` for that club.
2. As the club administrator open any panel page and look at the banner at the top; open „Ustawienia klubu” and the „Pilotaż” section.
3. Check the in-app notifications and the captured e-mail of the administrator and of the operator copy.
4. Run the command again, then set the end to 6 days ahead („Przedłuż” or „Edytuj” with a reason) and run it once more.
5. Move the end date into the past (via „Edytuj”) and run the command again.
6. As the operator mark the club paid, then run the command once more.

**What to verify**

- [ ] 29 days before the end → status „Decyzja”; the banner „Bezpłatny pilotaż wkrótce się kończy” shows on every panel page with the contact.
- [ ] Settings „Pilotaż” → end date, first paid month, price guaranteed until, status and contact are shown read-only (nothing to edit).
- [ ] The 30-day reminder arrives once, in the club's language, to each club administrator in-app and by e-mail, and a copy to the operator address; the second run sends nothing new.
- [ ] Changing the end date or extending → the reminders reset, and the 7-day reminder arrives later at its time.
- [ ] After the end → status „Brak decyzji”, banner „Bezpłatny pilotaż się zakończył”, and still nothing in the club is limited or deleted (members, payments, calendar all work).
- [ ] Marked paid → banner gone, no more reminders.

**What can go wrong**

- The reminder is sent twice or to a member who is not a club administrator.
- The banner shows on the phone/member pages or never disappears after „Płatny”.
- „Brak decyzji” blocks a feature or hides data.
- The Polish club gets an English e-mail, or the e-mail has no contact.

### P0 — Guardians: invitation links, installable app, section sign-up, image consent

#### S06 · P0 — Personal invitation link and QR code: admin issues it, guardian activates the account

**Role:** club administrator (desktop), guardian (phone, private window) · **Device:** desktop + phone 375 px · **Why P0:** priority-high, risk-high (#888): a link that activates a person's account; access and personal data.
**PRs:** [#888](https://github.com/wladku/Vereino/pull/888), [#998](https://github.com/wladku/Vereino/pull/998) · **Issues:** [#868](https://github.com/wladku/Vereino/issues/868), [#997](https://github.com/wladku/Vereino/issues/997)
**Route:** `/backend/people/persons/{id}` (tab „Konto”), `/club/i/{token}`
**Before you start:** staging with the pilot club. A guardian with a pending (not yet activated) account, for example the parent `rodzic@pilot.example` created from a person card; if the pilot guardian is already active, invite a second fictional guardian of a child in „Żaki”. Do not use a real person.

**Steps**

1. As administrator open the guardian's person card, tab „Konto”. The pending state reads „Czeka na aktywację” (not a claim that an e-mail was sent).
2. Click „Link z zaproszeniem”. A dialog with a QR code, the link field, „Kopiuj link” and „Udostępnij” opens. Copy the link.
3. Open the link in a private window on the phone. The page shows the club name and a „Ustaw hasło” button, nothing about the child or guardian.
4. Click „Ustaw hasło”, set a password, sign in as the guardian.
5. Open the same link again: „To zaproszenie jest już nieważne”.
6. For another pending guardian issue a link twice; open the first link.
7. Open the audit log in the admin panel.

**What to verify**

- [ ] Step 2 → the dialog texts are neutral („tej osobie”, „dopóki osoba nie ustawi hasła”), shows a validity date and the warning that anyone with the link can activate the account.
- [ ] Step 3 → no name, e-mail, child or group is shown on the page; the page does not scroll sideways at 375 px.
- [ ] Step 4 → the password is set via the platform reset page and the guardian lands in the club app with a working account.
- [ ] Step 5 → the invalid page names no person; the club name may be shown.
- [ ] Step 6 → the older link is invalid, the newer one works.
- [ ] Step 7 → an entry „Udostępnienie linku z zaproszeniem” names the administrator and does not contain the link.
- [ ] Issuing 4 links for one person within 5 minutes → a „zbyt wiele” rate-limit message with minutes to wait.
- [ ] A person who already activated: the dialog says „Ta osoba już aktywowała konto.”

**What can go wrong**

- The link page leaks the child's or guardian's name before the password is set.
- An old, used or replaced link still opens the password page.
- The QR code does not scan from the screen or opens a different address than the copied link.
- The state after issuing a link still says an e-mail was sent.

#### S07 · P0 — Coach and coordinator hand out invitation links on the phone (scope)

**Role:** coach (Marek, `trener@pilot.example`), second coach of another group, coordinator · **Device:** phone 375 px · **Why P0:** priority-high, risk-high (#888): children's names and access limited to the caller's own groups.
**PRs:** [#888](https://github.com/wladku/Vereino/pull/888) · **Issues:** [#868](https://github.com/wladku/Vereino/issues/868)
**Route:** `/club/invitations` — „Zaproszenia” (More), `/club/groups/{id}` — button „Zaproś rodziny”
**Before you start:** at least two pending guardians: one with a child in the coach's group, one with a child in a group the coach does not lead (for example „Żaki” and „Orliki” in the pilot club). A guardian with an active account must not appear.

**Steps**

1. Sign in as the coach on the phone. Open „Więcej” → „Zaproszenia”.
2. Open the group page and tap „Zaproś rodziny”.
3. Tap a parent in the list. Show the QR code and, on a second phone, scan it.
4. Open the list as the coach of the other group.
5. Issue the link for the same parent again and open the earlier link.
6. As administrator open the audit log.

**What to verify**

- [ ] Step 1 → the list („Zaproś rodziny”) shows only parents of the coach's own groups, with children's first names and group, no e-mail or phone.
- [ ] Step 3 → the QR is large enough to scan, the scan opens the same invitation page as „Kopiuj link”.
- [ ] Step 4 → the other coach does not see the first coach's parents; with nobody pending the empty text „Wszystkie rodziny z Twoich grup aktywowały konto.” shows.
- [ ] Step 5 → the earlier link is now invalid.
- [ ] Step 6 → entries record the coach as the actor.
- [ ] A plain guardian cannot open `/club/invitations` (no menu entry, no data).

**What can go wrong**

- The list shows parents or children of a group the coach does not lead.
- The list shows contact data.
- A parent who already activated still appears.
- The page scrolls sideways or the QR is clipped at 375 px.

#### S08 · P0 — Accepting an application: family is added, places, waiting list and season changes

**Role:** section coordinator, club administrator · **Device:** phone 375 px (coordinator), desktop (administrator) · **Why P0:** priority-medium, risk-high (#891): creates a child, guardian, guardianship, membership and an account; children's data.
**PRs:** [#891](https://github.com/wladku/Vereino/pull/891) · **Issues:** [#800](https://github.com/wladku/Vereino/issues/800)
**Route:** `/club/applications` — „Zgłoszenia”, `/club/applications/{id}`; section switch in `/backend` section „Strona publiczna”
**Before you start:** staging pilot club with the sign-up form open (section „Piłka nożna”, group „Żaki” public and accepting). Submit two or three fictional applications through the public form (fictional names with the surname „Testowy”, e-mail `*.example`) and confirm each by e-mail link. Give one group a limit equal to its current size to test „full”.

**Steps**

1. As coordinator open „Zgłoszenia” and then one new application. Tap „Przyjmij”.
2. In „Przyjmij zgłoszenie” check the group (places like „9 / 12”), „Dzień rozpoczęcia”, „Nowa osoba” and the fee line „Opłata”. Enter the guardian's birth date and tap „Przyjmij”.
3. Open the accepted participant („Otwórz uczestnika”) and the guardian.
4. Accept another application into the full group.
5. Put an application on the waiting list („Lista oczekujących” → „Dopisz do listy”), free a place (remove a member from the group) and wait for the daily job or ask the operator to run it.
6. (Operator, staging shell) roll the season over for the club and, later, run the daily job; look at the affected applications.

**What to verify**

- [ ] Step 2 → the sheet shows the group's fee and the rule that a part month is not reduced.
- [ ] Step 2 → on „Przyjmij” the flash reads „Zgłoszenie przyjęte. Zgłaszający dostał e-mail i zaproszenie do konta.”; the applicant gets an acceptance e-mail.
- [ ] Step 3 → the child is in the group's roster from the start day; the guardian is linked to the child; the guardian has a pending account.
- [ ] Step 4 → the warning „Ta grupa jest pełna. Przyjęcie doda miejsce ponad limit.” and the box „Przyjmij ponad limit”; without it the error „Grupa jest pełna…” (409).
- [ ] Step 5 → the coordinator gets one notification „Zwolniło się miejsce” per group and day; the text names only the group, never a child.
- [ ] Step 6 → after the rollover, open applications of a closed group go back to the tab with a "group closed" mark and the notification about the closed group; applications whose season ended are closed and the applicant gets an e-mail about the season ending.
- [ ] A coordinator of another section cannot see or accept this application; a second accept of the same application is refused.

**What can go wrong**

- A duplicate child or guardian is created instead of reusing the existing person.
- Two coordinators take the last place at the same time and the group goes over the limit without the flag.
- The "place freed" notification contains a child's name.
- The guardian's invitation e-mail fails and the acceptance is rolled back (the acceptance should stay, with a message to resend from the person's page).

#### S09 · P0 — Guardian's image consent with history; staff cannot grant it

**Role:** guardian (phone), club administrator (desktop) · **Device:** phone 375 px, desktop · **Why P0:** risk-high (#896): consent for children's images; the fix #1008 corrects a consent that looked valid but was not.
**PRs:** [#896](https://github.com/wladku/Vereino/pull/896), [#1008](https://github.com/wladku/Vereino/pull/1008) · **Issues:** [#871](https://github.com/wladku/Vereino/issues/871), [#1005](https://github.com/wladku/Vereino/issues/1005)
**Route:** `/club/profile` — „Podopieczni i zgody”, `/club/wards/{personId}`; `/backend/people/persons/{id}` (tab for care and consents)
**Before you start:** the pilot guardian (`rodzic@pilot.example`) with a child in „Żaki”. For #1008 a child whose image consent was recorded by staff before (an older consent entered by the club); if none exists, ask the operator to prepare one on staging.

**Steps**

1. As the guardian open „Profil” → „Podopieczni i zgody” → the child → consents. Read the text of the image consent (expand „Treść zgody”) and „Historia”.
2. Switch the image consent on. Then switch it off, tap „Zachowaj zgodę”; switch off again and tap „Wycofaj”.
3. Switch the language to English and back.
4. As administrator open the child's person card and try to give the image consent; open „Historia zgody na wizerunek”.
5. Tap „Zapisz wycofanie” once without and once with a note (for example „Prośba mamy telefonicznie”), after the guardian gave consent again.
6. For the child with an old staff-recorded consent: open the profile ward list and the ward page as the guardian.

**What to verify**

- [ ] Step 1 → a sentence about the effect, „Publiczne zdjęcia teraz: 0.”, history „Jeszcze bez decyzji.”.
- [ ] Step 2 → the switch saves at once with no „Zapisz”; the flash „Zgoda na wizerunek została udzielona.”; history shows „Udzielona” with the guardian's name and „obecna treść”; „Wycofać zgodę na wizerunek: …?” asks for confirmation; „Zachowaj zgodę” keeps the switch on; „Wycofaj” records „Zgoda na wizerunek została wycofana.” and two history rows, newest first.
- [ ] Step 3 → all texts are translated; no sideways scroll at 375 px.
- [ ] Step 4 → staff cannot give consent (the text says only the guardian gives it); the history shows the rows from steps 2–3.
- [ ] Step 5 → without a note saving fails; with a note „Wycofanie zostało zapisane.” and the history row „Personel klubu, na prośbę”.
- [ ] Step 6 → the profile list shows the tag „Wpisana przez klub — nie wystarcza do zdjęć”; the ward page has the switch off with „Wpisana przez klub {date} — nie wystarcza do publikacji zdjęć”; switching it on creates the guardian's own consent and the history names the guardian.
- [ ] A guardian of another child sees nothing about this child; an adult member sees only own consent.

**What can go wrong**

- The switch shows „on” for a consent that staff recorded, though photos are not published.
- Withdrawal needs no confirmation, or the history misses the withdrawal.
- Staff can still grant the consent.
- The count of public photos is wrong or shows names.

#### S10 · P0 — Photos on club events: public only with consent

**Role:** club administrator (desktop and phone), guardian (phone), anyone not signed in · **Device:** phone 375 px, desktop · **Why P0:** risk-high (#897): publishing children's photos publicly; consent, withdrawal and undo.
**PRs:** [#897](https://github.com/wladku/Vereino/pull/897), [#900](https://github.com/wladku/Vereino/pull/900), [#901](https://github.com/wladku/Vereino/pull/901) · **Issues:** [#872](https://github.com/wladku/Vereino/issues/872), [#898](https://github.com/wladku/Vereino/issues/898), [#899](https://github.com/wladku/Vereino/issues/899)
**Route:** `/club/club-events` — „Imprezy klubowe”, `/club/club-events/{id}`; `/backend` club event; public `/p/{clubSlug}/events/{eventSlug}`; guardian `/club/wards/{personId}`
**Before you start:** a public club event in the pilot club, the club's public page and the events block published; two or three fictional test images (a photo with a child, a drawing or score board); the pilot guardian's child with image consent off at the start. Operator may be needed for the notification check.

**Steps**

1. As administrator on the phone open the event → section „Zdjęcia i grafiki” → „Dodaj zdjęcia”, add 3 images.
2. For the photo with the child open the menu → „Kto jest na zdjęciu?”, search the child (3 letters), mark, tick the confirmation, „Zapisz”. For a drawing: „Edytuj opis” → type „Grafika” → „Potwierdź brak osób”.
3. Tap „Opublikuj wszystkie”. Open the public event page while signed out.
4. As the guardian turn the child's image consent on, then reload the public page. Then withdraw the consent and reload within a minute.
5. Check the administrator's notifications.
6. Upload a photo and undo the upload (the „Cofnij” of the flash). Then mark a second child without consent on a confirmed published photo, undo the marking.
7. Open the event's table of files in the admin panel and use „Usuń” on a picture.

**What to verify**

- [ ] Step 2 → image states: „Szkic”, then „Publiczne” for the graphic and „Czeka na zgodę (1)” for the photo; the stated reason names the child only to event organizers.
- [ ] Step 3 → the public page shows only the graphic; no description or file link reveals a child's name.
- [ ] Step 4 → after consent the photo appears in the gallery; after withdrawal it disappears within about a minute; the guardian's page shows „Publiczne zdjęcia teraz: 1” while it is public.
- [ ] Step 5 → the notification „Zdjęcia wstrzymane: …” names the event and a count, not the child.
- [ ] Step 6 → undoing an upload removes the image and its bytes, so its address no longer answers; undoing a marking that drops a person leaves the photo „Czeka na potwierdzenie” with the text „Zaznaczenia się zmieniły: potwierdź je ponownie…”, not public.
- [ ] Step 7 → „Usunąć obraz …?” confirms; the deletion is permanent.
- [ ] A photo of an event that is not public never shows publicly, state „Impreza niepubliczna”.
- [ ] The gallery on the public page opens a preview, arrows switch, Escape closes; no sideways scroll at 375 px.

**What can go wrong**

- A photo with a child without consent appears on the public page.
- A withdrawn consent leaves the photo online for longer than a minute.
- An undone upload leaves the file reachable by its address.
- An undone marking brings back a „confirmed” state so a child without consent is public.

#### S11 · P0 — Member changes the password in the phone app

**Role:** guardian or adult member (not administrator), administrator · **Device:** phone 375 px · **Why P0:** risk-high (#892): authentication; the session behaviour after a password change.
**PRs:** [#892](https://github.com/wladku/Vereino/pull/892) · **Issues:** [#876](https://github.com/wladku/Vereino/issues/876)
**Route:** `/club/profile/password` — „Zmień hasło”; `/backend/profile/change-password`
**Before you start:** the pilot guardian account (`rodzic@pilot.example`) and the administrator account. If you can, have a second browser signed in as the same guardian.

**Steps**

1. As the guardian open „Profil” and tap „Zmień hasło” (in the section „Hasło”).
2. Tap „Zmień hasło” with empty fields.
3. Enter a wrong current password and the same good new password twice.
4. Enter the right current password and a short new password, then two different new passwords.
5. Change the password correctly. Sign out and try the old and the new password.
6. As the same guardian type `/backend/profile/change-password` in the address bar; then do so as administrator.
7. Switch the language to English and repeat steps 2–4.

**What to verify**

- [ ] Step 1 → the page opens inside the app at `/club/...` with the bottom bar (title „Zmień hasło”, „‹ Profil”).
- [ ] Step 2 → an error summary „Sprawdź formularz” on top and the cursor in „Obecne hasło”.
- [ ] Step 3 → „Obecne hasło jest nieprawidłowe.” under the current-password field.
- [ ] Step 4 → „Nowe hasło nie spełnia wymagań.” for the short one; „Hasła nie są takie same. Wpisz nowe hasło jeszcze raz.” for the mismatch.
- [ ] Step 5 → back on „Profil” with „Hasło zostało zmienione…”, still signed in; after sign out the old password fails and the new one works; the second browser is signed out.
- [ ] Step 6 → the guardian is redirected to the app page; the administrator still sees the back office page.
- [ ] Step 7 → all texts are English and the layout fits 375 px.

**What can go wrong**

- The member lands on an admin-styled page without the app's bottom bar.
- The password is changed without checking the current one.
- Other devices stay signed in after the change, or the phone is logged out unexpectedly.
- Error messages do not appear next to the fields.

### P0 — Sign-in, keys, platform upgrade and the VPS

#### S12 · P0 — Staff who connected Google can sign in only with Google

**Role:** club administrator (desktop), treasurer (phone), coach (phone, control) · **Device:** desktop + phone 375 px · **Why P0:** priority-high, risk-high; access control of staff accounts
**PRs:** [#895](https://github.com/wladku/Vereino/pull/895) · **Issues:** [#841](https://github.com/wladku/Vereino/issues/841)
**Route:** `/club/profile` (sekcja „Połączone konta”), person record in `/backend/people` (tab with sign-in methods), `/login`
**Before you start:** staging with Google sign-in configured (`VEREINO_OAUTH_GOOGLE_*`); the pilot club with its administrator, one treasurer and the coach `trener@pilot.example`; a Google test account for the treasurer. Without Google configured step 3 cannot be done, and the password plus e-mail code staying valid is the expected result.

**Steps**

1. Sign in as the treasurer with password and e-mail code. Open `/club/profile` and look at "Connected accounts".
2. Connect the Google account, sign out.
3. On `/login` enter the treasurer's password. Then sign in with the Google button.
4. As the administrator open the treasurer's person record, find the sign-in methods and press "Odłącz Google".
5. Cancel the dialog, check the link is still there. Open it again and finish the reset with a note of at least 3 characters.
6. Sign in as the coach and, in the same way, unlink a Google account from the coach's record.

**What to verify**

- [ ] Step 1 → the line „Twoja rola loguje się przez Google albo hasłem i kodem z e-maila. Włącz weryfikację dwuetapową na swoim koncie Google.” is shown (the coach does not see it).
- [ ] Step 3, password → the message „Twoje konto loguje się przez Google. Użyj przycisku „Zaloguj przez Google”.”; no e-mail with a code arrives and no session stays open.
- [ ] Step 3, Google → the treasurer is admitted.
- [ ] Step 4 → the administrator sees the hint „Google jest drugim składnikiem tej osoby: „Odłącz Google” otwiera „Zresetuj drugi składnik”.” and the button opens the dialog „Reset drugiego składnika”.
- [ ] Step 5, Anuluj → the Google link remains; after „Zresetuj” → „Drugi składnik zresetowany; sesje zakończone.” and the treasurer's password again asks for an e-mail code.
- [ ] Step 6 → for the coach "Odłącz Google" works as plain unlink without the reset dialog.

**What can go wrong**

- A treasurer with Google linked can still get in with the password.
- The administrator unlinks Google of a required user without the reset (should be refused with the "Usuń go przyciskiem …" message).
- A coach is locked out of password sign-in.

#### S13 · P0 — Per-club encryption keys in Vault: fail-closed writes and key deletion

**Role:** operator (shell) · **Device:** shell · **Why P0:** priority-high, risk-high, security label; encryption of personal data
**PRs:** [#916](https://github.com/wladku/Vereino/pull/916) · **Issues:** none closed (refs #740, which stays open)
**Route:** none; commands from `docs/ops/key-store.md` ("Commands", "Fail-closed writes", "Deleting a club's key")
**Before you start:** a disposable database or staging with Vault set up (`VEREINO_KEY_STORE=vault`; production stays `derived` until the owner's cutover, never test there). A throwaway club created by `club_core seed-pilot` that you may delete. `VAULT_ADMIN_TOKEN` for the delete step.

**Steps**

1. In a shell of the app service run `yarn mercato foundation encryption-keys status --all`, then `verify --all`.
2. In the cutover rehearsal run `encryption-keys import-derived --all --dry-run`, then without `--dry-run`, then again.
3. Seal Vault (or stop it) and, as the pilot club's administrator, save an edit of a person record on the desktop.
4. Unseal Vault, repeat the save.
5. Delete the throwaway club with `club_core delete-club` following `docs/ops/clubs.md` ("A club leaves") with `VAULT_ADMIN_TOKEN` given to the run, then run `encryption-keys status --all` again.

**What to verify**

- [ ] Step 1 → one JSON line per run, fingerprints only (12 hex characters), no key material; every tenant `stored`, `fails: 0`.
- [ ] Step 2 → first run `imported`, second `present`; a different key already stored gives `conflict` and nothing is overwritten.
- [ ] Step 3 → the save is refused with 503 and the Polish "temporarily unavailable" message; reload shows the old value (nothing stored in plaintext).
- [ ] Step 4 → the save succeeds.
- [ ] Step 5 → step 5 of delete-club reports the key destroyed; status no longer lists the club as a stored key (an orphan, if listed, is deleted as described in the doc).

**What can go wrong**

- A write during the outage succeeds and the column is stored in plaintext.
- A command prints a token or key instead of a fingerprint.
- `delete-club` ends without destroying the key, or fails because the operator token is missing.

#### S14 · P0 — Regression smoke after Open Mercato 0.9.0 → 0.10.1

**Role:** club administrator (desktop), parent, coach (phone) · **Device:** phone 375 px + desktop · **Why P0:** risk-high, platform upgrade touching every flow, new CSP, new migrations
**PRs:** [#887](https://github.com/wladku/Vereino/pull/887), [#928](https://github.com/wladku/Vereino/pull/928), [#929](https://github.com/wladku/Vereino/pull/929), [#947](https://github.com/wladku/Vereino/pull/947) · **Issues:** [#498](https://github.com/wladku/Vereino/issues/498), [#927](https://github.com/wladku/Vereino/issues/927), [#911](https://github.com/wladku/Vereino/issues/911)
**Route:** `/login`, `/club` (Today), `/club/calendar`, `/club/groups`, `/club/payments`, `/club/messages`, `/club/profile`, `/backend/**` (people, groups, payments, search)
**Before you start:** staging deployed with the release that includes the upgrade (the 0.10.0 migrations run with that deploy); the pilot club. Open the browser console on every page; use the platform's search (the people search) once. Do each club step on a phone (375 px), the `/backend` steps on desktop.

**Steps**

1. Sign in as the pilot administrator on desktop (code from e-mail), open `/backend`, then pages of people, groups and payments; open a person record and save an edit.
2. Use the search for a pilot child's name.
3. Phone: sign in as the parent `rodzic@pilot.example`, walk Today, the calendar, a session page, messages, profile and the children (wards) page.
4. Phone: sign in as the coach `trener@pilot.example`, open a group, mark attendance on a session, send a message.
5. As the parent open a payment and start the online checkout in the test mode (fake provider/Stripe test card as configured on staging); also open the print view of a training outline if any exists.
6. Open the club's public page without signing in.
7. In the shell on staging check the instance log / `indexer_error_logs` after a `query_index reindex --force` for `people:person`.

**What to verify**

- [ ] Every page above loads on both devices without a layout break and with an empty browser console (no Content-Security-Policy violation, no blocked script or style, no hydration error).
- [ ] Forms still save with the version check (a second tab saving first gives the conflict message, not an overwrite).
- [ ] Step 2 → each search result shows the type label „Osoba” beside the name.
- [ ] Step 5 → the checkout shows the exact amount (for example 120,00 zł for the Żaki fee), reaches the provider and returns to the payment page with the right status; the print view renders its styles.
- [ ] Step 7 → no `entity_translations` errors and no `query_index:build-index-doc:translations` rows.
- [ ] The login redirect, sign out and the e-mail code still work; the session survives a page reload.

**What can go wrong**

- A page is blank or unstyled because the nonce-based CSP blocks an inline script or style.
- The online checkout fails or charges a rounded amount.
- A migration that ran with the deploy leaves a page answering 500 (a table or ACL missing).
- Search results lose their type label, or the index log fills with errors.

### P1 — Parent lifts, cash handover and moving one session

#### S15 · P1 — A moved training is headed „Zmiana terminu.” in its thread, a cancellation „Termin został odwołany.”

**Role:** guardian or coach (any member who sees the group thread); coach or administrator to produce the change · **Device:** phone 375 px · **Why P1:** priority-medium, bug; a family reading a move must not think the training was cancelled
**PRs:** [#1007](https://github.com/wladku/Vereino/pull/1007) · **Issues:** [#1006](https://github.com/wladku/Vereino/issues/1006)
**Route:** `/club/messages` → the session thread (`/club/messages/<threadId>`) — „Wiadomości”
**Before you start:** do this right after S01 (the move creates the notice). For the cancellation, cancel one other planned training of the pilot club as the coach or administrator.

**Steps**

1. As the coach, move one training (as in S01) and cancel another one in „Kalendarz”.
2. Sign in as the guardian `rodzic@pilot.example` (or stay as the coach) and open „Wiadomości”.
3. Open the thread of the moved training and read the system message.
4. Open the thread of the cancelled training and read its system message.
5. Switch the interface to English and look at the moved-training message again.

**What to verify**

- [ ] The moved training's message is headed „Zmiana terminu.” and states the old and new time and place
- [ ] The cancelled training's message is headed „Termin został odwołany.” (with the reason when one was given)
- [ ] No moved-training message carries the word „odwołany”
- [ ] In English the move heading reads "The session schedule changed."
- [ ] Both headings fit on a 375 px screen without cut text

**What can go wrong**

- A move still shows „Termin został odwołany.”
- A cancellation now shows „Zmiana terminu.”
- An older cancellation message (before the change) lost its heading

#### S16 · P1 — Guardians offer, ask for and agree a lift on the phone (guardian view fixes, notification links, write limit)

**Role:** two guardians of the same group (pilot parent plus a second guardian account, both with consent) · **Device:** phone 375 px · **Why P1:** user-facing flow; #926 medium risk, #981 guardian view, #988 notification links, #943 rate limit
**PRs:** [#926](https://github.com/wladku/Vereino/pull/926), [#981](https://github.com/wladku/Vereino/pull/981), [#988](https://github.com/wladku/Vereino/pull/988), [#943](https://github.com/wladku/Vereino/pull/943) · **Issues:** [#922](https://github.com/wladku/Vereino/issues/922), [#976](https://github.com/wladku/Vereino/issues/976), [#980](https://github.com/wladku/Vereino/issues/980), [#942](https://github.com/wladku/Vereino/issues/942)
**Route:** `/club/occurrences/<id>` — section „Przewozy”; `/club` — Today; the bell
**Before you start:** lifts on and both guardians have the consent (S03). A future planned session of the group. At least one guardian has a phone number in the profile; for the no-phone check one has none.

**Steps**

1. Guardian A opens the session, taps „Oferuję miejsca”, enters 3 seats, the direction and a general place such as a car park (never a home address) and taps „Opublikuj”.
2. Guardian B opens the same session and taps „Poproś o miejsce”. Check the field „Wyślij do” and „Miejsce zbiórki”. Choose A's offer and send with „Wyślij”.
3. Guardian A opens the bell notification „Nowa prośba o miejsce”: it must open the session page. Read the request row and tap „Akceptuj”.
4. Guardian B gets „Przewóz uzgodniony”: open it from the bell, and check „Twoje przewozy” for the phone or the no-phone notice.
5. As B, ask again for the same child and direction; as A tap „Odrzuć” on a second request and look at B's „Prośba wysłana: …” line and „Wyślij do innego kierowcy lub do wszystkich”.
6. Make about 31 quick changes in one minute (for example offer and withdraw with „Wycofaj ofertę” repeatedly).

**What to verify**

- [ ] The request row names the children first: the children's short names first (for example two children of the pilot group), then „prosi” and the requesting guardian, with no declined forms of the child's name
- [ ] The place in „Miejsce zbiórki” is prefilled from the chosen offer (with an offer chosen), or from the session place for „from” and empty for „to” otherwise
- [ ] The ask button „Poproś o miejsce” is hidden or replaced by the line „Prośba wysłana: Twoje dzieci mają już prośbę lub przewóz w tę stronę.” when all the guardian's children are already asked
- [ ] An agreed lift of a person without a phone shows „Brak numeru telefonu — skontaktuj się przez wiadomości klubu.”
- [ ] Every lifts bell notification and its e-mail opens the session page, not Today
- [ ] The consequence of too many writes is „Zbyt wiele zmian w krótkim czasie. Spróbuj ponownie za minutę.” and works again after a minute
- [ ] Sending the same child twice in one direction gives „To dziecko ma już prośbę albo przewóz w tym kierunku.”

**What can go wrong**

- A lifts notification opens Today (`/club`)
- The place field is empty after choosing an offer, or shows another family's data
- A phone number is visible before the lift is agreed, or to a family outside the lift
- Accepting when the seats are gone is allowed (should say „Brakuje wolnych miejsc.”)

#### S17 · P1 — The coach's Transport tab and „Bez transportu” counts (attendance answers, refresh after a write)

**Role:** coach (`trener@pilot.example`), plus a guardian to make a lifts write · **Device:** phone 375 px · **Why P1:** priority-medium; staff view of children's transport and attendance
**PRs:** [#930](https://github.com/wladku/Vereino/pull/930), [#975](https://github.com/wladku/Vereino/pull/975), [#986](https://github.com/wladku/Vereino/pull/986) · **Issues:** [#923](https://github.com/wladku/Vereino/issues/923), [#974](https://github.com/wladku/Vereino/issues/974), [#978](https://github.com/wladku/Vereino/issues/978)
**Route:** `/club/calendar` — „Kalendarz” (row badges); session page `/club/occurrences/<id>`, tab „Transport”
**Before you start:** lifts on; a future session of the group with several children whose guardians have the consent; the attendance mode of the group requires confirmation if possible (so some children have not answered).

**Steps**

1. As the coach open „Kalendarz” and look at the badge on the session row.
2. Open the session and its tab „Transport”: „Auta”, „Bez transportu” and „Bez odpowiedzi o obecności”.
3. With nobody having confirmed attendance check the all-clear line, then have the guardians confirm that some children are present.
4. Have a guardian (second device or browser) offer a lift and another one agree a request. In the coach's session page watch the tab without reloading, then check the badge in „Kalendarz”.
5. Make the guardian view and the coach view the same session in one browser as a person who is both (if the account allows) and write a lift in „Przewozy”: switch to „Transport”.

**What to verify**

- [ ] The row badge shows „Bez transportu: N” (or „Bez odpowiedzi o obecności: N” when answers are missing)
- [ ] With nobody confirmed, the tab says „Nikt jeszcze nie potwierdził obecności.” and never „Każde obecne dziecko ma przewóz.”
- [ ] The line „Bez odpowiedzi o obecności (N)” lists the children by first name and initial
- [ ] When children are present, and some have not answered, the tab says „Każde dziecko, które potwierdziło obecność, ma przewóz. Część dzieci jeszcze nie odpowiedziała.”; only when nobody owes an answer does it say „Każde obecne dziecko ma przewóz.”
- [ ] After a lifts write the tab „Transport” and the badge in the calendar update (counts „Aut: … · miejsc: …”, the free places) without a full reload
- [ ] Phone numbers are not shown in the tab to a coach who is not part of the agreed lift (the help text says that only the families of an agreed lift see them)
- [ ] The empty session shows „Brak ofert i próśb na ten termin.”

**What can go wrong**

- „Każde obecne dziecko ma przewóz.” appears while attendance is unanswered
- The tab or badge keeps the old counts after a write until reload
- A child who is absent is counted as without transport
- The tab or badge appears with lifts off, or for a guardian

### P1 — Pilot programme: pilot club, pilot register, administrator's pilot view

#### S18 · P1 — Operator seeds the fictional pilot club on staging (dry run, run, re-run, refusal outside staging)

**Role:** operator (shell) · **Device:** shell · **Why P1:** risk-high, priority-medium; writes a whole club of children's (fictional) data, so the staging-only guard matters
**PRs:** [#991](https://github.com/wladku/Vereino/pull/991), [#1000](https://github.com/wladku/Vereino/pull/1000), [#1012](https://github.com/wladku/Vereino/pull/1012) · **Issues:** [#968](https://github.com/wladku/Vereino/issues/968)
**Route:** shell commands `club_core create-club`, `club_core seed-pilot` (docs/ops/clubs.md, "Pilot club on staging")
**Before you start:** a staging shell or a disposable database (`VEREINO_ENVIRONMENT=staging`, or neither it nor `RAILWAY_ENVIRONMENT_NAME` set). A copy of `docs/ops/pilot-club.example.json` as `pilot.json`, with the two e-mails (`trener@pilot.example`, `rodzic@pilot.example`) left as `.example` addresses. Never production.

**Steps**

1. Run `yarn mercato club_core create-club --slug orly-testowo --name "Orły Testowo" --admin-email <a .example address> --admin-first-name <name> --admin-last-name <name>`.
2. Run `yarn mercato club_core seed-pilot --slug orly-testowo --profile pilot.json --dry-run`. Read the JSON line.
3. Run the same command without `--dry-run`. Read the JSON line (counts, ids, `pastMatch`, `fees`, `threads`, `announcement`).
4. Run the command from step 3 a second time.
5. Run the command with `VEREINO_ENVIRONMENT=production` set for this one call (on a disposable database only).
6. Run it with `--slug` of a club that does not exist, and once with a profile that has an unknown key.

**What to verify**

- [ ] Dry run → prints planned counts and how many keys are already seeded; the club still has no section or groups afterwards.
- [ ] First run → one JSON line with status `seeded`; `counts` show created records for places, groups, children, calendar, fees and messages; the output lists the test coach and test parent.
- [ ] Second run → prints `unchanged` and writes nothing (counts show existing, not created).
- [ ] Run with production environment → exit code 1, status `refused`, reason `environment_refused`, nothing written.
- [ ] Unknown slug → `refused` / `club_not_found`; bad profile → `invalid` listing every problem.
- [ ] No e-mail, notification or push is sent to the test accounts by the seed (check the mailbox or outbox of the staging instance).

**What can go wrong**

- The production guard lets the seed run, or the command can be forced with some override.
- The second run adds duplicates (children, sessions, charges) or moves the history to a new anchor day.
- A step fails halfway and the JSON line says `incomplete`, and a re-run does not continue where it stopped.
- Real-looking names or phone numbers appear instead of the fictional ones.

#### S19 · P1 — The test coach sees a living club on the phone after the seed

**Role:** coach (test coach "Marek Trener (test)"), club administrator for activation · **Device:** phone 375 px · **Why P1:** risk-medium, priority-medium; the whole pilot test depends on this data looking right
**PRs:** [#991](https://github.com/wladku/Vereino/pull/991), [#1000](https://github.com/wladku/Vereino/pull/1000), [#1012](https://github.com/wladku/Vereino/pull/1012) · **Issues:** [#968](https://github.com/wladku/Vereino/issues/968)
**Route:** `/club` — „Dziś”, `/club/calendar` — „Kalendarz”, `/club/coach/payments` — „Płatności moich grup”, `/club/messages`
**Before you start:** the club from scenario S18 after a first run. Nobody got an e-mail, so the administrator opens the test coach in the panel, takes the invitation link („Link z zaproszeniem”) or QR code, and activates the account on a phone. Use the same flow for the test parent (`rodzic@pilot.example`) in a second browser profile.

**Steps**

1. As the test coach, open the invitation link on a 375 px phone and set a password.
2. Open „Dziś”. Look at the tiles and any reminder.
3. Open „Kalendarz”. Scroll back four weeks and forward to the upcoming matches.
4. Open the open past session of group 1 and look at its attendance (the „Obecność” reminder leads there).
5. Open the payments page „Płatności moich grup”.
6. Open the messages list (the club's threads).
7. As the test parent, open „Dziś”, payments and messages.

**What to verify**

- [ ] „Dziś” → a session today or tomorrow for the coach is shown (a one-off training of group 1 tomorrow when no group trains those days), with its time and place.
- [ ] „Dziś” → an „Obecność” reminder points to group 1's latest open session, which is unmarked.
- [ ] „Kalendarz” → four weeks of closed sessions with attendance, absences declared by guardians, one cancelled session with a reason, a past match (3:1) and upcoming matches about 12 days ahead.
- [ ] Payments → last month shows three children unpaid, the current month open; nothing is overdue beyond that.
- [ ] Messages → two threads per group and one club-wide announcement, all already read by the coach.
- [ ] Test parent → two children in two groups, last month paid, this month open, five unread threads.
- [ ] Nothing overflows horizontally at 375 px and no page shows an error or a 403 toast.

**What can go wrong**

- The coach's Today is empty (no session today or tomorrow) or shows the reminder for the wrong group.
- Attendance, fees or threads are missing because a later seed phase silently failed.
- A real person's name, e-mail or phone shows anywhere in the seeded data.
- The test parent sees a child that is not theirs, or the test coach sees payments of groups they do not coach.

#### S20 · P1 — Operator signs in, lands on the pilot list and sees a new club

**Role:** operator · **Device:** desktop · **Why P1:** risk-medium; the register is a separate tenant, access must stay operator-only
**PRs:** [#996](https://github.com/wladku/Vereino/pull/996), [#1013](https://github.com/wladku/Vereino/pull/1013) · **Issues:** [#993](https://github.com/wladku/Vereino/issues/993), [#999](https://github.com/wladku/Vereino/issues/999)
**Route:** `/backend/operator/pilots` — „Pilotaże” (group „Operator”)
**Before you start:** the operator scope created with `yarn mercato pilot_register init-operator-scope --email <operator@x.example> --locale pl`, its two ids in `VEREINO_OPERATOR_TENANT_ID` and `VEREINO_OPERATOR_ORGANIZATION_ID`, then a restart. One club created with `create-club` (for example the pilot club). On staging a new club shows as not counted.

**Steps**

1. Open the operator's invitation link, set a password (the invitation text should be in Polish), and sign in.
2. Note the page you land on.
3. Look at the list: columns, search („Szukaj klubu…”), the filters „Pokaż nieliczone” and „Kończy się w ciągu 30 dni”.
4. Open the pilot club's row.
5. Sign in as a club administrator (or the platform superadmin) in another browser profile and open `/backend/operator/pilots`.

**What to verify**

- [ ] After sign-in → you land on „Pilotaże” directly, not on a "not linked to a person" notice or the club dashboard.
- [ ] List → the new club is a row with status „Czeka na aktywację” (or „Nieliczony” on staging); on staging the row shows only with „Pokaż nieliczone”.
- [ ] Empty register → shows the empty-state text, not a blank table.
- [ ] Club detail „Pilotaż klubu” → shows dates, status and the history („Historia”) with the entry that the club was added.
- [ ] A club administrator or the superadmin opening the page → refused (the text „Rejestr pilotaży widzi tylko konto operatora.” or 403), no club data shown.
- [ ] The operator cannot open any club's data pages.

**What can go wrong**

- The operator lands on `/backend` with a club notice instead of the list.
- The invitation e-mail arrives in English for a Polish-language operator.
- A club administrator or superadmin can read the register.
- The list says „Wczytywanie…” forever or shows a raw error.

#### S21 · P1 — Monthly count of active players and size tier

**Role:** operator (shell and desktop) · **Device:** desktop · **Why P1:** risk-medium; the count drives the price tier, with a definition that is easy to get wrong
**PRs:** [#1001](https://github.com/wladku/Vereino/pull/1001) · **Issues:** [#994](https://github.com/wladku/Vereino/issues/994)
**Route:** `/backend/operator/pilots/<club>` — „Liczba miesięczna”; shell `yarn mercato pilot_register daily --tenant <id> --org <id>`
**Before you start:** the pilot club seeded (scenario S18), a counted club row (on staging the row is „Nieliczony”: use a disposable database with a counted row, or set it counted through the edit dialog's „Liczony (start i przypomnienia)” field), and at least two size tiers. Ids come from `club_core` output.

**Steps**

1. Run `yarn mercato pilot_register daily --tenant <id> --org <id>` and read the JSON line (the snapshot step first).
2. Open the club's page and look at „Liczba miesięczna”.
3. Run the command again.
4. In the club, move one child to a second group, then check the number after the next run; also compare with a coach added to a group.
5. Change a tier threshold on „Progi wielkości” and look at the stored month.
6. Check the list's columns „Aktywni zawodnicy” and „Próg”.

**What to verify**

- [ ] First run → the previous month is stored once, with the number of active players and the matching tier.
- [ ] Second run the same day → no second row for the same month.
- [ ] A child in two groups counts once; coaches and assistants are not counted (see the definition text on the page).
- [ ] Changing a tier threshold → the already stored month keeps its old tier; only later months use the new one.
- [ ] List → shows the latest count and tier of each club.
- [ ] Empty state before the first count → text saying the previous month's number is saved at the start of each month.

**What can go wrong**

- The month is stored twice, or a missed day is never caught up.
- A coach or a child counted twice changes the tier.
- A threshold change rewrites old months.

### P1 — Guardians: invitation links, installable app, section sign-up, image consent

#### S22 · P1 — Installing the club's app on a phone (Android Chrome, iPhone Safari)

**Role:** any member or guardian · **Device:** phone 375 px (real Android phone and real iPhone) · **Why P1:** user-facing flow; both PRs medium/low risk, `needs-qa`.
**PRs:** [#882](https://github.com/wladku/Vereino/pull/882), [#907](https://github.com/wladku/Vereino/pull/907) · **Issues:** [#873](https://github.com/wladku/Vereino/issues/873), [#906](https://github.com/wladku/Vereino/issues/906)
**Route:** `/club` (club address), „Więcej”, `/manifest.webmanifest`
**Before you start:** the pilot club's public page must be published; open the staging club address (club subdomain) over HTTPS. The pilot club has the short name „Orły Testowo” and accent colour `#1d4ed8`; a logo is optional (try with and without).

**Steps**

1. On Android Chrome open the club address, sign in, open „Więcej” and tap „Zainstaluj aplikację”; confirm.
2. Open the app from the home screen.
3. On an iPhone in Safari open the same address and sign in. A hint appears once; follow it (Share → „Do ekranu początkowego”). Close the hint on a second visit.
4. Turn on airplane mode and open the installed app or reload a page.
5. As administrator unpublish the club page, reload the address in the browser and look at the browser bar colour and the manifest.

**What to verify**

- [ ] Step 1 → the installed icon and name are the club's (logo, or the club initial on its colour when there is no logo); on Android the logo is not clipped by the round or squircle mask (maskable icon).
- [ ] Step 2 → the app opens full screen at `/club`, without the browser bar.
- [ ] Step 3 → the hint „Dodaj klub do ekranu początkowego” shows once per device, has „Zamknij podpowiedź”, and does not show when opened from the home screen; the iPhone icon is the club's.
- [ ] Before installing, the browser bar already takes the club's accent colour.
- [ ] Step 4 → the page „Brak połączenia” with „Spróbuj ponownie” shows, with no person or club data; after reconnecting the retry works.
- [ ] Step 5 → with the page unpublished the manifest, icon and colour are Vereino's own (dark `#171717`).
- [ ] Opening the club address of another club or the bare instance address shows that address's own manifest, never this club's name.

**What can go wrong**

- The „Zainstaluj aplikację” entry does not appear in Chrome (it is hidden on iPhone by design) or stays after installing.
- The installed app has the Vereino mark or a wrong name instead of the club's.
- The offline page shows stale personal data, or the app keeps showing the offline page after the network returns.
- The iPhone hint appears again on every visit.

#### S23 · P1 — Group sign-up QR code for coaches

**Role:** coach, administrator, parent (second phone, not signed in) · **Device:** phone 375 px · **Why P1:** priority-medium, risk-medium (#890): a public link to the sign-up form.
**PRs:** [#890](https://github.com/wladku/Vereino/pull/890) · **Issues:** [#869](https://github.com/wladku/Vereino/issues/869)
**Route:** `/club/groups/{id}` — „Kod QR do zapisów”; `/p/{clubSlug}/sections/{sectionSlug}/apply?group={id}`
**Before you start:** pilot club with its public page published, section „Piłka nożna” public and accepting online applications (switch „Przyjmuje zgłoszenia online” on the section's Public page form), group „Żaki” marked public with „Przyjmuje zgłoszenia”.

**Steps**

1. As the coach open the group page and tap „Kod QR do zapisów”.
2. In the panel use „Kopiuj link”, „Udostępnij” (if the phone offers it) and „Pobierz do druku”.
3. Scan the code with a second phone, not signed in.
4. As administrator switch off „Przyjmuje zgłoszenia” in the group; reload the coach's group page and the scanned address.
5. Switch it back on, then switch off „Przyjmuje zgłoszenia online” on the section; reload the scanned address.

**What to verify**

- [ ] Step 2 → „Skopiowano link”; the address has only the public path and `?group=`, no token or personal data; the downloaded SVG poster shows group, club, section, „Zeskanuj kod, aby zapisać się”, and no names or e-mails.
- [ ] Step 3 → the sign-up form of the section opens and in step 2 of the form the group is already preselected; the form is not submitted by this test.
- [ ] Step 4 → the „Kod QR do zapisów” button disappears for the coach; the scanned address shows that applications are closed, with no form.
- [ ] Step 5 → closed message again; no new application appears in „Zgłoszenia”.
- [ ] A coach of another group has no button on this group's page.
- [ ] The panel does not scroll sideways at 375 px; texts are Polish.

**What can go wrong**

- The QR opens a form for a group that does not accept applications.
- The code or poster contains a token, an e-mail or a child's name.
- The button stays visible after applications were switched off.

#### S24 · P1 — Trial session for an applicant (coordinator proposes, coach marks)

**Role:** section coordinator (phone), coach of the group (phone), applicant (e-mail, status page) · **Device:** phone 375 px · **Why P1:** priority-medium, risk-medium (#905): data of children who are not members yet.
**PRs:** [#905](https://github.com/wladku/Vereino/pull/905) · **Issues:** [#801](https://github.com/wladku/Vereino/issues/801)
**Route:** `/club/applications/{id}` — „Trening próbny”; the attendance page of a session (card „Uczestnicy treningu próbnego”); applicant status page `/p/{clubSlug}/applications/status/{token}`
**Before you start:** a confirmed application in the pilot club with „Chcę najpierw przyjść na trening próbny” ticked and the group „Żaki” with planned sessions (Mon and Wed 17:00).

**Steps**

1. As coordinator open the application and tap „Trening próbny”.
2. Choose a session (date, time, place) and tap „Zaproponuj termin”. Try to propose a second one.
3. Open the applicant's e-mail and the status page.
4. As the coach of „Żaki” open the attendance list of that session when it opens (30 minutes before the start).
5. In the card „Uczestnicy treningu próbnego” mark the child „Obecny” or „Nieobecny”.
6. As the coordinator tap „Wycofaj trening próbny” on another proposed trial; or cancel the session itself in the schedule.
7. Open the attendance list as a coach of „Orliki”.

**What to verify**

- [ ] Step 2 → the sheet lists the group's next planned sessions; after the proposal the application appears in the „Trening próbny” tab; a second proposal while the first is still ahead is refused.
- [ ] Step 3 → the e-mail „Trening próbny: Żaki, …” has date, place and what to bring; the status page shows the proposed session.
- [ ] Step 4 → the card shows name, age, guardian phone and a „Próbne” tag; before the list opens the text says the participant can be marked when the list opens.
- [ ] Step 5 → „Zapisano oznaczenie.”; the child does not appear in the regular attendance list, reports or fees (not a member).
- [ ] Step 6 → the applicant gets an e-mail that the trial is cancelled, the application returns to „Nowe”, the coordinator is notified („Odwołano trening próbny”).
- [ ] Step 7 → the other group's coach sees no trial participants.

**What can go wrong**

- A trial participant shows up as a member in attendance, reports or the PZPN export.
- A coach of another group sees the child's data.
- The applicant is not told when the session is cancelled.
- A past session can be proposed.

### P1 — SZSP copy view and training pages

#### S25 · P1 — Club sets a PZPN certification level and gets the "Do SZSP" list

**Role:** club administrator (setting), coach (list) · **Device:** desktop for the setting, phone 375 px for the list · **Why P1:** priority-medium, risk-medium, needs-qa; new member-facing flow (Vereino never logs in to SZSP, the coach copies by hand)
**PRs:** [#1024](https://github.com/wladku/Vereino/pull/1024) (merged) · **Issues:** [#1020](https://github.com/wladku/Vereino/issues/1020)
**Route:** `/backend/club/settings` — „Ustawienia”, group „Certyfikacja PZPN”; `/club/reports/pzpn` — „Eksport do PZPN”, list „Do SZSP”
**Before you start:** pilot club on staging with the teams „Żaki” and „Orliki”, each with at least a few sessions in the next weeks; the coach `trener@pilot.example` is assigned to one team. The club has no certification level yet.

**Steps**

1. As the administrator on desktop, open the club settings. Check that the group „Certyfikacja PZPN” and its „Poziom certyfikatu” select (options „Bez certyfikatu”, „Zielony (Grassroots)”, „Brązowy”, „Srebrny”, „Złoty”) are there. Choose „Zielony (Grassroots)” and save.
2. As the coach on a phone, open „Eksport do PZPN”, pick the team under „Drużyna” and a period under „Od”/„Do” of at most 92 days.
3. Read the „Do SZSP” list: a deadline line („Poziom … · zaplanuj ten okres w SZSP do końca dnia …”), one card per session with fields „Typ”, „Data”, „Początek”, „Koniec”, „Miejsce”, „Temat”, and a „Kopiuj” button per field.
4. Tap „Kopiuj” on one field, then „Zaznacz wszystkie widoczne jako zaplanowane”. Reload the page.
5. Set the period longer than 92 days and look at the page. Then set the level back to „Bez certyfikatu” as administrator and reload the coach page.

**What to verify**

- [ ] Save the level → the setting is kept after reload; the „Do SZSP” list appears only for a certified club.
- [ ] Tap „Kopiuj” → a „Skopiowano: …” confirmation shows and the value is in the clipboard; no text is cut off at 375 px.
- [ ] Mark all → each session shows „Zaplanowane w SZSP — <name>, <time>” and the summary line „Jeszcze niezaplanowane: … · zmienione po zaznaczeniu: …” drops to 0; the mark survives a reload.
- [ ] Period over 92 days → the list is replaced by the message that the list covers at most 92 days.
- [ ] A cancelled session shows „Odwołane”; a session added after the planning deadline shows „Dodane po terminie planowania w SZSP”.
- [ ] Open SZSP link („Otwórz SZSP”) opens in a new tab; nothing is ever filled in there.
- [ ] A coach of another team, or a club without a level, cannot see this team's list.

**What can go wrong**

- Marks are lost after reload, or marking on one phone does not show on another coach's phone.
- The list shows a team the coach does not train, or shows up for a club with „Bez certyfikatu”.
- A „Zielony” club shows the monthly deadline (or the reverse for „Brązowy”/„Srebrny”/„Złoty”).

---

#### S26 · P1 — A session changed after marking asks to be re-marked

**Role:** coach, coordinator/administrator · **Device:** phone 375 px · **Why P1:** priority-medium, risk-medium; stale marks would hide a real change from SZSP
**PRs:** [#1024](https://github.com/wladku/Vereino/pull/1024) (merged) · **Issues:** [#1020](https://github.com/wladku/Vereino/issues/1020)
**Route:** `/club/reports/pzpn` — „Eksport do PZPN”, list „Do SZSP”
**Before you start:** the certification level is set (S25) and at least two sessions of one team are marked as planned.

**Steps**

1. As the administrator, change the time or place of one marked session (or cancel it).
2. As the coach on a phone, reload the „Do SZSP” list.
3. Tap „Zaznacz wszystkie widoczne jako zaplanowane” again.
4. Remove one mark with the control on its card.

**What to verify**

- [ ] The changed session shows „Zmienione po zaznaczeniu” and „Ten termin się zmienił — sprawdź go i zaznacz ponownie.”; the unchanged ones stay „Zaplanowane w SZSP”.
- [ ] Mark all → the changed session is not marked and the message „Niezaznaczone, bo się zmieniły: …” appears with the count.
- [ ] Mark the changed session on its own → it becomes planned again.
- [ ] Removing a mark → „Usunięto znacznik.” and the session returns to unplanned.
- [ ] Two coaches marking the same session in two tabs → the second gets the stale message, not a silent overwrite.

**What can go wrong**

- A changed session keeps its old „Zaplanowane” mark.
- An error toast instead of the in-list stale message.

---

#### S27 · P1 — No "Access denied" toast on the dashboard for a caller without the club grant

**Role:** platform superadmin (no person, no club grant), club administrator for comparison · **Device:** phone 375 px and desktop · **Why P1:** priority-low, risk-low, needs-qa; access handling; the routes must still refuse
**PRs:** [#940](https://github.com/wladku/Vereino/pull/940) (merged) · **Issues:** [#938](https://github.com/wladku/Vereino/issues/938)
**Route:** `/backend` — dashboard
**Before you start:** staging with the seeded platform superadmin account (owner holds it) and the pilot club administrator.

**Steps**

1. Sign in as the superadmin and open `/backend`; watch the screen for about 5 seconds (a toast lasts about 3).
2. Read the payments widgets, „Prośby o odejście” and „Zgłoszenia do akceptacji” widgets, and the sidebar counts.
3. Switch the language to Polish and English; repeat at 375 px.
4. Sign in as the club administrator and open `/backend` again.

**What to verify**

- [ ] No red "Access denied" toast appears on load.
- [ ] Payments widgets show „Płatności klubu widzą tylko administrator klubu i skarbnik.”; the departure widget shows „Prośby o odejście widzi tylko administrator klubu.”; the facilities widget shows its own no-access text (not „Try again”).
- [ ] Menu counts for bank statements, order campaigns and requests show no badge for the superadmin.
- [ ] The administrator still sees real data and counts.
- [ ] A real failure (stop the network) still shows the error and retry.

**What can go wrong**

- The toast returns for one widget only.
- The administrator's widgets show the no-access text.

---

### P1 — Sign-in, keys, platform upgrade and the VPS

#### S28 · P1 — TLS gate `tls-ask` and VPS boot rules

**Role:** operator (shell) · **Device:** shell · **Why P1:** priority-high, risk-high but guarded by CI; gate that decides which hostnames get certificates
**PRs:** [#948](https://github.com/wladku/Vereino/pull/948) · **Issues:** [#944](https://github.com/wladku/Vereino/issues/944)
**Route:** `GET /api/club_core/tls-ask?domain=<host>`; `docs/ops/vps.md`, `docs/ops/edge-proxy.md`
**Before you start:** a staging host (VPS stack) with `VEREINO_TLS_ASK_SECRET` set and the pilot club's slug. Run requests from the host's shell (the internal Caddy site on `:8081` adds the secret header), never from production.

**Steps**

1. Ask for the app host, the bare club domain, `www.<club domain>` and the pilot club's `<slug>.<club domain>` with the secret header.
2. Ask for an unknown slug, a foreign domain, a reserved label and a host with a port.
3. Repeat one valid host without the header and with a wrong header.
4. From the public site request the same path from outside.
5. Ask for more than 10 new unknown-looking hosts within an hour.
6. On a disposable host, start the app with `VEREINO_ENVIRONMENT=demo` (only `staging` and `production` are allowed), then with `VEREINO_ENVIRONMENT=staging` and `OM_TEST_MODE` set, and read the boot message (`docs/ops/deploy.md`).

**What to verify**

- [ ] Step 1 → 200 for each, empty body, `Cache-Control: no-store`.
- [ ] Step 2 → 404 for every one.
- [ ] Step 3 → 404 (not 401, not 403) in both cases.
- [ ] Step 4 → 404 and the header is not forwarded to the app.
- [ ] Step 5 → 429 with `Retry-After`; a host approved earlier is still approved; each refusal logs `vereino.ops.tls.limited`.
- [ ] Step 6 → the boot check names the problem and the previous deployment keeps serving.

**What can go wrong**

- A foreign domain gets a certificate (200 for an unknown host).
- The gate answers anything but 200 for the live pilot club, so its subdomain never gets HTTPS.
- A deleted club's host is still approved.

#### S29 · P1 — VPS deploy, rollback and restaging a release commit

**Role:** operator / owner (GitHub Actions + shell) · **Device:** desktop + shell · **Why P1:** priority-high, risk-high; release path to the host. Staging only, production needs the owner's approval
**PRs:** [#949](https://github.com/wladku/Vereino/pull/949), [#958](https://github.com/wladku/Vereino/pull/958), [#979](https://github.com/wladku/Vereino/pull/979) · **Issues:** [#945](https://github.com/wladku/Vereino/issues/945), [#967](https://github.com/wladku/Vereino/issues/967) (#955 only referenced)
**Route:** `docs/ops/vps.md` ("First deploy", "Deploy, status, logs", "Rollback", "Rebuild"), `.github/workflows/deploy.yml` (Actions → Deploy)
**Before you start:** the staging VPS prepared per "Host setup" and the owner actions O-1…O-4 done; two successive commits on `main` that built images. If the host is not yet set up, record the card as blocked.

**Steps**

1. After `CI` is green on `main`, watch the `deploy-staging` job. On the host run `sudo vereino-deploy status`.
2. Deploy a second commit, run `status` again.
3. Run *Actions → Deploy → Run workflow*, `action=rollback`, `target=staging`; then `sudo vereino-deploy status`.
4. On the host deploy a deliberately broken or unhealthy digest as in "Exit gate of phase 3".
5. Push several commits to `main` quickly and check `CI` is not cancelled; on a release tag whose commit has no staging status dispatch `deploy-production` with `allow_older` ticked (as the owner) and read the `restage-staging` job.
6. On a production host try `deploy <digest> --allow-older` through `--from-ci`.

**What to verify**

- [ ] Step 1 → a JSON line with `"healthy":true` and the staging status `vereino/deploy-staging` carrying the digest.
- [ ] Step 2 → the second digest is `current`, the first `previous`, the slot switched blue/green with no downtime.
- [ ] Step 3 → `previous` is served again; a second rollback returns to the release just rolled away from.
- [ ] Step 4 → `{"status":"failed","step":"health",…}` and the old release keeps serving.
- [ ] Step 5 → every `main` commit has its own `CI` run; restage deploys that commit's own image to staging and records the status; production still waits for approval and deploys the same digest.
- [ ] Step 6 → refused at `verify`.

**What can go wrong**

- The deploy switches to an unhealthy slot.
- Production deploys a digest that never ran on staging.
- A plain collaborator can dispatch the restage (only the repository owner may).

#### S30 · P1 — Backups of uploaded files, restore, and the host check

**Role:** operator (shell) · **Device:** shell · **Why P1:** priority-high, risk-high; recoverability of club data. Disposable restore target only
**PRs:** [#957](https://github.com/wladku/Vereino/pull/957), [#973](https://github.com/wladku/Vereino/pull/973) · **Issues:** [#972](https://github.com/wladku/Vereino/issues/972) (#956 only referenced)
**Route:** `docs/ops/backups.md`, `docs/ops/monitoring.md` ("Heartbeat checks"); `sudo systemctl start vereino-backup.service`, `vereino-deploy host-check`
**Before you start:** staging host with the backup bucket and `backup.env` filled and the age private key available for the drill; upload one file (e.g. a child's photo or a declaration) in the pilot club before the run.

**Steps**

1. Run `sudo systemctl start vereino-backup.service` and read `journalctl -u vereino-backup --since today | grep succeeded`.
2. Check the bucket for `files/vereino-files-YYYY-MM-DD.tar.age`.
3. Restore with `backup-restore.mjs` using `--files-target` (an empty directory) and `--files-object` onto a disposable database.
4. Repeat the restore with a non-empty `--files-target`.
5. Run the host check (`sudo vereino-deploy host-check`); check the timer runs every 5 minutes.
6. Cause three refusals at the TLS gate (see the TLS card) and run the host check again.

**What to verify**

- [ ] Step 1 → `backup.dump.succeeded`, `backup.vault.succeeded`, `backup.files.succeeded`.
- [ ] Step 2 → the encrypted archive is there; 30 copies kept at most.
- [ ] Step 3 → the uploaded file comes back byte for byte after the decrypt and unpack.
- [ ] Step 4 → refused before anything is downloaded.
- [ ] Step 5 → a line per run; disk above 70 % / 85 %, memory and a new out-of-memory kill would alert with a `/fail` ping.
- [ ] Step 6 → `tlsLimited` is counted once (no double count across the overlapping windows); 3 or more raise `vereino.ops.host.tls.limited`; an unreadable log gives `host.check.failed`.

**What can go wrong**

- The files archive is skipped silently because `BACKUP_FILES_DIR` is not mounted.
- The restore overwrites a non-empty directory.
- The host check never pings, so a full disk goes unnoticed.

### P2 — SZSP copy view and training pages

#### S31 · P2 — SZSP planning reminders (e-mail and notification)

**Role:** operator/administrator (shell), coach, coordinator · **Device:** shell, then phone 375 px · **Why P2:** priority-medium, risk-medium; scheduled job, tested on staging with a replayed day
**PRs:** [#1024](https://github.com/wladku/Vereino/pull/1024) (merged) · **Issues:** [#1020](https://github.com/wladku/Vereino/issues/1020)
**Route:** shell `activities szsp-planning-reminders`; bell and e-mail
**Before you start:** staging (never production), the pilot club with a certification level and unplanned sessions in the next period. You know the club's tenant and organization ids.

**Steps**

1. Run `yarn mercato activities szsp-planning-reminders --tenant <id> --org <id> --dry-run` and read the counts.
2. Replay a day near the planning deadline with `--today YYYY-MM-DD` (still `--dry-run`), then without `--dry-run`.
3. Open the coach's bell and the e-mail. Mark all sessions of the team as planned and run the command again.

**What to verify**

- [ ] Dry run → writes nothing and reports who would be reminded.
- [ ] Real run → the e-mail subject „Terminy do zaplanowania w SZSP: … — do …” with a per-team count and the button „Otwórz listę do SZSP”; the bell shows „Terminy do zaplanowania w SZSP”.
- [ ] The e-mail says that Vereino never fills anything in SZSP.
- [ ] Second run on the same day → no duplicate reminder.
- [ ] After marking everything → no reminder is sent.

**What can go wrong**

- A club without a certification level still gets the reminder.
- The coach is reminded about a team they do not train, or twice a day.

---

#### S32 · P2 — Back-office training outlines and the outline part filter

**Role:** club administrator (back office), coach (member list) · **Device:** desktop for `/backend`, phone 375 px for the member list · **Why P2:** priority-low, risk-low, needs-qa; read and edit of the club's own outlines
**PRs:** [#883](https://github.com/wladku/Vereino/pull/883) (merged) · **Issues:** [#847](https://github.com/wladku/Vereino/issues/847)
**Route:** `/backend/training/outlines` — „Konspekty treningów” (group „Zajęcia”); `/backend/training/outlines/[id]` — „Konspekt”; `/club/training/outlines` — „Konspekty treningów”
**Before you start:** pilot club with several outlines of different parts (warm-up, main, cool-down) by different authors and groups.

**Steps**

1. As the administrator on desktop, open „Konspekty treningów” in the „Zajęcia” group (after Sessions). Read the columns („Rodzaj”, „Czas trwania”, „Grupa”, „Autor”, „Termin”, „Ostatnia zmiana”).
2. Use the filters „Rodzaj”, age category and part; search by topic; sort a column.
3. Open one row with „Otwórz”, change a header field and save; try „Podaj od … zawodników” with a bad player count.
4. In the opened outline read „Części i ćwiczenia” (read-only) and follow „Edytuj ćwiczenia”.
5. Delete one outline from the row actions.
6. As the coach on a phone, open `/club/training/outlines` and use the part select (parts „Część wstępna”, „Część główna”, „Część końcowa”).

**What to verify**

- [ ] The list shows only this club's outlines; the part filter keeps only outlines with an exercise in that part.
- [ ] A header save works; an invalid player count shows „Podaj od … do … zawodników albo zostaw puste.”
- [ ] Edit with a stale version (open in two tabs) → a conflict, not a silent overwrite.
- [ ] Delete sends the version and removes the row.
- [ ] The part select appears next to the topic and age-category filters at 375 px and filters the list.
- [ ] A user without the training manage feature does not see the back-office menu item.

**What can go wrong**

- Another club's or another coach's outline appears.
- The part filter returns outlines without exercises in that part.
- The back-office form loses exercises when saving the header.

---

### P2 — Sign-in, keys, platform upgrade and the VPS

#### S33 · P2 — Facebook sign-in pin and oversized deletion bodies

**Role:** operator (shell), parent (phone, only with a Facebook test user) · **Device:** shell + phone 375 px · **Why P2:** priority-low, risk-low; provider version and an anonymous endpoint
**PRs:** [#840](https://github.com/wladku/Vereino/pull/840), [#844](https://github.com/wladku/Vereino/pull/844) · **Issues:** [#832](https://github.com/wladku/Vereino/issues/832), [#833](https://github.com/wladku/Vereino/issues/833)
**Route:** `POST /api/foundation/identity/facebook/deletion`; `/login` and `/club/profile` ("Połączone konta")
**Before you start:** staging with the Facebook app configured (not live yet; the real-user recheck is the owner's exit gate), otherwise only the 404/413 checks apply. Use a Facebook test user.

**Steps**

1. As the parent on a phone sign in with Facebook (test user) and then link it in profile.
2. POST a body with `Content-Length` above 16 KiB to the deletion endpoint.
3. POST a chunked body without `Content-Length`.
4. POST a small, validly signed deletion request.

**What to verify**

- [ ] Step 1 → the token exchange and `/me?fields=id,email` work against Graph v26.0 and the account is linked.
- [ ] Step 2 → 413 `Payload too large`, `Cache-Control: no-store`, the link kept.
- [ ] Step 3 → 413.
- [ ] Step 4 → the link is deleted in the right club only.
- [ ] With Facebook not configured the endpoint still answers as before (Google-only setup answers 404).

**What can go wrong**

- Sign-in fails with a Graph version error.
- A large body is read before it is refused.
- A burst of real Facebook callbacks gets 429 from the per-IP limit (accepted by the owner, Facebook retries).

#### S34 · P2 — Clean clone: `yarn setup` signs in, `yarn dev:mail` prints the code

**Role:** developer / operator (shell) · **Device:** shell + desktop · **Why P2:** priority-high bug but local tooling; the second factor stays on
**PRs:** [#914](https://github.com/wladku/Vereino/pull/914) · **Issues:** [#912](https://github.com/wladku/Vereino/issues/912)
**Route:** `/login`; `docs/ops/clean-clone-setup.md`
**Before you start:** a fresh clone in an empty directory (never the staging data); no `packages/app/.env`.

**Steps**

1. Run `yarn setup` and read what the env step prints.
2. Start the app (`yarn dev`) and sign in as the superadmin with the password.
3. Run `yarn dev:mail`, then `yarn dev:mail --to <address>` and `--count 2`.
4. Enter the printed `Sign-in code:`.
5. Set `OM_TEST_MODE` off and run `yarn dev:mail`.

**What to verify**

- [ ] Step 1 → `.env` contains `OM_TEST_MODE=1` and `OM_TEST_EMAIL_CAPTURE_PATH=…/packages/app/.mercato/email-capture.jsonl`; the path and the command are printed.
- [ ] Step 2 → the code challenge appears (no 503 `second_factor_unavailable`, no "Warmup failed").
- [ ] Step 3 → the newest e-mail with its code; filters narrow the output.
- [ ] Step 4 → access to `/backend`.
- [ ] Step 5 → the command says the test mode is off.

**What can go wrong**

- Sign-in answers 503 because no e-mail transport exists.
- The capture file lands in the shared temp directory or is not git-ignored.

#### S35 · P2 — One payments invariants heartbeat ping per sweep run

**Role:** operator (shell) · **Device:** shell · **Why P2:** priority-low, risk-medium; monitoring only
**PRs:** [#884](https://github.com/wladku/Vereino/pull/884) · **Issues:** none (refs #852)
**Route:** `docs/ops/monitoring.md` ("Heartbeat checks"); `yarn mercato foundation club-jobs sweep --round return`, `club-jobs check-round --round '<json>'`
**Before you start:** staging with the payments invariants heartbeat URL set to a test check, and the pilot club plus a second throwaway club.

**Steps**

1. Wait for the nightly `payments:verify-invariants` sweep, or run `foundation club-jobs sweep --round return` and then `check-round` with that output.
2. Deliberately create drift in the throwaway club (an invariants difference as in the payments docs) and repeat.
3. Read the heartbeat tool's ping log.

**What to verify**

- [ ] Step 1 → one ping for the whole round once every club has finished.
- [ ] Step 2 → one `/fail` ping carrying the count of failing clubs; the club's `last_error` shows `payments.invariants.drift`.
- [ ] Step 3 → no per-club pings in the new setup.

**What can go wrong**

- Several pings per round (a night spanning more than one 5-minute tick still pings once per tick: a known limit).
- A drifting club does not turn the ping red.

## Not yet merged: SZSP copy view phases 2–4

These three PRs were still open when this report was written (2 December, about 10:00 UTC). #1029 and #1025 carry `needs-qa`; #1025 also carries `merge-train-failed`, so its texts may still change. Run them in a sandbox preview (owner only) and re-check them on staging after they merge. SZSP copy view phase 1 (#1024) is merged and has its own S-cards below.

#### Q1 · P1 — SZSP event type and subtype on a session, with rejection warnings (open PR, not yet merged)

**Role:** club administrator (dictionary), coach (session edit and list) · **Device:** desktop for the dictionary, phone 375 px for the coach · **Why P1:** priority-medium, risk-medium, needs-qa; adds a column and a club dictionary
**PRs:** [#1029](https://github.com/wladku/Vereino/pull/1029) · **Issues:** [#1021](https://github.com/wladku/Vereino/issues/1021)
**Route:** `/backend/club/settings` — „Typy wydarzeń SZSP”; `/club/occurrences/[id]/edit` — „Edycja terminu”, group „PZPN (SZSP)”; `/club/reports/pzpn` — „Do SZSP”
**Before you start:** the PR is open and not merged; testers use the owner's sandbox preview (`node ~/vereino-sandbox-env/sandbox.mjs preview 1029`, owner only). The pilot club has a certification level (S25) and sessions of „Żaki”.

**Steps**

1. As the administrator on desktop, open the club settings and find „Typy wydarzeń SZSP”. Read the provisional-defaults notice.
2. Use „Dodaj typ lub podtyp”: enter „Nazwa jak w SZSP”, „Kod” (try a code with a capital letter or a space first, then a valid one), „SZSP traktuje go jako” („trening” or „mecz”) and save. Add one subtype under „Należy do”.
3. Try „Wyłącz” on an entry, then „Włącz”.
4. As the coach on a phone, open „Edycja terminu” for a session and look at the group „PZPN (SZSP)”: „Typ wydarzenia w SZSP” and „Podtyp wydarzenia w SZSP”. Pick the type of a match and save.
5. Make the session longer than 2 hours and save; then open „Do SZSP”.

**What to verify**

- [ ] Invalid code → „Kod może zawierać małe litery, cyfry i _ (najwyżej 40 znaków).”; a repeated code → „Ten kod jest już w słowniku SZSP klubu.”
- [ ] A saved entry appears with „Zapisano typy wydarzeń SZSP.”; a disabled one is marked „Nieaktywny” and is not offered on a session; entries cannot be deleted.
- [ ] The session form shows the inherited value („Jak w cyklu: …” or „Proponowany dla rodzaju: …”) and, after saving, „W SZSP: …” and the confirmation „Zapisano typ SZSP.”.
- [ ] A session longer than 2 hours → the warning „SZSP odrzuca terminy dłuższe niż 2 godziny.” in the session and the list summary „z ostrzeżeniami SZSP: …”.
- [ ] A league or championship match entered as a training → the warning about SZSP rejecting it.
- [ ] A type disabled after use → „Tego typu nie ma w słowniku SZSP klubu — wybierz go ponownie.”
- [ ] A type that does not count towards the coach's subsidy shows „Nie liczy się do dofinansowania”.
- [ ] A coach (no administrator role) does not see the dictionary section; a club without a level does not see it either.

**What can go wrong**

- The dictionary section is visible to a club without PZPN certification, or to a coach.
- A series type does not carry over to its sessions, or the proposed type is wrong for a match.
- Layout breaks at 375 px in the session form or the list.

---

#### Q2 · P1 — Attendance in SZSP terms and the "copied" mark (open PR, not yet merged)

**Role:** coach, coordinator · **Device:** phone 375 px · **Why P1:** priority-medium, risk-medium, needs-qa; attendance of children is personal data; the PR currently fails the merge train
**PRs:** [#1025](https://github.com/wladku/Vereino/pull/1025) · **Issues:** [#1022](https://github.com/wladku/Vereino/issues/1022)
**Route:** `/club/reports/pzpn` — „Eksport do PZPN”, list „Do SZSP”
**Before you start:** not merged; the owner's sandbox preview (`node ~/vereino-sandbox-env/sandbox.mjs preview 1025`, owner only). A past session of „Orliki” with attendance marked for some players and not for others; one session less than 24 h before its SZSP lock, if you can arrange it.

**Steps**

1. Open the „Do SZSP” list for „Orliki” and a period with a past session. Open „Obecność (…)” on its card.
2. Read each player's row: „Jak w Vereino (…)” or „bez oznaczenia”. Change one player's „Status w SZSP: <name>” and read the result.
3. Check „Zawodnicy bez oznaczonej obecności: …”.
4. Mark the attendance as copied (button for „Obecność przepisana do SZSP”).
5. In Vereino, change one player's attendance, then reload the list.
6. As a coach of another team, open the same URL.

**What to verify**

- [ ] The list uses SZSP terms and shows „zmienione przez koordynatora” for an override; save → „Zapisano status w SZSP.”
- [ ] Copied mark → „Zaznaczono jako przepisane do SZSP.” and „Obecność przepisana do SZSP — <name>, <time>”.
- [ ] Attendance changed in Vereino after copying → „Obecność zmieniła się po zaznaczeniu”.
- [ ] A session near the lock shows „SZSP zablokuje ją …”; after the lock „Zablokowane w SZSP”.
- [ ] A session with no players → „W tym terminie nie ma zawodników.”
- [ ] Two overrides at once on the same player → „Ta obecność w międzyczasie się zmieniła, lista została odświeżona. Sprawdź ją i wybierz ponownie.”
- [ ] Another team's coach cannot read or change the attendance.
- [ ] Only children's names and statuses appear, and only to those who may see them.

**What can go wrong**

- An override on a player with no attendance saves silently (expected: „Ten zawodnik nie ma jeszcze obecności w tym terminie. Najpierw oznacz obecność.”).
- The copied mark survives a change in attendance.
- Wide rows overflow at 375 px.

---

#### Q3 · P2 — SZSP lock and outline reminders (open PRs, not yet merged)

**Role:** operator (shell), coach, coordinator · **Device:** shell, then phone 375 px · **Why P2:** priority-medium, risk-medium; scheduled reminders, #1026 is skip-qa
**PRs:** [#1025](https://github.com/wladku/Vereino/pull/1025), [#1026](https://github.com/wladku/Vereino/pull/1026) · **Issues:** [#1022](https://github.com/wladku/Vereino/issues/1022)
**Route:** shell `activities szsp-deadline-reminders`; bell and e-mail; `/club/reports/pzpn`
**Before you start:** neither PR is merged; owner-only sandbox previews (`node ~/vereino-sandbox-env/sandbox.mjs preview 1025`, `… preview 1026`; #1026 builds on #1025's job). Staging or a disposable database. Pilot club at silver level to see the outline part; a session starting in 24 h without a copied mark; a session starting in 3 to 27 h without an outline.

**Steps**

1. Run `yarn mercato activities szsp-deadline-reminders --tenant <id> --org <id> --dry-run`, then without `--dry-run`; use `--now <ISO instant>` to replay a moment.
2. Read the coach's e-mail and bell.
3. Mark the attendance as copied (Q2), add an outline to the second session, run again.
4. Set the level to green and run again.

**What to verify**

- [ ] Lock e-mail „Obecność z terminów do SZSP: … — blokada w ciągu 24 h”; bell „Obecność do przepisania do SZSP”.
- [ ] Outline e-mail „Terminy bez konspektu do SZSP: …” with a line per session and the button „Otwórz termin”; bell „Konspekt potrzebny do SZSP”.
- [ ] Each reminder is sent once per session; a repeated run sends nothing.
- [ ] After copying or adding an outline the session drops out.
- [ ] Green level → no outline reminder (only bronze and up).
- [ ] The e-mail says Vereino fills nothing in SZSP.

**What can go wrong**

- The same session reminded repeatedly.
- A session with an outline still gets the outline reminder.
- A reminder for a session already copied.

---

## No manual check needed

Docs, specs, decisions, run logs, tests, CI, build tooling and dependency bumps. A broad smoke (sign in, Today, one save) after the next staging deploy is enough.

- [#1028](https://github.com/wladku/Vereino/pull/1028) docs(specs): record owner decisions of 2026-12-02 (Q-SZ01, Q-PR09, lawyer batch) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#1019](https://github.com/wladku/Vereino/pull/1019) chore(deps): update dependency node-forge to v1.4.4 [security] — Renovate bump of node-forge to 1.4.4; covered by CI.
- [#1018](https://github.com/wladku/Vereino/pull/1018) docs(specs): copy view and deadline reminders for PZPN's SZSP (#1017) — documentation only (spec), skip-qa.
- [#1015](https://github.com/wladku/Vereino/pull/1015) docs(decisions): D-050 copy into PZPN's SZSP and its deadlines — documentation only (decision D-050), skip-qa.
- [#1014](https://github.com/wladku/Vereino/pull/1014) docs: README status (pilot), Polish one-liner and link to vereino.org — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#1010](https://github.com/wladku/Vereino/pull/1010) fix(ci): balance integration shards by measured time, nine shards (#1009) — (None, 'CI, build or test-runner tooling; no user-facing change')
- [#1004](https://github.com/wladku/Vereino/pull/1004) docs(decisions): D-049 a coach moves a single session of a series — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#992](https://github.com/wladku/Vereino/pull/992) docs(specs): record applied defaults in the pilot register spec (#984) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#990](https://github.com/wladku/Vereino/pull/990) test(qa): keep TEST-C14 and ISSUE-628 green across club-zone midnight (#989) — (None, 'tests only; CI runs them')
- [#987](https://github.com/wladku/Vereino/pull/987) docs(specs): pilot register for the operator (E34-S01, D-048) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#985](https://github.com/wladku/Vereino/pull/985) fix(build): stop a test process whose total memory passes a limit (#977) — (None, 'CI, build or test-runner tooling; no user-facing change')
- [#982](https://github.com/wladku/Vereino/pull/982) docs(decisions): D-048 pilot register for the operator — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#971](https://github.com/wladku/Vereino/pull/971) fix(build): cap memory and wall-clock time of test runs (#970) — (None, 'CI, build or test-runner tooling; no user-facing change')
- [#969](https://github.com/wladku/Vereino/pull/969) docs(specs): pilot club seed command (club_core seed-pilot) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#966](https://github.com/wladku/Vereino/pull/966) chore(deps): update dependency ai to v7.0.181 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#965](https://github.com/wladku/Vereino/pull/965) chore(deps): update dependency @xyflow/react to v12.12.1 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#964](https://github.com/wladku/Vereino/pull/964) chore(deps): update dependency @tanstack/react-virtual to v3.14.28 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#963](https://github.com/wladku/Vereino/pull/963) chore(deps): update dependency @modelcontextprotocol/sdk to v1.32.2 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#962](https://github.com/wladku/Vereino/pull/962) fix(platform): the runner image starts without downloading Yarn (#961) — (None, 'CI, build or test-runner tooling; no user-facing change')
- [#960](https://github.com/wladku/Vereino/pull/960) chore(deps): update dependency @ai-sdk/openai to v4.0.123 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#959](https://github.com/wladku/Vereino/pull/959) chore(deps): update dependency @ai-sdk/google to v4.0.126 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#954](https://github.com/wladku/Vereino/pull/954) chore(deps): update dependency @ai-sdk/cohere to v4.0.86 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#953](https://github.com/wladku/Vereino/pull/953) chore(deps): update dependency @ai-sdk/anthropic to v4.0.108 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#952](https://github.com/wladku/Vereino/pull/952) docs(runs): re-check #935 — the VPS spec is merged (#937) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#951](https://github.com/wladku/Vereino/pull/951) chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.147 — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#950](https://github.com/wladku/Vereino/pull/950) chore(deps): pin dependencies — (None, 'dependency bump of a library Vereino pages do not use directly; the broad smoke covers it')
- [#946](https://github.com/wladku/Vereino/pull/946) build(app): typecheck the app against one copy of the React types (#941) — typecheck configuration (one copy of the React types); build/CI only.
- [#939](https://github.com/wladku/Vereino/pull/939) docs(ops): record the Linux clean-clone re-run through superadmin sign-in (#578) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#937](https://github.com/wladku/Vereino/pull/937) docs(specs): Vereino on its own VPS (E33-S01, D-047) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#936](https://github.com/wladku/Vereino/pull/936) docs(decisions): D-047 own VPS at cyber_Folks instead of Railway — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#933](https://github.com/wladku/Vereino/pull/933) docs(runs): #735 owner's Railway lock-down pass still pending — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#932](https://github.com/wladku/Vereino/pull/932) docs(runs): re-check of #747 — only the owner's staging/production check is left — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#931](https://github.com/wladku/Vereino/pull/931) docs(runs): re-check #743 — external pentest still waits for the owner — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#925](https://github.com/wladku/Vereino/pull/925) test(backup): drill restores the Vault snapshot and decrypts a club's data (#924) — (None, 'tests only; CI runs them')
- [#921](https://github.com/wladku/Vereino/pull/921) docs(runs): rehearsal check for #823 — criterion 4 not met yet — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#920](https://github.com/wladku/Vereino/pull/920) docs(specs): parent lifts to sessions (E32-S01, D-046) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#917](https://github.com/wladku/Vereino/pull/917) docs(decisions): D-046 parent lifts to sessions, switched on by the club administrator — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#913](https://github.com/wladku/Vereino/pull/913) docs(lessons): query_index reads entity_translations on every build from Open Mercato 0.10.1 (#911) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#910](https://github.com/wladku/Vereino/pull/910) docs(ops): Railway service settings now that Railway ignores railway.toml — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#909](https://github.com/wladku/Vereino/pull/909) fix(qa): wait for the media-query re-render before the reflow check (#908) — (None, 'tests only; CI runs them')
- [#904](https://github.com/wladku/Vereino/pull/904) fix(ops): the mail DNS check and runbook follow Resend's CNAME records — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#903](https://github.com/wladku/Vereino/pull/903) docs(security): record that Open Mercato 0.10.1 closes the sanitize-html advisories (#741) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#902](https://github.com/wladku/Vereino/pull/902) fix(deps): refresh hono, @hono/node-server, fast-uri and nodemailer to patched releases (#741) — lockfile-only security refresh of hono, fast-uri and nodemailer; covered by CI and the S14 smoke.
- [#893](https://github.com/wladku/Vereino/pull/893) fix(ci): drop the runner's Microsoft apt source before playwright --with-deps (#889) — (None, 'CI, build or test-runner tooling; no user-facing change')
- [#886](https://github.com/wladku/Vereino/pull/886) docs(sdlc): amend merge-throughput targets per owner decision (#858) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#885](https://github.com/wladku/Vereino/pull/885) docs(specs): amend foundation primitives phase A2 and mark it implemented (#857) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#881](https://github.com/wladku/Vereino/pull/881) docs(club_core): deleted club's queued jobs end on their own; TEST-M07 asserts cache entries (#850) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#880](https://github.com/wladku/Vereino/pull/880) docs(specs): amend AC-M08/AC-M09 of many clubs to the cell model (#851) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#879](https://github.com/wladku/Vereino/pull/879) docs(lessons): record the app lint heap limit and verify #874 on main — (None, 'lesson and verification note only')
- [#878](https://github.com/wladku/Vereino/pull/878) docs(qa): Polish review sheet addendum for strings added since the sheet (AC-N11, #603) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#877](https://github.com/wladku/Vereino/pull/877) docs(specs): event photos and graphics with the guardian's image consent (E30-S01) — spec PR only (event photos and image consent); verified through the implementation PRs (S09, S10).
- [#875](https://github.com/wladku/Vereino/pull/875) docs(specs): personal invitation link and QR code for guardians (#868) — spec PR only (personal invitation link and QR); no code, verified through the implementation PR #888 (S06, S07).
- [#864](https://github.com/wladku/Vereino/pull/864) docs(brief): refresh after the first club presentation (D-044, D-045) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#863](https://github.com/wladku/Vereino/pull/863) test(foundation): cover the state-store-down 503 and the admin sign-in methods (#848) — (None, 'tests only; CI runs them')
- [#862](https://github.com/wladku/Vereino/pull/862) test(foundation): TEST-PW01 covers user creation and every profile refusal; ASVS V6.1.2, V6.2.12 (#845) — (None, 'tests only; CI runs them')
- [#861](https://github.com/wladku/Vereino/pull/861) docs(specs): spec close-out V — tick built criteria with evidence, link every gap (#842) — (None, 'documentation only (spec, decision, lesson, runbook or run log); nothing changes in the app')
- [#860](https://github.com/wladku/Vereino/pull/860) test(training): scan the outline editor and session card with axe in light and dark mode (#846) — (None, 'tests only; CI runs them')
- [#814](https://github.com/wladku/Vereino/pull/814) feat(foundation): Enterprise overlay build, conditional loading and demo module (#713) — Enterprise overlay build; CI builds both shapes with a public fixture and the boot check refuses a mismatch (no coach or operator flow).

## Unresolved items

Things the research could not settle from the code; fill them in before or during the session.

- **Parent lifts, cash handover and moving one session:** Whether the pilot club seed already has lifts switched on and a series of trainings with guardians who gave the lifts consent was not checked in the seed code; if not, the administrator switches it on as in S03.
- **Parent lifts, cash handover and moving one session:** Exact Polish heading of the page behind `/club/occurrences/<id>/edit` is „Edycja terminu” (`activities.club.edit.title`); the exact label of the place field in that form was not looked up, so the card describes it in words.
- **Parent lifts, cash handover and moving one session:** The exact route of the session thread (`/club/messages/<threadId>`) was taken from the page file; how a tester reaches the thread of one training from the session page was not verified.
- **Parent lifts, cash handover and moving one session:** Whether the pilot seed creates a separate treasurer account is unknown: the profile lists only the coach and parent accounts, so the club administrator is used as the confirmer in S02.
- **Parent lifts, cash handover and moving one session:** The route of the guardian's profile (`/club/profile`, title „Profil i podopieczni”) was taken from the page file; where exactly the consent notice „Przewozy to prywatne ustalenia” appears (on first offer or when switching on) was not checked.
- **Parent lifts, cash handover and moving one session:** Whether a second guardian account and a guardian without a phone number exist in the pilot seed is unknown; S16 and S17 assume the tester adds them.
- **Parent lifts, cash handover and moving one session:** The attendance mode (confirm or absence-only) of the pilot groups was not checked; S17 step 3 assumes the confirm mode.
- **Parent lifts, cash handover and moving one session:** S17 step 5 (one account both guardian and coach) is only an option and may not be possible.
- **Pilot programme: pilot club, pilot register, administrator's pilot view:** The exact label of the member messages page title (`communication.club.title`) and of the invitation action „Link z zaproszeniem” were taken from docs/ops/clubs.md and the i18n keys only; verify the Polish title on the page.
- **Pilot programme: pilot club, pilot register, administrator's pilot view:** On staging pilot rows are „Nieliczony”, so reminders and the monthly count only run for a row made counted; the way to make a staging row counted is the „Liczony (start i przypomnienia)” field of the edit dialog, which I did not verify on the form.
- **Pilot programme: pilot club, pilot register, administrator's pilot view:** The start-capture on a real first sign-in of a club administrator (production only) was not given its own card because it needs `VEREINO_ENVIRONMENT=production`; it is covered by automated test TEST-PR01.
- **Guardians: invitation links, installable app, section sign-up, image consent:** The exact page and tab name of the person card on the administrator side („Konto” tab confirmed; the „Opieka i zgody” tab name quoted in the #896 QA note was not found in `pl.json`, so S09 describes it in words).
- **Guardians: invitation links, installable app, section sign-up, image consent:** Whether the pilot seed (`club_core seed-pilot`) creates a guardian with a pending account, a published public event or an event with planned sessions; testers may need the operator to prepare these on staging.
- **Guardians: invitation links, installable app, section sign-up, image consent:** The trial session list on the application page: the exact button path (`„Trening próbny”` under the application's actions) is taken from `enrolment.club.actions.trial`, not confirmed visually.
- **Guardians: invitation links, installable app, section sign-up, image consent:** How the operator rolls the season over and runs `enrolment:daily` for the S08 step 6 on staging (command not looked up).
- **Guardians: invitation links, installable app, section sign-up, image consent:** The status page address for S24 (`/p/{clubSlug}/applications/status/{token}`) is taken from the file layout.
- **SZSP copy view and training pages:** Pilot profile does not say which certification level the pilot club has; testers set it in the club settings (S25). Not verified whether `seed-pilot` sets it.
- **SZSP copy view and training pages:** Exact Polish text of the part select label on `/club/training/outlines` (#883) and of the facilities widget no-access message (#940) was not found; both are described in words.
- **SZSP copy view and training pages:** The label of the button that marks attendance as copied (#1025) was not found as a separate catalog key; only the mark text „Obecność przepisana do SZSP” is quoted. The control for removing a mark (#1024) is likewise described in words.
- **SZSP copy view and training pages:** Routes in Q1 for the session edit page are `/club/occurrences/[id]/edit` per the frontend tree; the exact link from the list was not traced.
- **SZSP copy view and training pages:** Where in the DOM #1029 puts the dictionary section: the widget spot is `club_core:settings:after-form` on the club settings page; heading „Typy wydarzeń SZSP” (from the catalog diff).
- **SZSP copy view and training pages:** #1025 currently carries `merge-train-failed`; its texts are from the PR diff and may change.
- **Sign-in, keys, platform upgrade and the VPS:** Exact Polish menu/page titles for the pilot routes in S14 were not looked up; routes are given as paths only.
- **Sign-in, keys, platform upgrade and the VPS:** S12: the Polish label of the sign-in methods tab on the person record was not verified; "Odłącz Google" is built from `foundation.identity.unlink` ("Odłącz {provider}").
- **Sign-in, keys, platform upgrade and the VPS:** S14 step 5: whether staging's checkout runs on a fake provider or Stripe test mode was not checked.
- **Sign-in, keys, platform upgrade and the VPS:** #928 vs #929 both fix #927 (duplicate PRs); only #929 changes `amountExact`, #928 says "no change needed".
- **Sign-in, keys, platform upgrade and the VPS:** Issues #956, #955 are only referenced by #957 and #958 (no closing issue); not verified they exist as issues.

## Appendix: Full PR Inventory

Every PR merged into `main` in the window (none went into another branch), newest first. QA shows the PR's QA labels when this report was written.

### 2026-12-02

- [#1028](https://github.com/wladku/Vereino/pull/1028) docs(specs): record owner decisions of 2026-12-02 (Q-SZ01, Q-PR09, lawyer batch) — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#1024](https://github.com/wladku/Vereino/pull/1024) feat(activities): SZSP copy view phase 1 — certification setting, Do SZSP list, planned mark, planning reminders (#1020) — base `main` · QA: needs-qa · Issue refs: [#1020](https://github.com/wladku/Vereino/issues/1020) (fixes) · Here: S25
- [#1013](https://github.com/wladku/Vereino/pull/1013) fix(pilot_register): operator landing, mark-paid tier error, localized operator invite (#999) — base `main` · QA: needs-qa, qa · Issue refs: [#999](https://github.com/wladku/Vereino/issues/999) (fixes) · Here: S04
- [#1012](https://github.com/wladku/Vereino/pull/1012) feat(club_core): pilot club seed, phase 3 — fees and messages (#968) — base `main` · QA: needs-qa, qa · Issue refs: [#968](https://github.com/wladku/Vereino/issues/968) (fixes) · Here: S18
- [#1019](https://github.com/wladku/Vereino/pull/1019) chore(deps): update dependency node-forge to v1.4.4 [security] — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#1014](https://github.com/wladku/Vereino/pull/1014) docs: README status (pilot), Polish one-liner and link to vereino.org — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#1018](https://github.com/wladku/Vereino/pull/1018) docs(specs): copy view and deadline reminders for PZPN's SZSP (#1017) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#1015](https://github.com/wladku/Vereino/pull/1015) docs(decisions): D-050 copy into PZPN's SZSP and its deadlines — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#1007](https://github.com/wladku/Vereino/pull/1007) fix(communication): head a moved-session notice as a schedule change, not a cancellation (#1006) — base `main` · QA: none · Issue refs: [#1006](https://github.com/wladku/Vereino/issues/1006) (fixes) · Here: S15
- [#1002](https://github.com/wladku/Vereino/pull/1002) feat(pilot_register): reminders, deciding status and the club administrator's view (#995) — base `main` · QA: needs-qa, qa · Issue refs: [#995](https://github.com/wladku/Vereino/issues/995) (fixes) · Here: S05
- [#1010](https://github.com/wladku/Vereino/pull/1010) fix(ci): balance integration shards by measured time, nine shards (#1009) — base `main` · QA: skip-qa · Issue refs: [#1009](https://github.com/wladku/Vereino/issues/1009) (fixes) · Here: no manual check

### 2026-12-01

- [#1011](https://github.com/wladku/Vereino/pull/1011) feat(activities): a coach moves a single training of a series (D-049) — base `main` · QA: needs-qa, qa · Issue refs: [#1003](https://github.com/wladku/Vereino/issues/1003) (fixes) · Here: S01
- [#1008](https://github.com/wladku/Vereino/pull/1008) fix(people): qualify a staff-recorded image consent and let the guardian replace it (#1005) — base `main` · QA: needs-qa, qa · Issue refs: [#1005](https://github.com/wladku/Vereino/issues/1005) (fixes) · Here: S09
- [#1001](https://github.com/wladku/Vereino/pull/1001) feat(pilot_register): monthly snapshot and size tiers, phase 2 (#994) — base `main` · QA: needs-qa, qa · Issue refs: [#994](https://github.com/wladku/Vereino/issues/994) (fixes) · Here: S04
- [#996](https://github.com/wladku/Vereino/pull/996) feat(pilot_register): pilot register phase 1 — register, start capture, operator list (#993) — base `main` · QA: needs-qa, qa · Issue refs: [#993](https://github.com/wladku/Vereino/issues/993) (fixes) · Here: S04
- [#1004](https://github.com/wladku/Vereino/pull/1004) docs(decisions): D-049 a coach moves a single session of a series — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#1000](https://github.com/wladku/Vereino/pull/1000) feat(club_core): pilot club seed, phase 2 — training calendar (#968) — base `main` · QA: needs-qa, qa · Issue refs: none · Here: S18
- [#998](https://github.com/wladku/Vereino/pull/998) fix(people): neutral invitation link texts and pending account label (#997) — base `main` · QA: skip-qa · Issue refs: [#997](https://github.com/wladku/Vereino/issues/997) (fixes) · Here: S06
- [#991](https://github.com/wladku/Vereino/pull/991) feat(club_core): pilot club seed command, phase 1 (#968) — base `main` · QA: needs-qa, qa · Issue refs: none · Here: S18
- [#992](https://github.com/wladku/Vereino/pull/992) docs(specs): record applied defaults in the pilot register spec (#984) — base `main` · QA: needs-qa · Issue refs: [#984](https://github.com/wladku/Vereino/issues/984) (fixes) · Here: no manual check
- [#990](https://github.com/wladku/Vereino/pull/990) test(qa): keep TEST-C14 and ISSUE-628 green across club-zone midnight (#989) — base `main` · QA: skip-qa · Issue refs: [#989](https://github.com/wladku/Vereino/issues/989) (fixes) · Here: no manual check
- [#981](https://github.com/wladku/Vereino/pull/981) fix(lifts): guardian view — undeclined names, prefilled place, ask button, no-phone notice (#976) — base `main` · QA: needs-qa · Issue refs: [#976](https://github.com/wladku/Vereino/issues/976) (fixes) · Here: S16
- [#988](https://github.com/wladku/Vereino/pull/988) fix(lifts): link lift notifications to the session page (#980) — base `main` · QA: skip-qa · Issue refs: [#980](https://github.com/wladku/Vereino/issues/980) (fixes) · Here: S16
- [#987](https://github.com/wladku/Vereino/pull/987) docs(specs): pilot register for the operator (E34-S01, D-048) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#986](https://github.com/wladku/Vereino/pull/986) fix(lifts): refresh the Transport tab after a lifts write on the session page (#978) — base `main` · QA: qa-self-verified · Issue refs: [#978](https://github.com/wladku/Vereino/issues/978) (fixes) · Here: S17
- [#985](https://github.com/wladku/Vereino/pull/985) fix(build): stop a test process whose total memory passes a limit (#977) — base `main` · QA: skip-qa · Issue refs: [#977](https://github.com/wladku/Vereino/issues/977) (fixes) · Here: no manual check
- [#975](https://github.com/wladku/Vereino/pull/975) fix(lifts): no all-clear while children owe an attendance answer; staff empty-state copy (#974) — base `main` · QA: qa-self-verified · Issue refs: [#974](https://github.com/wladku/Vereino/issues/974) (fixes) · Here: S17
- [#979](https://github.com/wladku/Vereino/pull/979) feat(ops): restage a release commit before production, keep CI on main (#967) — base `main` · QA: skip-qa · Issue refs: [#967](https://github.com/wladku/Vereino/issues/967) (fixes) · Here: S29
- [#969](https://github.com/wladku/Vereino/pull/969) docs(specs): pilot club seed command (club_core seed-pilot) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#982](https://github.com/wladku/Vereino/pull/982) docs(decisions): D-048 pilot register for the operator — base `main` · QA: none · Issue refs: none · Here: no manual check

### 2026-11-30

- [#973](https://github.com/wladku/Vereino/pull/973) feat(ops): count TLS gate refusals in the VPS host check (#972) — base `main` · QA: skip-qa · Issue refs: [#972](https://github.com/wladku/Vereino/issues/972) (fixes) · Here: S30
- [#971](https://github.com/wladku/Vereino/pull/971) fix(build): cap memory and wall-clock time of test runs (#970) — base `main` · QA: skip-qa · Issue refs: [#970](https://github.com/wladku/Vereino/issues/970) (fixes) · Here: no manual check
- [#958](https://github.com/wladku/Vereino/pull/958) feat(ops): deploy workflow, host setup and VPS runbook (VPS phase 3, #955) — base `main` · QA: needs-qa, qa · Issue refs: none · Here: S29
- [#960](https://github.com/wladku/Vereino/pull/960) chore(deps): update dependency @ai-sdk/openai to v4.0.123 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#953](https://github.com/wladku/Vereino/pull/953) chore(deps): update dependency @ai-sdk/anthropic to v4.0.108 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#966](https://github.com/wladku/Vereino/pull/966) chore(deps): update dependency ai to v7.0.181 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#965](https://github.com/wladku/Vereino/pull/965) chore(deps): update dependency @xyflow/react to v12.12.1 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#964](https://github.com/wladku/Vereino/pull/964) chore(deps): update dependency @tanstack/react-virtual to v3.14.28 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#963](https://github.com/wladku/Vereino/pull/963) chore(deps): update dependency @modelcontextprotocol/sdk to v1.32.2 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#962](https://github.com/wladku/Vereino/pull/962) fix(platform): the runner image starts without downloading Yarn (#961) — base `main` · QA: skip-qa · Issue refs: [#961](https://github.com/wladku/Vereino/issues/961) (fixes) · Here: no manual check
- [#959](https://github.com/wladku/Vereino/pull/959) chore(deps): update dependency @ai-sdk/google to v4.0.126 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#954](https://github.com/wladku/Vereino/pull/954) chore(deps): update dependency @ai-sdk/cohere to v4.0.86 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#952](https://github.com/wladku/Vereino/pull/952) docs(runs): re-check #935 — the VPS spec is merged (#937) — base `main` · QA: skip-qa · Issue refs: [#935](https://github.com/wladku/Vereino/issues/935) (fixes) · Here: no manual check
- [#951](https://github.com/wladku/Vereino/pull/951) chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.147 — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#957](https://github.com/wladku/Vereino/pull/957) feat(ops): backups of uploaded files, host check and runbooks on the VPS (#956) — base `main` · QA: skip-qa · Issue refs: none · Here: S30
- [#950](https://github.com/wladku/Vereino/pull/950) chore(deps): pin dependencies — base `main` · QA: none · Issue refs: none · Here: no manual check

### 2026-11-29

- [#949](https://github.com/wladku/Vereino/pull/949) feat(ops): VPS stack and vereino-deploy, proven in CI by vps-smoke (#945) — base `main` · QA: skip-qa · Issue refs: [#945](https://github.com/wladku/Vereino/issues/945) (fixes) · Here: S29
- [#948](https://github.com/wladku/Vereino/pull/948) feat(club_core): TLS gate tls-ask and the VPS boot rules (#944) — base `main` · QA: skip-qa · Issue refs: [#944](https://github.com/wladku/Vereino/issues/944) (fixes) · Here: S28
- [#947](https://github.com/wladku/Vereino/pull/947) feat(platform): enable the translations module so query_index stops logging entity_translations errors (#911) — base `main` · QA: skip-qa · Issue refs: [#911](https://github.com/wladku/Vereino/issues/911) (fixes) · Here: S14
- [#946](https://github.com/wladku/Vereino/pull/946) build(app): typecheck the app against one copy of the React types (#941) — base `main` · QA: skip-qa · Issue refs: [#941](https://github.com/wladku/Vereino/issues/941) (fixes) · Here: no manual check
- [#943](https://github.com/wladku/Vereino/pull/943) feat(lifts): per-user rate limit on parent lifts writes (#942) — base `main` · QA: skip-qa · Issue refs: [#942](https://github.com/wladku/Vereino/issues/942) (fixes) · Here: S16
- [#937](https://github.com/wladku/Vereino/pull/937) docs(specs): Vereino on its own VPS (E33-S01, D-047) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#940](https://github.com/wladku/Vereino/pull/940) fix(dashboard): no Access denied toast for a caller without the club grant (#938) — base `main` · QA: needs-qa, qa · Issue refs: [#938](https://github.com/wladku/Vereino/issues/938) (fixes) · Here: S27
- [#928](https://github.com/wladku/Vereino/pull/928) refactor(people): clear the Open Mercato 0.10.1 advisory findings (#927) — base `main` · QA: needs-qa, qa · Issue refs: [#927](https://github.com/wladku/Vereino/issues/927) (fixes) · Here: S14
- [#939](https://github.com/wladku/Vereino/pull/939) docs(ops): record the Linux clean-clone re-run through superadmin sign-in (#578) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#930](https://github.com/wladku/Vereino/pull/930) feat(lifts): coach's Transport tab and "Without a lift" counts (#923) — base `main` · QA: needs-qa, qa · Issue refs: [#923](https://github.com/wladku/Vereino/issues/923) (fixes) · Here: S17
- [#936](https://github.com/wladku/Vereino/pull/936) docs(decisions): D-047 own VPS at cyber_Folks instead of Railway — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#933](https://github.com/wladku/Vereino/pull/933) docs(runs): #735 owner's Railway lock-down pass still pending — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#932](https://github.com/wladku/Vereino/pull/932) docs(runs): re-check of #747 — only the owner's staging/production check is left — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#931](https://github.com/wladku/Vereino/pull/931) docs(runs): re-check #743 — external pentest still waits for the owner — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#929](https://github.com/wladku/Vereino/pull/929) refactor(people,payments): clear the 0.10.1 upgrade advisory findings (#927) — base `main` · QA: skip-qa · Issue refs: [#927](https://github.com/wladku/Vereino/issues/927) (fixes) · Here: S14
- [#926](https://github.com/wladku/Vereino/pull/926) feat(lifts): parent lifts phase 1 — offers, requests, acceptance, consent, club switch (#922) — base `main` · QA: needs-qa · Issue refs: [#922](https://github.com/wladku/Vereino/issues/922) (fixes) · Here: S03
- [#925](https://github.com/wladku/Vereino/pull/925) test(backup): drill restores the Vault snapshot and decrypts a club's data (#924) — base `main` · QA: skip-qa · Issue refs: [#924](https://github.com/wladku/Vereino/issues/924) (fixes) · Here: no manual check

### 2026-11-28

- [#921](https://github.com/wladku/Vereino/pull/921) docs(runs): rehearsal check for #823 — criterion 4 not met yet — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#916](https://github.com/wladku/Vereino/pull/916) feat(foundation): per-club keys in Vault, fail-closed writes, key deletion (#740 phases 2-3) — base `main` · QA: needs-qa, qa · Issue refs: none · Here: S13
- [#920](https://github.com/wladku/Vereino/pull/920) docs(specs): parent lifts to sessions (E32-S01, D-046) — base `main` · QA: needs-qa · Issue refs: none · Here: no manual check
- [#917](https://github.com/wladku/Vereino/pull/917) docs(decisions): D-046 parent lifts to sessions, switched on by the club administrator — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#914](https://github.com/wladku/Vereino/pull/914) fix(setup): a clean clone signs in — local e-mail capture and yarn dev:mail (#912) — base `main` · QA: skip-qa · Issue refs: [#912](https://github.com/wladku/Vereino/issues/912) (fixes) · Here: S34
- [#903](https://github.com/wladku/Vereino/pull/903) docs(security): record that Open Mercato 0.10.1 closes the sanitize-html advisories (#741) — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#913](https://github.com/wladku/Vereino/pull/913) docs(lessons): query_index reads entity_translations on every build from Open Mercato 0.10.1 (#911) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#887](https://github.com/wladku/Vereino/pull/887) chore(deps): upgrade Open Mercato from 0.9.0 to 0.10.1 (#498) — base `main` · QA: needs-qa, qa · Issue refs: [#498](https://github.com/wladku/Vereino/issues/498) (fixes) · Here: S14
- [#910](https://github.com/wladku/Vereino/pull/910) docs(ops): Railway service settings now that Railway ignores railway.toml — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#901](https://github.com/wladku/Vereino/pull/901) fix(activities): an undo of a picture's marks that drops a person needs a new confirmation (#899) — base `main` · QA: skip-qa · Issue refs: [#899](https://github.com/wladku/Vereino/issues/899) (fixes) · Here: S10
- [#900](https://github.com/wladku/Vereino/pull/900) fix(activities): undoing a picture upload deletes it and releases its bytes (#898) — base `main` · QA: skip-qa · Issue refs: [#898](https://github.com/wladku/Vereino/issues/898) (fixes) · Here: S10
- [#909](https://github.com/wladku/Vereino/pull/909) fix(qa): wait for the media-query re-render before the reflow check (#908) — base `main` · QA: skip-qa · Issue refs: [#908](https://github.com/wladku/Vereino/issues/908) (fixes) · Here: no manual check
- [#907](https://github.com/wladku/Vereino/pull/907) feat(club_core): maskable icon, theme colour and navigation preload for the installed app (#906) — base `main` · QA: needs-qa · Issue refs: [#906](https://github.com/wladku/Vereino/issues/906) (fixes) · Here: S22
- [#905](https://github.com/wladku/Vereino/pull/905) feat(enrolment): trial session for an applicant (#801, phase 4) — base `main` · QA: needs-qa · Issue refs: [#801](https://github.com/wladku/Vereino/issues/801) (fixes) · Here: S24
- [#904](https://github.com/wladku/Vereino/pull/904) fix(ops): the mail DNS check and runbook follow Resend's CNAME records — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check

### 2026-11-27

- [#897](https://github.com/wladku/Vereino/pull/897) feat(activities): photos and graphics on club events, public only with consent (E30-S03, #872) — base `main` · QA: needs-qa, qa · Issue refs: [#872](https://github.com/wladku/Vereino/issues/872) (fixes) · Here: S10
- [#902](https://github.com/wladku/Vereino/pull/902) fix(deps): refresh hono, @hono/node-server, fast-uri and nodemailer to patched releases (#741) — base `main` · QA: none · Issue refs: none · Here: no manual check
- [#891](https://github.com/wladku/Vereino/pull/891) feat(enrolment): accept an application, freed places and season changes (#800, phase 3) — base `main` · QA: needs-qa, qa · Issue refs: [#800](https://github.com/wladku/Vereino/issues/800) (fixes) · Here: S08
- [#893](https://github.com/wladku/Vereino/pull/893) fix(ci): drop the runner's Microsoft apt source before playwright --with-deps (#889) — base `main` · QA: skip-qa · Issue refs: [#889](https://github.com/wladku/Vereino/issues/889) (fixes) · Here: no manual check
- [#885](https://github.com/wladku/Vereino/pull/885) docs(specs): amend foundation primitives phase A2 and mark it implemented (#857) — base `main` · QA: skip-qa · Issue refs: [#857](https://github.com/wladku/Vereino/issues/857) (fixes) · Here: no manual check
- [#884](https://github.com/wladku/Vereino/pull/884) feat(payments): one invariants heartbeat ping per sweep run with the count of failing clubs (#852) — base `main` · QA: skip-qa · Issue refs: none · Here: S35
- [#883](https://github.com/wladku/Vereino/pull/883) feat(training): back-office outline pages and the outline list's part filter (#847) — base `main` · QA: needs-qa, qa · Issue refs: [#847](https://github.com/wladku/Vereino/issues/847) (fixes) · Here: S32
- [#844](https://github.com/wladku/Vereino/pull/844) fix(foundation): refuse oversized Facebook deletion bodies before reading them (#833) — base `main` · QA: skip-qa · Issue refs: [#833](https://github.com/wladku/Vereino/issues/833) (fixes) · Here: S33
- [#896](https://github.com/wladku/Vereino/pull/896) feat(people): guardian's image consent with history (E30-S02, #871) — base `main` · QA: needs-qa, qa · Issue refs: [#871](https://github.com/wladku/Vereino/issues/871) (fixes) · Here: S09
- [#890](https://github.com/wladku/Vereino/pull/890) feat(enrolment): group sign-up QR code for coaches (#869) — base `main` · QA: needs-qa · Issue refs: [#869](https://github.com/wladku/Vereino/issues/869) (fixes) · Here: S23
- [#861](https://github.com/wladku/Vereino/pull/861) docs(specs): spec close-out V — tick built criteria with evidence, link every gap (#842) — base `main` · QA: skip-qa · Issue refs: [#842](https://github.com/wladku/Vereino/issues/842) (fixes) · Here: no manual check
- [#882](https://github.com/wladku/Vereino/pull/882) feat(club_core): installable web app with the club's name and logo (#873) — base `main` · QA: needs-qa, qa · Issue refs: [#873](https://github.com/wladku/Vereino/issues/873) (fixes) · Here: S22
- [#860](https://github.com/wladku/Vereino/pull/860) test(training): scan the outline editor and session card with axe in light and dark mode (#846) — base `main` · QA: skip-qa · Issue refs: [#846](https://github.com/wladku/Vereino/issues/846) (fixes) · Here: no manual check
- [#840](https://github.com/wladku/Vereino/pull/840) feat(foundation): pin Facebook Graph API v26.0 (#832) — base `main` · QA: skip-qa · Issue refs: [#832](https://github.com/wladku/Vereino/issues/832) (fixes) · Here: S33
- [#892](https://github.com/wladku/Vereino/pull/892) fix(people): members change their password in the phone app (#876) — base `main` · QA: needs-qa, qa · Issue refs: [#876](https://github.com/wladku/Vereino/issues/876) (fixes) · Here: S11
- [#886](https://github.com/wladku/Vereino/pull/886) docs(sdlc): amend merge-throughput targets per owner decision (#858) — base `main` · QA: none · Issue refs: [#858](https://github.com/wladku/Vereino/issues/858) (fixes) · Here: no manual check
- [#895](https://github.com/wladku/Vereino/pull/895) feat(foundation): staff who connected Google sign in only with Google (E25-S02b, #841) — base `main` · QA: needs-qa, qa · Issue refs: [#841](https://github.com/wladku/Vereino/issues/841) (fixes) · Here: S12
- [#888](https://github.com/wladku/Vereino/pull/888) feat(people): personal invitation links and QR codes for guardians (#868) — base `main` · QA: needs-qa, qa · Issue refs: [#868](https://github.com/wladku/Vereino/issues/868) (fixes) · Here: S06
- [#881](https://github.com/wladku/Vereino/pull/881) docs(club_core): deleted club's queued jobs end on their own; TEST-M07 asserts cache entries (#850) — base `main` · QA: skip-qa · Issue refs: [#850](https://github.com/wladku/Vereino/issues/850) (fixes) · Here: no manual check
- [#814](https://github.com/wladku/Vereino/pull/814) feat(foundation): Enterprise overlay build, conditional loading and demo module (#713) — base `main` · QA: skip-qa · Issue refs: [#713](https://github.com/wladku/Vereino/issues/713) (fixes) · Here: no manual check
- [#880](https://github.com/wladku/Vereino/pull/880) docs(specs): amend AC-M08/AC-M09 of many clubs to the cell model (#851) — base `main` · QA: skip-qa · Issue refs: [#851](https://github.com/wladku/Vereino/issues/851) (fixes) · Here: no manual check
- [#878](https://github.com/wladku/Vereino/pull/878) docs(qa): Polish review sheet addendum for strings added since the sheet (AC-N11, #603) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#877](https://github.com/wladku/Vereino/pull/877) docs(specs): event photos and graphics with the guardian's image consent (E30-S01) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#864](https://github.com/wladku/Vereino/pull/864) docs(brief): refresh after the first club presentation (D-044, D-045) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#863](https://github.com/wladku/Vereino/pull/863) test(foundation): cover the state-store-down 503 and the admin sign-in methods (#848) — base `main` · QA: skip-qa · Issue refs: [#848](https://github.com/wladku/Vereino/issues/848) (fixes) · Here: no manual check
- [#862](https://github.com/wladku/Vereino/pull/862) test(foundation): TEST-PW01 covers user creation and every profile refusal; ASVS V6.1.2, V6.2.12 (#845) — base `main` · QA: skip-qa · Issue refs: [#845](https://github.com/wladku/Vereino/issues/845) (fixes) · Here: no manual check
- [#854](https://github.com/wladku/Vereino/pull/854) docs(qa): manual QA scenarios for everything merged since 22 November (#843) — base `main` · QA: skip-qa · Issue refs: [#843](https://github.com/wladku/Vereino/issues/843) (fixes) · Here: excluded
- [#837](https://github.com/wladku/Vereino/pull/837) feat(activities): declarations in Vereino on the phone for section coordinators (#819) — base `main` · QA: needs-qa, qa · Issue refs: [#819](https://github.com/wladku/Vereino/issues/819) (fixes) · Here: covered in qa-scenarios-2026-11-26 (Q1)
- [#879](https://github.com/wladku/Vereino/pull/879) docs(lessons): record the app lint heap limit and verify #874 on main — base `main` · QA: skip-qa · Issue refs: [#874](https://github.com/wladku/Vereino/issues/874) (fixes) · Here: no manual check
- [#875](https://github.com/wladku/Vereino/pull/875) docs(specs): personal invitation link and QR code for guardians (#868) — base `main` · QA: skip-qa · Issue refs: none · Here: no manual check
- [#831](https://github.com/wladku/Vereino/pull/831) feat(foundation): staff second factor — e-mail code, Google-only sign-in and reset (#736, phase 1) — base `main` · QA: needs-qa, qa · Issue refs: [#736](https://github.com/wladku/Vereino/issues/736) (fixes) · Here: covered in qa-scenarios-2026-11-26 (Q3)
- [#835](https://github.com/wladku/Vereino/pull/835) feat(ci): run trusted heavy jobs on self-hosted runners behind CI_SELF_HOSTED (#834) — base `main` · QA: needs-qa, qa · Issue refs: [#834](https://github.com/wladku/Vereino/issues/834) (fixes) · Here: covered in qa-scenarios-2026-11-26 (Q4)

### Not yet merged

- [#1029](https://github.com/wladku/Vereino/pull/1029) feat(activities): SZSP event type and subtype, club dictionary, rejection warnings (#1021) — QA: needs-qa or skip-qa on the PR · Here: Q1
- [#1025](https://github.com/wladku/Vereino/pull/1025) feat(activities): SZSP copy view phase 3 — attendance in SZSP terms, copied mark, lock reminders (#1022) — QA: needs-qa or skip-qa on the PR · Here: Q2, Q3
- [#1026](https://github.com/wladku/Vereino/pull/1026) feat(activities): SZSP copy view phase 4 — outline reminder for higher levels (#1023) — QA: needs-qa or skip-qa on the PR · Here: Q3

### Excluded

- 1 excluded, listed above with "Here: excluded": #854 (previous run of this report (qa-scenarios-2026-11-26, #843)). Metadata unavailable: none.
