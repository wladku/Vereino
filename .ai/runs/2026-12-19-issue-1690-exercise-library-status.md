# Run — exercise library epic re-check (#1690)

- **Goal and trigger:** cezar task `2235567d-49c0-4eed-81a1-371aea852835` (workflow `vereino-issue`), skill `om-auto-fix-issue` with the repo override, asked to work on epic #1690 (E52, D-069).
- **Spec / issue / branch:** `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`; #1690; `docs/issue-1690-exercise-library-status`.

## Steps

1. Duplicate guard: no other queued or running run for #1690.
2. Read #1690 and its comments, the spec's phases, its changelog files and the licence check record `.ai/specs/research/2026-12-18-starter-base-sources.md`.
3. Checked delivery: phase 1 PR #1709, phase 2 PR #1725 (#1723), phase 3 PR #1735, phase 4 PR #1746 (#1736), phase 5 PR #1748 (#1738), all merged; the story issues #1723, #1736 and #1738 are closed. The wording fix #1743 (PR #1747) is merged too.
4. Result: NO_ACTION_NEEDED for code. The spec stays `In progress` on purpose (phase 5 changelog file, Q-EX16): it moves to `implemented/` only after the human reviews of the starter content (Q-EX15) and the legal item ⚠ L-EX3. None of these is agent work.

## Decisions

- No claim, no code change, no spec status change: setting `Implemented` before the reviews would contradict Q-EX16 and the review table of the licence check record.
- The issue's `merge-train-failed` label (added 2026-12-18T05:27Z, before PRs #1725…#1748 merged) belongs to the merge train; this run leaves it alone.

## Pending (owner and reviewers, not agents)

- Coaching review of the 60 football exercises: a licensed coach (UEFA C or higher) of a design-partner club.
- Review of the 30 swimming exercises: the swimming design partner's instructor.
- Review of the 20 general games: a licensed coach or instructor of a design-partner club.
- BR-EX5 (own words, nothing copied, programme named) for all three sets: a second reviewer.
- ⚠ L-EX3 (lawyer, batched list): blocks the production release of the starter base only; ⚠ L-EX1, L-EX2, L-EX4 block the release of sharing.

A reviewer's change goes into `packages/app/src/modules/training/data/starter/<discipline>.pl.json` in a PR; then `yarn mercato training starter-sync` raises the version of the changed rows. When all reviews and L-EX3 are recorded, a docs PR sets the spec `Implemented`, moves it to `.ai/specs/implemented/` (fixing the links in `AGENTS.md`, `packages/app/src/modules/training/README.md`, the research record and the outline attachments spec) and closes #1690.

## Commands and results

- `gh pr list --state all --search 1690`: #1689, #1695, #1709, #1719, #1725, #1735 merged; `gh issue view 1723|1736|1738`: closed.
- No code changed; `yarn verify` not run (log file only, covered by CI).
