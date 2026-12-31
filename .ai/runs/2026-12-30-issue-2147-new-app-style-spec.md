# Run: #2147 spec for the new app style in phases (from PR #2088)

- **Trigger:** cezar `vereino-issue` run `b8ddf462-b65e-4a23-9f31-9e864717cb8e`, issue labelled `cezar` (2026-12-30).
- **Issue:** #2147 (opened by the owner). Owner decision of 2026-12-30 on PR #2088: specification first, appearance only,
  nothing built before approval; PR #2088 stays a draft and its branch is not touched.
- **Branch:** `docs/issue-2147-new-app-style-phases`.
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md` (Status Draft).

## Steps

1. Duplicate guard: no other queued or running run for #2147. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the proposal on `origin/docs/propozycja-stylu` (`docs/ux-concept/visual-refresh/` README and screens, read
   with `git show`, nothing checked out or pushed), the owner's review comment and decision on PR #2088,
   `docs/ux-concept/tokens.md`, `references.md` (the 2026-10-27 "Open Mercato look unchanged" decision) and D-033.
3. Two research subagents (read-only): one extracted the proposal's values and compared them with the tokens, giving
   the conflict list and where the three review points sit in the files; the other mapped each proposal screen to its
   route, page and component files, the dark-mode mechanism, the fonts, the appearance tests and the gating patterns.
4. Checked against the code which proposal elements are already behaviour: charge selection (`ClubPaymentsPage`),
   the day range (`calendar-range.ts`) and coach booking exist. A bulk "everyone present" action does not exist, so it
   became LQ-04.
5. Wrote the spec with the om-spec-writing structure and the repo template. Computed the contrast of the new token
   pairs (WCAG relative luminance). That showed the first child palette failed 3:1 in dark, so the dark tints were
   added and the palette cut to five non-yellow, non-green, non-red hues.
6. Fresh-context staff-engineer review of the spec (subagent): 3 critical, 5 high, 5 medium and 4 low findings. All were checked against the code and applied. Calendar, guardian counts and cash undo are restated as restyles, with the new parts in LQ-10…LQ-15. The discipline drawings became LQ-09, leaving one neutral drawing. The scope moved to `<html>` through a `src/proxy.ts` header (portalled dialogs, `:root`-derived tokens, dark mode). A warning-use inventory makes "one yellow" enforceable. REQ-VS08 now names its test-assertion exception.
7. Checks: `scripts/check-spec-questions.mjs`, `scripts/check-spec-changelogs.mjs`, `yarn verify`, `yarn guard`.

## Decisions

- Kept the issue's own instruction ("Open questions for the owner with a recommended answer each, status Draft")
  instead of the autonomous-mode "Resolved assumptions" block of om-spec-writing: the issue wins, and nothing is built
  before approval anyway.
- The fonts are Ask First (Q-VS01). Superseding the 2026-10-27 "Open Mercato look unchanged" decision is asked
  explicitly (Q-VS02), as SDLC.md's protected-decision rule requires.
- Status colours, focus and selection keep the accepted tokens (D-033 §1, §6); the proposal's accent focus, accent
  selection and fixed white header text are rejected with reasons (DD-VS04, DD-VS06, DD-VS12).
- One instance switch with production `off` until whole surfaces are done (DD-VS07, DD-VS08). That is how the spec
  ships without half-changed screens. A fifth phase removes the old look.
- The three preschool screens are in the private Enterprise package, so they are out of this repository's scope.

## Files changed

- `.ai/specs/2026-12-30-vereino-new-app-style.md` (new)
- `.ai/specs/changelog/2026-12-30-vereino-new-app-style/2026-12-30-initial-draft.md` (new)
- `.ai/runs/2026-12-30-issue-2147-new-app-style-spec.md` (this log)

## Commands and results

- `node scripts/check-spec-questions.mjs`: "Spec Open Questions are valid".
- `node scripts/check-spec-changelogs.mjs`: "Spec changelogs are valid".
- `yarn verify`: see the PR body for the result.
- No integration test: docs only.

## Open problems / next steps

- The owner answers Q-VS01…Q-VS07 on the spec PR. After approval: a superseding decision record (D-074), status
  `Ready for implementation`, phase stories, and (Q-VS07) one triage issue per later question LQ-01…LQ-15.
- The mockup corrections of DD-VS11 can be made on PR #2088 by its author; this run did not push there.
