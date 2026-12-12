# Run: issue #1492 — course fees phase 4 (leaving mid-course: club rule, settlement proposal, treasurer decision)

- **Trigger:** cezar `vereino-issue` run `1c6eb199-c647-42b0-b63b-148ccb53fa15` (label `cezar` on #1492), skill
  `om-auto-fix-issue` (feature route: build phase 4 of a Ready spec).
- **Spec:** `.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md`, *Implementation Phases → Phase 4* (Ready for
  implementation; Q-CF07…Q-CF10 defaults accepted and the Ask First item Q-CF11 — migration (3)
  `payments_settings.course_leave_rule` + `payments_course_leaves`, the routes `POST /api/course-leaves/{id}/confirm|waive`,
  the feature `payments.course_leaves.manage`, the events `payments.course_leave.*` — approved by the owner on #1456,
  2026-12-12). Phases 1–3 merged (#1489, #1490, #1491). **Branch:** `feat/issue-1492-course-fees-leaving-settlement`.

## Goal

With the club's rule `unused_sessions`, each child leaving a course mid-term gets a settlement proposal (what the used
sessions cost, the open charges to cancel, the refund) that the treasurer confirms, edits with a reason or waives;
confirming cancels the open charges and puts the excess "to refund" (money leaves only through the existing refund
paths, Q-CF08). Default rule `none`. The new table joins the club tables list.

## Steps

1. Duplicate guard (no other run for #1492), claim (assignee, `in-progress`, `🤖` comment).
2. Pure rules `payments/lib/course-leave.ts` (leave day, when a leave is proposed, the proposal, change detection,
   decision refusals, refundable, refund outstanding) with `course-leave.test.ts`; `lib/course-overview.ts` gains the
   leave per row (a confirmed settlement leaves only its own charge outstanding) and uses `courseLeaveDay`.
3. Entity `CourseLeave` (`payments_course_leaves`, partial unique index on one `proposed` per fee and person),
   `PaymentsSettings.courseLeaveRule`; migration `Migration20261212174113_payments` (offline `yarn db:generate` with a
   dummy `DATABASE_URL`, `.env` removed after; `down()` completed with the table drop); encryption map for
   `decision_reason`; `lib/club-tables.ts` entry.
4. `services/course-leaves.ts`: reconciliation per (fee, person) in its own transaction, subscriber part, daily
   re-check (fees whose term ended at most 7 days ago), treasurer notice (`payments.course_leave_proposed`, in app and
   e-mail), overview read, refunds since the decision. Subscribers `course-leave-on-membership-updated|deleted`; the
   daily `generate_due` command runs the re-check every day (result `leaves`).
5. Commands `payments.course_leaves.confirm|waive` (undoable), routes `api/course-leaves/[id]/confirm|waive`, error
   codes, events, ACL feature + treasurer grant in `@vereino/core` `roleCatalogue`, settings validator/command/route.
6. "To refund": `chargeIdsToRefund` adds the paid course charges of confirmed settlements whose refund is not yet
   covered; overdue reminders skip the course charges a confirmed settlement stands for.
7. Person data export section `payments_course_leaves` (review field `decisionReason`), erasure clears the reason;
   ROPA A5 and retention R1 updated; `MembershipPeriod` of the groups directory gained `id`.
8. UI: settings group "Courses" with the leave rule; `CourseSettlements` panel on the course overview (Waive, Edit
   amount with the required-field pattern of #1331, Confirm; stale → reload notice); i18n en + pl.
9. Isolation: `seed-payments.ts` writes a proposed settlement per club (SQL; a real one would change the group the
   other probes read), probes for confirm and waive in `inventory/payments.json`.
10. Integration test TEST-CF08 (new).

## Decisions

- **No proposal when nothing changes** (everything owed already paid and no open charge).
- **Partly paid charges** cannot be cancelled by the existing cancel: they stay, and a confirmed settlement stands for
  what remains on them (overview outstanding and reminders ignore them; only the `course-settlement` charge is due).
- **Edited refund** only while no settlement charge is due (`refundable = paid` or 0); 422
  `course_leave_refund_exceeds_paid` otherwise, 422 `course_leave_reason_required` for an edit without a reason.
- **Stale confirmation**: another version or a decided proposal → 409 `course_leave_stale`; a charge changed since
  (paid/cancelled) → the proposal is recomputed in its own transaction, then 409, so the reload shows new values.
- **Before the term**: under `unused_sessions` owed 0 (everything paid is refunded); under `none` the paid money stays
  and only the open charges are cancelled.
- **Decided settlements** are not re-proposed when the leave day changes; the undo brings them back to `proposed`.
- **Undo** refused (409 `course_leave_not_undoable`) once a negative payment was recorded on the leaver's course
  charges after the decision or the settlement charge was paid or cancelled.
- **Notices** go to the club administrators and treasurers of the day (the cash handover confirmers' read).
- **Known limitation** (spec risk "club changes the leave rule mid-term"): the rule applies to proposals made after
  the change; a leave that happened under `none` is still proposed by the daily re-check if the club switches to
  `unused_sessions` before the course's term has been over for a week. Storing the rule's change day would need another column
  (beyond Q-CF11).
- **Spec status** stays `Ready for implementation`: the public "or in {k} instalments" wording of REQ-CF05 (noted as a
  follow-up by phase 3) is still not built, so the spec is not fully implemented.

## Files

- `packages/app/src/modules/payments/`: `lib/course-leave.ts` (new), `lib/course-overview.ts`, `lib/data-export.ts`,
  `lib/club-tables.ts`, `lib/error-codes.ts`, `lib/__tests__/course-leave.test.ts` (new), `course-overview.test.ts`,
  `data-export.test.ts`, `payments-rules.test.ts`, `data/entities.ts`, `data/queries.ts`, `data/validators.ts`,
  `migrations/Migration20261212174113_payments.ts` (new) + snapshot, `services/course-leaves.ts` (new),
  `services/course-overview.ts`, `services/overdue-reminders.ts`, `services/departure-contribution.ts`,
  `services/data-export-contribution.ts`, `commands/course-leaves.ts` (new), `commands/generate.ts`,
  `commands/settings.ts`, `api/course-leave-routes.ts` (new), `api/course-leaves/[id]/confirm|waive/route.ts` (new),
  `api/fees/[id]/course-overview/route.ts`, `api/settings/route.ts`, `subscribers/course-leave-on-membership-*.ts`
  (new), `components/CourseSettlements.tsx` (new), `components/CourseOverview.tsx`,
  `components/PaymentsSettingsForm.tsx`, `emails/templates.ts`, `notifications.ts`, `events.ts`, `acl.ts`, `di.ts`,
  `encryption.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/src/modules/groups/services/group-directory.ts`; `packages/core/src/roles.ts`,
  `packages/core/src/__tests__/roles.test.mjs`
- `packages/app/.ai/qa/tests/payments/TEST-CF08-course-leave-settlement.spec.ts` (new), `_fixtures/payments.ts`,
  `_fixtures/isolation/seed-payments.ts`, `_fixtures/isolation/inventory/payments.json`
- `docs/compliance/ropa.md`, `docs/compliance/retention.md`
- `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-12-issue-1492-phase-4.md`

## Commands and results

- `yarn db:generate` (offline): only the payments migration above.
- Unit tests `payments/lib`: 30 suites, 495 tests passed, 100 % coverage (first run: the error-code table test needed
  the four new codes).
- `yarn typecheck`, `yarn typecheck:qa`, `ds:check`, `i18n:check-hardcoded --strict`, `contracts:check`,
  `route-isolation:check`, `qa-texts:check`, `di-commands:check`: green. `glossary:check` first failed on "zajęcia" in
  five pl keys (retired term) → "terminy". First `yarn lint`: 9 errors in the new files (void-returning arrows, an
  unnecessary `String()`/assertion/template, an unused destructure) → fixed; 0 errors.
- Integration (local, one id per run): TEST-CF08 failed twice on its own assertions — the charges list includes
  cancelled charges (`toBeUndefined` → status `cancelled`), and the settings label carries CrudForm's required marker
  (`getByText` exact → `[data-crud-field-id="courseLeaveRule"]`); then 1 passed (21 s, 1.9 min with the build).
  Regressions: ISSUE-628 (cross-club probes incl. the new confirm/waive) 1 passed, TEST-CF07 1 passed, TEST-C09
  ("to refund") 1 passed, TEST-L07 (erasure) 3 passed.
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.

## CI fix (cezar `vereino-pr` run `c2713451-3082-4bcf-bc79-cf5947a957c0`, PR #1519)

- `integration (shard 6/9)` failed on both attempts: TEST-C15 pins the sorted key list of `GET /api/payments/settings`
  (`SETTINGS_KEYS`) and the response now also carries `courseLeaveRule` (`Expected - 0, Received + 1`). Not a flake:
  the field is the intended contract of this phase, so the expected key list gains it. No other test pins that shape
  (`grep -rn "Object.keys(.*).sort()" packages/app/.ai/qa/tests/payments`).
- Merged `origin/main` (no conflicts). Lesson `changed-ui-contract-search-older-tests-for-testid` gains the response-key
  case.

## Open problems / next steps

- Follow-up: the public price line "or in {k} instalments" (REQ-CF05) — then the spec can move to `implemented/`.
