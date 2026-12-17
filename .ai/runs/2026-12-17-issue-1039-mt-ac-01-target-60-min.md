# Run log — #1039 MT-AC-01 target becomes p50 ≤ 60 min

- **Goal and trigger:** cezar run `8b3704d1` (workflow `vereino-issue`, `issue.labeled` on #1039). Carry out the owner decision of 2026-12-17 on #1039: docs only, no CI or runner change.
- **Spec / issue / branch:** `.ai/specs/2026-11-18-merge-throughput.md` (MT-AC-01), #1039, `docs/issue-1039-mt-ac-01-target-60-min`.

## Steps

1. Duplicate guard: no other queued or running run for #1039. Claimed #1039 (assignee, `in-progress`, 🤖 claim comment).
2. Spec: north star, Phase 1 exit and MT-AC-01 now say CI p50 ≤ 60 min. MT-AC-01 ticked with the owner's 2026-12-17 measurement (10 latest successful PR runs: 42, 47, 50, 52, 52, 55, 99, 136, 137, 155 min, `updatedAt − startedAt`, p50 53.5 min), the reason (the batch train merged 25 PRs in 24 hours; hybrid runner split #1385) and the re-open trigger (more than 10 open PRs waiting for the train for a full day, or p50 above 60 min). The 2026-12-09 self-hosted attempt is summarised in the history.
3. Changelog file `.ai/specs/changelog/2026-11-18-merge-throughput/2026-12-17-issue-1039-target-60-min.md`.
4. `docs/ops/ci-runners.md`: *Evidence* names the MT-AC-01 target (60 min) and the re-open trigger next to the #834 target; the *Capacity* sentence that said a lone run "could not meet MT-AC-01" now says it referred to the 30-minute target of the time.

## Decisions

- The measurement is the owner's (recorded on #1039); the run copies it rather than re-measuring.
- The spec's status line is unchanged (AGENTS.md *Spec status line*): the spec still has open ops items (REQ-MT05, half of REQ-MT06), so it stays `In progress`.
- The #834 evidence target in `docs/ops/ci-runners.md` (median 30 min, job wait under 1 min) is the runner switch's own check and stays; the MT-AC-01 target is named beside it.

## Files changed

- `.ai/specs/2026-11-18-merge-throughput.md`
- `.ai/specs/changelog/2026-11-18-merge-throughput/2026-12-17-issue-1039-target-60-min.md`
- `docs/ops/ci-runners.md`
- this run log

## Commands and results

`yarn spec-changelogs:check`, `lessons:check`, `ci-runners:check`, `secrets:check`, `spec-questions:check`, `format:check` (0 unformatted) and `yarn guard` (no blocking findings) all passed. Docs only, so no unit or integration test changes; CI runs the full `yarn verify`.

## Merge-train failure (cezar run `12e7210c`, workflow `vereino-pr`)

- The solo train batch `835f89d7` (base `938d536a`, run 49995464367) failed integration shard 6/9 on `TEST-PW02-password-forms.spec.ts:74`: "Profile updated." never showed after saving the change-password form; the retry was sent to `/login` through `/api/auth/session/refresh`. The train set `merge-train/verdict` = failure on head `c5058e3b`.
- Classification: flake, not caused by this PR. The PR changes docs only, and the `main` push run 49980967234 on the same base `938d536a` passed shard 6/9 with identical code. Locally, `yarn test:integration:vereino --filter TEST-PW02` on head `c5058e3b`: `1 passed (2.0m)`. TEST-PW02 did not fail in the last other failed `main`/train runs (49900316198, 49926843710, 49900349907).
- `main` had not advanced (`git merge origin/main`: already up to date). This log entry is the new commit the train needs to retry the PR; no code or test change.

## Open problems / next steps

- None for #1039; the PR closes it. A future re-open follows the trigger in MT-AC-01.
