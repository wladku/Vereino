# Run: #1772 calendar subscription feed spec — owner decision applied, status Ready

- **Trigger:** cezar `vereino-pr` run for PR #1804 (skill `om-auto-fix-pr`), 2026-12-20; cezar task `754929fe-48e1-4da5-9c57-7c332f2a06cf`.
- **Issue / spec:** #1772 (epic #1771, E56-S01). Spec `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md`.
- **Branch:** `docs/issue-1772-calendar-feed-spec-ready` (from `main` `c102c95fe`).
- **Goal:** apply the owner decision comment of 2026-12-20 on PR #1804 to the spec and set it to `Ready for implementation`. Docs only.

## Steps

1. Duplicate guard: no earlier queued or running run for #1804.
2. Read the owner decision comment on PR #1804 (author_association `OWNER`).
3. Found that PR #1804 was already squash-merged (2026-12-20 12:08, commit `4df037761`); the owner comment came after the merge (19:17). A push to the merged PR's branch `docs/issue-1772-calendar-subscription-feed-spec` would never reach `main`, so the update goes on a new branch from `main` and a new PR that references #1804. The spec on `main` is identical to the PR head.
4. Edited the spec: status line `Ready for implementation` with the decision reference; intro note; Ask First markers (system scope, route contracts, S8.6 deviation, migration, `AGENTS.md` exception wording) marked approved; Q-CF13 note in *Users*; phase 1 dependency; lawyer items note that they gate only the production switch; Final Compliance Report row and verdict; every Open Questions row `Resolved 2026-12-20`.
5. Added the changelog file `2026-12-20-owner-decision-ready.md`.

## Decisions

- The `AGENTS.md` exception text itself is not added here: the spec says the phase 1 PR adds it together with the code it permits, and the owner approved the wording.
- L-CF1…L-CF3 stay open in `docs/compliance/legal-verification.md`; no change there.

## Files changed

- `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md`
- `.ai/specs/changelog/2026-12-19-vereino-calendar-subscription-feed/2026-12-20-owner-decision-ready.md`
- `.ai/runs/2026-12-20-issue-1772-calendar-feed-spec-ready.md`

## Commands and results

- `yarn spec-questions:check` — "Spec Open Questions are valid".
- `yarn spec-changelogs:check` — "Spec changelogs are valid".
- `yarn verify` — "[verify] all 28 step(s) passed".

## Next steps

- Phase 1 as stories (owner: "then phase 1 as stories; phase 2 after phase 1").
- Production switch after the lawyer answers L-CF1 and L-CF2.
