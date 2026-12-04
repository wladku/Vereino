# Run: PR #1134 — merge main, review and fix (web push phase 1)

- **Goal and trigger:** cezar `vereino-pr` run (task `658c7c12`), skill `om-auto-fix-pr`: PR #1134 (issue #1123) was `CONFLICTING` with `main`; merge `main` in, review, keep CI green, never merge.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-web-push-notifications.md` phase 1; #1123; `feat/issue-1123-push-subscriptions-phase-1` (worked on a detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued/running run for 1134/1123. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. Merged `origin/main` (10ca77ec) into the PR head (aee4d7c7) without rewriting history. Conflicts, all from `open_events` (#1111) landing on `main`: `packages/app/src/modules.ts`, `packages/app/vereino-modules.json`, `packages/app/.ai/qa/tests/_fixtures/isolation/seeds.ts`. Resolution: keep both modules registered and listed, both isolation seeds.
3. Approvals checked: the new dependency `web-push` 4.0.0 (Q-WP01) and the changes outside the module (Q-WP02) are recorded as applied defaults on #1081 (owner account, 2026-12-02 23:01, under the owner's auto-decide rule); the module and its migrations are pre-approved on #1076.
4. Review (fresh-eyes subagent, read-only) of the PR diff. One blocking finding, verified against the code and fixed: the app-start push confirm (`WebPushClient`, mounted for every `/club` path) ran on the sessionless link pages and read `/api/web_push/config` with a plain `apiCall`; a device holding a push subscription after its session ended was redirected from an invitation link to `/login`. Fix: the config read and the confirm POST send `x-om-unauthorized-redirect: 0` and `x-om-forbidden-redirect: 0`. Regression test `ISSUE-1123-web-push-07`.
5. Test flake fixed in `ISSUE-1123-web-push-06`: its outside save could land before the section's own post-save reload, so the reload read the new version and no 409 came; the test now waits for `aria-busy="false"` first.
6. Non-blocking review nits left for follow-up (see the PR comment): restore notice uses the "moved" copy; subscribe race on the unique endpoint answers 500; test-push limit and preferences lock check-then-write races; `sw.js` `navigate()` on an uncontrolled window; 413 not logged; the spec's 429 club limit on `POST /subscriptions` not built; hard-coded `'Browser'` fallback; VAPID keys cached until restart (documented rolling deploy).

## Commands and results

- `yarn verify` on the merge commit: all 25 steps passed.
- `yarn test:integration:vereino --filter ISSUE-628`: 1 passed (3.7 m).
- `--filter ISSUE-1123-web-push-profile` with the fix: first run 06 failed once on the conflict message (`element(s) not found`), passed on retry; after the test fix two runs, 2 passed each, no retries.
- Same spec with `push-client.ts` reverted to the PR head: `ISSUE-1123-web-push-07` failed (`Expected: "/club/i/…"`, `Received: "/login"`), proving the test catches the bug; file restored.
- `yarn typecheck:qa`, `yarn lint`, `yarn format:check`, `yarn lessons:check`: pass.

## Files changed

- `packages/app/src/modules/web_push/components/push-client.ts`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1123-web-push-profile.spec.ts`
- `.ai/lessons/optional-session-page-disables-401-redirect.md` (extended to global `/club` clients)
- merge resolution in the three files of step 2

## Open problems / next steps

- `yarn guard` blocks on the new dependency `web-push` until the owner adds `guard-approved` (agents never add it).
- The PR stays `needs-qa` + `risk-high`: the merge train holds it until the owner tests it and sets `qa`.
