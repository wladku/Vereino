# Run: #1529 phase 3 — generic usage counter names

- **Trigger:** cezar `vereino-issue` run `9d3e4251-a357-4ce2-8a89-cddddd13a3ba` (issue re-labelled `cezar` on 2026-12-16 after phase 2, PR #1613, merged).
- **Skill:** `om-auto-fix-issue` (feature route, spec exists) with the repo-local override.
- **Spec:** `.ai/specs/implemented/2026-12-13-vereino-club-access-state.md`, phase 3 (REQ-AS06, AS-AC-06).
- **Branch:** `feat/issue-1529-club-usage-counts-names`.

## Goal

Rename the usage counter seams so no public name refers to the pilot register (D-063 point 2), with no change in behaviour. This is the last phase, so the spec also moves to `implemented/`.

## Steps

1. Duplicate guard: no other queued or running `vereino-issue` run for #1529. No open PR for #1529. Claimed the issue (`in-progress` label, claim comment naming this run).
2. Renamed the seams with no aliases (DD-AS08):
   - `pilotRegisterUsageToken` → `clubUsageCountsToken`;
   - the DI tokens `pilotRegisterUsage.<module>` → `clubUsageCounts.<module>`;
   - `PilotRegisterUsageContributor` → `ClubUsageCountsContributor`.

   Files changed: `packages/core/src/usage-metrics.ts` and its test, the `di.ts` and `services/usage-contributor.ts` files of `people`, `activities`, `communication` and `payments`, and `pilot_register/services/usage.ts`.
3. Updated the docs and rules:
   - `AGENTS.md` (the pilot register exception names `clubUsageCounts.<module>`; links to the moved spec);
   - a new phase 3 row in `BACKWARD_COMPATIBILITY.md`;
   - the operator usage statistics spec's text, plus a changelog file for it.
4. Closed the spec: status set to `Implemented`, acceptance criteria ticked, verdict updated, a phase 3 changelog file added, and the spec moved with `git mv` to `implemented/`. Fixed the links in `AGENTS.md`, `club_core/README.md` and `club_core/lib/access-state.ts`. Historical run logs keep their old paths.

## Decisions

- No aliases for the old tokens. Every registrant and the only consumer live in this repository (DD-AS08, approved under Q-AS02).
- The operator usage statistics spec's text was updated in place so it names live tokens. Its changelog file records the rename.

## Commands and results

- `grep -rn "pilotRegisterUsage\|pilotRegisterPublicIntake\|account_links\.clubLapse" packages` → no matches (phase 3 exit gate, AS-AC-06).
- `yarn generate && yarn verify` → `[verify] all 27 step(s) passed`.
- `yarn test:integration:vereino --filter TEST-US01` → `1 passed (2.0m)`.
- `yarn guard` → no blocking findings; 1 warning: `AGENTS.md` changed (the renamed token and the moved spec path).

## Open problems / next steps

- None for #1529: every phase has landed once this PR merges.
