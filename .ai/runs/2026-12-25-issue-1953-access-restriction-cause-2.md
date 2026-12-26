# Run: issue #1953 — the club access state carries the cause of a restriction (build)

- **Trigger:** cezar `vereino-issue` run `150edfcf-f3ab-44b6-bd1a-40701f0f786f`, 2026-12-25, after the owner approved the
  migration on #1953 (comment of 2026-12-25 12:59Z). Follows run `fc6f515b` (`2026-12-25-issue-1953-access-restriction-cause.md`),
  which stopped for that approval.
- **Issue:** #1953 (owner-filed; Ask First for the additive contract change and the migration approved on the issue).
- **Branch:** `feat/issue-1953-access-restriction-cause` (the previous run's branch name is still checked out in its
  worktree, so this run took a sibling name and fast-forwarded onto its run-log commit).

## Steps
1. Duplicate guard: one later queued run for #1953 (`632e6dcf`, created after this one); this run is the earliest active.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run and worktree).
3. `lib/access-state.ts`: `RESTRICTION_CAUSES`, `restrictionCauseOf` (absent = `pilot_ended`), `AccessRestriction.cause?`,
   `ClubAccessStateView.restrictionCause`; a changed cause is a new restriction (notices unsent), a missing and an
   explicit `pilot_ended` are the same.
4. `lib/access-notices.ts`: a `payment_overdue` restriction needs no term end; its dispatch key prefix is
   `payment-overdue` (the `pilot-lapse` key is unchanged).
5. Entity column `restriction_cause` + `yarn db:generate` (offline, snapshot-based) → `Migration20261225133151_club_core`
   (exactly the approved `add "restriction_cause" text null`), with the house header and `lock_timeout`. Never applied
   to a dev or real database.
6. Command writes the cause with the stage; `storedStateOf` reads null as `pilot_ended`; validator accepts an optional
   `cause` enum; route OpenAPI gains `restrictionCause`.
7. Texts by cause: new e-mail template + in-app type `club_core.access_payment_overdue` (title names the overdue
   payment, no amounts, no legal claims), banner keys `club_core.access.banner.paymentOverdue.*` (shown for a
   `payment_overdue` restriction whatever the status and term end), lapsed page title by cause. EN + PL, with the
   `__instruction` / `__classes` vocabulary variants where the text names coaches.
8. Tests: unit tests for both causes and the missing one (lib, validators); integration test `ISSUE-1953` through a new
   probe (`_fixtures/access-state-probe`) that runs the real command in a writer's job context.
9. Docs: `BACKWARD_COMPATIBILITY.md` row, `club_core/README.md`, spec changelog file.

## Decisions
- **New template and in-app type for `payment_overdue`** instead of a `cause` parameter on `club_core.access_restricted`:
  an in-app notification's title key is fixed per type, so a shared type would keep "Your club's pilot has ended".
- **Distinct dispatch key prefix** for `payment_overdue`: a cause change with the same start date must not be swallowed by
  the idempotency of an earlier `pilot-lapse` notice.
- **Optional `cause` on the TS type** (no zod default): every existing writer (`pilot_register`) and its tests stay
  unchanged; all comparisons go through `restrictionCauseOf`.
- **The command stores `pilot_ended` explicitly** for a new restriction without a cause; rows stored before #1953 keep
  null and read as `pilot_ended` (no backfill, as approved).
- Test named `ISSUE-1953` (not `TEST-AS03`): the `TEST-AS*` ids belong to the implemented spec's test table.

## Files changed
- `packages/app/src/modules/club_core/`: `lib/access-state.ts`, `lib/access-notices.ts`, `data/entities.ts`,
  `data/validators.ts`, `commands/access-state.ts`, `services/access-state.ts`, `services/access-notices.ts`,
  `emails/templates.ts`, `notifications.ts`, `di.ts`, `api/access-state/route.ts`,
  `widgets/injection/access-banner/widget.client.tsx`, `frontend/club/lapsed/page.tsx`, `i18n/en.json`, `i18n/pl.json`,
  `migrations/Migration20261225133151_club_core.ts`, `migrations/.snapshot-open-mercato.json`, `README.md`, unit tests
  in `lib/__tests__/` and `data/__tests__/`.
- `packages/app/src/modules/pilot_register/lib/__tests__/access-state-map.test.ts` (view fixture gains `restrictionCause`).
- `packages/app/.ai/qa/tests/club_core/ISSUE-1953-restriction-cause.spec.ts`, `_fixtures/access-state-probe/probe.mjs`,
  `_fixtures/pilot-register.ts` (`setAccessStateAsJob`, `restrictionCause` on the view type).
- `BACKWARD_COMPATIBILITY.md`, `.ai/specs/changelog/2026-12-13-vereino-club-access-state/2026-12-25-issue-1953-restriction-cause.md`.

## Commands and results
- `yarn db:generate` — one change in `club_core` (the column); every other module "no changes".
- `npx jest src/modules/club_core` — 52 suites, 613 tests passed.
- `yarn typecheck` — first run: 2 errors (a weak-type `Pick` in `restrictionCauseOf`'s signature; the `pilot_register`
  view fixture missing `restrictionCause`); fixed; clean.
- `yarn test:integration:vereino --filter ISSUE-1953` — 1 passed (3.4m).
- `yarn test:integration:vereino --filter TEST-PR09` — 1 passed (4.7m).
- `yarn verify` — the first run passed every step up to `format:check` (its log was deleted from `$HOME/tmp` by another process mid-run); `format:check` then failed on `notifications.ts` and `access-notices.test.ts` (unformatted); `yarn format`; `yarn verify --from format:check` — all 21 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps
- No writer sends `payment_overdue` yet (the issue: "inert until a writer sends the new value").
- The club settings' access section does not show the cause as a row; the banner and notices do.
