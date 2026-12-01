# Run: issue #1003 — a coach moves a single training of a series (D-049)

- **Trigger:** cezar `vereino-issue` run `1f67b3c4-1667-473d-95b4-3bf60b9238d9` on the `issue.labeled` event of #1003; skill `om-auto-fix-issue` (feature route, the spec amendment ships on the docs PR #1004).
- **Issue / branch:** #1003 / `feat/issue-1003-coach-moves-single-training`.
- **Spec:** `.ai/specs/implemented/2026-11-14-vereino-parity-groups-and-activities.md` (DD-A05, "Who edits a session") as amended by D-049 (`.ai/specs/research/decisions/D-049-coach-moves-a-single-session-of-a-series.md`, PR #1004).

## Steps

1. Duplicate guard: no other queued or running run for 1003. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. The owner's comment says "build after #1004 merges": the code was written meanwhile and the PR opens only after #1004 merged.
3. Moved the edit rule into `lib/session-edit.ts` (`maySessionBeEdited`, `SESSION_EDIT_KINDS`, `PART_SESSION_EDIT_KINDS`) so it is unit-tested; `commands/occurrences.ts` `mayEditSession` delegates to it and drops the `recurring` argument; the command and its undo keep only the part-session check (`assertMayEditPart`), since `authorizeScoped` with `COACH_KINDS` already decides the rest.
4. `services/calendar.ts` `sessionActionFlags` drops `recurring`; the staff calendar item adds `seriesSession` (documented in `api/shared.ts`); the occurrence detail route and its OpenAPI text follow.
5. Phone form: no venue mode on a series session, a note that the change applies to this training only; the `coach_series` refusal and its catalog key removed (`activities.club.edit.seriesNote` added in en and pl).
6. Tests: unit tests for `maySessionBeEdited` and the refusal changes; new integration test ISSUE-1003; TEST-A11 and TEST-489 updated.

## Decisions

- `coach_edit_series_session` stays in `error-codes.ts` and the catalogs (compatibility, as the issue asks), though nothing throws it now.
- Q1 of D-049 (a substitute who is not a coach of the group): not allowed — the substitute reads the session through a `self` grant, which `SESSION_EDIT_KINDS` does not include; covered by a unit test.
- Undo by the coach: the command's replay check accepts the coach, but the platform route `POST /api/audit_logs/audit-logs/actions/undo` asks for `audit_logs.undo_self`, which the `vereino_coach` role does not hold (the same holds on `main` for the coach's move of a one-off event). Granting it is a role/permission change (Ask First), so the test grants it to the role for the run only and the gap is reported on the PR and the issue.

## Results

(see below)
- `npx jest src/modules/activities`: 37 suites, 448 tests passed; `lib/session-edit.ts` at 100 % coverage.
- `yarn test:integration:vereino --filter ISSUE-1003`: first run failed at `expectOperation(moved.response, …)` ("Expected an undo token (x-om-operation header) … got none" — this route sends no operation header); the test now reads the coach's own audit entry (`actionLogEntries`) for the undo token. Second run: 1 passed (1.4m).
- `--filter TEST-A11`: 1 passed (1.2m). `--filter TEST-489`: 1 passed (2.1m).
- `yarn verify`: failed at `format:check` (2 files unformatted); after `yarn format`, `yarn verify --from format:check`: all 19 steps passed (the steps before it passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The coach's undo is reachable only with `audit_logs.undo_self` (and `audit_logs.view_self` to find the token) on `vereino_coach`, which the role catalogue (`packages/core/src/roles.ts`) does not grant. Adding it is a permission change for the owner to decide (follow-up).
- The PR opens after the docs PR #1004 merges, as the owner asked on the issue.
