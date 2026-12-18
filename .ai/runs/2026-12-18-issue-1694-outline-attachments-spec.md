# Run: PR #1712 — merge-train-failed, refresh from `main` (issue #1694)

- **Trigger:** cezar `vereino-pr` run (task de8e7cff), PR #1712 labelled `merge-train-failed` (`merge-train/verdict` = failure: "broke a batch on its own: push a new commit").
- **Issue / PR / branch:** #1694 / #1712 / `docs/issue-1694-outline-attachments-spec` (detached HEAD at `origin/docs/issue-1694-outline-attachments-spec`, pushed with `git push origin HEAD:docs/issue-1694-outline-attachments-spec`).
- **Skills:** `om-auto-fix-pr` (repo override: not a fork head; decisions only from maintainers).

## Steps

1. Duplicate guard: no other queued or running run for #1712 or #1694.
2. Read the failed batch commit `3417a6561` (batch #1712 on base `aeb278a1c`): the only failure is integration shard 3/10, `TEST-PL08 seed-pilot seeds a near away match the test parent can be shown lifts on` (also failed on retry):
   ```
   - "status": "unchanged",
   + "status": "refreshed",
     at TEST-PL08-pilot-seed-lifts.spec.ts:178
   ```
   The second `--refresh` created two `Attendance` rows. The same test failed on #1722 (CI failure ledger #410), so the failure comes from `main` (#1703), not from this docs-only diff.
3. Root cause traced in `club_core/lib/pilot-seed/refresh.ts`: absences go to the "next session" picked from the facts gathered before the steps run. On days when the same plan adds a one-off training for tomorrow, the second refresh sees that training as the next session and declares two more absences. The outcome depends on the weekday. Filed as #1724 (out of scope for a spec PR).
4. Merged `origin/main` into the PR (no conflict). Checked that the training changes on `main` (exercise library phase 1, #1709) are already covered by the spec's sources (E52 touches `parts`, not `files`); no spec change needed.

## Decisions

- `main` is merged in because the run was asked to do so and the train needs a new commit. TEST-PL08 is not fixed here: one task = one PR. While #1724 is open, a batch that holds this PR may fail again on the same weekday-dependent test.

## Results

See the PR comment of this run for the check results.

## Next steps

- Fix #1724, then the train can take #1712 again.
