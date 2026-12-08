# Demo club for the Google Play review (production)

How the operator sets up and keeps the fictional club "KS Demo Vereino" on **production**, with the review account
Google's reviewers use to sign in to the Android app (Google Play spec
[`2026-12-03-vereino-google-play-android-app.md`](../../.ai/specs/2026-12-03-vereino-google-play-android-app.md),
REQ-GP08, DD-GP09, BR-GP5, GP-AC-09; owner decision Q-GP08 on #1194, 2026-12-06). The store app opens production, so
the reviewer cannot use KS Victoria on staging; this club holds **fictional data only** and is set up by hand through
the ordinary commands and screens. `club_core seed-pilot` keeps refusing production and is never used here.

| | |
|---|---|
| Club | "KS Demo Vereino", slug **`demo-vereino`**, address `https://demo-vereino.vereino.org` |
| Why not `demo` | `demo` is a reserved label (`RESERVED_CLUB_SLUGS` in `club_core/lib/club-onboarding.ts`, [`clubs.md`](clubs.md)) that `create-club` refuses; the spec's `demo` became `demo-vereino` (spec changelog of #1194) |
| Review account | one adult: guardian of two fictional children and coach of one group; no `club_admin` or treasurer role, so it signs in with a password only (no staff second factor) |
| Who | the operator, in a shell on the production app service and in the browser; about 45 minutes |
| Secrets | the review account's password lives in the owners' password managers and in Play Console → *App content → App access* only; never in this repository, an issue or a chat |

## Rules (BR-GP5)

- **No real person, ever.** Names from the fictional lists below, e-mail addresses under `.example` (they receive
  nothing) except the two operator aliases, phone numbers only `600 000 0xx` (placeholders, never dialled). No real
  photo, address, PESEL or bank account.
- If real data is ever found in the club (a reviewer or a tester typed it), delete the club
  (`club_core delete-club --slug demo-vereino --confirm demo-vereino`, [`clubs.md`](clubs.md)) and set it up again.
- **Quarterly check** (with the restore drill, [`restore-drills.md`](restore-drills.md)): sign in as the club
  administrator, look through People, messages and files for anything real, run the review sign-in check below and
  write the date into the pilot register note.

## 1. Create the club

Pick two aliases of the operator's own mailbox (for example `operator+demo-admin@…` and `operator+demo-review@…`):
the administrator's invitation and the review account's password e-mails go there. In a shell on the production
**app** service:

```bash
yarn mercato club_core create-club --dry-run \
  --slug demo-vereino --name "KS Demo Vereino" \
  --admin-email <operator alias 1> --admin-first-name Demo --admin-last-name Administrator \
  --timezone Europe/Warsaw --locale pl
# problems: [] → the same command without --dry-run
```

Follow [`clubs.md`](clubs.md) steps 2–3 (the result table, the checks). The administrator is the operator: set the
password from the invitation; as a club administrator this account signs in with the staff second factor (an e-mail
code to alias 1).

## 2. Keep the club out of the pilot rules

`create-club` adds the club to the pilot register. Sign in as the operator: **Operator › Pilots** → *KS Demo Vereino* →
*Edit*: untick **Counted** and set the note to `Demo club for the Google Play review (DD-GP09, #1194); fictional data
only; last check <date>`. A club that is not counted starts no pilot, gets no reminders, is left out of the monthly
counts and the lapse rule never restricts it.

## 3. Enter the fictional data (as the demo administrator, in the panel)

Use the club's own screens, as a club would. Polish names from this list only:

| Who | Name | Born | E-mail | Phone |
|---|---|---|---|---|
| Review account (guardian, coach) | Marta Recenzentka | 1988 | operator alias 2 | `600 000 001` |
| Child 1 | Kuba Recenzent | 2015 | — | — |
| Child 2 | Zosia Recenzentka | 2018 | — | — |
| Other parents (3–5) | Anna Przykładowa, Piotr Testowy, Ewa Demowska, … | 1980–1992 | `<first>.<last>@demo-vereino.example` | `600 000 002`… |
| Other players (8–12) | Fictional first names with the parents' last names | 2014–2019 | — | — |

1. **Club settings:** public name "KS Demo Vereino", short description "Klub pokazowy aplikacji Vereino. Wszystkie dane
   są fikcyjne.", contact `kontakt@demo-vereino.example`, `600 000 000`; the main place "Boisko Pokazowe, ul.
   Przykładowa 1, 00-000 Demo".
2. **Groups:** one section "Piłka nożna" with two groups, "Żaki 2017–2018" and "Orliki 2014–2016", each with two
   weekly sessions (for example Mon/Wed 17:00–18:00 and Tue/Thu 17:30–18:30) and a monthly fee (for example 120 zł).
3. **People:** add the people of the table; Kuba in "Orliki", Zosia in "Żaki", the other players spread over both;
   Marta as guardian of Kuba and Zosia and as **coach** of "Żaki". Give Marta no `club_admin` and no treasurer role.
4. **Activity so the screens are not empty:** mark attendance of the last two weeks for both groups; move one coming
   session of "Orliki" by an hour; one thread "Turniej w sobotę" with an announcement and a reply; the monthly fees
   (one paid, one due for each child); one coming match against "Fikcyjni Rywale".
5. **The review account:** on Marta's person card → *Account* → *Create an account* with operator alias 2, then
   *Invitation link*; open the link in a private window and set a long random password from the password manager.
   Store it there as "Vereino Google Play review account".

## 4. Review sign-in check (GP-AC-09)

In a private browser window (and, once the app is on the internal track, in the app):

- [ ] `https://app.vereino.org/find-club` → type `demo-vereino` → the club's sign-in page.
- [ ] Sign in as alias 2 with the password: **no e-mail code is asked** (no staff second factor) and Today opens.
- [ ] Today shows the next sessions of Kuba and Zosia and the moved session; a session opens with its attendance; a
      child's card shows group, attendance and fees; the thread is readable; as coach, Marta sees the attendance list of
      "Żaki".
- [ ] Nothing on any of these screens names a real person.

Then enter in Play Console → *App content → App access*: "All functionality is restricted", instructions in English:
"Open the app, type `demo-vereino` as the club address, tap Continue, sign in with the e-mail and password below. All
data is fictional." and the credentials (alias 2 and the password). Re-run this check after every password change and
before each production release.

## Related

- [`clubs.md`](clubs.md) — creating, offboarding and deleting a club.
- [`android-release.md`](android-release.md) — the app's build and release.
- [`docs/store/google-play/`](../store/google-play/README.md) — the listing; its screenshots are taken in this club.
