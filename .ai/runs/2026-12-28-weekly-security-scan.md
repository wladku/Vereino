# Weekly scan of staging and of the Docker images

- **Date:** 2026-12-28
- **Agent / tool:** Claude Code (Opus 5.6)
- **Trigger:** the owner, after a comparison of outside security tools for the hosting ("Przygotuj PR")
- **Spec / issue / branch:** engineering standards S14.1, S16.3; branch `ci/weekly-staging-and-image-scan`
- **Status:** completed

## Goal

Check every week what no other check sees: the running staging and the finished Docker images.

## Steps

1. Read `security.yml`, `deploy.yml`, S14 and S16, and the runner guard.
2. Wrote the workflow, the ZAP plan, the report converter with its tests, and the runbook.
3. Ran the ZAP plan against staging and Grype against two base images on the owner's machine.

## Decisions

- Findings only in code scanning — logs and artifacts of a public repository are public.
- ZAP through its automation plan instead of `zaproxy/action-baseline` — that action opens a public issue with the findings.
- Grype instead of Snyk Container — it needs no token in the repository.
- Passive scan, no form submission, no sign-in, demo club only — staging also holds clubs that coaches try out.
- Not a required check — findings are triaged under S16.3.

## Files changed

- `.github/workflows/security-scan.yml`, `.github/zap/staging-baseline.yaml` (new)
- `scripts/zap-sarif.mjs`, `packages/app/scripts/__tests__/zap-sarif.test.mjs` (new)
- `docs/ops/security-scans.md` (new), the standards spec (S14.1, schedule table) and its changelog

## Commands and results

- `node --test … zap-sarif.test.mjs`: 5 passed, 100 % coverage of the script.
- ZAP plan against staging: succeeded in under two minutes; converted by the script without an error.
- Grype on the pinned base images: ran and wrote SARIF.
- `actionlint`, `ci-runners:check`, `secrets:check`, `spec-changelogs:check`, `dockerfiles:check`: passed.
- Not run locally: the full `yarn verify`, the build of the app image, and the upload to code scanning.

## Merge train failure (2026-12-29)

The train marked the PR `merge-train-failed` (`merge-train/verdict` failure on head `497871bb`). Batch run 52397242723 failed only in `integration (shard 4/12)`, and no test in it failed: `73 passed (50.0m)`, `4 did not run`, then `Timed out waiting 3000s for the test suite to run` (the Playwright 50-minute cap). The PR touches no app code or integration test.

Cause: slow runners at that hour, not the PR. `main` run 52397161499 on `8b5dab768` (docs-only on top of the green `c8fd466d5`) hit the same cap in shards 1, 2, 3, 4 and 5 (62–72 job minutes; shard 4 `45 passed (50.0m)`, `32 did not run`). The green `main` run 52375999004 a little earlier ran the same 77 shard-4 tests in 31.7 minutes. Several PR runs started between 22:26 and 01:00 failed the same way. Same symptom as #1868 (closed), but without a stale shard plan behind it.

Action: merged `main` into the branch (no conflict) and pushed this new commit, so the train tries the PR again. Nothing in the PR changed.

## Open problems

- The workflow can run only from `main`, so its first real run is after the merge.
- If shards keep hitting the 50-minute cap on `main`, reopen #1868 or file a new CI issue.

## Next steps

- Start the workflow once by hand after the merge and triage the first findings.

## Lessons recorded

none
