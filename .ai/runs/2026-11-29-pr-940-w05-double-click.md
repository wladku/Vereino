# Run: PR #940 — fix the merge-train failure in integration shard 2/8 (TEST-W05)

- **Goal and trigger**: cezar task (om-auto-fix-pr) — PR #940 (issue #938) carried `merge-train-failed`; required checks `integration` and `integration (shard 2/8)` of run 46256038986 concluded FAILURE. Read the shard log, decide flake or real, fix on the PR branch without rewriting history.
- **Issue / PR / branch**: #938 / #940 / `fix/issue-938-superadmin-dashboard-403` (detached HEAD at its origin tip, pushed with `git push origin HEAD:fix/issue-938-superadmin-dashboard-403`).

## Steps

1. Shard 2 log: 22 tests passed, one failed on both attempts — `TEST-W05-member-calendar-range.spec.ts:69`, `getByTestId('calendar-item').filter({ hasText: 'Trening Żaków W05' })` expected 1, received 0, right after two `club-calendar-previous` clicks.
2. The PR does not touch the calendar (`git diff --stat origin/main...` lists dashboard widgets, `@vereino/ui` `forbidden-read`, ISSUE-938, J-001). The previous run of this branch passed shard 2.
3. Root cause: the arrow is a `<Link replace>` whose `href` is computed from the shown day (`packages/ui/src/member/calendar-range-switch.tsx:99`). The test clicked it twice without waiting, so the second click could reuse the old `href`: both clicks open day +1 (empty), never the training's Tuesday. A test race, not a product defect.
4. Fix: after each click, assert `data-date` (+1, then Tuesday) before the next click. No assertion removed. Lesson `repeated-clicks-on-a-state-derived-link-wait-for-the-new-page`.
5. `origin/main` was already merged into the PR head (`git merge origin/main` → "Already up to date").

## Commands and results

- `yarn test:integration:vereino --filter TEST-W05` (local, with the fix): `1 passed (1.3m)`, the test itself 13.0 s.
- `yarn lessons:check`: valid.

## Open problems / next steps

- Shard 6/8 also failed in earlier runs on this branch and on `merge-train/batch` (runs 46251748959, 46236795021, 46230720120); not part of this failure, not investigated here.
