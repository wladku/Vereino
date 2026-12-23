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

5. Shards 6, 7, 8, 10 and 11 then failed too (CI run 51380553242 complete; shards 2, 5, 9, 12 and the other jobs
   passed):
   - `ISSUE-1331` (panel CrudForm part): 0.11.0 focuses the form's error banner after a refused save; the test now
     expects `[data-crud-form-error]` focused (the platform's own behaviour, which a CrudForm keeps).
   - `TEST-PW01`: the 0.11.0 profile schema refuses a password over 72 bytes itself (400, issue on `password`); the
     test treats a too-long candidate over 72 bytes like the policy case, a shorter one still gets Vereino's 422.
   - `TEST-L23`, `TEST-J01`: the first organization-switcher answer no longer reloads the list; the tests wait for the
     switcher's response and `networkidle` and still check that the typed value stays.
   - `ENG-TEST-16`, `ISSUE-1268` (sign-in page): the forgot-password link carries `?tenant=` (`a[href^="/reset"]`), and
     0.11.0 moved "Terms"/"Privacy" into `nav[data-testid="login-legal-links"]` and the language switcher into the
     card's top bar. `globals.css` gives them the 44 px hit areas again and the link its contrast.
   - `TEST-737`: the 0.11.0 profile route asks for the current password first (400), and `auth.users.update` ends every
     session on an e-mail or password change. `PUT /api/foundation/profile/email` no longer re-signs a JWT for the
     ended session; it clears `auth_token`/`session_token` like the platform route, and takes an optional `password`,
     so the profile page saves a new e-mail and a new password in one command (two calls would leave the second
     without a session). The page keeps its success message (`router.refresh()`, as before); the next navigation
     asks to sign in. Request field additive, response unchanged. ASVS V7.5.1 row updated.
   - `E06-S11`: the opponent select stayed empty. 0.11.0 `CrudForm` keeps options only for the `loadOptions` function
     that loaded them; `tolerant()` (activities, groups, payments) now caches one wrapper per loader. Upstream draft
     `2026-12-23-crudform-select-drops-options-of-a-new-loader.md`.
   - `TEST-A05` (flaky in CI): passed locally, not changed.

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
- `packages/app/src/modules/foundation/api/profile/email/route.ts`, `services/own-email.ts`, `services/accounts.ts`,
  `components/ProfileSettingsPage.tsx`
- `packages/app/src/modules/{activities,groups,payments}/components/client-helpers.ts`
- tests: `ISSUE-1331`, `TEST-PW01`, `TEST-L23`, `TEST-J01`, `TEST-737`
- `docs/compliance/asvs-requirements.md`, `.ai/lessons/crudform-loader-identity-and-credential-change-sign-out.md`,
  `.ai/upstream/2026-12-23-crudform-select-drops-options-of-a-new-loader.md`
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

- `yarn test:integration:vereino --filter ISSUE-1331`: 5 passed (3.8m).
- `--filter TEST-L23`: 1 passed (2.9m). `--filter TEST-J01`: 1 passed (2.5m). `--filter TEST-A05`: 1 passed (2.9m).
- `--filter ISSUE-1268`: 1 passed (2.6m). `--filter ENG-TEST-16`: 1 passed (1.9m).
- `--filter TEST-PW01`: first `1 failed` (the 65-character candidate still got Vereino's 422), after the byte-length
  rule 1 passed (2.0m).
- `--filter E06-S11`: before `1 failed` ("No options available" on the opponent select), after 1 passed (2.4m).
- `--filter TEST-737`: before `1 failed` (`profile.body.email` undefined: the token's session had ended), after
  1 passed (2.9m).
- `--filter TEST-PW02`: `1 failed` while the page redirected to `/login` after saving (the success message was lost);
  with `router.refresh()` kept, 1 passed (2.7m).

## Open problems

- `gate` stays red until the owner adds `guard-approved`.
- `ISSUE-628` port race: the follow-up issue is linked in the PR comment.
