# Run: A01 threshold, D-061 weekly count, calendar feed spec close-out (#2148)

- **Trigger:** cezar run `be69e664-b82b-4eb2-a40d-3587f383b588`, label `cezar` on issue #2148 (owner-filed, three owner decisions of 2026-12-30; the owner approved the edits of the protected brief in the issue).
- **Branch:** `docs/issue-2148-a01-threshold-d061-calendar-closeout`
- **Dependencies:** #2132 (PR #2142) and #2137 (PR #2155) merged before the run started.
- **Duplicate guard:** no other queued or running run for #2148.

## Steps

1. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. **A01 threshold:** recorded in the product brief (Problems summary and the A01 row, which said "No threshold is set") and in `docs/ops/clubs.md` after *How many declared in Vereino*.
   Checked the counts against the threshold in `activities/lib/declaration-share.ts` and `activities/lib/policy.ts`: no count shows it exactly. The declaration share counts answers per participant and session (not families) and by declaration kind (not activity type); the activation report counts families' accounts, not answers. Named the nearest count: the invited group's `confirm` share over the 28 days from the send, next to `invited` of `people invitations status`. No code changed.
3. **D-061 weekly count:** one week of use = at least one attendance record and one payment record per club in that week. Added to *Decision*, closed the "Weekly count" row of *Not decided here* (threshold and window unchanged; nearest source named: the operator usage statistics of D-060), updated the front-matter status and *Applied in*; the brief's Goals, Kill criteria and D61 row follow.
4. **Calendar feed spec:** `git mv` to `.ai/specs/implemented/`, `Status: Implemented` with "production waits for L-CF1/L-CF2; TEST-CF08 open"; AC-CF01 stays unticked and names G-18; changelog file `2026-12-31-issue-2148-close-out.md`; relative links inside the spec gained one `../`; links fixed in `AGENTS.md`, `packages/app/.env.example` (comment), `docs/ops/calendar-feeds.md`, `docs/compliance/legal-verification.md`, the club management spec. Run logs, analyses and older changelog entries are history and keep the old path.
5. TEST-CF08 tracked in the G-18 instance switch row of `docs/ops/go-live.md` (calendar feeds: the owner turns the switch on after TEST-CF08 passes).

## Decisions

- The D-061 "where it is read from" half of the row: the owner set only the count; the record names the nearest existing source (D-060 daily usage rows) as a pointer, not a decision.
- `docs/ops/go-live.md` "Who turns it on" column carries TEST-CF08, so no new gate id was added.

## Validation

- `yarn verify`: all 28 steps passed (exit 0; lint warnings only, in untouched files).
- `yarn guard`: no blocking findings; one warning, `AGENTS.md` changed (only the moved spec path in the D-024 exception list).
- No integration test added or edited (docs only).

## Open problems / next steps

- TEST-CF08 (owner, staging) and L-CF1/L-CF2 (lawyer) before `VEREINO_CALENDAR_FEEDS` goes on in production.
