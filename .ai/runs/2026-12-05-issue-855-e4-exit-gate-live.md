# Run: issue #855 — phase E4 exit gate live (stopped: no Railway access)

- **Trigger:** cezar `vereino-issue` run `1e59b8c8-cc77-4752-9bdb-5624658af0f0`, label event on #855, 2026-12-05T20:32Z.
- **Issue / spec:** #855; `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` ENG-AC-08…10, ENG-TEST-08…13.
- **Branch:** `docs/issue-855-e4-exit-gate-live` (local only, not pushed).

## Steps
1. Duplicate guard: only this run for #855.
2. Read the issue and owner decisions (2026-11-27, 2026-12-05): staging only, night window 01:00–05:00 Europe/Warsaw, an agent may stop the staging DB and Redis, never production; stop and name the missing access if Railway access is missing.
3. Checked access on the build host: no `railway` CLI, no `~/.railway`, no `RAILWAY_*` token in the environment, no Railway secret in the repository's Actions secrets. Staging `/api/healthz` answers 200.
4. Stopped before any test (and outside the night window: 21:33 CET). Posted the access request on #855 (comment 7444921094) and set `blocked`. No claim was taken.

## Decisions
- ENG-TEST-11 (read-only headers smoke) not run on its own: the owner tied every test to the night window, and a partial run would not close any ENG-AC.
- No PR: the run changed no repository file other than this log.

## Open problems / next steps
- Owner grants: a Railway project token for `staging`; alert evidence (uptime monitor read key or confirmed alert times); location and read-only credentials of staging's off-site dump, plus a way to decrypt without the age key on a host.
- ENG-AC-08 needs a production deploy, which this owner decision excludes.
- Then re-label `cezar`; the next run works in the 01:00–05:00 window.
