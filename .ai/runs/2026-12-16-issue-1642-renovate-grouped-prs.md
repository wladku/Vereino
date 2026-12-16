# Run — #1642 Renovate grouped weekly PRs reach the Monday window

- **Trigger:** cezar run `4d792e05-2640-459a-b9f7-73a1d487eea5` (`vereino-issue`, label `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1642 (ENG-AC-12 Renovate half, S16.2, ADR-016); owner approval recorded on the issue 2026-12-16.
- **Branch:** `chore/issue-1642-renovate-grouped-weekly-prs`.

## Steps

1. Duplicate guard: no other queued or running run for #1642. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the Dependency Dashboard #731: about 45 branches "Awaiting Schedule", including the three groups; only one Renovate PR open. `config:recommended` brings `:prHourlyLimit2`, so each Monday window (`before 6am on monday`) opens only a few single-package PRs.
3. Changed `renovate.json`: `prHourlyLimit: 0`; `prPriority: 5` on the three group rules; reasons in the descriptions. Schedule, `minimumReleaseAge`, `automerge: false` and the P1/P2 rules unchanged. `prConcurrentLimit` (10 from `config:recommended`) still caps open PRs, and the priority puts the groups first under that cap.
4. Validation (outside the worktree, temp dir under `$HOME/tmp`):
   - `npx --yes --package renovate renovate-config-validator` → `INFO: Validating renovate.json` / `INFO: Config validated successfully against 1 file(s)`.
5. Added the spec changelog file `2026-12-16-issue-1642-renovate-grouped-prs.md`.

## Decisions

- Dropped the hourly limit rather than raising it: the window is one short weekly slot, and the concurrent limit already bounds the PR count.
- `prPriority` on the groups as well, so the groups open first even if the concurrent limit is reached.

## Open / next

- The next Monday run (2026-12-21, before 06:00 Europe/Warsaw) must open at least one grouped PR; tick the Renovate half of ENG-AC-12 in a follow-up once one merges.
- Gate: `yarn verify` → `[verify] all 27 step(s) passed`; `yarn guard` → `No blocking findings.`
