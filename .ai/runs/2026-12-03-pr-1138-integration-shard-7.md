# Run: PR #1138 — integration shard 7 (TEST-N01)

- **Goal and trigger:** cezar `vereino-pr` run (task `5d140ccd`): the required check `integration (shard 7/9)` failed on PR #1138 (issue #1127, branch `feat/issue-1127-duty-templates-club-duties`). Merge `main` in and make the check green without rewriting history.
- **Spec / issue / branch:** volunteer duty spec, #1127 (the PR also carries phase 1 of #1126); worked on a detached HEAD at `origin/feat/issue-1127-duty-templates-club-duties`, pushed with `git push origin HEAD:feat/issue-1127-duty-templates-club-duties`.

## Steps

1. Duplicate guard: no other queued or running run for #1138.
2. Merged `origin/main` into the PR head: no conflicts.
3. Read the failing check's annotations: one failure, `TEST-N01 the sidebar has Dashboard first, then the mockup groups …` — the Club group (`club_core.nav.group`) now holds `/backend/duties/settings` between Settings and Publication (`duties/backend/duties/settings/page.meta.ts`, `pageGroupKey: 'club_core.nav.group'`, `pageOrder: 55`), which the test's `GROUPS` list did not name:
   ```
   Error: pl: club_core.nav.group
   + "/backend/duties/settings",
   ```
4. The item is intended (spec B-D1: "under panel → Club → Duties"), so the older test follows the new menu contract (AGENTS.md: a menu item change updates every older test that asserts it): added `['/backend/duties/settings', 'duties.nav.settings']` to the Club group in `GROUPS`. The first TEST-N01 test reads only `a[href^="/backend/club"]` and is unaffected.

5. After the push GitHub reported the PR `CONFLICTING` and started no CI. The PR is stacked: its base is `feat/issue-1126-duties-switch-slots-sign-up` (PR #1135), not `main`, and that branch had landed the same TEST-N01 fix in `aca75ba7`. Merged the base branch in; the only conflict was the comment above the new `GROUPS` row, resolved to the base's version, so TEST-N01 is now identical to the base branch.

## Files changed

- `packages/app/.ai/qa/tests/club_core/TEST-N01-club-sidebar-group.spec.ts`
- `.ai/runs/2026-12-03-pr-1138-integration-shard-7.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-N01` → `2 passed (1.4m)`.

## Open problems / next steps

- The PR still adds two migrations (`duties`), an Ask First item; the PR body asks for the owner's look before they are applied. This run added none.
- The rest of CI (shards still pending at push time) is judged on the new head.
