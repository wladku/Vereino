# Re-check of #747 (default super-administrator, password policy)

- **Date:** 2026-11-29
- **Agent / tool:** Claude Code (Opus 5.5), `om-auto-fix-issue` with the repo-local override, Cezar run da172220
- **Trigger:** issue #747 queued again in Cezar
- **Spec / issue / branch:** no spec; #747; `docs/issue-747-recheck`
- **Status:** nothing left for an agent; acceptance criterion 1 waits for the owner

## Goal

Pick up #747 and finish whatever is still open.

## Steps

1. Read #747 and its comments: the earlier run 46622e17 claimed it, opened PR #781 and released the claim on
   2026-11-25. Its last comment leaves acceptance criterion 1 (check staging and production for `@acme.com` and
   derived demo accounts) to the owner.
2. Checked PR #781: merged 2026-11-25T22:53Z, every check green.
3. Checked `origin/main` (44bdc46a): `docs/ops/deploy.md` has the `OM_INIT_SUPERADMIN_*` variables, the first-deploy
   steps and the *Default account check* section; `docs/compliance/asvs-requirements.md` rows V6.2.1 and V6.3.2
   carry the #747 evidence, and V6.3.2 stays `partial` until the owner records the staging/production check.
   Follow-up #779 (app-owned password check) is closed.
4. Did not claim the issue: no agent work remains, and the open criterion needs a Railway shell on staging and
   production, which an agent run may not touch (Guard: production).

## Decisions

- No code or docs change. The issue stays open for the owner's check; closing it is the owner's call after the
  result is recorded on the issue.

## Files changed

- `.ai/runs/2026-11-29-issue-747-recheck.md` (this log)

## Commands and results

- `gh pr view 781` → `MERGED`, all checks `SUCCESS`
- `git grep … origin/main -- docs/ops/deploy.md docs/compliance/asvs-requirements.md` → sections and rows present
- `gh issue view 779` → `CLOSED`

## Open problems / next steps

- Owner: run the *Default account check* in `docs/ops/deploy.md` from a Railway shell on staging and production,
  record the result on #747 (without real e-mails), set ASVS V6.3.2 to `met`, then close #747.
