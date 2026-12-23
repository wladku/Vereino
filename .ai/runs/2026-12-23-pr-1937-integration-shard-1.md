# Run: PR #1937, gate red and integration shard 1/12 red

- **Trigger:** cezar run `d3ded520` (workflow `vereino-pr`): "the required check gate concluded FAILURE at
  2026-12-23T16:59Z after the last fix run; read the failing gate log and fix it".
- **Issue / PR / branch:** #1930 / #1937 / `chore/issue-1930-upgrade-open-mercato-0-11-0` (worked on a detached HEAD
  at `origin/chore/issue-1930-upgrade-open-mercato-0-11-0`, `95712b572`).

## Steps

1. Duplicate guard: no other queued or running run for #1937 or #1930.
2. `gate` (job 158749823875): `Install dependencies` and `yarn verify` passed; only `Guard` failed, with the 30
   `new-lock-package` findings already explained in the PR body. Only the owner adds `guard-approved`. Nothing to fix;
   `main` had no commits that were not on the branch. I posted this as a PR comment.
3. While the rest of the CI run continued, `integration (shard 1/12)` failed with 4 tests, each also failing on
   retry (except ISSUE-628, which runs with `retries: 0`):
   - `ISSUE-1153-theme-choice`: the panel profile menu's theme toggle is no longer `role="switch"`; 0.11.0
     `ProfileDropdown` renders it as `role="menuitemcheckbox"` with `aria-checked` (the switch inside is
     `aria-hidden`). The test now looks for the `menuitemcheckbox` named "Theme".
   - `TEST-N09-public-header-sign-in`: the 0.11.0 sign-in page shows the brand as plain text in its top bar, and its
     only heading is `auth.signIn` ("Sign in"). `expectNeutralSignIn` now checks that heading and the visible brand
     text.
   - `TEST-T12-club-events-phone`: the "Add place" bottom sheet never opened. `club_core`'s widget
     `add-external-place` kept `features: ['club_core.places.add_external']` because its spot
     (`vereino:activities:club-event-form:add-place`) is not a `vereino:club:*` spot, but the phone form on
     `/club/club-events/*` draws it too. 0.11.0 `InjectionSpot` hides a widget with features on a page without an
     ACL source (`useWidgetFeatureGrants`: no `BackendChromeProvider` payload, no portal). Removed the features: both
     forms need `activities.manage`, held only by `coordinator` and `club_admin` (`packages/core/src/roles.ts`), who
     both hold `club_core.places.add_external`, and the route still requires it.
   - `ISSUE-628-cross-club-isolation`: `listen EADDRINUSE 127.0.0.1:35329`. The OAuth fake listens on
     `VEREINO_QA_OAUTH_FAKE_PORT`, which the runner chooses once at start; about 45 minutes later another process on
     the shared self-hosted machine held it. Infra race, not caused by this PR; no test change.

4. Shards 3/12 and 4/12 then failed too:
   - `TEST-K05-vault-outage-write`: 0.11.0 refuses an encrypted write without a key itself
     (`OM_ENCRYPTION_UNAVAILABLE_POLICY=reject`, default): 503 `ENCRYPTION_UNAVAILABLE` with the message key
     `api.errors.serviceUnavailable`, which the shell prints untranslated, before Vereino's guard runs. The test now
     accepts either refusal (shell message or 503 code); the invariants (refused, no row, never plaintext, ciphertext
     once Vault is back) are unchanged. `docs/ops/key-store.md` expected this ("the guard stays until TEST-K05 runs
     against the platform's refusal"). No UI reads `key_store_unavailable`.
   - `TEST-S04-identity-ui`: axe `color-contrast` on `/login` (light). The 0.11.0 forgot-password link is
     `text-accent-indigo`, #6366f1 on white = 4.46:1. `globals.css` sets `--accent-indigo: #4f46e5` (6.29:1) on that link
     in light mode only, so the rest of the app's indigo accents do not change in an upgrade PR.
   - `ISSUE-1512-course-instalment-problems`: the instalment with the problem lost focus. A diagnostic run showed
     focus on the `CrudForm` banner `[data-crud-form-error]`: 0.11.0 `useRevealError` focuses it one animation frame
     after a refused save, after `CoursePaymentEditor`'s effect. The editor now moves focus two frames later.
   - `TEST-LF14-transport-tab` (flaky, passed on retry): `not.toMatch(/600|Parking|Brama/)` over the JSON body matched
     a random session id (`6002daa2-…`). Pre-existing test bug, not caused by the upgrade; a follow-up issue is filed.

## Decisions

- Rejected: wrapping `/club` pages in `BackendChromeProvider adminNavApi="/api/auth/admin/nav"`. That would add a
  nav request on every member page load, and a failed nav call would leave every widget there unready. The PR
  already removed `metadata.features` from member widgets; this widget is the one the sweep missed.

## Files changed

- `packages/app/.ai/qa/tests/people/ISSUE-1153-theme-choice.spec.ts`
- `packages/app/.ai/qa/tests/club_core/TEST-N09-public-header-sign-in.spec.ts`
- `packages/app/src/modules/club_core/widgets/injection/add-external-place/widget.ts`
- `packages/app/.ai/qa/tests/foundation/TEST-K05-vault-outage-write.spec.ts`
- `packages/app/src/app/globals.css`
- `packages/app/src/modules/payments/components/CoursePaymentEditor.tsx`
- `.ai/lessons/club-spot-widgets-hide-themselves-when-refused.md` (a "Repeated" paragraph: a spot shared with the
  panel counts as a `/club` spot)
- this log

## Commands and results

- `yarn typecheck`: ok.
- `yarn lessons:check`: ok.
- `yarn test:integration:vereino --filter TEST-T12`: 1 passed (3.0m).
- `yarn test:integration:vereino --filter TEST-N09`: 1 passed (2.6m).
- `yarn test:integration:vereino --filter ISSUE-1153`: 1 passed (2.6m).
- `yarn test:integration:vereino --filter TEST-K05`: 1 passed (2.1m).
- `yarn test:integration:vereino --filter TEST-S04`: before the fix `1 failed` (the same `/login (light)`
  `color-contrast` node as CI), after it 1 passed (2.6m).
- `yarn test:integration:vereino --filter ISSUE-1512`: before the fix `1 failed` (focus on `[data-crud-form-error]`),
  after it 1 passed (2.0m).

## Open problems

- `gate` stays red until the owner adds `guard-approved`.
- `ISSUE-628` port race: the follow-up issue is linked in the PR comment.
