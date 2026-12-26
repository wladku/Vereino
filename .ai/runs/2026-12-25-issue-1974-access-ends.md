# Run: issue #1974 — access ends with the guardianship at 18 and with a departure

- **Trigger:** cezar `vereino-issue` run (task `d04b5d72`), issue labeled `cezar`, 2026-12-25.
- **Issue:** #1974 (from the test coverage review #1960). Test only, no product code.
- **Spec:** `.ai/specs/implemented/2026-11-14-vereino-people-life-cycle-and-data-entry.md` (AC-L07, AC-L03).
- **Branch:** `test/issue-1974-access-ends-guardianship-departure`.

## Steps

1. Duplicate guard: no earlier queued/running run for #1974. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read TEST-L09 and TEST-L03, `personScope` (`people/lib/people-rules.ts`), the departure plan and the calendar service.
3. Wrote `packages/app/.ai/qa/tests/people/ISSUE-1974-access-ends.spec.ts` with two tests:
   - AC-L07: before the coming-of-age job the guardian sees the ward in `as=guardian`, reads his session and
     declares an absence for him, and lists his current charge; after the job (on the birthday) the ward is in no
     entry of her calendar (the other ward stays), `as=guardian&personId=<adult>` and the session read answer 403, the
     declaration answers 403 and writes nothing, and the next period's charge (payer: the adult) is not in her
     `my-charges`.
   - AC-L03: a coordinator with a section session leaves with last day today; the preview names one
     `role_assignment` end (`coordinator`, until today), the confirm writes `valid_to` = today, the coordinator still
     sees the session on the last day; with the ends moved to yesterday (as TEST-VD08 does; the account is not closed)
     the coordinator view omits the session, the session read as coordinator answers 403 and the administrator still
     sees it.
4. First local run (killed by the 10-minute tool limit after the tests had finished) failed on two test mistakes,
   no product defect:
   - `declared: 'yes'` on a training answers 422 `declaration_kind_absence_only` → declare `no`.
   - The coordinator view without its grant answers 200 with an empty list by design (`staffCalendar` returns `[]`
     when `scopeWhere` finds no grant), not 403; my baseline was empty too, so the test proved nothing → a section
     session as the oracle, plus the single-session read, which answers `scope_denied` (403).

## Decisions

- "After the last day" is simulated by moving `valid_to`/`left_on` to yesterday in the database: there is no clock
  override, and the account-closing job would end the token, which would hide whether the role assignment itself still
  grants access.

## Results

- `yarn test:integration:vereino --filter ISSUE-1974`: 2 passed (4.0 min).
- `yarn typecheck:qa`: clean. `yarn qa-texts:check`: 0 problems.
- `yarn verify`: green (lint fixed in my file: `String()` around a string id; resumed `--from lint` and `--from build` after an interrupted session). `yarn guard`: no blocking findings.

## Files

- `packages/app/.ai/qa/tests/people/ISSUE-1974-access-ends.spec.ts` (new)
- `.ai/runs/2026-12-25-issue-1974-access-ends.md` (this log)

## Open problems / next steps

- None. No defect found: both access ends hold. The spec's AC-L07 and AC-L03 evidence could name this test; the spec
  is implemented and frozen, so it is left as is.
