# Run: issue #747 — default account check on staging

- **Trigger:** cezar run ae048017 (`vereino-issue` workflow), issue #747 labelled `cezar` after the owner's decision of 2026-12-05.
- **Issue:** #747 (E25, ASVS V6.3.2). Earlier runs: `2026-11-25-issue-747-default-super-admin-password.md` (PR #781), `2026-11-29-issue-747-recheck.md`.
- **Branch:** `fix/issue-747-default-super-admin-password-policy`.

## Goal

The owner's decision on #747 (2026-12-05): an agent runs the *Default account check* of `docs/ops/deploy.md` on
**staging** — sign-in attempts with the default super-administrator and weak passwords, and a read of the relevant
staging variables through the staging-scoped Railway token — printing no secret and changing nothing; records the
result on the issue. Production gets the same check at its first deploy; ASVS V6.3.2 becomes `met` only after both.

## Steps

1. Duplicate guard: no other queued or running run for #747. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `railway status` with the staging token: project `vereino`, environment `staging`, services `app`
   (`staging.vereino.org`), `worker`, `Postgres`, `Redis`.
3. `railway variables --service app|worker --environment staging --json`, filtered locally; only the names and the
   non-secret `OM_PASSWORD_*` values were printed:
   - app and worker: `OM_PASSWORD_MIN_LENGTH=12`, `OM_PASSWORD_REQUIRE_DIGIT=false`,
     `OM_PASSWORD_REQUIRE_SPECIAL=false`, `OM_PASSWORD_REQUIRE_UPPERCASE=false` — the policy of `deploy.md`.
   - no `OM_INIT_*` variable (super-administrator e-mail or password, demo users) on either service.
4. `POST https://staging.vereino.org/api/auth/login` (form body) for the users `superadmin`, `admin` and
   `employee` at the demo domain `acme.com`, each with four weak passwords (`secret`, and three of 8–10 characters of the
   `Password`/`Admin123!` kind): **12 × 401**, no 200, no second-factor answer, no 429.

## Decisions

- The sign-in answer is the same 401 for an unknown address and a wrong password (the platform's login route
  verifies a dummy hash), so the check proves that none of these accounts signs in with these passwords — not that no
  `@acme.com` row exists. Listing the users (`yarn mercato auth list-users`) needs a shell on the app service; the
  owner's decision named sign-in attempts and a variable read only, so no `railway ssh` was run.
- ASVS V6.3.2 stays `partial`: the owner set `met` only after production is checked too. The row's evidence now
  records the staging result.
- Kept to 12 attempts, under the platform's per-address (5/min) and per-IP (20/min) sign-in limits, so no address was
  locked.

## Commands and results

- `yarn verify` (first run): failed at `secrets:check` — `[secret:email] hard-coded secret or real e-mail address` on
  the new V6.3.2 text and this log, which spelled out the three demo addresses. Rewritten as user names at the demo
  domain; `yarn secrets:check` then passed and `yarn verify --from secrets:check` resumed.

## Files changed

- `docs/compliance/asvs-requirements.md` — row V6.3.2 evidence (staging checked, status unchanged).
- `.ai/runs/2026-12-05-issue-747-staging-default-account-check.md` — this log.

## Open problems / next steps

- Production: run the *Default account check* at its first deploy, record it on #747, then set V6.3.2 to `met`.
- Optional for the owner: run `yarn mercato auth list-users | grep -iE '@acme\.com|^[^|]*\| *(admin|employee)@'` from
  a staging shell to confirm no default row exists at all.
