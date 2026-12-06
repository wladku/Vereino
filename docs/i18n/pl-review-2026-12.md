# Polish wording review — navigation, page titles, tabs and statuses (2026-12)

Issue: #603 — AC-N11 of `.ai/specs/2026-11-14-vereino-parity-navigation-and-naming.md` (phase 3 exit gate). Owner decision of 2026-12-05 on #603: the owner, a native Polish reader, reviews the Polish wording on this pull request; a follow-up applies the changes and ticks AC-N11 with the PR link.

Built from `main` at `f79b18dc`. Catalogs are not changed by this sheet.

## How to answer

- Read the **bold Polish** text. The English source is there for meaning only and is not under review.
- Comment on the PR once per section: `3: OK`, or `3: changes` followed by one line per change, for example `3.4 → Miejsca w klubie`. The row id (`3.4`) is enough; the key is for the follow-up.
- Several sections in one comment are fine. A section with no answer stays open.
- One row can stand for several keys (the same text in several places); a change to it applies to every key in the row unless you say otherwise.

## Glossary rules (spec, *Glossary (D-031 §2)*)

1. The series is "aktywność"; one meeting is "termin". "Zajęcia" stays in three uses only: the activity type `classes`, "grupa zajęciowa", and the mockup's everyday phrases on Today and in the calendar legend.
2. "Trener" is the role, the contract kind and the member context. "Prowadzący" is the person who runs a given activity or session. "Instruktor" labels that person for a class group. English stays "coach".
3. "Miejsce" is a record in the club's register of places and every field or picker that points at one. "Obiekt" is the facility as the facilities module shows it. English: "place" and "facility".
4. "Zgłoszenie" is an outside booking request; "rezerwacja" is a club booking; "wynajem" is the paid rental. The noun "zgłoszenie" is not used for anything else.
5. The menu label and the page title may differ where the mockup differs (short in the menu, full on the page).

Rules 1–2: accept or correct them through the rows below. Rules 3–5: review the wording. Retired words are already blocked by `glossary:check` in `yarn verify`; this review covers what a pattern cannot judge: natural Polish, consistency, and agreement with the mockup.

## Worth a look

Rows where the text may not follow a rule, found while building the sheet. They are questions, not proposals:

- **3.27** "Dodaj obiekt" (English "Add place") in the club's register of places: rule 3 would say "miejsce".
- **4.21** "Zgłoszenia dotyczące danych" (data requests): rule 4 keeps "zgłoszenie" for outside booking requests.
- **Sections 11 and 12** use "zgłoszenie" for a section application and an open-event entry. Rule 4 does not name these cases: either widen rule 4 or change the wording ("wniosek" is retired and blocked by `glossary:check`).
- **16.8** "Pilot klubu zakończył się" next to "Pilotaż" in 16.2, 16.4, 16.7, 16.9 and 16.16.

## What is in the sheet

- Modules with a user interface, in the order of the admin sidebar, then the member-only modules. Within a module: **Menu** (sidebar group, items in sidebar order; *page heading* is the title on the page where it differs from the menu label, rule 5; *nav* is another navigation label), **Page titles** (admin pages, then member pages `/club`, then public pages `/p`; a key without a route is a section or card heading), **Tabs**, **Statuses** (rows with the same text in one module are merged).
- Not in the sheet: buttons, field labels, help texts, messages and e-mails, and the platform catalog `packages/app/src/i18n/pl.json` (Open Mercato's own strings). The earlier full sheet `.ai/qa/polish-review-2026-11.md` (#693, #878) still lists buttons.

| Section | Rows |
|---|---|
| 1. Member bar and More | 29 |
| 2. Public club page bar | 7 |
| 3. Klub (club_core) | 35 |
| 4. Ludzie (people) | 40 |
| 5. Zajęcia: grupy (groups) | 29 |
| 6. Zajęcia: aktywności i terminy (activities) | 47 |
| 7. Komunikacja (communication) | 18 |
| 8. Finanse (payments) | 67 |
| 9. Obiekt (facilities) | 76 |
| 10. Konspekty (training) | 10 |
| 11. Zapisy do sekcji (enrolment) | 22 |
| 12. Wydarzenia otwarte (open_events) | 27 |
| 13. Dyżury (duties) | 17 |
| 14. Przewozy (lifts) | 7 |
| 15. Wszystkie kluby (account_links) | 6 |
| 16. Operator (pilot_register) | 16 |
| 17. Powiadomienia push (web_push) | 3 |
| 18. Konta i dane (foundation) | 2 |
| **Total** | **458** |

## 1. Member bar and More (`/club`)

The bar and the More menu are the same on every member page. Each label is copied into every module that draws the bar; `*` stands for each of these prefixes, and a change applies to all copies: `people.club.nav`, `groups.club.nav`, `activities.club.nav`, `communication.club.nav`, `payments.club.nav`, `facilities.places.nav`, `training.club.nav`, `enrolment.club.nav`, `open_events.club.nav`, `duties.member.nav`, `account_links.club.nav`.

Order as on the screen: the bar (Today · Calendar · Messages · a fourth tab · More), then More from top to bottom, then the context switch in the header.

| # | Polish | English | Where | Key |
|---|---|---|---|---|
| 1.1 | **Strefa członka** | Member area | bar (screen-reader name) | `*.label` |
| 1.2 | **Dziś** | Today | bar | `*.today` |
| 1.3 | **Kalendarz** | Calendar | bar | `*.calendar` |
| 1.4 | **Wiadomości** | Messages | bar | `*.messages` |
| 1.5 | **Płatności** | Payments | bar, 4th tab | `*.payments` |
| 1.6 | **Obiekty** | Facilities | bar, 4th tab | `*.facilities` |
| 1.7 | **Więcej** | More | bar | `*.more` |
| 1.8 | **Profil** | Profile | More | `*.profile` |
| 1.9 | **Moje jednostki** | My units | More | `*.myUnits` |
| 1.10 | **Grupy** | Groups | More | `*.groups` |
| 1.11 | **Obiekty i rezerwacje** | Facilities and booking | More | `*.facilitiesMore` |
| 1.12 | **Dziś na obiekcie** | Today at the facility | More | `*.facilityToday` |
| 1.13 | **Zamówienia (np. stroje)** | Orders (e.g. kit) | More | `*.orders` |
| 1.14 | **Płatności moich grup** | My groups' payments | More | `*.groupPayments` |
| 1.15 | **Przyjmij gotówkę** | Accept cash | More | `*.acceptCash` |
| 1.16 | **Imprezy klubowe** | Club events | More | `*.clubEvents` |
| 1.17 | **Konspekty treningów** | Training outlines | More | `*.outlines` |
| 1.18 | **Deklaracje w Vereino** | Declarations in Vereino | More | `*.declarationShare` |
| 1.19 | **Zaproszenia** | Invitations | More | `*.invitations` |
| 1.20 | **Dyżury** | Duties | More | `*.duties` |
| 1.21 | **Panel administracyjny** | Admin panel | More | `*.backend` |
| 1.22 | **Wyloguj** | Sign out | More | `*.signOut` |
| 1.23 | **Kontekst** | Context | header | `*.context` |
| 1.24 | **jako członek / opiekun** | as member / guardian | header | `*.contextMember` |
| 1.25 | **jako trener** | as coach | header | `*.contextCoach` |
| 1.26 | **jako trener / koordynator** | as coach / coordinator | header | `*.contextCoachCoordinator` |
| 1.27 | **Pokazuję** | Showing | header | `*.ward` |
| 1.28 | **Wszyscy** | Everyone | header | `*.allWards` |
| 1.29 | **Ja** | Me | header | `*.me` |

**Answer:** `1: OK` or `1: changes` with the list.

## 2. Public club page bar (`/p/<club>`)

The bar on the club's public pages, copied the same way under: `club_core.public.nav`, `activities.publicSession.nav`, `facilities.public.nav`, `enrolment.public.nav`, `open_events.public.signup.frame.nav`.

| # | Polish | English | Key |
|---|---|---|---|
| 2.1 | **Strona klubu** | Club page | `club_core.public.nav.label`<br>`activities.publicSession.nav.label`<br>`facilities.public.nav.label`<br>`open_events.public.signup.frame.nav.label` |
| 2.2 | **Strona klubu** | Club website | `enrolment.public.nav.label` |
| 2.3 | **Klub** | Club | `*.club` |
| 2.4 | **Sekcje** | Sections | `*.sections` |
| 2.5 | **Wydarzenia** | Events | `*.events` |
| 2.6 | **Obiekty** | Facilities | `*.facilities` |
| 2.7 | **Zaloguj** | Sign in | `*.signIn` |

**Answer:** `2: OK` or `2: changes` with the list.

## 3. Klub (club_core)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 3.1 | **Klub** | Club | `club_core.nav.group` · group |
| 3.2 | **Sekcje** | Sections | `club_core.sections.title` · /backend/club/sections |
| 3.3 | **Miejsca** | Places | `club_core.places.title` · /backend/club/places |
| 3.4 | **Instytucje i umowy** | Institutions and contracts | `club_core.institutions.page.title` · /backend/club/institutions |
| 3.5 | **Ustawienia** | Settings | `club_core.nav.settings` · /backend/club/settings |
| 3.6 | **Ustawienia klubu** | Club settings | `club_core.settings.title` · page heading |
| 3.7 | **Publikacja** | Publication | `club_core.nav.publication` · /backend/club/publication |
| 3.8 | **Publikacja strony klubu** | Club page publication | `club_core.publication.title` · page heading |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 3.9 | **Edycja umowy** | Edit contract | `club_core.contracts.edit.title` · /backend/club/contracts/[id]/edit |
| 3.10 | **Nowa umowa** | New contract | `club_core.contracts.create.title` · /backend/club/contracts/create |
| 3.11 | **Edycja instytucji** | Edit institution | `club_core.institutions.edit.title` · /backend/club/institutions/[id]/edit |
| 3.12 | **Nowa instytucja** | New institution | `club_core.institutions.create.title` · /backend/club/institutions/create |
| 3.13 | **Edycja miejsca** | Edit place | `club_core.places.edit.title` · /backend/club/places/[id]/edit |
| 3.14 | **Nowe miejsce** | New place | `club_core.places.create.title` · /backend/club/places/create |
| 3.15 | **Edycja sekcji** | Edit section | `club_core.sections.edit.title` · /backend/club/sections/[id]/edit |
| 3.16 | **Nowa sekcja** | New section | `club_core.sections.create.title` · /backend/club/sections/create |
| 3.17 | **Strona klubu** | Club page | `club_core.public.pageTitle` · /p/[clubSlug] |
| 3.18 | **Wydarzenia** | Events | `club_core.public.events.pageTitle` · /p/[clubSlug]/events |
| 3.19 | **Wydarzenie** | Event | `club_core.public.clubEvent.pageTitle` · /p/[clubSlug]/events/[eventSlug] |
| 3.20 | **Polityka prywatności** | Privacy policy | `club_core.privacy.title` · /p/[clubSlug]/privacy |
| 3.21 | **Strona sekcji** | Section page | `club_core.public.sectionPageTitle` · /p/[clubSlug]/sections/[sectionSlug] |
| 3.22 | **Koordynatorzy** | Coordinators | `club_core.coordinators.title` |
| 3.23 | **Instytucje** | Institutions | `club_core.institutions.title` |
| 3.24 | **Umowy** | Contracts | `club_core.contracts.title` |
| 3.25 | **Materiały** | Materials | `club_core.materials.title` |
| 3.26 | **Strona klubu** | Club page | `club_core.public.title` |
| 3.27 | **Dodaj obiekt** | Add place | `club_core.externalPlace.title` |
| 3.28 | **Vereino** | Vereino | `club_core.landing.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 3.29 | **Koordynatorzy** | Coordinators | `club_core.sections.tabs.coordinators` |
| 3.30 | **Szczegóły** | Details | `club_core.sections.tabs.details` |
| 3.31 | **Strona sekcji** | Section page | `club_core.sections.tabs.label` |
| 3.32 | **Strona publiczna** | Public page | `club_core.sections.tabs.public` |
| 3.33 | **Umowy** | Contracts | `club_core.institutions.tabs.contracts` |
| 3.34 | **Instytucje** | Institutions | `club_core.institutions.tabs.institutions` |
| 3.35 | **Instytucje i umowy** | Institutions and contracts | `club_core.institutions.tabs.label` |

**Answer:** `3: OK` or `3: changes` with the list.

## 4. Ludzie (people)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 4.1 | **Ludzie** | People | `people.nav.group` · group |
| 4.2 | **Osoby** | People | `people.persons.title` · /backend/people/persons |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 4.3 | **Pierwszy administrator** | First administrator | `people.firstAdministrator.title` · /backend/people/first-administrator |
| 4.4 | **Importy** | Imports | `people.imports.title` · /backend/people/imports |
| 4.5 | **Import** | Import | `people.imports.record.pageTitle` · /backend/people/imports/[id] |
| 4.6 | **Kartoteka osoby** | Person record | `people.persons.record.title` · /backend/people/persons/[id] |
| 4.7 | **Dodaj osobę** | Add a person | `people.persons.create.title` · /backend/people/persons/create |
| 4.8 | **Dziś** | Today | `people.club.today.pageTitle` · /club |
| 4.9 | **Zaproszenie** | Invitation | `people.invitationLink.page.title` · /club/i/[token] |
| 4.10 | **Zaproszenia** | Invitations | `people.invitationLink.list.pageTitle` · /club/invitations |
| 4.11 | **Profil i podopieczni** | Profile and wards | `people.club.profile.title` · /club/profile |
| 4.12 | **Odejście z klubu** | Leave the club | `people.club.leave.title` · /club/profile/leave |
| 4.13 | **Zmień hasło** | Change password | `people.club.password.title` · /club/profile/password |
| 4.14 | **Podopieczny** | Ward | `people.club.ward.pageTitle` · /club/wards/[personId] |
| 4.15 | **Konto** | Account | `people.account.title` |
| 4.16 | **Klub** | Club | `people.club.title` |
| 4.17 | **Przygotowanie pracownika** | Staff setup | `people.staffSetup.title` |
| 4.18 | **Opieka prawna i zgody** | Guardianship and consents | `people.guardianships.title` |
| 4.19 | **Role w klubie** | Staff roles | `people.roles.title` |
| 4.20 | **Odejście** | Leaving | `people.leaving.title` |
| 4.21 | **Zgłoszenia dotyczące danych** | Data requests | `people.dataExport.title` |
| 4.22 | **Link z zaproszeniem dla: {name}** | Invitation link for {name} | `people.invitationLink.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 4.23 | **Konto** | Account | `people.persons.tabs.account` |
| 4.24 | **Należności** | Charges | `people.persons.tabs.charges` |
| 4.25 | **Dane** | Details | `people.persons.tabs.details` |
| 4.26 | **Grupy** | Groups | `people.persons.tabs.groups` |
| 4.27 | **Opieka i zgody** | Guardianship and consents | `people.persons.tabs.guardianship` |
| 4.28 | **Sekcje kartoteki osoby** | Person record sections | `people.persons.tabs.label` |
| 4.29 | **Odejście** | Leaving | `people.persons.tabs.leaving` |
| 4.30 | **Role** | Roles | `people.persons.tabs.roles` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 4.31 | **Anulowany** | Cancelled | `people.imports.status.cancelled` |
| 4.32 | **Zatwierdzony** | Committed | `people.imports.status.committed` |
| 4.33 | **Podgląd** | Preview | `people.imports.status.previewed` |
| 4.34 | **Brak** | Missing | `people.club.medical.state.missing` |
| 4.35 | **Nieznane** | Unknown | `people.club.medical.state.unknown` |
| 4.36 | **Ważne do {date}** | Valid until {date} | `people.club.medical.state.valid` |
| 4.37 | **Aktywne** | Active | `people.account.state.active` |
| 4.38 | **Zablokowane** | Blocked | `people.account.state.blocked` |
| 4.39 | **Czeka na aktywację** | Awaiting activation | `people.account.state.invited` |
| 4.40 | **Brak konta** | No account | `people.account.state.none` |

**Answer:** `4: OK` or `4: changes` with the list.

## 5. Zajęcia: grupy (groups)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 5.1 | **Zajęcia** | Classes | `groups.nav.group` · group |
| 5.2 | **Grupy** | Groups | `groups.groups.title` · /backend/groups/groups |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 5.3 | **Kategorie wiekowe** | Age categories | `groups.ageCategories.title` · /backend/groups/age-categories |
| 5.4 | **Drużyny zewnętrzne** | External teams | `groups.externalTeams.title` · /backend/groups/external-teams |
| 5.5 | **Edycja drużyny zewnętrznej** | Edit external team | `groups.externalTeams.edit.title` · /backend/groups/external-teams/[id]/edit |
| 5.6 | **Nowa drużyna zewnętrzna** | New external team | `groups.externalTeams.create.title` · /backend/groups/external-teams/create |
| 5.7 | **Grupa** | Group | `groups.groups.record.title` · /backend/groups/groups/[id] |
| 5.8 | **Nowa grupa** | New group | `groups.groups.create.title` · /backend/groups/groups/create |
| 5.9 | **Sezony** | Seasons | `groups.seasons.title` · /backend/groups/seasons |
| 5.10 | **Edycja sezonu** | Edit season | `groups.seasons.edit.title` · /backend/groups/seasons/[id]/edit |
| 5.11 | **Nowy sezon** | New season | `groups.seasons.create.title` · /backend/groups/seasons/create |
| 5.12 | **Rozpocznij nowy sezon** | Start a new season | `groups.rollover.title` · /backend/groups/seasons/rollover |
| 5.13 | **Grupy** | Groups | `groups.club.title` · /club/groups |
| 5.14 | **Skład** | Roster | `groups.club.roster.title` · /club/groups/[id] |
| 5.15 | **Skład** | Roster | `groups.memberships.title` |
| 5.16 | **Grupy** | Groups | `groups.personGroups.title` |
| 5.17 | **Grupy jako trener** | Groups as coach | `groups.staffSetup.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 5.18 | **Szczegóły** | Details | `groups.groups.tabs.details` |
| 5.19 | **Karta grupy** | Group record | `groups.groups.tabs.label` |
| 5.20 | **Strona publiczna** | Public page | `groups.groups.tabs.public` |
| 5.21 | **Skład** | Roster | `groups.groups.tabs.roster` |
| 5.22 | **Kategorie wiekowe** | Age categories | `groups.nav.tabs.ageCategories` |
| 5.23 | **Drużyny zewnętrzne** | External teams | `groups.nav.tabs.externalTeams` |
| 5.24 | **Grupy** | Groups | `groups.nav.tabs.groups` |
| 5.25 | **Grupy, sezony i drużyny zewnętrzne** | Groups, seasons and external teams | `groups.nav.tabs.label` |
| 5.26 | **Sezony** | Seasons | `groups.nav.tabs.seasons` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 5.27 | **Aktywne** | Active | `groups.common.status.active` |
| 5.28 | **Zakończone** | Ended | `groups.common.status.ended` |
| 5.29 | **Przyszłe** | Upcoming | `groups.common.status.upcoming` |

**Answer:** `5: OK` or `5: changes` with the list.

## 6. Zajęcia: aktywności i terminy (activities)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 6.1 | **Aktywności** | Activities | `activities.activities.title` · /backend/activities/activities |
| 6.2 | **Imprezy klubowe** | Club events | `activities.clubEvents.title` · /backend/activities/club-events |
| 6.3 | **Terminy** | Sessions | `activities.occurrences.title` · /backend/activities/occurrences |
| 6.4 | **Raport jednostek** | Coach units report | `activities.reports.coachUnits.title` · /backend/activities/reports/coach-units |
| 6.5 | **Deklaracje w Vereino** | Declarations in Vereino | `activities.reports.declarationShare.title` · /backend/activities/reports/declaration-share |
| 6.6 | **Polityki deklaracji** | Declaration policies | `activities.policies.title` · /backend/activities/policies |
| 6.7 | **{count} oczekuje** | {count} waiting | `activities.nav.badge.waiting` · nav |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 6.8 | **Aktywność** | Activity | `activities.activities.record.title` · /backend/activities/activities/[id] |
| 6.9 | **Nowa aktywność** | New activity | `activities.activities.create.title` · /backend/activities/activities/create |
| 6.10 | **Impreza klubowa** | Club event | `activities.clubEvents.record.title` · /backend/activities/club-events/[id] |
| 6.11 | **Nowa impreza klubowa** | New club event | `activities.clubEvents.create.title` · /backend/activities/club-events/create |
| 6.12 | **Nowe wydarzenie jednorazowe** | New one-off event | `activities.events.create.title` · /backend/activities/events/create |
| 6.13 | **Termin** | Session | `activities.occurrences.record.title` · /backend/activities/occurrences/[id] |
| 6.14 | **Edycja polityki deklaracji** | Edit declaration policy | `activities.policies.edit.title` · /backend/activities/policies/[id]/edit |
| 6.15 | **Nowa polityka deklaracji** | New declaration policy | `activities.policies.create.title` · /backend/activities/policies/create |
| 6.16 | **Kalendarz** | Calendar | `activities.club.calendar.title` · /club/calendar |
| 6.17 | **Edytuj imprezę klubową** | Edit club event | `activities.clubEvents.club.form.editTitle` · /club/club-events/[id]/edit |
| 6.18 | **Edycja części** | Edit part | `activities.clubEvents.part.editTitle` · /club/club-events/[id]/parts/[partId]/edit |
| 6.19 | **Nowa część** | New part | `activities.clubEvents.part.createTitle` · /club/club-events/[id]/parts/new |
| 6.20 | **Moje jednostki** | My units | `activities.club.units.title` · /club/coach/units |
| 6.21 | **Deklaracja z linku** | Declaration from link | `activities.declarationLink.pageTitle` · /club/d/[token] |
| 6.22 | **Nowe wydarzenie** | New event | `activities.club.event.title` · /club/events/new |
| 6.23 | **Osobisty link** | Personal link | `activities.linkRequest.pageTitle` · /club/link |
| 6.24 | **Termin** | Session | `activities.club.session.pageTitle` · /club/occurrences/[id] |
| 6.25 | **Lista obecności** | Attendance list | `activities.club.attendance.pageTitle` · /club/occurrences/[id]/attendance |
| 6.26 | **Edycja terminu** | Edit session | `activities.club.edit.title` · /club/occurrences/[id]/edit |
| 6.27 | **Eksport do PZPN** | PZPN exports | `activities.club.pzpn.title` · /club/reports/pzpn |
| 6.28 | **Termin** | Session | `activities.publicSession.pageTitle` · /p/[clubSlug]/s/[occurrenceId] |
| 6.29 | **Klub** | Club | `activities.club.title` |
| 6.30 | **Nie zapisano: część terminów koliduje z innymi** | Not saved: some sessions conflict with others | `activities.conflicts.title` |
| 6.31 | **Obecność** | Attendance | `activities.declarationLink.title` |
| 6.32 | **Osobisty link** | Personal link | `activities.linkRequest.title` |
| 6.33 | **Terminy** | Sessions | `activities.preview.title` |
| 6.34 | **Termin** | Session | `activities.publicSession.title` |
| 6.35 | **Wynik** | Score | `activities.score.title` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 6.36 | **Szkic** | Draft | `activities.clubEvents.pictures.state.draft` |
| 6.37 | **Impreza niepubliczna** | Event not public | `activities.clubEvents.pictures.state.event_not_public` |
| 6.38 | **Publiczne** | Public | `activities.clubEvents.pictures.state.public` |
| 6.39 | **Czeka na potwierdzenie** | Waiting for confirmation | `activities.clubEvents.pictures.state.unconfirmed` |
| 6.40 | **Czeka na zgodę ({count})** | Waiting for consent ({count}) | `activities.clubEvents.pictures.state.waiting_for_consent` |
| 6.41 | **Odwołana** | Cancelled | `activities.clubEvents.status.cancelled` |
| 6.42 | **Zaplanowana** | Planned | `activities.clubEvents.status.planned` |
| 6.43 | **Odwołany** | Cancelled | `activities.occurrences.status.cancelled` |
| 6.44 | **Odbyty** | Done | `activities.occurrences.status.done` |
| 6.45 | **Zaplanowany** | Planned | `activities.occurrences.status.planned` |
| 6.46 | **Kolizja** | Conflict | `activities.preview.status.conflict` |
| 6.47 | **Wolne** | Free | `activities.preview.status.free` |

**Answer:** `6: OK` or `6: changes` with the list.

## 7. Komunikacja (communication)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 7.1 | **Komunikacja** | Communication | `communication.nav.group` · group |
| 7.2 | **Wątki i sprawy** | Threads and cases | `communication.threads.page.title` · /backend/communication/threads |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 7.3 | **Wątek** | Thread | `communication.threads.record.title` · /backend/communication/threads/[id] |
| 7.4 | **Nowe ogłoszenie** | New announcement | `communication.threads.create.title` · /backend/communication/threads/create |
| 7.5 | **Wiadomości** | Messages | `communication.club.title` · /club/messages |
| 7.6 | **Wątek** | Thread | `communication.club.thread.pageTitle` · /club/messages/[threadId] |
| 7.7 | **Napisz do trenera** | Write to the coach | `communication.direct.title` · /club/messages/new |
| 7.8 | **Sprawy** | Cases | `communication.cases.title` |
| 7.9 | **Odbiorcy** | Recipients | `communication.deliveries.title` |
| 7.10 | **Wątki** | Threads | `communication.threads.title` |
| 7.11 | **Wiadomości** | Messages | `communication.tile.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 7.12 | **Wszystkie** | All | `communication.threads.tabs.all` |
| 7.13 | **Sprawy** | Cases | `communication.threads.tabs.cases` |
| 7.14 | **Wątki i sprawy** | Threads and cases | `communication.threads.tabs.label` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 7.15 | **Niedoręczone** | Not delivered | `communication.deliveries.status.failed` |
| 7.16 | **W kolejce** | Queued | `communication.deliveries.status.queued` |
| 7.17 | **Wysłane** | Sent | `communication.deliveries.status.sent` |
| 7.18 | **Pominięte** | Skipped | `communication.deliveries.status.skipped` |

**Answer:** `7: OK` or `7: changes` with the list.

## 8. Finanse (payments)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 8.1 | **Finanse** | Finance | `payments.nav.group` · group |
| 8.2 | **Cenniki i zniżki** | Fees and discounts | `payments.fees.title` · /backend/payments/fees |
| 8.3 | **Należności** | Charges | `payments.charges.title` · /backend/payments/charges |
| 8.4 | **Wyciągi bankowe** | Bank statements | `payments.bank.title` · /backend/payments/bank |
| 8.5 | **Zbiórki zamówień** | Order campaigns | `payments.orders.title` · /backend/payments/orders |
| 8.6 | **Gotówka do rozliczenia** | Cash to settle | `payments.cashCustody.title` · /backend/payments/cash-custody |
| 8.7 | **Płatność online** | Online payment | `payments.stripeKeys.title` · /backend/payments/online |
| 8.8 | **{count} oczekuje** | {count} waiting | `payments.nav.badge.waiting` · nav |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 8.9 | **Należność** | Charge | `payments.ledger.title` · /backend/payments/charges/[id] |
| 8.10 | **Zniżki** | Discounts | `payments.discounts.title` · /backend/payments/discounts |
| 8.11 | **Edycja zniżki** | Edit discount rule | `payments.discounts.edit.title` · /backend/payments/discounts/[id]/edit |
| 8.12 | **Nowa zniżka** | New discount rule | `payments.discounts.create.title` · /backend/payments/discounts/create |
| 8.13 | **Edycja cennika składki** | Edit fee schedule | `payments.fees.edit.title` · /backend/payments/fees/[id]/edit |
| 8.14 | **Nowy cennik składki** | New fee schedule | `payments.fees.create.title` · /backend/payments/fees/create |
| 8.15 | **Generowania** | Generations | `payments.generations.title` · /backend/payments/generations |
| 8.16 | **Zbiórka zamówień** | Order campaign | `payments.orders.record.title` · /backend/payments/orders/[id] |
| 8.17 | **Edycja formularza zamówienia** | Edit order form | `payments.orders.edit.title` · /backend/payments/orders/[id]/edit |
| 8.18 | **Nowy formularz zamówienia** | New order form | `payments.orders.create.title` · /backend/payments/orders/create |
| 8.19 | **Trenerzy i płatności** | Coaches and payments | `payments.settings.title` · /backend/payments/settings |
| 8.20 | **Przyjmij gotówkę** | Accept cash | `payments.cash.title` · /club/cash |
| 8.21 | **Przekazania do potwierdzenia** | Handovers to confirm | `payments.cashHandovers.title` · /club/cash-handovers |
| 8.22 | **Płatności moich grup** | My groups' payments | `payments.coach.title` · /club/coach/payments |
| 8.23 | **Zamówienie stroju** | Kit order | `payments.orders.link.title` · /club/o/[token] |
| 8.24 | **Zamówienia** | Orders | `payments.orders.club.listTitle` · /club/orders |
| 8.25 | **Zamówienie** | Order | `payments.orders.club.pageTitle` · /club/orders/[campaignId] |
| 8.26 | **Płatności** | Payments | `payments.club.title` · /club/payments |
| 8.27 | **Wynik płatności** | Payment result | `payments.club.return.title` · /club/payments/return |
| 8.28 | **Dodaj należność** | Add charge | `payments.manual.title` |
| 8.29 | **Przypisz płatnika** | Assign payer | `payments.assignPayer.title` |
| 8.30 | **Należności** | Charges | `payments.personCharges.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 8.31 | **Widoki zbiórki** | Campaign views | `payments.orders.tabs.label` |
| 8.32 | **Bez zamówienia** | No order | `payments.orders.tabs.missing` |
| 8.33 | **Bez zamówienia ({count})** | No order ({count}) | `payments.orders.tabs.missingCount` |
| 8.34 | **Zamówienia** | Orders | `payments.orders.tabs.orders` |
| 8.35 | **Zamówienia ({count})** | Orders ({count}) | `payments.orders.tabs.ordersCount` |
| 8.36 | **Zestawienie dla dostawcy** | Supplier summary | `payments.orders.tabs.summary` |
| 8.37 | **Opieka** | Guardianship | `payments.assignPayer.guardianshipTab` |
| 8.38 | **Zniżki** | Discounts | `payments.nav.tabs.discounts` |
| 8.39 | **Cenniki** | Fees | `payments.nav.tabs.fees` |
| 8.40 | **Cenniki i zniżki** | Fees and discounts | `payments.nav.tabs.label` |
| 8.41 | **Trenerzy i płatności** | Coaches and payments | `payments.nav.tabs.settings` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 8.42 | **Anulowana** | Cancelled | `payments.charges.status.cancelled` |
| 8.43 | **Umorzona** | Forfeited | `payments.charges.status.forfeited` |
| 8.44 | **Otwarta** | Open | `payments.charges.status.open` |
| 8.45 | **Opłacona** | Paid | `payments.charges.status.paid`<br>`payments.club.charges.status.paid` |
| 8.46 | **Częściowo opłacona** | Partially paid | `payments.charges.status.partially_paid` |
| 8.47 | **Zaksięgowany automatycznie** | Recorded automatically | `payments.bank.status.autoBooked` |
| 8.48 | **Zaksięgowany** | Recorded | `payments.bank.status.booked` |
| 8.49 | **Pominięty** | Skipped | `payments.bank.status.ignored` |
| 8.50 | **Do potwierdzenia** | To confirm | `payments.bank.status.suggested` |
| 8.51 | **Niedopasowany** | Unmatched | `payments.bank.status.unmatched` |
| 8.52 | **Nie zamówiono** | Not ordered | `payments.orders.club.state.not_ordered` |
| 8.53 | **Opłacone** | Paid | `payments.orders.club.state.paid` |
| 8.54 | **Odebrane** | Picked up | `payments.orders.club.state.picked_up` |
| 8.55 | **Do zapłaty** | To pay | `payments.orders.club.state.to_pay` |
| 8.56 | **Potwierdzone** | Confirmed | `payments.cashCustody.history.status.confirmed` |
| 8.57 | **Czeka na potwierdzenie** | Waiting for confirmation | `payments.cashCustody.history.status.pending`<br>`payments.coach.handover.status.pending` |
| 8.58 | **Odrzucone** | Rejected | `payments.cashCustody.history.status.rejected` |
| 8.59 | **Rozliczone bez przekazującego** | Settled without the collector | `payments.cashCustody.history.status.settled` |
| 8.60 | **Wycofane** | Withdrawn | `payments.cashCustody.history.status.withdrawn` |
| 8.61 | **Połączono (tryb produkcyjny)** | Connected (live mode) | `payments.stripeKeys.stored.status.live` |
| 8.62 | **Nie połączono** | Not connected | `payments.stripeKeys.stored.status.none` |
| 8.63 | **Połączono (tryb testowy)** | Connected (test mode) | `payments.stripeKeys.stored.status.test` |
| 8.64 | **Klucze nieznanego trybu** | Keys of an unknown mode | `payments.stripeKeys.stored.status.unknown` |
| 8.65 | **Aktywne** | Active | `payments.generations.status.active` |
| 8.66 | **Cofnięte: anulowano {cancelled}** | Undone: {cancelled} cancelled | `payments.generations.status.undone` |
| 8.67 | **Częściowo opłacona** | Partly paid | `payments.club.charges.status.partially_paid` |

**Answer:** `8: OK` or `8: changes` with the list.

## 9. Obiekt (facilities)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 9.1 | **Obiekt** | Facility | `facilities.nav.group` · group |
| 9.2 | **Kalendarz** | Calendar | `facilities.nav.calendar` · /backend/facilities/calendar |
| 9.3 | **Kalendarz obiektu** | Facility calendar | `facilities.calendar.title` · page heading |
| 9.4 | **Wynajmy** | Rentals | `facilities.rentals.title` · /backend/facilities/rentals |
| 9.5 | **Zgłoszenia** | Requests | `facilities.nav.requests` · /backend/facilities/requests |
| 9.6 | **Zgłoszenia do akceptacji** | Requests awaiting approval | `facilities.requests.title` · page heading |
| 9.7 | **Strefy i cennik** | Zones and rates | `facilities.rules.title` · /backend/facilities/zones |
| 9.8 | **Dziennik i incydenty** | Log and incidents | `facilities.records.title` · /backend/facilities/logs |
| 9.9 | **Raport dla gminy** | Municipality report | `facilities.reports.owner.title` · /backend/facilities/reports/owner |
| 9.10 | **{count} oczekuje** | {count} waiting | `facilities.nav.badge.waiting` · nav |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 9.11 | **Edycja zamknięcia** | Edit closure | `facilities.closures.edit.title` · /backend/facilities/closures/[id]/edit |
| 9.12 | **Nowe zamknięcie** | New closure | `facilities.closures.create.title` · /backend/facilities/closures/create |
| 9.13 | **Edycja pozycji cennika wynajmu** | Edit rental rate | `facilities.rates.edit.title` · /backend/facilities/rates/[id]/edit |
| 9.14 | **Nowa pozycja cennika wynajmu** | New rental rate | `facilities.rates.create.title` · /backend/facilities/rates/create |
| 9.15 | **Wynajem** | Rental | `facilities.rentals.record.title` · /backend/facilities/rentals/[id] |
| 9.16 | **Edycja reguły strefy** | Edit zone rule | `facilities.zones.edit.title` · /backend/facilities/zones/[id]/edit |
| 9.17 | **Nowa reguła strefy** | New zone rule | `facilities.zones.create.title` · /backend/facilities/zones/create |
| 9.18 | **Dziś na obiekcie** | Today at the facility | `facilities.facility.title` · /club/facility |
| 9.19 | **Obiekty** | Facilities | `facilities.places.title` · /club/places |
| 9.20 | **Obiekt** | Facility | `facilities.places.detail.title` · /club/places/[placeId] |
| 9.21 | **Konserwacja** | Maintenance | `facilities.places.maintenance.title` · /club/places/maintenance |
| 9.22 | **Obiekty** | Facilities | `facilities.public.places.pageTitle` · /p/[clubSlug]/places |
| 9.23 | **Kalendarz obiektu** | Facility calendar | `facilities.public.schedule.pageTitle` · /p/[clubSlug]/places/[placeSlug] |
| 9.24 | **Odwołanie rezerwacji** | Cancel a booking | `facilities.public.cancel.pageTitle` · /p/[clubSlug]/rentals/cancel/[token] |
| 9.25 | **Potwierdzenie zgłoszenia** | Booking request confirmation | `facilities.public.verify.pageTitle` · /p/[clubSlug]/requests/verify/[token] |
| 9.26 | **Strefy** | Zones | `facilities.zones.title` |
| 9.27 | **Podgląd tygodnia: {from} – {to}** | Week preview: {from} – {to} | `facilities.preview.title` |
| 9.28 | **Zamknięcia** | Closures | `facilities.closures.title` |
| 9.29 | **Cennik wynajmu** | Rental rates | `facilities.rates.title` |
| 9.30 | **Ustaw dostępność do rezerwacji** | Set booking availability | `facilities.availability.title` |
| 9.31 | **Obiekty klubu** | Club facilities | `facilities.public.title` |
| 9.32 | **Konserwacja** | Maintenance | `facilities.maintenance.title` |
| 9.33 | **Rezerwuj: {place}, {date}** | Book: {place}, {date} | `facilities.slot.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 9.34 | **Aktywne** | Active | `facilities.rentals.tabs.active`<br>`facilities.records.bans.tabs.active` |
| 9.35 | **Wszystkie** | All | `facilities.rentals.tabs.all`<br>`facilities.records.bans.tabs.all` |
| 9.36 | **Czekają na akceptację** | Awaiting approval | `facilities.rentals.tabs.awaiting_approval` |
| 9.37 | **Listy wynajmów** | Rental lists | `facilities.rentals.tabs.label` |
| 9.38 | **Zamknięcia** | Closures | `facilities.rules.tabs.closures` |
| 9.39 | **Strefy i cennik** | Zones and rates | `facilities.rules.tabs.label` |
| 9.40 | **Cennik wynajmu** | Rental rates | `facilities.rules.tabs.rates` |
| 9.41 | **Strefy** | Zones | `facilities.rules.tabs.zones` |
| 9.42 | **Zakazy wstępu według stanu** | Entry bans by state | `facilities.records.bans.tabs.label` |
| 9.43 | **Odwołane** | Revoked | `facilities.records.bans.tabs.revoked` |
| 9.44 | **Zakazy wstępu** | Entry bans | `facilities.records.tabs.bans` |
| 9.45 | **Incydenty** | Incidents | `facilities.records.tabs.incidents` |
| 9.46 | **Dziennik i incydenty** | Log and incidents | `facilities.records.tabs.label` |
| 9.47 | **Dziennik** | Log | `facilities.records.tabs.logs` |
| 9.48 | **Konserwacja** | Maintenance | `facilities.records.tabs.maintenance` |
| 9.49 | **Raport dla gminy** | Municipality report | `facilities.reports.tabs.label`<br>`facilities.reports.tabs.owner` |
| 9.50 | **Wynajmowane godziny** | Rented hours | `facilities.reports.tabs.rentedHours` |
| 9.51 | **Obiekt** | Facility | `facilities.facility.tabs.label` |
| 9.52 | **Wynajmy** | Rentals | `facilities.facility.tabs.rentals` |
| 9.53 | **Dziś** | Today | `facilities.facility.tabs.today` |
| 9.54 | **Widoki konserwacji** | Maintenance views | `facilities.maintenance.tabs.label` |
| 9.55 | **Opiekunowie** | Maintainers | `facilities.maintenance.tabs.maintainers` |
| 9.56 | **Zadania** | Tasks | `facilities.maintenance.tabs.tasks` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 9.57 | **Anulowany (bezpłatnie)** | Cancelled (free) | `facilities.rentals.status.cancelled_free` |
| 9.58 | **Anulowany po terminie** | Cancelled late | `facilities.rentals.status.cancelled_late` |
| 9.59 | **Potwierdzony** | Confirmed | `facilities.rentals.status.confirmed` |
| 9.60 | **Zrealizowany** | Done | `facilities.rentals.status.done` |
| 9.61 | **Wygasły** | Expired | `facilities.rentals.status.expired` |
| 9.62 | **Nie stawił się** | No-show | `facilities.rentals.status.no_show` |
| 9.63 | **Czeka na akceptację** | Awaiting approval | `facilities.rentals.status.pending_approval` |
| 9.64 | **Czeka na potwierdzenie e-mail** | Awaiting e-mail confirmation | `facilities.rentals.status.pending_verification` |
| 9.65 | **Odrzucony** | Rejected | `facilities.rentals.status.rejected` |
| 9.66 | **Zaakceptowany — czeka na wpłatę** | Approved — awaiting payment | `facilities.rentals.status.requested` |
| 9.67 | **Zastąpiony** | Superseded | `facilities.rentals.status.superseded` |
| 9.68 | **Aktywny** | Active | `facilities.records.bans.state.active` |
| 9.69 | **Odwołany** | Revoked | `facilities.records.bans.state.revoked` |
| 9.70 | **Obiekt zamknięty {time}** | Facility closed {time} | `facilities.facility.state.closed` |
| 9.71 | **Stan po: {text}** | Condition after: {text} | `facilities.facility.state.conditionAfter` |
| 9.72 | **Stan przed: {text}** | Condition before: {text} | `facilities.facility.state.conditionBefore` |
| 9.73 | **Obiekt otwarty {time}** | Facility opened {time} | `facilities.facility.state.opened` |
| 9.74 | **Anulowane** | Cancelled | `facilities.maintenance.status.cancelled` |
| 9.75 | **Wykonane** | Done | `facilities.maintenance.status.done` |
| 9.76 | **Zaplanowane** | Planned | `facilities.maintenance.status.planned` |

**Answer:** `9: OK` or `9: changes` with the list.

## 10. Konspekty (training)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 10.1 | **Konspekty treningów** | Training outlines | `training.list.title` · /backend/training/outlines |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 10.2 | **Konspekt** | Training outline | `training.editor.title` · /backend/training/outlines/[id] |
| 10.3 | **Biblioteka konspektów** | Outline library | `training.library.title` · /club/training/library |
| 10.4 | **Udostępniony konspekt** | Shared outline | `training.library.entryTitle` · /club/training/library/[entryId] |
| 10.5 | **Konspekt — wydruk** | Training outline — print | `training.print.pageTitle` · /club/training/outlines/[id]/print |
| 10.6 | **Nowy konspekt** | New training outline | `training.editor.newTitle` · /club/training/outlines/new |
| 10.7 | **Konspekt treningu** | Training outline | `training.public.pageTitle` · /library/o/[entryId] |
| 10.8 | **Klub** | Club | `training.club.title` |
| 10.9 | **Konspekt** | Outline | `training.widget.title` |
| 10.10 | **Udostępnianie** | Sharing | `training.publish.title` |

**Answer:** `10: OK` or `10: changes` with the list.

## 11. Zapisy do sekcji (enrolment)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 11.1 | **Zgłoszenia** | Applications | `enrolment.backend.title` · /backend/enrolment/applications |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 11.2 | **Zgłoszenie** | Application | `enrolment.club.detail.title` · /backend/enrolment/applications/[id] |
| 11.3 | **Zgłoszenia** | Applications | `enrolment.club.list.title` · /club/applications |
| 11.4 | **Potwierdzenie zgłoszenia** | Application confirmation | `enrolment.public.confirm.pageTitle` · /p/[clubSlug]/applications/confirm/[token] |
| 11.5 | **Twoje zgłoszenie** | Your application | `enrolment.public.status.pageTitle` · /p/[clubSlug]/applications/status/[token] |
| 11.6 | **Zgłoszenie** | Application | `enrolment.public.form.pageTitle` · /p/[clubSlug]/sections/[sectionSlug]/apply |
| 11.7 | **Klub** | Club | `enrolment.club.title` |
| 11.8 | **Zgłoszenie** | Application | `enrolment.public.title` |
| 11.9 | **Kod QR do zapisów: {group}** | Sign-up QR code: {group} | `enrolment.signUpCode.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 11.10 | **Zamknięte** | Closed | `enrolment.club.tabs.closed` |
| 11.11 | **Nowe** | New | `enrolment.club.tabs.new` |
| 11.12 | **Trening próbny** | Trial session | `enrolment.club.tabs.trial` |
| 11.13 | **Lista oczekujących** | Waiting list | `enrolment.club.tabs.waiting` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 11.14 | **Przyjęte** | Accepted | `enrolment.public.status.state.accepted`<br>`enrolment.states.accepted` |
| 11.15 | **Wygasłe** | Expired | `enrolment.public.status.state.expired`<br>`enrolment.states.expired` |
| 11.16 | **Przyjęte do rozpatrzenia** | Received | `enrolment.public.status.state.new` |
| 11.17 | **Odrzucone** | Rejected | `enrolment.public.status.state.rejected`<br>`enrolment.states.rejected` |
| 11.18 | **Trening próbny** | Trial session | `enrolment.public.status.state.trial`<br>`enrolment.states.trial` |
| 11.19 | **Lista oczekujących** | Waiting list | `enrolment.public.status.state.waiting`<br>`enrolment.states.waiting` |
| 11.20 | **Wycofane** | Withdrawn | `enrolment.public.status.state.withdrawn`<br>`enrolment.states.withdrawn` |
| 11.21 | **Nowe** | New | `enrolment.states.new` |
| 11.22 | **Niepotwierdzone** | Unconfirmed | `enrolment.states.unconfirmed` |

**Answer:** `11: OK` or `11: changes` with the list.

## 12. Wydarzenia otwarte (open_events)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 12.1 | **Zgłoszenia na wydarzenia otwarte** | Open event entries | `open_events.backend.title` · /backend/open_events/entries |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 12.2 | **Zgłoszenie** | Entry | `open_events.entries.detail.title` · /backend/open_events/entries/[id] |
| 12.3 | **Imprezy otwarte** | Open events | `open_events.club.list.title` · /club/open-events |
| 12.4 | **Zgłoszenia** | Entries | `open_events.entries.list.title` · /club/open-events/[clubEventId]/entries |
| 12.5 | **Ustawienia zapisów** | Sign-up settings | `open_events.club.setup.title` · /club/open-events/[clubEventId]/setup |
| 12.6 | **Potwierdzenie zgłoszenia** | Entry confirmation | `open_events.public.confirm.pageTitle` · /p/[clubSlug]/entries/confirm/[token] |
| 12.7 | **Twoje zgłoszenie** | Your entry | `open_events.public.status.pageTitle` · /p/[clubSlug]/entries/status/[token] |
| 12.8 | **Zapisy** | Sign-up | `open_events.public.signup.pageTitle` · /p/[clubSlug]/events/[eventSlug]/signup |
| 12.9 | **Klub** | Club | `open_events.club.title` |
| 12.10 | **Zapisy** | Sign-up | `open_events.public.title` |
| 12.11 | **Wydarzenia otwarte** | Open events | `open_events.today.title` |

### Tabs

| # | Polish | English | Key |
|---|---|---|---|
| 12.12 | **Przyjęte** | Accepted | `open_events.entries.tabs.accepted` |
| 12.13 | **Zamknięte** | Closed | `open_events.entries.tabs.closed` |
| 12.14 | **Nowe** | New | `open_events.entries.tabs.new` |
| 12.15 | **Lista oczekujących** | Waiting list | `open_events.entries.tabs.waiting` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 12.16 | **Przyjęte** | Accepted | `open_events.entries.states.accepted`<br>`open_events.public.status.state.accepted` |
| 12.17 | **Anulowane** | Cancelled | `open_events.entries.states.cancelled` |
| 12.18 | **Nowe** | New | `open_events.entries.states.new` |
| 12.19 | **Odrzucone** | Rejected | `open_events.entries.states.rejected`<br>`open_events.public.status.state.rejected` |
| 12.20 | **Niepotwierdzone** | Unconfirmed | `open_events.entries.states.unconfirmed` |
| 12.21 | **Lista oczekujących** | Waiting list | `open_events.entries.states.waiting`<br>`open_events.public.status.state.waiting` |
| 12.22 | **Wycofane** | Withdrawn | `open_events.entries.states.withdrawn`<br>`open_events.public.status.state.withdrawn` |
| 12.23 | **Odwołane** | Cancelled | `open_events.club.list.status.cancelled`<br>`open_events.public.status.state.cancelled` |
| 12.24 | **Nieustawione** | Not set up | `open_events.club.list.status.none` |
| 12.25 | **Zapisy wyłączone** | Sign-up off | `open_events.club.list.status.off` |
| 12.26 | **Zapisy włączone** | Sign-up on | `open_events.club.list.status.on` |
| 12.27 | **Przyjęte do rozpatrzenia** | Received | `open_events.public.status.state.new` |

**Answer:** `12: OK` or `12: changes` with the list.

## 13. Dyżury (duties)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 13.1 | **Dyżury** | Duties | `duties.nav.settings` · /backend/duties/settings |
| 13.2 | **Dyżury wolontariuszy** | Volunteer duties | `duties.settings.title` · page heading |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 13.3 | **Dyżury** | Duties | `duties.my.title` · /club/duties |
| 13.4 | **Dyżury rodzin** | Duties per family | `duties.fairness.title` · /club/duties/fairness |
| 13.5 | **Do obsadzenia** | Unfilled duties | `duties.open.title` · /club/duties/open |
| 13.6 | **Szablony dyżurów** | Duty templates | `duties.templates.title` · /club/duties/templates |
| 13.7 | **Przypisz „{duty}”** | Assign “{duty}” | `duties.assign.title` |
| 13.8 | **Dyżury** | Duties | `duties.club.title` |
| 13.9 | **Klub** | Club | `duties.member.title` |
| 13.10 | **Dyżury** | Duties | `duties.staff.title` |
| 13.11 | **Dyżury** | Duties | `duties.today.title` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 13.12 | **Czeka na odpowiedź** | Waiting for an answer | `duties.club.state.assignmentWaiting` |
| 13.13 | **Odwołany** | Cancelled | `duties.club.state.cancelled` |
| 13.14 | **Zamknięte** | Closed | `duties.club.state.closed` |
| 13.15 | **{free} z {capacity} wolne** | {free} of {capacity} free | `duties.club.state.free` |
| 13.16 | **Pełne** | Full | `duties.club.state.full` |
| 13.17 | **Szuka zastępstwa** | Looking for a swap | `duties.club.state.swapRequested` |

**Answer:** `13: OK` or `13: changes` with the list.

## 14. Przewozy (lifts)

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 14.1 | **Przewozy to prywatne ustalenia** | Lifts are private arrangements | `lifts.notice.title` |
| 14.2 | **Przewozy** | Lifts | `lifts.section.title` |
| 14.3 | **Przewozy — {when}** | Lifts — {when} | `lifts.summary.title` |
| 14.4 | **Przewozy** | Lifts | `lifts.today.title` |
| 14.5 | **Transport** | Transport | `lifts.transport.title` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 14.6 | **Uzgodniony** | Agreed | `lifts.status.agreed` |
| 14.7 | **Termin się zmienił, potwierdź** | The time changed, confirm | `lifts.status.needsConfirmation` |

**Answer:** `14: OK` or `14: changes` with the list.

## 15. Wszystkie kluby (account_links)

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 15.1 | **Wszystkie kluby** | All clubs | `account_links.all.pageTitle` · /club/all |
| 15.2 | **Połączone kluby** | Linked clubs | `account_links.link.pageTitle` · /club/link/[code] |
| 15.3 | **Wszystkie kluby** | All clubs | `account_links.all.title` |
| 15.4 | **Konta w innych klubach** | Accounts in other clubs | `account_links.profile.title` |
| 15.5 | **Twoje kluby** | Your clubs | `account_links.switcher.title` |
| 15.6 | **Inne kluby** | Other clubs | `account_links.today.title` |

**Answer:** `15: OK` or `15: changes` with the list.

## 16. Operator (pilot_register)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 16.1 | **Operator** | Operator | `pilot_register.nav.group` · group |
| 16.2 | **Pilotaże** | Pilots | `pilot_register.page.title` · /backend/operator/pilots |
| 16.3 | **Progi wielkości** | Size tiers | `pilot_register.tiers.title` · /backend/operator/pilots/tiers |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 16.4 | **Pilotaż klubu** | Club pilot | `pilot_register.detail.title` · /backend/operator/pilots/[id] |
| 16.5 | **Dostęp do klubu wstrzymany** | Club access paused | `pilot_register.lapsedPage.pageTitle` · /club/lapsed |
| 16.6 | **Historia** | History | `pilot_register.history.title` |
| 16.7 | **Wygaśnięcie po pilotażu** | Lapse after the pilot | `pilot_register.lapse.title` |
| 16.8 | **Pilot klubu zakończył się** | The club's pilot has ended | `pilot_register.lapsedPage.title` |
| 16.9 | **Pilotaż** | Pilot | `pilot_register.settings.title` |
| 16.10 | **Liczba miesięczna** | Monthly count | `pilot_register.snapshots.title` |

### Statuses

| # | Polish | English | Key |
|---|---|---|---|
| 16.11 | **Czeka na aktywację** | Awaiting activation | `pilot_register.status.awaiting_activation` |
| 16.12 | **Decyzja** | Deciding | `pilot_register.status.deciding` |
| 16.13 | **Zakończony** | Ended | `pilot_register.status.ended` |
| 16.14 | **Brak decyzji** | No decision | `pilot_register.status.no_decision` |
| 16.15 | **Płatny** | Paid | `pilot_register.status.paid` |
| 16.16 | **Pilotaż** | Pilot | `pilot_register.status.pilot` |

**Answer:** `16: OK` or `16: changes` with the list.

## 17. Powiadomienia push (web_push)

### Menu (admin sidebar)

| # | Polish | English | Key · where |
|---|---|---|---|
| 17.1 | **Powiadomienia push** | Push notifications | `web_push.panel.title` · /backend/profile/push |

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 17.2 | **Powiadomienia** | Notifications | `web_push.profile.title` |
| 17.3 | **Powiadomienia na tym urządzeniu** | Notifications on this device | `web_push.today.title` |

**Answer:** `17: OK` or `17: changes` with the list.

## 18. Konta i dane (foundation)

### Page titles

| # | Polish | English | Key · where |
|---|---|---|---|
| 18.1 | **Prośba o usunięcie danych** | Data deletion request | `foundation.identity.deletion.title` · /identity/deletion |
| 18.2 | **Połączone konta** | Connected accounts | `foundation.identity.title` |

**Answer:** `18: OK` or `18: changes` with the list.
