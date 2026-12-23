# Run: empty invitation lists on the phone say why (#1900)

- **Trigger:** cezar run `79f21c52-844f-4abc-9b41-85a611ed2d11`, workflow `vereino-issue`, label `cezar` on #1900 (2026-12-23).
- **Issue:** #1900 (finding M5 of the E53/E54 synthetic walkthrough, PR #1887; epic #1756). Dependency PR #1865 merged 2026-12-22.
- **Branch:** `feat/issue-1900-empty-invitation-lists-guidance`
- **Spec:** none needed (UI-only change on the family invitations after the import spec's screens, `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md`; no route, migration, module, dependency or reach change).

## Goal

On `/club/invitations` the counter card ("No families in your groups yet.") and the coordinator's bulk sheet ("Nobody to
invite in this section.") looked the same whatever the cause. Show the reason the data already returned to the caller
supports, with one next step, and say plainly when the reason is not known.

## Steps

1. Duplicate guard: only this run for #1900. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read `FamiliesJoinedCard`, `CoordinatorBulkInvite`, `ClubInvitationsPage`, `lib/families-joined.ts`,
   `services/bulk-invitations.ts` (a coordinator's plan already drops IL-D03-excluded guardians and counts nothing of them).
3. Added pure `people/lib/invitation-empty-reasons.ts` (`counterEmptyReason`, `familiesInSelection`, `bulkEmptyReason`)
   with 100 % unit tests.
4. Counter card: `no_families`, title + next step (see Decisions for why there is one reason, not two).
5. Sheet: `no_participants` (counter rows of the selection count no family), `needs_office` (no e-mail, no birth date,
   below age, shared e-mail), `invited_or_joined`, `all_joined`, `all_invited`, else `unknown`. The page passes `null`
   rows while the counter is loading or failed, so the sheet never claims "no participants" without data.
6. Catalogs en + pl: replaced `people.invitations.summary.empty` and `people.invitations.bulk.phone.empty` with the
   `emptyReason.*` keys.
7. Extended TEST-FI06: a new empty group "Skrzaty" coached by the coach shows `no_families` in pl and en at 375 px;
   the coordinator's sheet after sending shows `needs_office` without any guardian name.

## Decisions

- First local TEST-FI06 run failed (twice, with retry): `Expected: "no_participants" Received: "no_groups"` for the empty
  group. Cause: `services/families-joined.ts` builds the counter rows from participant memberships, so a group without
  participants reads no row; "no group in reach" and "groups without participants" are indistinguishable from the
  data. Rather than change the route's response (out of scope), the counter has one reason `no_families` whose next
  step covers both (children are added by the club office; no group yet → ask the club office).

- The "remaining families need the administrator" reason is shown only for the plan's own categories (no e-mail, no
  birth date, below age, shared e-mail). A selection with families but an empty plan (guardians outside the coordinator's
  IL-D03 reach, or adults without a guardian) is `unknown`: the plan does not say which, so the text does not guess.
- No names or counts in the reason texts; the reasons read only data the caller already received (IL-D03 unchanged).
- The pending list's own empty text (`people.invitationLink.list.empty`) is out of the issue's named scope and unchanged.

## Results

- Unit: `invitation-empty-reasons.test.ts` 10 passed; `yarn test` coverage stays at 100 %.
- `yarn verify`: all 28 steps passed (twice: before and after the TEST-FI06 fixes).
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter TEST-FI06`: run 1 failed (`Expected: "no_participants" Received: "no_groups"`,
  see Decisions); run 2 failed on `toHaveText` because the test's second ("en") pass still renders pl — the older
  counter checks of TEST-FI06 already match either locale (`uiText`), so the new check does the same; run 3: 2 passed
  (the activities and the people TEST-FI06).

## Open problems

- TEST-FI06's "en" pass renders pl after `POST /api/auth/locale` (the screenshot `fi06-coach-en-375.png` is Polish),
  so the en texts are checked only by catalog key, not on screen. It predates this change; worth a separate look.
