# PR #1343 — apply the owner decision on the dictionary update rule

- **Trigger:** cezar run `220ac4ba` (vereino-pr), owner decision of 2026-12-09 recorded on #1342 and PR #1343.
- **Issue / PR / branch:** #1342, PR #1343, `feat/issue-1342-szsp-default-dictionary` (worked on a detached HEAD at its origin tip `0e31c768b`).
- **Goal:** make the PR follow the rule of #1316 (#1306): on "update to the new default", old default entries that are unused and unchanged are soft-deleted (restorable); used and club-edited entries are always kept; #1342 point 2 is replaced. Add the frozen `2026-12-06-provisional` entries and this PR's version to `SZSP_DEFAULT_HISTORY`. Update the PR body.

## Findings

- The code already followed the rule: the PR changes only the default and `SZSP_DEFAULT_HISTORY` and reuses `szspDefaultUpdatePlan` of #1316 unchanged (no second rule). The history already held `2026-12-02-provisional`, the frozen `2026-12-06-provisional` row (added by run `ed7c928f` when it merged `main`) and `{ version: SZSP_DICTIONARY_VERSION, entries: SZSP_DEFAULT_DICTIONARY }`. The unit test updates a 2026-12-06 club to `2026-12-08-pzpn-manual` (removes unused `trening_mecz`, `mecz_ligowy`, keeps used ones), and TEST-SZ10 expects the removals.
- What did not follow the decision was the wording: the spec's Q-SZ01 row and the lib's version comment said "clubs seeded earlier keep their rows/them", which echoed the replaced point 2, and the PR body still asked the owner to choose.

## Changes

- `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`: Q-SZ01 records the decision (update rule of #1306 wins, what is soft-deleted and what is kept, history frozen).
- `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/2026-12-09-issue-1342-update-rule-decision.md`: one row.
- `packages/app/src/modules/activities/lib/szsp-dictionary.ts`: comment on `SZSP_DICTIONARY_VERSION` only.
- PR body: the "For the owner" point is replaced by the decision.

## Commands and results

- `yarn spec-changelogs:check`: valid.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 27 steps passed.
- `yarn test:integration:vereino --filter TEST-SZ04`: the first attempt did not start (`failed to bind host port 127.0.0.1:32813/tcp: address already in use`, a Testcontainers port race on the shared server); the rerun: 1 passed (2.1m).
- `yarn test:integration:vereino --filter TEST-SZ02`: 1 passed (2.2m).

## Open problems / next steps

None in code. The merge train takes the PR once CI on the new head is green.
