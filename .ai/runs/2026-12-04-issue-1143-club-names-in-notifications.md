# Run: issue #1143 — E39-S06 phase 5, club names in notifications

- **Goal and trigger:** cezar `vereino-issue` run `b2adcf5c-4fc5-4a2f-9620-36a28eed5279`, started by the `cezar` label on
  #1143 again after the earlier run (`91c84f8e`, log `2026-12-03-issue-1143-club-names-in-notifications.md`, carried
  into this PR because its branch never left the machine) stopped because phase 1 was missing. Goal: phase 5 of
  `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` (REQ-GA08, DD-GA12, AC-GA08, TEST-GA10).
- **Branch:** `feat/issue-1143-notification-club-names` (the earlier run's local branch name was taken).

## Steps

1. Duplicate guard: `GET /api/v1/runs` listed this run (running) and the earlier run (done) for #1143; no other queued
   or running run.
2. Readiness: phase 1 (#1139) is merged (`5a5bb18d`, module `account_links` on `main`) and the spec is
   `Ready for implementation`, so the two blockers of the earlier run are gone. Claimed #1143 (assignee,
   `in-progress`, `🤖` comment naming this run).
3. Read how notifications reach the screen: the platform stores `titleKey` + `titleVariables` and translates in the
   browser (`localizeNotificationCopy`); every Vereino in-app notification is created through `createBatch` at 12 call
   sites (foundation dispatch for communication, payments, people, lifts, duties, facilities, pilot register, open
   events, enrolment; and direct sends in activities, enrolment, facilities, open events).
4. Built:
   - `foundation/lib/club-title.ts` (pure): `clubTitleKey`, `baseTitleKey`, `splitByClubTitle` — splits a batch into
     the unchanged recipients and the linked ones, which get `<titleKey>WithClub` and `titleVariables.club`.
   - `foundation/services/club-title.ts`: the optional hook `foundation.clubTitle` (`CLUB_TITLE_TOKEN`),
     `clubTitlePrefix` (no hook, no scope, nobody linked or a failing hook → no prefix) and
     `createClubNotificationBatch`; exported from `@/modules/foundation`.
   - `account_links/services/club-title.ts`: the hook — own-club read of the recipients' membership rows
     (`membershipsOfUsers`, BR-GA4: a row exists only while its account links ≥ 2 clubs) and the club's short name
     (`clubDisplay`); registered in `account_links/di.ts`.
   - The 12 call sites use `createClubNotificationBatch`.
   - 70 `…WithClub` title keys in en and pl ("{club}: " + the same text) across 10 modules, written by a one-off script
     from the modules' notification types plus the two code-set keys (`occurrenceMoved.restoredTitle`, `seriesTitle`).
   - `web_push/services/outbox.ts` matches allow-list variants by `baseTitleKey`, so a linked person's restored-session
     push keeps its own template.
   - Unit tests: `foundation/lib/__tests__/club-title.test.ts` (100 % of the new lib file) and
     `foundation/services/__tests__/club-title-catalogs.test.ts` (every notification title of a Vereino catalog has its
     twin, no orphan twin; outside `lib/` because pure code may not import `node:fs`).
   - Integration test `account_links/TEST-GA10-club-names-in-notifications.spec.ts`.
   - E38 spec: the push payload note (club in front of the push title is left to E38); changelog files for both specs.
   - Lesson `notification-title-varies-by-catalog-key-not-text`.

## Decisions

- **Sibling catalog key, not a rendered prefix.** The browser translates the stored key, so a server-side string would
  be overwritten or stuck in one language; a generic "{club}: {title}" key cannot translate the inner title.
- **Suffix `WithClub` on any title key** (including `restoredTitle`/`seriesTitle`): invertible (`baseTitleKey`) and
  free of flat/nested key clashes.
- **Hook in foundation, implementation in `account_links`**, as `foundation.sessionPolicy` (foundation never imports
  the module). A failing hook gives no prefix instead of losing the notice (spec: "failure → no prefix").
- **Push title untouched**: building push delivery is out of scope; only the variant match was fixed so nothing
  regresses.
- The catalog test reads the JSON catalogs: requiring `notifications.ts` files in jest pulls in ESM-only `kysely`.

## Commands and results

- `yarn jest src/modules/foundation/lib/__tests__/club-title` → 11 passed; `web_push` unit tests → passed.
- `yarn typecheck` → exit 0.
- `yarn test:integration:vereino --filter TEST-GA10` → `1 passed (1.5m)`, exit 0.
- `yarn verify` → first run failed at `lint`: `'node:fs' import is restricted … Pure domain code performs no I/O
  (engineering standards S4.9)` (the catalog test was under `foundation/lib/__tests__`) and `'_title' is assigned a value
  but never used`. Moved the catalog test to `foundation/services/__tests__`, dropped the unused binding;
  `yarn verify --from lint` → every step `pass`, exit 0 (the steps before `lint` passed in the first run).
- `yarn typecheck` again after the fix → exit 0; `yarn guard` → "No blocking findings".

## Open problems / next steps

- E38: put the club in front of the push title for linked recipients (noted in the web push spec).
- Exit gate on staging (a linked staging guardian receives a titled message notification) is the owner's check.
