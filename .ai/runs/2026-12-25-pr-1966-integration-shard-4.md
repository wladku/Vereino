# Run: PR #1966 — integration shard 4/12 failed after the last fix run

- **Trigger:** cezar `vereino-pr` run (task `8b83969f`), `om-auto-fix-pr 1966`. The required check `integration (shard 4/12)` of run 51788597824 concluded `failure` on head d9a8db7a4.
- **Issue / PR / branch:** #1949 / #1966 / `feat/issue-1949-module-thread-scope-link`. Worked on a detached HEAD and pushed with `git push origin HEAD:feat/issue-1949-module-thread-scope-link`.

## Steps

1. Duplicate guard: no earlier queued or running run for PR 1966. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. Merging `main`: the branch was already up to date with `origin/main` (0 commits behind), so there was nothing to merge.
3. Shard 4/12: 72 passed, 1 failed: `lifts/TEST-LF14-transport-tab.spec.ts:38`. The cause was `getByTestId('lifts-transport')` not found for 20 s. Attempt 1 failed at `:212` (after the colour-scheme reload) and the retry at `:219` (the coordinator's second session).
4. The retry's Playwright trace shows `POST /api/auth/feature-check` and `GET /api/people/me` failing with `net::ERR_NETWORK_CHANGED` at 13:41:40Z. No transport read followed. `SessionTransport` runs its feature check with `retry: false`, and `canViewTransport` maps a failed call to "no grant", so the section stays hidden until the next page load. Every earlier reload in the same test read the feature check and the transport fine.
5. Classification: a **flake** on the CI host, unrelated to this diff, which touches only `communication`. The previous run on this PR had the same `ERR_NETWORK_CHANGED` signature in `TEST-R07` (shard 2/12). On `main`, the last CI run (7eee7848f) failed on shards 3 and 10 for other reasons (an infra cascade and TEST-FI04), not on TEST-LF14.
6. Reran the failed jobs of run 51788597824 once (`gh run rerun --failed`). Filed follow-up #2015 for the widget's lack of recovery after a failed feature check. The same pattern also exists in three other widgets.
7. Review of the code diff: `isSameOriginPath`, `providerThreadHref`, the optional template `link` and `inAppLink`, and the command wiring. No blocking findings: the link is validated on both the provider side and the template param side, a promise is refused with its rejection caught, built-in scopes never carry a link, and the change is additive and owner-approved on #1949.

## Decisions

- No test or code change on this PR. The failure is a network drop on the CI runner, and the hardening belongs in `lifts` (#2015), outside this PR's scope. No assertion was weakened.

## Files changed

- this run log

## Commands and results

- `yarn test:integration:vereino --filter TEST-LF14` on d9a8db7a4: `1 passed (3.7m)`.

## Open problems / next steps

- CI on the new head (this log's commit) must pass. The merge train takes the PR from there.
- #2015: make a failed feature check an error with a retry, not a silent hide.
