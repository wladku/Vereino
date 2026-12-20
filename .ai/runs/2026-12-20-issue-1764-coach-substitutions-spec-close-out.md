# Run — close out the coach substitutions spec (#1764)

- **Goal and trigger:** cezar run `vereino-issue` for #1764 (E55-S04, epic #1758, gap analysis P5): tick the acceptance criteria of `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` with evidence, set the status and move the spec when Implemented.
- **Branch:** `docs/issue-1764-coach-substitutions-spec-close-out`. Docs only.

## Steps

1. Duplicate guard: one cancelled later run (25a89dac) for 1764; this run is the earliest live one. Claimed #1764 (assignee, `in-progress`, `🤖` comment).
2. Collected evidence: merged PRs #1591 (#1581, phase 1), #1587 (#1582, phase 2), #1588 (#1583, phase 3), follow-ups #1619 (#1607), #1622 (#1605), #1624 (#1592), #1660 (#1636); integration tests TEST-CS01…TEST-CS09 in `packages/app/.ai/qa/tests/activities/`, `ISSUE-1605`, `web_push/ISSUE-1636`; `activities/lib/club-tables.ts` lists both new tables; the isolation inventory has the cover request and coach correction routes.
3. Ticked AC-CS01…AC-CS07 and both general criteria with their evidence; status `Implemented` with the production gate L-CS01…L-CS03 (lawyer); verdict line extended; spec moved with `git mv`; links fixed in `docs/compliance/legal-verification.md` and the spec's earlier run logs (as the #1644 close-out did); changelog file added.

## Decisions

- Status `Implemented` rather than `In progress`: the lawyer items gate only the production release (owner decision 2026-12-13 on #1542), the precedent of the #1644 close-outs.
- AC-CS03 ticked although no integration test reads the 24-hour `activities.cover_still_open` notice: the job sends it and the once-only rule `coverStillOpenDue` is unit-tested; the gap is stated in the criterion's evidence and in the PR body.
- `.ai/analysis/2026-12-19-gap-analysis.md` names the spec by file name only (no path), so it was left unchanged.

## Files changed

- `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` (moved, status, criteria, verdict)
- `.ai/specs/changelog/2026-12-13-vereino-coach-substitutions-and-settlement/2026-12-20-issue-1764-close-out.md`
- `docs/compliance/legal-verification.md` and ten `.ai/runs/2026-12-1[3-6]-*` logs (link path only)
- this run log

## Commands and results

See the PR body (`yarn spec-changelogs:check`, `yarn spec-questions:check`, `yarn verify`).

## Open problems / next steps

- Optional follow-up: an integration oracle for the 24-hour `cover_still_open` notice (TEST-CS03 does not read it).
- L-CS01…L-CS03 stay on the batched lawyer list.
