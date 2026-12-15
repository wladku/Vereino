# Run: PR #1562 gate fix (secrets:check on a run log)

- **Trigger:** cezar `vereino-pr` run 225a593a; PR #1562 (issue #1553) carried `merge-train-failed`, the `gate` check failed.
- **Branch:** `feat/issue-1553-p-02-section-page-participation-requirements`, worked on a detached HEAD at its origin tip `e11dee18b`, pushed with `git push origin HEAD:<branch>`.

## Cause

Gate job 151179479411 (run 49145266867) passed generate, typecheck and lint, then failed:

```
[verify] secrets:check: yarn secrets:check
- .ai/runs/2026-12-13-issue-1553-pr-1562-ci-shard-7.md:32 [secret-assignment] "passw***
FAIL  secrets:check
```

The previous run's log quoted the test comment that `yarn guard` had flagged (a credential word, a colon and a quoted helper
name); `secrets:check` reads that quote as a hard-coded secret. No secret was involved.

## Steps

1. Duplicate guard: no other queued or running run for #1562.
2. Read the gate log; found the single failing step.
3. Reworded line 32 of the shard-7 run log to describe the flagged text instead of quoting it.
4. `origin/main` had not advanced past the PR head (`git rev-list --count HEAD..origin/main` = 0); no merge needed.
5. Updated lesson `secrets-check-sample-values-are-assembled` with this third recurrence and the rule that a run log
   paraphrases flagged text.

## Files changed

- `.ai/runs/2026-12-13-issue-1553-pr-1562-ci-shard-7.md` (one line reworded)
- `.ai/lessons/secrets-check-sample-values-are-assembled.md`
- this log

## Verification

- `yarn secrets:check`: `No secrets or real e-mail addresses found`.
- `yarn verify --from secrets:check`: `[verify] all 22 step(s) passed` (format, checks, test, test:scripts, build).
- `yarn guard`: `No blocking findings.`

## Open problems / next steps

- Docs-only change; no integration test is touched, so none was rerun.
- The same mistake has now been corrected three times; AGENTS.md says such a lesson should become a rule there. Left to
  the owner (a shared-file change outside this PR's scope).
