# Run: course fees paid upfront — spec (#1456)

- **Trigger**: cezar run `a1ae7122` (`vereino-issue`), issue #1456 labelled `cezar` by the owner (decision session 2026-12-11).
- **Branch**: `docs/issue-1456-course-fees-paid-upfront`
- **Skill**: `om-auto-fix-issue` (feature route, design only → `om-auto-write-spec`, `om-spec-writing --autonomous`) with the repo-local override.

## Goal

One docs-only PR with the Draft spec `.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md` and its changelog file. Every open question gets a recommended default, and the Ask First items are listed for the owner's explicit yes. Nothing is built.

## Steps

1. Duplicate guard: no other queued or running run of #1456. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. No open PR and no existing spec cover course or term fees (searched `.ai/specs`, `implemented/`, backlog, brief). The closest specs are the club payments spec, the parity payments spec and the E26 section sign-up spec; the research benchmark mentions semester fees and instalments.
3. A read-only subagent mapped `payments` (fees, charges, generator, idempotency index, payment paths, refunds, settings), `groups` (seasons only for teams, memberships with `valid_to`), `activities` (occurrences, 16-week horizon), `enrolment` (E26 form, accept sheet rule) and the public prices service. Feature ids and the daily job were rechecked by hand; the spec's first draft named feature ids that do not exist and was corrected to `payments.view` / `payments.manage`.
4. Wrote the spec (four phases) and its changelog file.
5. A fresh-context subagent reviewed the spec (scope, facts, money formulas, `period_label` consumers); its findings were applied (see Decisions).

## Decisions

- A course is the fee period `course` on `payments_fees`, not a new record. It reuses the generation record and its undo, the unique index (org, fee, person, period label) as the last idempotency guard, and every payment path.
- The term is the fee's `valid_from`/`valid_to`, because class groups have no season.
- A late joiner pays pro rata by the planned sessions left, capped at N. A leaver's settlement is only a proposal that the treasurer confirms; money never leaves automatically.
- The issue asked for the leave rule as a club setting with default none, so it is `payments_settings.course_leave_rule`.
- Review findings applied (all three critical ones were confirmed in the code first):
  - the course issue is its own read, plan and command (DD-CF08), with generation `kind = 'course'`. A course branch in the monthly generator would re-plan issued course charges, because the existing-charge read covers only the month and `one_off`. The unique index would then roll back the whole run. The branch would also miss terms that start next month, and a daily course pass would mark the month as generated before `generation_day`.
  - on-time participants pay the full price; a late joiner pays by sessions left over sessions in the term;
  - a new `activities.plannedSessionCount` read counts sessions past the 16-week horizon;
  - the settlement uses the net charged amount and its stored basis, and issues a `course-settlement` charge when less was paid than owed;
  - instalment parts are floored per part and the last takes the remainder;
  - the public price is shown until `valid_to`;
  - every `period_label` consumer is named in phase 1;
  - a split of phase 4 is raised as Q-CF12, with the recommendation to keep it here because the issue asks for leavers in this spec.
- The spec stays Draft with pending Open Questions (repository convention for spec stories: the owner's decision session answers them); the PR opens ready, like #1419.

## Files changed

- `.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md` (new)
- `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-11-initial-draft.md` (new)
- `.ai/runs/2026-12-11-issue-1456-course-fees-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check`: first run failed — `Q-CF11: Blocking? must be no, phase N or phases N, M` (escaped `\|` in the question text split the row); rewrote the text without pipes; passes.
- `yarn spec-changelogs:check`, `yarn glossary:check`: pass.

## Open problems / next steps

- The owner answers Q-CF01…Q-CF10 and gives the Ask First yes on Q-CF11. The spec then moves to `Ready for implementation`, and the phase stories are filed.
