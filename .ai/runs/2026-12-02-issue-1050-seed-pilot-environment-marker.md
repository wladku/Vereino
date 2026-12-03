# Run: #1050 — `seed-pilot` refuses a shell without an environment marker

- **Trigger:** cezar run `13b2ea17-0fbc-4513-b2e9-93d7c561f872` (workflow `vereino-issue`, `om-auto-fix-issue`), 2026-12-02.
- **Issue:** #1050 (owner-filed, from the security report #1032, A04). **Spec:** `.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md` (PL-REQ-02, PL-D02, Q-PL01).
- **Branch:** `fix/issue-1050-seed-pilot-explicit-environment`.

## Goal

`pilotSeedEnvironment` allowed the seed when neither `VEREINO_ENVIRONMENT` nor `RAILWAY_ENVIRONMENT_NAME` was set, so a
shell without them pointing at a production database passed the guard. Require an explicit positive marker.

## Steps

1. Duplicate guard: no other queued/running run for 1050. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the guard, its caller (`club_core/cli.ts`), TEST-PL02, the fixture `seedPilot` and the integration runner
   (`scripts/vereino-ephemeral.mjs`): the runner sets `OM_INTEGRATION_TEST=true` for the app and for Playwright, and the
   fixture's CLI child inherits it.
3. Changed `pilotSeedEnvironment`: allowed only when every set deployed-host variable says `staging` and one does, or none
   is set and `OM_INTEGRATION_TEST` is on (`true`/`1`/`yes`/`on`, the boot check's reading). Unset everything →
   `environment_refused` with `variable: OM_INTEGRATION_TEST`, `value: ''` (same output shape).
4. Unit tests: unset, blank, marker off, marker on (all values), staging, production (also with the marker), preview,
   mixed. 100 % coverage of `environment.ts`.
5. TEST-PL02 gains the no-marker refusal. Docs: `docs/ops/clubs.md` (intro + guard row), `docs/ops/deploy.md`
   (`VEREINO_ENVIRONMENT` row: a staging host needs `staging`). Spec guard text + PL-D02 row + changelog file.

## Decisions

- **Local marker = `OM_INTEGRATION_TEST`, no new variable.** The integration runner already sets it, the boot check
  refuses it on any deployed host, and it adds no new config contract (BACKWARD_COMPATIBILITY.md). A new `VEREINO_*`
  variable or `VEREINO_ENVIRONMENT=development` were rejected: the latter makes the boot check refuse to start.
- A set deployed-host variable that is not `staging` still wins over the local marker (`production` + marker → refused).
- The refusal keeps the existing JSON shape (`status`, `reason`, `variable`, `value`), so no output contract changes.

## Commands and results

- `yarn jest src/modules/club_core/lib/__tests__/pilot-seed-environment.test.ts --coverage …` → 5 passed, 100/100/100/100.
- `yarn test:integration:vereino --filter TEST-PL02` → 1 passed (1.7m), exit 0 (the new no-marker refusal included).
- `yarn verify` → all 25 steps passed. `yarn guard` → no blocking findings.

## Open problems / next steps

- An operator running the seed on a staging host must keep `VEREINO_ENVIRONMENT=staging` (VPS Compose already requires
  it) or Railway's staging name; documented.
