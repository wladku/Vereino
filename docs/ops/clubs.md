# Onboarding a club

How the maintainers start a new club on the shared production instance, from the signed agreement to the first coach
signing in. One club is one tenant with one organization (many clubs spec
[`2026-11-22-vereino-many-clubs-one-instance.md`](../../.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md),
DD-M01); the club is created with one command, `club_core create-club` (#630). Self-service sign-up stays off
(`SELF_SERVICE_ONBOARDING_ENABLED=false`), and billing is outside this runbook.

Time: about 15 minutes of operator time (steps 1–4); the rest is the club's own work, with the operator on call.

## Before you start

- [ ] **The agreement is signed**: the service agreement and the data processing agreement (GDPR art. 28) are signed by
      the club and filed. Nothing below runs before that.
- [ ] **Pre-conditions of a second real club** (Q-M07, #628): while only the maintainers' demo club runs on the
      instance, skip this. Before the first *real* club after it, a key store (Vault or a managed KMS) holds the
      tenants' data-encryption keys in production, and the cross-club isolation test (`ISSUE-628-cross-club-isolation`)
      is green on `main`. If either is missing, stop and tell the product owner.
- [ ] **From the club** (by e-mail, never in a ticket or chat): the club's full name, the public slug it wants, the
      first administrator's first name, last name and e-mail address, and its time zone and language if not
      `Europe/Warsaw` and Polish.
- [ ] **The slug**: lower-case letters, digits and single hyphens, 3–60 characters, for example `orlik-zielonka`. It
      becomes the club's address (`https://<slug>.<club domain>` once `VEREINO_CLUB_DOMAIN` is set, until then
      `<APP_URL>/p/<slug>`) and is printed on notice boards and QR codes, so agree it with the club. Reserved, never a
      club's: `www`, `app`, `api`, `admin`, `mail`, `status`, `demo`, `blog`, `c1`…`c9`.
- [ ] **The administrator's e-mail** has no account on the instance yet. One address can administer one club through
      this command; for a person who already has an account in another club, ask for another address, or have the
      club's administrator add them later from the panel.

## 1. Check the command (dry run)

Open a shell on the production **app** service (`railway ssh`, or the service's shell in Railway) and run:

```bash
yarn mercato club_core create-club --dry-run \
  --slug orlik-zielonka --name "UKS Orlik Zielonka" \
  --admin-email anna.nowak@example.org --admin-first-name Anna --admin-last-name Nowak \
  --timezone Europe/Warsaw --locale pl
```

It writes nothing and prints one JSON line:

| `status` | Meaning | Next |
|---|---|---|
| `dry-run`, `problems: []` | The slug is free and the e-mail has no account | Step 2 |
| `dry-run`, `problems: ["admin_email_taken"]` | The e-mail already has an account | Ask the club for another address |
| `dry-run`, `problems: ["organization_slug_taken"]` | An organization on the instance already uses the slug | Agree another slug |
| `exists` | A club already holds the slug | Stop: agree another slug, or the club exists already (its ids are printed) |
| `invalid` (exit 1) | An option is missing or malformed (`problems` names it, e.g. `slug` `reserved`) | Fix the option |

## 2. Create the club

The same command without `--dry-run`. In one run it:

1. creates the club's tenant and organization through the platform's own setup (`setupInitialTenant`): the tenant's
   data-encryption key, the encryption maps, the platform roles, and the administrator's user **without a password**
   (a map a module declares later reaches the club at the next deploy: the pre-deploy step runs
   `foundation encryption-keys sync-maps --all --reencrypt`, [`key-store.md`](key-store.md) (*Commands*), #1433);
2. stores the club's address (the public slug), time zone and language in the club settings;
3. runs every module's club setup (`seedDefaults`, as `yarn initialize` does): the `vereino_*` roles and their
   features, the dictionaries such as the PZPN age categories, and the club's scheduled jobs (role expiry, import
   purge, life cycle, occurrences, reminders, charges, rentals, e-mail dispatch, …);
4. makes the administrator the club's first `club_admin` (`people.persons.bootstrap_admin`);
5. e-mails the administrator an invitation in the club's name and language (`--locale`): a one-time link to set the password, valid 48 hours.
   No password is ever typed on the command line or shown to the operator;
6. emits `club_core.club.created`.

It prints one JSON line: `status: "created"`, the `tenantId`, `organizationId`, `address`, `adminUserId`,
`adminPersonId`, the tenant's `roles`, the organization's `schedules` and `invitation.expiresAt`. Paste the ids (not
the e-mail) into the club's onboarding issue.

| Result | Meaning | What to do |
|---|---|---|
| `created`, no `invitation.warning` | Done | Step 3 |
| `created`, `invitation.warning: "invite_email_failed"` | The club exists; the e-mail did not leave | Check the mail provider (`monitoring.md`), then run the finish command of *A run that stopped halfway* |
| `exists` (exit 0) | A finished club already holds the slug; **nothing was changed** | Running the command twice is safe; check the printed ids are the club you meant |
| `incomplete`, `step: "unknown"` (exit 1) | A club holds the slug but its first run stopped before it had an administrator | Finish it: *A run that stopped halfway* below |
| `refused`, `admin_email_taken` / `organization_slug_taken` (exit 1) | Nothing was written | Another e-mail; another slug |
| `incomplete` (exit 1) | The tenant was created but the named `step` failed; `tenantId` and `organizationId` are printed | Finish it: *A run that stopped halfway* below |

## 3. Verify the club

- [ ] `schedules` lists the club's jobs, at least `foundation:dispatch-sweep`, `people:sync-role-expiry`,
      `people:life-cycle`, `activities:generate-occurrences`, `payments:generate-charges`,
      `facilities:rental-lifecycle`. With the sweep jobs of phase 1 (#629) this check moves to
      `yarn mercato foundation club-jobs status`.
- [ ] `roles` contains `admin`, `employee` and the `vereino_*` roles, and **not** `superadmin`.
- [ ] In `VEREINO_KEY_STORE=vault` mode (key-store spec DD-K10, #740): `yarn mercato foundation encryption-keys status
      --club <slug>` prints `status: "ok"` with the club's key `stored`; then run the backup job once by hand ("Run
      now", `backups.md` → *Key-store snapshot*), so a snapshot holds the new club's key before the next night.
- [ ] Sign in as the maintainers' superadmin, open **Settings → Organizations**: the club is a new tenant with exactly
      one organization.
- [ ] The administrator received the invitation (ask them). If not, or after 48 hours, see the end of
      *A run that stopped halfway*.

## 4. Hand the club over

Send the administrator, in Polish and English as they prefer:

- the club address and that the invitation link is valid 48 hours;
- that the panel dashboard (`/backend`) shows the widget **Start of the club** ("Start klubu"): the first steps below,
  each with its state and a link to its page, ticked from the club's own data (club start checklist spec, #1845). The
  administrator follows it; the list below stays the operator's reference and can go in the e-mail too;
- the administrator's guide written for the club
  ([`docs/help/en/administrator-first-evening.md`](../help/en/administrator-first-evening.md),
  [`docs/help/pl/administrator-first-evening.md`](../help/pl/administrator-first-evening.md)); the guides for coaches
  and guardians are in [`docs/help/`](../help/README.md), and the "Start of the club" widget links them (#1877);
- how to reach the maintainers (support address) and the release window (`deploy.md`, *Release window*);
- the baseline the club records before its families are invited: the treasurer's family count and overdue amount,
  and 4 weeks of Messenger declarations in one group, starting now (step 5, *Before you invite: record the baseline*).

## 5. The club's first steps (the administrator, with the operator on call)

The administrator sees these steps on the panel dashboard in the widget **Start of the club** (`club_core`, spec
`.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`), in this order: steps 2–10, 4a and 5a as one line each,
with its state (done, to do, could not check) and a link to its page. Nobody ticks anything: each line reads the club's
data, so a step done elsewhere (an operator import, a group copied from last season) counts at once. Families invited
(step 5a), fees (step 6) and online payment (step 7) are marked optional; once every other line is done the widget folds
to "<club> is set up", with "Show steps" to open the list again. A club with the `payments` module off has no fees or
online payment line. When the administrator asks what is missing, ask which line reads "to do". The widget shows the
minimum each step needs; the text below is the full reference.

1. **Set the password** from the invitation link and sign in; the panel opens at `/backend`.
2. **Club settings** (`/backend/club/settings`): short name, bank account (26 digits, shown to payers), contact
   phone, consent texts if the club has its own, rules and privacy-policy links.
3. **Structure**: sections (`/backend/club/sections`), places (`/backend/club/places`) and institutions; the season
   (`/backend/groups/seasons`); check the PZPN age categories (`/backend/groups/age-categories`).
4. **Groups** (`/backend/groups/groups`): one group per team or training group, with its age category. Create the
   groups **before** the import, so the import's `group` column finds them.

**4a. Training schedule** (required line of the widget, catalogue position 4.5, owned by `activities`; #2096). The
line is done once the club has an active group and **each** active group has a planned series: a regular activity
(**Classes** › **Activities** › **New activity**, `/backend/activities/activities/create`) that has not ended. A
one-off event (a tournament, a match) does not count. Plan the schedule before the families are invited (step 5a): a
guardian who activates the account into an empty calendar does not come back. The form previews the sessions of the
next 16 weeks and their place conflicts before saving; a group's coordinator can add the series too (coordinator
guide, day 3).
5. **Import the families from the club's spreadsheet** (D23; club spec REQ-036; #28), `/backend/people/imports`:
   - the file is CSV or XLSX, at most 5 MB and 1,000 rows, one row per participant, with the participant and up to
     two guardians in columns: first name, last name, birth date, PESEL, the club's own identifier, e-mail, phone —
     for the participant, guardian 1 and guardian 2 — and the group name;
   - upload it, check the suggested column mapping (Polish and English headers are recognised), then read the
     preview: every row is `new`, `matched` (an existing person by the identifier or PESEL), `review` (decide: match,
     create or skip) or `error` (the column is named; fix the sheet and upload again);
   - commit. People, guardianships and group memberships are created. **Undo import** on the import's page takes
     back what it created as a whole (#2102); it is refused while a created person has a record outside the import,
     and an account is one. **Check the people before you invite the families**: an invited guardian holds an
     account (also before the first sign-in), so once the families are invited the import can no longer be undone
     (#2130). A person the undo refuses is corrected by hand: fix the person, or use **Leaving the club** on their
     **Leaving** tab. The staged rows and the file are deleted 30 days after the commit
     (`people:purge-import-rows`), and the undo with them;
   - re-importing the same sheet with the identifier column matches the people instead of creating them twice.

**Before you invite: record the baseline** (operator; gap analysis round 5, P61; #2136). The primary metric compares
the club after the move with the club before it (club management spec
[`implemented/2026-10-20-vereino-club-management.md`](../../.ai/specs/implemented/2026-10-20-vereino-club-management.md),
*Overview and Success Measures*, Baseline; product brief, *Collection plan*). Once the families are invited the
"before" numbers are gone, so ask for them before the first send (step 5a) and do not send until they are in or the
club has said it cannot give them. Not a line of the widget; the operator runs it with the club.

- **Ask the club for these counts**, one data request each, written from
  [`.ai/specs/research/templates/data-request.md`](../../.ai/specs/research/templates/data-request.md):
  - *from the treasurer* (or the administrator where there is none): the **number of families** paying fees and the
    **overdue amount** (the sum in PLN and the number of families behind) **at the end of the last month** before the
    invitations, from the club's own spreadsheet or bank statement;
  - *from a coach or coordinator of one group*: the **attendance declarations in Messenger** (or the club's other
    chat) for **4 weeks** in that one group: the number of poll answers and absence messages, and the number of
    training sessions and children in the group. Ask at the hand-over (step 4), so the 4 weeks end before the send;
    choose a group that will be invited, so its row in *Declarations in Vereino by group* (below) is the "after".
- **Counts only.** Ask for totals, never a list of names, amounts per family, a screenshot or an export of the chat;
  the data request's last line says so. Filter and period are the last full month (treasurer) and the 4 weeks named
  (group).
- **Where it lands.** Keep the filled data requests and the figures outside the public repository, with the club's
  onboarding notes, as the interview notes are ("not public", `.ai/specs/research/README.md`). In the club's
  onboarding issue write only that the baseline was recorded and on which date, or that the club could not give it;
  no figures. A club that cannot give a count leaves that baseline `unknown`; the invitations go ahead.

**5a. Families invited** (optional line of the widget, catalogue position 5.5; family invitations spec
`.ai/specs/implemented/2026-12-19-vereino-family-invitations-after-import.md`, E53; #1936, #2047, #2048, #2049). The line is done
once at least one family of a current participant has an invited or active account.

- **Before the send: the board announces the move to the app.** Ask the administrator whether the club's board (or
  coaches) has told the families that the club now uses Vereino, where the schedule, absences and club messages will
  be, and that an e-mail from the club ("KS Victoria invites you to Vereino") is coming. Families who get an
  unannounced e-mail ignore it or take it for spam. The announcement is the club's own message (a meeting, the
  parents' group chat, a letter); Vereino sends nothing for it. Do not send until the administrator confirms it went
  out (walkthrough K3 of `.ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/report.md`).
- **The bulk send**, **Invite families** (`/backend/people/invitations`, menu **Invitations**; also the "Invite
  families" button after an import commit): choose the whole club, sections or groups. The tabs sort the guardians of
  the children in groups: **Will be invited**, **No e-mail**, **No birth date**, **Shared e-mail**, **Already invited**,
  **Already joined**. Each tab says what to fix and each held-back guardian has a **What to fix** link to the
  Details or Account tab of their person page; once fixed, the guardian moves to **Will be invited**. **Preview the
  e-mail** shows the invitation as the guardians get it. **Send invitations (N)** asks to confirm, then sends with a
  progress line and ends with "Invited: N. Failed: M."; each failure names its reason and the fix. Guardians already
  invited or joined get nothing, so a stopped send is safely sent again. At most 50 guardians go per call (the page
  splits the send) and a club has an hourly limit ("Too many invitations this hour"): a larger club finishes after the
  minutes the page names. A coordinator can also invite their section's families from the phone (**Invite families**
  on `/club/invitations`); guardians with children in another section or with a staff role are left to the club office.
- **The link lifetime.** The first invitation e-mail carries a personal link to set the password, valid **7 days**
  (#2049); a link sent again (**Send the invitation again** on the guardian's Account tab), a coach's link or QR code,
  and the reminder's link are 7 days too. Only the administrator's own and the operator's invitations keep 48 hours.
- **The counter.** "**{joined} of {families} families have an account**" ("Have an account") on the invitations page,
  the dashboard widget **Families with an account** (per group: with an account, invited, not invited yet, without an
  e-mail) and the club's group pages (#2048). A family counts once, also with two children; it counts as having an
  account, not as coming to training. Check it with the administrator a few days after the send.
- **The reminder.** The daily club job `people:invitation-reminders` (18:00 club time) sends **one** reminder e-mail,
  with a fresh 7-day link, to a guardian who has not set a password N days after the invitation (club setting
  *Reminder to families who have not joined* on `/backend/club/settings`, default 5, 0 = none). A guardian with a
  link staff handed over or a password setup under way is not reminded; nobody gets a second reminder. The job sends
  only where `VEREINO_INVITATION_REMINDERS=on` (`deploy.md`, *Variables*; staging on, production unset until Q-FI06
  is answered); elsewhere it only counts. After the reminder window, record the result with *How the families
  activated their accounts* below.
- **Tell the administrator whether reminders go out (#2135).** The club setting describes the reminder and shows a
  number of days (default 5) whatever the server does: the settings page does not show the switch. While production
  runs without `VEREINO_INVITATION_REMINDERS=on`, tell the administrator before the send that **no reminder e-mail
  goes out on this server yet**, so the setting changes nothing, and that families who have not joined after a few
  days need a nudge from the club: **Send the invitation again** on the guardian's Account tab, or a coach's link or QR
  code. Tell them again once the switch is on.
- **Help pages.** The administrator's step is
  [`administrator-first-evening.md` §8](../help/en/administrator-first-evening.md#8-invite-the-families)
  ([pl](../help/pl/administrator-first-evening.md#8-zaproś-rodziny)); send the families the guardian's guide
  ([`guardian-first-sign-in.md`](../help/en/guardian-first-sign-in.md),
  [pl](../help/pl/guardian-first-sign-in.md)) with the announcement or right after the send.

6. **Fees** (`/backend/payments/fees`) and discounts, if the club collects fees through Vereino; the first charges
   are generated at 06:00 club time by the first daily run on or after the generation day (default the 1st) once the
   fees exist. A run before that (no fee schedules
   or members yet) records nothing, so the month is still generated once the fees are added (#666).
7. **Online payment**, if the club takes card or BLIK payments (club payments spec REQ-012b, DD-43; #1147). The
   club uses its own Stripe account (D-022); the club administrator or the treasurer enters its keys on
   **Finanse › Płatność online** (`/backend/payments/online`), never the operator:
   - in the club's Stripe Dashboard choose test or live mode and copy the publishable key (`pk_…`) and the secret key
     (`sk_…`) from *Developers › API keys*;
   - under *Developers › Webhooks* add an endpoint with the address the page shows
     (`https://<club host>/api/payment_gateways/webhook/stripe`) and the API version the page shows
     (`2025-02-24.acacia`, the version Vereino pins; not Stripe's newer default), with the events
     `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled` and
     `payment_intent.requires_action`; reveal its signing secret (`whsec_…`);
   - enter all three keys and **Check and save**. Vereino refuses keys of two modes, a malformed key and a secret key
     Stripe does not accept; after saving the page shows only the mode and the last four characters. To rotate a key,
     enter all three again. Each save is in the club's audit log, without any key;
   - **Fees › Coaches and payments** then shows "Connected (test mode)" or "Connected (live mode)".

   *Fallback, operator only* (a club that cannot sign in, an emergency): `yarn mercato gateway_stripe
   configure-from-env --tenant <tenantId> --org <organizationId> --force` reads the keys from
   `OM_INTEGRATION_STRIPE_PUBLISHABLE_KEY`, `OM_INTEGRATION_STRIPE_SECRET_KEY` and
   `OM_INTEGRATION_STRIPE_WEBHOOK_SECRET` (and pins the same API version). **Never put a key on a command line or in
   the shell history**: read each one with `read -rs OM_INTEGRATION_STRIPE_SECRET_KEY` (and the other two), `export`
   them in that one shell, run the command, then `unset` them and close the shell. The fallback checks nothing
   against Stripe and writes no club audit entry; tell the club to re-enter the keys in the panel afterwards.
8. **Coaches**: for each coach, the person record (from the import or `/backend/people/persons/create`) → **Roles**
   → `coach` of their section or group; then **Account** → **Create account** with the coach's e-mail. The coach gets
   an invitation e-mail.
9. **Publish the club page** when it is ready (`/backend/club/publication`): switch the page and the blocks on; it is
   then at the club address.
10. **The first coach signs in** from their invitation and sees their groups on the phone. Onboarding is complete;
   close the club's onboarding issue with the date.

## How the families activated their accounts

After the club has invited its families (and the reminder job has run), the operator records how many activated an
account and through which channel (product brief A01; gap analysis round 3, P27; #2050):

```bash
yarn mercato people invitations status --tenant <tenantId> --org <organizationId>
```

Shell only and read only; it prints one JSON line of counts, never a name, e-mail or id:

| Key | Counts |
|---|---|
| `invited` | every family contact with an invited or active account (the sum of the five below) |
| `activatedFirstEmail` | active, no personal invitation link ever used |
| `activatedReminderLink` | active, the most recently used link came from the reminder job |
| `activatedStaffLink` | active, the most recently used link was taken by staff (a coach's link or a re-send) |
| `stillInvited` | invited, with a live password-setup link or an unexpired, unrevoked personal link |
| `expired` | invited, every link has ended |

The family contacts are those of the panel's "joined" counter: the active guardians of every current participant of a
group, or the participant without one; each counts once, also a guardian of two children. Contacts without an account
or with a blocked one are not counted.

**Limits.** No column records how an account was activated (no migration, by the owner's decision): the channel is read
from the personal invitation links the person used. An account that opened a link but set the password from the first
e-mail counts once, by the link. An account activated without a link (the first e-mail, the platform's "Resend
invite", a social sign-in) counts as the first e-mail. If these counts are not enough, a persisted "activated via"
column is the next step; it needs a migration and the owner's approval.

**How many declared in Vereino** (the second half of A01; #2097): the club's administrator (or the section's
coordinator) opens **Declarations in Vereino** (`/backend/activities/reports/declaration-share`, or More on the phone)
for the weeks after the invitation. Under the section table, **Declarations in Vereino by group** shows the invited
group's own row: the same counts as the section (answered in the app or by a personal link before the start, staff
entries never count), only for groups that had a completed session in the period; the API carries them as `groups`
under each section of `GET /api/activities/reports/declaration-share`. Counts only, never a name. Compare the baseline
group's row with its Messenger count recorded before the send (step 5, *Before you invite: record the baseline*).

**The A01 threshold** (owner decision of 2026-12-30, #2148): the test passes when at least **50 % of the invited
families** answer for matches in Vereino within **4 weeks** of their invitation. No existing count shows exactly this,
and no code is changed for it:

- the declaration share counts answers per participant and session, not families: a family that answered once and a
  family that answered every match both add to the share, and a guardian of two children answers twice;
- it counts by declaration kind, not by activity type: the club setting `declaration_kinds` gives each activity type
  its kind, matches reach the **confirm** row only when the club asks for confirmation for matches, and every other
  activity type that asks for confirmation (training, if the club chose so) shares that row;
- the activation report counts families, but only accounts, not answers.

The nearest count is the invited group's **confirm** share in *Declarations in Vereino by group* for the 28 days that
start on the day of the send (the report's default length; set the period's first day to the send day), read next to
the `invited` count of `people invitations status`. Record both numbers and the period in the club's onboarding issue;
the owner reads the result against the threshold.

## A run that stopped halfway

`status: "incomplete"` (exit 1) names the `step` that failed (`tenant` — the platform setup after the tenant and
organization were created —, `settings`, `module defaults`, `club administrator`, `invitation`, `event`, or `unknown`
for a re-run that found a half-created club) and prints the club's `tenantId` and `organizationId`; the earlier steps are done. Read the
error on stderr and fix its cause (database, mail provider). Then run the **same command with the printed ids**:

```bash
yarn mercato club_core create-club \
  --slug orlik-zielonka --name "UKS Orlik Zielonka" \
  --admin-email anna.nowak@example.org --admin-first-name Anna --admin-last-name Nowak \
  --timezone Europe/Warsaw --locale pl \
  --tenant <tenantId> --org <organizationId>
```

It finds the organization and the administrator inside that tenant, runs every step after the tenant again — each is
idempotent — and prints `status: "completed"`. On a club that already has its administrator it seeds nothing and
emits nothing again: it only sends the invitation anew. The invitation goes out only while the administrator has no
password, and a new one makes every earlier link stop working. After a failed `tenant` step the administrator's user
may be missing (`admin_not_found`): ask the maintainers' lead before creating it by hand. It refuses (exit 1, nothing written) with `organization_not_found`, `admin_not_found` (the e-mail is not a
user of that organization) or `public_slug_taken` (another club holds the slug). `--dry-run` checks the same without
writing.

Never run `create-club` again **without** the ids for a half-created club: the administrator's e-mail already has an
account, so it is refused, and a run with another e-mail would create a second tenant.

The administrator lost the invitation or it expired (48 hours): run the finish command above. While the
administrator has no password it sends a new 48-hour link and the old one stops working; nothing else changes.

## A club leaves: notice, export, deletion

A club that ends its agreement gets its data and is then deleted from the shared instance (many clubs spec phase 4,
REQ-M06, J-M03; #632). Four operator commands, run in a shell on the production app service; each prints one JSON
line with a `status`, and a refusal exits 1 before anything is written.

1. **Record the notice** the day the club gives it:

   ```bash
   yarn mercato club_core offboard-club --slug orlik-zielonka
   ```

   It stores the notice and the deletion date, 30 days later (`--notice-days` from 30 to 365 when the agreement gives
   a longer period; a shorter one is refused — owner's decision Q-M06). `status: "offboarded"` prints `noticeAt` and
   `deleteAfter`; running it again changes nothing (`unchanged`), and the date never moves. If the club stays after
   all, `--cancel` withdraws the notice (`cancelled`).
2. **Export the club** during the notice, and hand the file to the club's administrator through a private channel
   (never as an e-mail attachment):

   ```bash
   yarn mercato club_core export-club --slug orlik-zielonka --out /tmp/orlik-zielonka-2026-12-01.zip
   ```

   One ZIP archive in open formats: `manifest.json` (the club, the export time, every table with its row count, the
   checksums), one `data/<module>.json` per module with `{ <table>: rows[] }` — the Vereino modules and the platform
   (`auth`, `directory`, `attachments`, `audit_logs` …) — and every attachment under `files/<id>/`. Encrypted columns
   are decrypted, so the club can read everything. The file is written readable only by the operator, next to a
   `.sha256` file; neither may exist yet, so choose a new `--out` for each export; `status: "exported"` prints its path, checksum, size, file count and rows per module, and the audit
   log records the export with the file name and checksum. The archive holds the club's **accounting records**
   (charges, payments, cash handovers, bank imports and statements): the club keeps them for the legal period from
   now on (`docs/compliance/retention.md` R1). Sign-in tokens, API keys, provider credentials and search indexes are
   not exported, and the users' password hashes and the one-time link tokens of queued e-mails are cleared in it. `missingFiles` lists attachments whose file storage no longer had; tell the club. Delete your copy
   of the archive once the club confirmed it has it.

   The club's administrator can also take the export themselves (#676): during the notice every backend page shows
   them a banner with the deletion date and an **Export club data** button. It queues the same export as a background
   job (`POST /api/club_core/offboarding/export`, one at a time), stores the archive in the private attachments
   partition (`club-exports/org_<organization id>/<job id>.zip` under `ATTACHMENTS_STORAGE_ROOT`, or the bucket of the
   S3 driver) and offers **Download the export** when it is ready. The export runs only in a process that sees the same
   storage as the app serving the download (#1381): app and worker must share the partition (one `attachments` volume
   on a host of our own, `deploy/vps/compose.yml`); where they cannot (Railway, `deploy.md` -> *Uploaded files and
   the club export on Railway*), a worker with another disk hands the job back to the queue until the app's own
   worker takes it. An archive stored where the app cannot read it shows "The last export cannot be read" on the banner
   and the download answers 404 `export_unreachable` (logged as `Club export archive is in a storage this process does
   not share`); a job no process with the app's storage took fails with `club_core.export.storage_not_shared`. A newer export replaces the older archive, and
   `delete-club` deletes the stored archives with the club. Both the request and the export are in the audit log;
   only a user with `club_core.manage` (the club administrator) sees the banner or reaches the routes. A failed
   export shows "The last export failed" on the banner; the job's error code is in the progress jobs
   (`progress_jobs.error_message`, never a message or a path).
3. **Delete the club** after the notice period:

   ```bash
   yarn mercato club_core delete-club --slug orlik-zielonka --confirm orlik-zielonka --dry-run
   yarn mercato club_core delete-club --slug orlik-zielonka --confirm orlik-zielonka
   ```

   The dry run prints the rows per table it would delete. The real run deletes every row of the club's tenant from
   every table in one transaction — the Vereino modules' tables (each module names them in `lib/club-tables.ts`), the
   platform tables of `PLATFORM_CLUB_TABLES` (`club_core/lib/club-offboarding.ts`) with the club's schedules, the
   sessions, password resets and role links of the club's users, and their consents and sidebar settings also where
   the platform stored them without a tenant — and only after the commit removes the schedules' queue jobs, the
   attachment files of the deleted rows and the club's cache entries, so a failed run leaves the club whole. It prints
   the counts (`status: "deleted"`); `schedulesFailed` or `filesFailed` above 0 names queue jobs or files to remove by
   hand. It refuses `not_offboarded` without a notice and
   `notice_running` (with `deleteAfter`) before the date. It also refuses `tables_not_covered` when the database has
   a table with a `tenant_id` column that no list names (a new module table or a platform upgrade): add the table to
   its module's `lib/club-tables.ts` or to `PLATFORM_CLUB_TABLES` in a pull request first. Two rows stay: the club's
   one audit entry of the deletion (counts only) and the settings row as the slug's **tombstone** (`deleted_at` set,
   contact data cleared), so the club's old links reach no new club for 90 days (BR-M4).

   **Step 5, the club's key** (key-store spec DD-K05, #740). In `VEREINO_KEY_STORE=vault` mode give the run the
   operator token from the password manager, for this one run only (never a Railway variable):

   ```bash
   VAULT_ADMIN_TOKEN=<vereino-key-admin token> railway run yarn mercato club_core delete-club --slug orlik-zielonka --confirm orlik-zielonka
   ```

   Before step 1 it checks that Vault answers and that the token may delete the club's key; otherwise it refuses
   `key_store_token_missing` or `key_store_unreachable` and deletes nothing. After the commit it deletes every
   version of the club's key and prints `encryptionKey: "deleted"` with the key's fingerprint (the dry run prints
   `would delete` and the fingerprint). From then on the club's encrypted columns in every database backup are
   unreadable; the key itself survives in the Vault snapshots until they expire (30 days, `backups.md`). A run whose
   key step failed prints `encryptionKey: "failed"` and exits 1: run the same command again — on the deleted club it
   prints `already_deleted` and retries the key (`absent` once it is gone). In `derived` mode (before the cutover)
   it prints `encryptionKey: "not stored (derived)"`: the key is derived from the master secret and cannot be
   destroyed, so the club's rows stay readable in the backups until those copies expire (at most about 13 months).
   The first club keeps its imported derived key after the cutover and is not crypto-shreddable (A-K02).
4. **Release the slug** after 90 days: the same `delete-club` command prints `already_deleted` with `slugReleaseAt`
   until then, and `slug_released` once it removed the tombstone.

A deleted club can be brought back from its archive with `restore-club` (`backups.md` → *Restoring one club*).

## Pilot club on staging

A coach who tests Vereino signs in to a club that already lives: a section, groups, fictional children with their
guardians, a test coach and a test parent. One command prepares it after `create-club`
(pilot club seed spec [`2026-11-30-vereino-pilot-club-seed.md`](../../.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md),
#968); no administrator cookie, no SQL. Run it on a staging host (`VEREINO_ENVIRONMENT=staging` or Railway's
`RAILWAY_ENVIRONMENT_NAME=staging`); against a local database prefix it with `OM_INTEGRATION_TEST=true`. Without one of
these markers it refuses (`environment_refused`, below).

```bash
yarn mercato club_core create-club --slug orly-testowo --name "Orły Testowo" --admin-email <the pilot coach's e-mail> \
  --admin-first-name <name> --admin-last-name <name>
cp docs/ops/pilot-club.example.json pilot.json      # edit names, groups, times and the two test e-mails
yarn mercato club_core seed-pilot --slug orly-testowo --profile pilot.json --dry-run
yarn mercato club_core seed-pilot --slug orly-testowo --profile pilot.json
```

**The profile** ([`pilot-club.example.json`](pilot-club.example.json), a fictional club): the club's short name,
description, colour and main place; one section with its public description and sign-up conditions; 1–6 groups (name,
kind `team`, age category as the value or label of the club's dictionary, e.g. `zak`, birth years, weekdays, start and
end time, monthly fee); the opponent's name; the test coach's first name and the two test e-mails; `childrenPerGroup`
(default 9); `lifts` (default `true`: the parent lifts demo below, #1686). Unknown keys are refused. Public contact data stay fictional (`kontakt@<slug>.example`, `600 000 001`)
unless `club.contact` names the club's real ones; replace or remove the placeholder phone before a coach shows the
public page to anyone.

**What it writes** (phase 1): the club's short name, description, colour and phone; the main place; the section; the
season holding today; the groups and the opponent; per group the children born in its years, each with one guardian
without e-mail or phone (regulations and trips consents given, image not, no medical dates); "Rodzic Testowy" (the test
parent e-mail) as guardian and main payer of the first child of each of the first two groups; "<first name> Trener
(test)" (the test coach e-mail) coaching every group and one more coach without an account; the test coach and test
parent accounts, **invited, with no e-mail sent**. All names are fictional and the same for the same slug.

**The training calendar** (phase 2), dated relative to the first run (the anchor day):

- a weekly training series per group on its weekdays and times, at the main place, with the test coach; the session
  generator fills it from the anchor day as the daily job does;
- the 28 days before the anchor day: every session closed with each child's attendance (about 80 % present, 8 % late,
  12 % absent), marked by the test coach; about half of the absences were declared by the guardian by link the evening
  before;
- group 1's latest session two days or more back stays open and unmarked: the coach's **Obecność** reminder;
- a past match of group 1 against the opponent, 3:1, with attendance; an upcoming match of each group about 12 days
  ahead, with the declaration deadline two days before;
- two absences declared by guardians on each group's next session; one session of group 1 in the second week cancelled
  with a reason;
- a session today or tomorrow for the test coach: a one-off training of group 1 tomorrow when no group trains on either
  day;
- a **near away match** of each group of the test parent's children (groups 1 and 2) two to four days ahead — the first
  Saturday or Sunday of that window, else the fourth day — at the fictional away venue "Boisko LKS Testowo" (never the
  club's place), with the declaration deadline a day before, and every child but the test parent's declared "yes" by
  their guardian (so the Transport tab lists them without a lift; #1686);
- outlines by the test coach: a series outline on group 1's series, copied into its upcoming sessions, and a session
  outline on group 2's next session.

**Fees** (phase 3):

- a monthly fee per group (the profile's `monthlyFee`; a group with 0 has none), due on the 10th, valid from the first
  day of the month before the anchor's;
- the charges of the previous and of the current month, each month generated once as the panel's "Generate period"
  does, so the daily automatic generation finds the current month done;
- the previous month paid in its first ten days, by transfer (with a title) or in cash (a `KP/YYYY/MM/NNN` receipt, the
  cash with the club), except **three children** (never the test parent's); the current month open. The nightly
  payment invariants stay clean.

**Parent lifts demo** (#1686; profile `lifts`, on unless `false`): lifts are switched on for the club; two fictional
families of group 1 (the guardians of its second and third child) join lifts and acknowledge the notice; on group 1's
near away match the first offers three seats and the second asks for a seat for their child. The test parent's own
`join_lifts` consent is **not** seeded (a consent records no source that would mark it as seeded): before showing lifts
as the parent, turn on "Join lifts" in the test parent's profile. With `lifts: false` the near away match is still
seeded, lifts stay off and no family joins. The summary names the match (`liftsMatch`) and the seeded offer and
request (`lifts`).

**Messages** (phase 3): two threads per group written by the test coach in the days before the anchor (the first with
one follow-up, the second, about the upcoming match, with two) and one club-wide announcement by the test coach, each
addressed to the group's (or every) children, guardians and coaches.

Nothing is announced: the seed writes no notification, e-mail or push, and no message is delivered.

**What the coach sees** after activating the test accounts (below):

- as the test coach: Today with a session today or tomorrow, the **Obecność** reminder of group 1's open session, the
  calendar with four weeks of history, the declared absences, the cancelled session and the upcoming matches, the
  outlines on the next sessions, the group threads (read: the coach wrote them) and the groups' payments with last
  month's three unpaid children;
- as the test parent: two children in two groups, last month paid, this month open, and five unread threads (the four
  group threads and the announcement).

**Guards**, each before anything is written (exit 1, one JSON line):

| Status / reason | Meaning |
|---|---|
| `refused` `environment_refused` | No positive marker (`variable` and `value` name what it saw): it runs only when `VEREINO_ENVIRONMENT` or `RAILWAY_ENVIRONMENT_NAME` is `staging` (a staging host: the VPS Compose file sets `VEREINO_ENVIRONMENT`, Railway sets `RAILWAY_ENVIRONMENT_NAME`), or, with neither set, when `OM_INTEGRATION_TEST` is on (`true`, `1`, `yes`, `on`): the integration runner sets it, a local run passes it on the command line (`OM_INTEGRATION_TEST=true yarn mercato club_core seed-pilot …`, never in a deployed host's variables). A shell with no marker is refused (`variable` `OM_INTEGRATION_TEST`, #1050), so is any deployed-host variable that is not `staging`, whatever else is set. Production never; there is no override. |
| `invalid` | A missing option, an unreadable or too large file (64 KB), or a profile problem; every problem is listed. |
| `refused` `club_not_found` / `club_deleted` | No live club holds the slug. |
| `refused` `seed_running` | Another run of the same club holds its 30-minute lease. |
| `refused` `club_not_fresh` | The first run needs a club without sections and groups (`tables` names what it found). |
| `incomplete` | A step failed (`step`, `code`); what earlier steps wrote stays. Fix the cause and run the same command again: it continues where it stopped. |

**Again and again**: every seeded record is kept in the ledger (`club_core_pilot_seed_items`) by a natural key, and the
history is anchored at the first run's date, so a second run (any day) prints `unchanged` and writes nothing.
`--dry-run` prints the planned counts (and how many keys are already seeded) and writes nothing.

**Output**: `seeded` with `counts` (`created` / `existing` per kind), the ids of the place, section and groups, the test
coach and test parent (person and user ids), the test children with their groups, and the calendar: `pastMatch`,
`unsettledSession`, `upcomingMatches`, `cancelledSession`, `nextSessions` (with the children declared absent),
`oneOffSession` and `outlineTopics`, and the money and messages: `fees` (the two months, the fee per group, paid,
unpaid and open counts), `unpaidChildren`, `threads` (subject, group, follow-ups) and `announcement` — fill the pilot
guide from it.

**The test accounts**: nobody gets an e-mail from the seed. The pilot club's administrator (added by hand, step 4 of
the onboarding above) opens the test coach and the test parent in the panel, takes "Link z zaproszeniem" or shows the QR
code (#888), and activates both on a phone. Once active, the accounts receive what any coach or parent receives from
the scheduled jobs; use addresses the pilot's coach controls, never a third party's.

A pilot club that must go is offboarded and deleted like any club (the ledger is in its table list).

### Refreshing a pilot club

The seed anchors the history at its first run, so two weeks later the coach finds open, unmarked sessions and an
upcoming match that already lies in the past. A refresh rolls the living history forward to **today** (the club's
time zone) — pilot club refresh spec
[`2026-12-14-vereino-pilot-club-refresh.md`](../../.ai/specs/implemented/2026-12-14-vereino-pilot-club-refresh.md), #1608. It runs
under the same markers as the seed (staging, or `OM_INTEGRATION_TEST=true` locally), takes no profile, and also works on
pilot clubs that the older scripts seeded without a ledger:

```bash
yarn mercato club_core seed-pilot --refresh --slug orly-testowo --dry-run
yarn mercato club_core seed-pilot --refresh --slug orly-testowo
yarn mercato club_core seed-pilot --refresh --slugs orly-testowo,sokoly-probne     # one JSON line per club
```

It finds its actors in the club: the **groups** are the active groups with a weekly training series (groups 1 and 2
are the two oldest), the **test coach** is their coach whose last name ends with "(test)" (else the series' coach), the
**opponent** is the club's oldest one (`Rywal (test)` is added once when there is none). Then, each only when missing:

- the series sessions of the 28 days before and after today that do not exist are written (as the daily generator
  writes them, without its notices);
- every past session that is still planned and that nobody checked off is closed with attendance (about 80 % present,
  8 % late, 12 % absent, half of the absences declared by the guardian the evening before), marked by its coach; a
  guardian's declaration stays as declared;
- group 1's latest session two or more days back stays open — the coach's **Obecność** reminder — and so do group 1's
  sessions of yesterday (tomorrow's refresh holds or closes them);
- two absences declared by guardians on each group's next session; one session of group 1 in the second week cancelled
  with a reason, unless a session of the next 14 days is already cancelled;
- an upcoming match of each team group about 12 days ahead (deadline two days before), unless it has one in the next
  21 days; a past match of the oldest team group in the last 14 days with a score, unless it has one;
- a one-off training of group 1 tomorrow when neither group 1 nor group 2 has a session today or tomorrow;
- a near away match two to four days ahead for each team group of the test parent's children without a planned away
  match in the next four days, with every child but the test parent's declared "yes" by their guardian; while lifts are on, an open offer and an open request on the first of them by the first
  two families of its group who joined lifts (never the test parent; warning `no_lifts_families:<group id>` when fewer
  than two did). The regular upcoming match ignores away matches. A refresh never gives a consent (#1686);
- a session outline on group 2's next session, and group 1's series outline copied into its upcoming sessions;
- this month's charges, generated as the daily job generates them, unless the month already has a generation (an undone
  one counts) or the club has no fee;
- when last month's charges carry no payment at all, they are paid in the month's first ten days (by transfer or in
  cash, with a `KP` receipt number) except those of three children, never the test parent's;
- a new thread by the test coach for each group without a thread from the last 7 days, dated today at 09:00 (or at the
  run's time when it runs earlier), to the group's children, their guardians and its coaches; nobody is notified.

A refresh **never deletes anything and never changes what people entered**: a session someone checked off, a cancelled
or closed session and every declaration stay as they are. Nothing is announced (no notification, e-mail or push). A
second refresh on the same day prints `unchanged`. Its writes go to the seed ledger under `refresh:<date>:…` keys.

**Output** (one line per club): `refreshed`, `unchanged` or `dry-run` (exit 0) with `counts` (per record kind, among
them `ChargeGeneration`, `Payment` and `Thread`; a dry run's `planned` adds `chargeGenerations`, `payments`,
`unpaidPersons` and `threads`), `filled` (sessions
written for missing series dates), `groups`, `testCoach`, and the dates for the pilot guide: `openSession` (the
reminder), `nextSessions` (with `declaredAbsences`), `cancelledSession`, `upcomingMatches`, `liftsMatch` (the near away
match of the lifts demo), `pastMatch` and `todayOrTomorrow`; or `refused` with a `reason` — `environment_refused`, `club_not_found`, `club_deleted`,
`seed_running`, `no_groups` (no active group with a weekly training series), `no_coach` — or `invalid` / `incomplete`
as for the seed (exit 1 when any club was not refreshed; the other clubs still run).

**What the coach sees after a refresh**: Today with a session today or tomorrow and one Obecność reminder (group 1's
session two or more days back); the calendar with the last four weeks closed, the next sessions with two declared
absences, a cancelled session in the second week and a match per team group ahead; this month's fees open and last
month's paid except three children; a thread from today in each group's messages (unread for the parents, read for the
coach). Refresh late in the day after group 1 trained and that session already counts as a second reminder until the
next refresh; the nightly job below runs at 04:00, so its clubs never show that.

### The nightly refresh on staging

Staging keeps its pilot clubs fresh on its own (spec phase 3, Q-PF07 approved by the owner on #1608): set
`VEREINO_PILOT_REFRESH_SLUGS` on the staging **worker** to the comma-separated slugs (at most 20), for example
`orly-testowo,sokoly-probne`, and redeploy the worker. Every night at **04:00 Europe/Warsaw** the worker refreshes each
listed club exactly as `seed-pilot --refresh --slugs <list>` does, one club after the other; a club that fails is logged
and the next one still runs, and the next night tries again.

- **How it is scheduled.** The worker's start script (`scripts/vereino-worker.sh`) runs
  `yarn mercato club_core pilot-refresh-nightly schedule` while the variable is set. That registers one system-scope
  schedule `club_core:pilot-refresh` (cron `0 4 * * *`, Europe/Warsaw) in the platform scheduler, which staging already
  runs inside its worker (`QUEUE_STRATEGY=async`: the scheduler's jobs live in Redis as BullMQ repeatable jobs and the
  worker processes them; the 06:00 and 09:00 club jobs run the same way). No scheduler service is needed. The start
  goes on even if the registration fails (the worker log then says `the nightly pilot refresh was not scheduled`).
- **Off.** Empty or remove the variable. The next 04:00 run refreshes nothing and removes the schedule
  (`Nightly pilot refresh is off`); `pilot-refresh-nightly schedule` without the variable removes it at once.
- **Never on production.** The boot check refuses the variable on any host whose `VEREINO_ENVIRONMENT` or
  `RAILWAY_ENVIRONMENT_NAME` is not `staging`, and the job itself refreshes nothing outside the seed's markers
  (`environment_refused` in the log).
- **The log** (worker, component `pilot-refresh-nightly`): one `Nightly pilot refresh` line per club with its `slug`
  and `status` (`refreshed`, `unchanged`, or `refused` / `incomplete` with the `reason` or `step`).
- **By hand.** `yarn mercato club_core pilot-refresh-nightly run` does now what the job does at 04:00 (one JSON line
  `{ status: "ran", outcomes }`, one outcome per club as `seed-pilot --refresh` prints it; exit 1 when a club was not
  refreshed). `yarn mercato scheduler list` shows the schedule.

## The pilot register (start, end, first paid month)

Every club joins through a free pilot (3 months, 6 for clubs promised earlier; D-048). The register keeps, per club,
the start, length, end, status and first paid month in an operator tenant outside every club
(`.ai/specs/implemented/2026-12-01-vereino-pilot-register.md`, phases 1–2, #993, #994).

**Once per instance:**

1. `yarn mercato pilot_register init-operator-scope --email <operator e-mail> [--name "<name>"] [--locale pl|en]`
   creates the tenant "Vereino operator", the role `operator` (only `pilot_register.view` and `.manage`) and the
   operator's user, and e-mails the invitation to set a password. It prints `tenantId` and `organizationId`.
2. Put them into the environment as `VEREINO_OPERATOR_TENANT_ID` and `VEREINO_OPERATOR_ORGANIZATION_ID` and restart.
   Running the command again with the ids set changes nothing (`status: exists`) and only sends a new invitation
   while the user has no password.
3. `yarn mercato pilot_register backfill` adds the clubs that existed before the register and gives each the daily
   job `pilot_register:daily` (idempotent).
4. Sign in as the operator: **Operator › Pilots**. Set the start date of each existing club and the 6-month length of
   the clubs promised it, each with a reason.
5. **Operator › Size tiers**: add the tiers (a name and the number of active players it starts at, e.g. S from 0, M
   from 30). Without tiers the monthly counts store the number only.

**Afterwards it runs by itself:** `create-club` adds the club as *Awaiting activation*; on production
(`VEREINO_ENVIRONMENT=production`) the club administrator's first sign-in sets the start date (club time zone) and the
status *Pilot*. On staging rows are *Not counted* and nothing starts. The operator corrects any date with a reason
(Edit), marks a club *paid* from a month with its agreed tier, *extends* the pilot or marks it *ended*; every change is
in the club's history. `delete-club` marks the club's row *ended* and keeps it.

**Monthly count (phase 2):** the daily job `pilot_register:daily` (02:30 club time) stores, for each counted club, the
previous month's active players — people with at least one participant membership in a live group during that month,
counted once, coaches not counted — with the tier the thresholds give at that moment. It catches up on the next day
after a missed run and never stores a month twice; changing a threshold later does not rewrite stored counts. The
list shows the latest count and tier; the club's page shows every month. A failed count shows as the job's problem in
`yarn mercato foundation club-jobs status`. Once the job type should run on the shared sweep, retire its per-club
schedules like the other jobs (`foundation retire-club-schedules --job pilot_register:daily`).

`yarn mercato pilot_register status` prints the rows by status, the clubs ending in the next 30 days and a warning when
no row is counted on a production instance.

**Reminders and the club's view (phase 3, #995).** Put `VEREINO_OPERATOR_EMAIL` (where the operator's reminder copies go)
and `VEREINO_OPERATOR_CONTACT_EMAIL` (the contact clubs see) into the environment. The daily club job
`pilot_register:daily` (02:30 club time) moves a counted club to *Deciding* 30 days before its end and to *No decision*
from the day after it, and sends each reminder once: 30 and 7 days before the end, to every club administrator in-app
and by e-mail in the club's language, and to `VEREINO_OPERATOR_EMAIL` (unset: the operator copy is skipped and logged;
the clubs' reminders still go). An extension or any change of the end date resets the reminders; a club marked paid or
ended gets none. While deciding or without a decision the club administrator sees a banner on every panel page; the
club settings show the end date, the first paid month and the contact read-only. *No decision* restricts nothing.
`yarn mercato pilot_register daily --tenant <id> --org <id>` runs the same steps for one club at once — the monthly
snapshot first, then the status move and the reminder (its JSON line shows each step done or skipped); `foundation club-jobs status` shows the job's problems.

**The club access state (#1529).** What a club sees — the banner, the club settings' section and the club
administrators' reminders and lapse notices — comes from `club_core`'s club access state, one row per club in the
club's own scope. The register writes it: the daily job's `sync` step (its JSON line shows `sync` with the notices
sent to the club), and right after every operator change of a row. The operator's own copies still come from the
register (`reminder`, `lapseNotice`). Every deploy writes the state of every counted club itself: the pre-deploy step
(`scripts/vereino-predeploy.sh`, #1580) runs `pilot_register access-state sync` when `VEREINO_OPERATOR_*` is set. It
is idempotent: an unchanged state writes nothing and a notice already sent is never sent again. A failed sync only
warns in the deploy log (the deploy goes on, the next daily run repairs the state); to repair a club at once, run:

```bash
yarn mercato pilot_register access-state sync          # every club; one club: --tenant <id> --org <id>
```

Until a club's state is written, the banner and the settings section are absent and the club is not restricted by
its lapse (the guards read the state, not the register, since phase 2 of #1529). To clear one club's state — for
example before the register is removed from an instance — run `yarn mercato club_core access-state clear --slug <slug>`.

**Lapse rule (phase 4, #1027; off by default).** Turn it on only after the owner's lawyer consultation (Q-PR09 on #983):
set `VEREINO_PILOT_LAPSE_RULE=on` and restart. It acts on production only (or with the integration runner's allow
flag). With it on, the daily job moves a counted club with *No decision* through three stages:

1. **Grace** — from the first run after the end (never earlier; a club already past its end when the switch is turned
   on gets its 14 days from that day): banner, in-app notice and e-mail to the club administrators, e-mail to
   `VEREINO_OPERATOR_EMAIL`. Nothing is restricted.
2. **Read-only** — 14 days later, for 90 days. The job records the club's offboarding notice (`club_core.clubs.offboard`,
   90 days), so the club administrator can export the club from the notice in the panel. Every save answers 403
   `club_read_only`; coaches, parents and every other user without `club_admin` get 403 `club_access_lapsed` from the
   API and the message page `/club/lapsed` instead of the club. Notices at the start and 30 and 7 days before the
   deletion date.
3. **Due for deletion** — after the 90 days: the club stays read-only and is listed under **Operator › Pilots ›
   Do usunięcia** and in `yarn mercato pilot_register lapse-status`. **Nothing is deleted automatically.** The club's
   page shows the commands: run `yarn mercato club_core delete-club --slug <slug> --confirm <slug> --dry-run`, read what
   it would delete, then run it without `--dry-run`; the row becomes *Ended*.

*Mark as paid*, *Extend* or an Edit of the status to *Deciding* (or *Pilot*) clears the lapse, withdraws the
offboarding notice and restores full access at once (*Mark as ended* clears the lapse and keeps the notice: the club is
leaving). Unsetting the switch (and restarting) makes the guards inert at once and stops the stages; stored stages
stay for the record and continue when the switch is turned on again. The guards — every save, the API, the `/club` and
`/backend` pages and the public sign-up, entry, rental and order-link forms — belong to `club_core` and read only the
club's own access state, which the register's `sync` step writes; a decision restores access on the next request
because the register syncs the state right after the operator's change. `lapse-status` prints the switch, the clubs per
stage and the deletion commands.

The platform superadmin does not see the register (403): only the operator's account does, and it cannot open any
club's data.

## Related

- `deploy.md` — releases, the per-club setup commands after a release, the first deploy of an environment.
- `monitoring.md` — the jobs and e-mail checks.
- `backups.md` — the backup and restore runbook, and restoring one club from its export (#632).
