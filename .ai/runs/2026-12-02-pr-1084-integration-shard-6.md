# Run: PR #1084 — integration (shard 6/9) red

- **Goal and trigger:** cezar `vereino-pr` run (2026-12-02): PR #1084 (issue #1053) had the required checks
  `integration` and `integration (shard 6/9)` red; read the CI log, fix the cause, push to the PR branch.
- **Branch:** `fix/issue-1053-enrolment-invite-stored-email`, worked on a detached HEAD at its origin tip (09f04ec8),
  pushed with `git push origin HEAD:fix/issue-1053-enrolment-invite-stored-email`.

## Steps

1. Duplicate guard: no earlier queued/running run for PR 1084.
2. CI log (run 46877660889, job 143470329094): 53 passed, 1 failed — `TEST-O14 the library tenant is no club and a
   deleted club leaves no row in it`, both attempts. `yarn mercato club_core delete-club --dry-run` refused:
   `delete-club / tables_not_covered`. The `.tsx` bootstrap error in the same stderr is a logged side error, not the
   refusal.
3. The PR's diff touches no table, and `main` (f8aa814f, the PR's base) was green with O14 in shard 6. Diffing the
   shard's file lists: the new spec `ISSUE-1053-reused-person-invitation` reshuffled the shards, and shard 6 now also
   holds `foundation/TEST-F07-token-links`.
4. Root cause: TEST-F07's token-link probe (`_fixtures/token-link-probe/probe.mjs`) creates `qa_probe_single_links`
   and `qa_probe_until_expiry_links`, both with `tenant_id`, and nothing dropped them. Shards share one database, so
   every later `export-club`/`delete-club` in the shard finds tenant tables no club-tables list covers.
5. Fix: TEST-F07 drops both probe tables in its `finally` (before the club cleanup). A test-only change; no product
   code, no migration, no contract.
6. Lesson `catalogue-checks-meet-run-time-tables` extended with this second case and the rule (a test that creates a
   tenant table drops it; `tables_not_covered` in CI → look for an earlier spec of the shard that created a table).

## Decisions

- Fix the leaking test rather than add the probe tables to a club-tables list: they are QA-only and must not appear in
  product lists.
- No base merge needed: `origin/main` is still the PR's merge base (f8aa814f).

## Files changed

- `packages/app/.ai/qa/tests/foundation/TEST-F07-token-links.spec.ts`
- `.ai/lessons/catalogue-checks-meet-run-time-tables.md`
- `.ai/runs/2026-12-02-pr-1084-integration-shard-6.md`

## Commands and results

- `yarn lessons:check` — valid.
- `npx prettier --check` on the changed spec — clean after `--write`.
- `yarn test:integration:vereino --filter TEST-F07` — 1 passed (1.3m).
- `yarn test:integration:vereino --filter TEST-O14` — 1 passed (1.6m).
- `yarn typecheck:qa`, `yarn qa-texts:check`, `yarn format:check` — pass.
- `yarn guard` — no blocking findings.
- The interaction itself (F07 before O14 in one database) is not reproduced locally: the runner takes one id per run
  and starts a fresh database each time; CI's shard 6 is the proof.

## Open problems / next steps

- CI on the pushed commit decides; the merge train merges, not this run.
