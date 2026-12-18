# Run: issue #1690 — record the owner decisions Q-EX08 and Q-EX15 in the exercise library spec

- **Trigger:** cezar `quick-task` run (`e9e76fc0`), at the owner's request: a docs-only spec update after the owner's `## Owner decision` comment on #1690 (2026-12-17 21:19 UTC).
- **Issue / spec / branch:** #1690 / `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` / `docs/issue-1690-exercise-library-decisions` (from `origin/main` d5568bbdb).

## Steps

1. Duplicate guard: the only queued or running run for 1690 was this one.
2. Read the comments on #1690: `## Default applied` (Q-EX01…Q-EX07, Q-EX09, Q-EX14, Q-EX16 as recommended; Ask First Q-EX10…Q-EX13 approved) and `## Owner decision` (Q-EX08, Q-EX15 as recommended). Both are by the owner account.
3. Read the spec on `main`: every Open Question was still `pending`, the compliance check failed and the status was `Draft`. The phase 1 PR #1709 (open) records the defaults applied in the same rows.
4. Updated the spec: Q-EX08 and Q-EX15 answered; the defaults applied and the Ask First approvals recorded with the same wording as #1709; the compliance check and the verdict now pass; status → `Ready for implementation`; phase 4 and phase 5 name the Q-EX15 reviewers.
5. Added the changelog file `2026-12-17-issue-1690-owner-decision-q-ex08-q-ex15.md`.

## Decisions

- Recorded the defaults applied too, not only Q-EX08 and Q-EX15: otherwise the readiness check would still fail on `main` while #1709 is open. The rows use #1709's exact wording, so the conflict it gets after this PR merges resolves by keeping its own status line (`In progress`) and this PR's Q-EX08/Q-EX15 rows.
- Status `Ready for implementation`, not `In progress`: no phase has landed on `main` yet; #1709 moves it to `In progress`.

## Commands and results

- `node ./scripts/check-spec-changelogs.mjs` → `Spec changelogs are valid`.
- `git diff --check` → clean.
- `node ./scripts/guard.mjs` (`yarn guard`) → `No blocking findings.`

## Files changed

- `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`
- `.ai/specs/changelog/2026-12-17-vereino-exercise-library-for-outlines/2026-12-17-issue-1690-owner-decision-q-ex08-q-ex15.md`
- this run log

## Open problems / next steps

- Resolved: #1709 merged first, so this PR got the conflict instead (follow-up run, om-auto-fix-pr, 2026-12-17). Merged `main` in (no rebase, no force-push): kept `main`'s `In progress` status line with its last sentence now naming the owner decision, took this PR's Q-EX08/Q-EX15 rows, and changed the changelog row from "status → Ready for implementation" to "the status stays `In progress`".
- ⚠ L-EX2 (the lawyer's wording of the new terms) still before the production release of phase 3.
