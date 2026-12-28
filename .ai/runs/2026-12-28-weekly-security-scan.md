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

## Open problems

- The workflow can run only from `main`, so its first real run is after the merge.

## Next steps

- Start the workflow once by hand after the merge and triage the first findings.

## Lessons recorded

none
