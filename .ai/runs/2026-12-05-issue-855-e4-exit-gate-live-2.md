# Run: #855 phase E4 exit gate on staging (second attempt)

- **Trigger:** cezar `vereino-issue` run `b012ce69`, issue #855 relabelled `cezar` after the owner granted Railway access
  (owner comment 2026-12-05 21:00Z).
- **Spec:** `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` (ENG-AC-08…10, ENG-TEST-08…13).
- **Branch:** `docs/issue-855-phase-e4-exit-gate-live` (local only, not pushed).
- **Result:** stopped before any disruptive test — the Railway token on the build host is rejected by Railway.

## Steps

1. Duplicate guard: the only other #855 run (`1e59b8c8`) is `done`; continued.
2. Claimed #855 (assignee, `in-progress`, claim comment 7445328420).
3. Installed `@railway/cli` 5.77.2 in the user's npm prefix.
4. Railway access check with `~/.config/vereino/railway-staging.env` (`RAILWAY_TOKEN`, 51 characters, prefix
   `rlwy_proj_`, no quotes, whitespace or CR):
   - `railway status` → `Invalid RAILWAY_TOKEN. Please check that it is valid and has access to the resource you're trying to use.`
   - `railway whoami` with the value as `RAILWAY_API_TOKEN` → `Unauthorized. Please check that your RAILWAY_TOKEN is valid …`
   - GraphQL `query { projectToken { projectId environmentId } }` on `backboard.railway.com` and
     `backboard.railway.app`, header `Project-Access-Token` and `Authorization: Bearer` →
     `"Project Token not found"`; `query { me { name } }` with Bearer → `"Not Authorized"`.
5. ENG-TEST-11 (needs no Railway access, changes nothing), 2026-12-05T21:04Z:
   `node scripts/smoke.mjs https://app.staging.vereino.org` →
   `PASS health` (200), `PASS sign-in page`, `PASS security headers` (CSP, Referrer-Policy, X-Content-Type-Options,
   X-Frame-Options, Permissions-Policy `camera=(), microphone=(), geolocation=(), browsing-topics=()`,
   HSTS `max-age=63072000; includeSubDomains`), `SKIP no-store` (no `VEREINO_SMOKE_EMAIL`/`_PASSWORD` for staging);
   `smoke: passed`, exit 0.

## Decisions

- Stopped per the owner decision of 2026-12-05 ("if Railway access from the build host is missing, stop and say
  exactly which access the owner must grant"). Nothing was changed on staging; no age key pair was generated, since
  setting it as staging's backup recipient needs Railway access too.
- ENG-TEST-11 is only partly evidenced: the `no-store` check needs a staging smoke account without the staff second
  factor.

## Owner actions needed

1. Replace the token in `~wkuc/.config/vereino/railway-staging.env` with a working **project token of the `staging`
   environment** (Railway project → Settings → Tokens). The current value is refused as "Project Token not found":
   most likely truncated when copied, or revoked. Check it with
   `set -a; . ~/.config/vereino/railway-staging.env; set +a; railway status` (must print the project and `staging`).
2. Optional, for the ENG-TEST-11 `no-store` check: a staging account without the second factor, as
   `VEREINO_SMOKE_EMAIL` / `VEREINO_SMOKE_PASSWORD` in the same file.

## Files changed

- `.ai/runs/2026-12-05-issue-855-e4-exit-gate-live-2.md` (this log).

## Next steps

Relabel #855 `cezar` once `railway status` works; the next run does the disruptive tests in the 01:00–05:00
Europe/Warsaw window.
