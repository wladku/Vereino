# Run: bring back the club display name in front of the operator sender (#1932)

- **Trigger:** cezar run `1729a06a` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-27.
- **Issue:** #1932 (follow-up of #1930). Option decided by the owner default of 2026-12-24 on the issue: 2a (local patch
  of the Resend adapter) together with 1 (upstream draft as a repository file). Build blocker #1937 merged as
  `87fed0002` before this run.
- **Branch:** `feat/issue-1932-club-sender-display-name` (the name `feat/issue-1932-club-display-name-sender` was taken
  by a stale local branch of an earlier run without commits of its own; left untouched).

## Steps

1. Duplicate guard: the only other run of #1932 (`d429cbb2`) is `done`. Claimed the issue (assignee, `in-progress`,
   `🤖` claim comment naming this run).
2. Read the installed 0.11.0 code: `channel_resend/lib/adapter.ts` replaces `from` with
   `resolveDefaultEmailFromAddress()` validated as `z.string().email()` whenever the credentials carry the instance key;
   `lib/preset.ts` stores the same value as the channel credential `fromAddress`, so a display name in
   `NOTIFICATIONS_EMAIL_FROM` failed both the credential parse and the operator check.
3. Local patch through Yarn (`yarn patch @open-mercato/channel-resend`, temp folder under the private `$TMPDIR`), in
   `dist` (runs) and `src` (types):
   - `lib/credentials.ts`: `parseMailbox` (`address` or `Name <address>`, control characters removed, only the address
     validated), `formatMailbox` (quoted, escaped display name), `fromAddress` refined with `parseMailbox`.
   - `lib/adapter.ts`: with the instance key, the operator address always wins; the caller's display name, else the
     operator value's own, stays in front of it. A tenant's own key is untouched.
   - `yarn patch-commit -s` wrote a `patch:` locator into `packages/app/package.json`; moved it to the root
     `resolutions` (`@open-mercato/channel-resend@npm:0.11.0`) so the app manifest keeps the plain version the upgrade
     scripts read. `yarn install` applied it (`yarn.lock` updated).
4. `Dockerfile`: `COPY .yarn/patches .yarn/patches` after the root manifests in all three stages (builder, dev,
   runner), before each install. `yarn dockerfiles:check` passes.
5. `packages/app/scripts/vereino-boot-env.mjs`: `operatorSenderProblem` now accepts `Name <address>` (new
   `senderAddress`) and warns only when the address is invalid; tests updated (100 % coverage kept).
6. Unit test `packages/app/src/modules/foundation/services/__tests__/resend-operator-sender.test.ts` drives the patched
   adapter with a mocked `resend` client and asserts the `from` header: `"FC Example via Vereino" <noreply@…>` for a
   club e-mail (built with `senderWithDisplayName`), `"Vereino" <noreply@…>` for a send without a name, the operator
   address against a foreign caller address, a failure without sending on an invalid operator address, a tenant key
   untouched, and the credential schema.
7. Docs and records: `docs/ops/email.md` step 3 (the display name `Vereino` in front of the service address again),
   `docs/ops/deploy.md` (*Club addresses*), `CONTRIBUTING.md` local patch row, engineering standards changelog file
   (new patch outside the S3.1 list), `.ai/upstream/2026-12-23-operator-sender-drops-display-name.md` (workaround
   section; stays `draft`, filing needs the owner), lesson `patch-a-platform-package-with-yarn-patch`.

## Decisions

- Yarn `patch:` instead of an app-level adapter: the override sits inside `sendMessage`, so any app seam would need its
  own Resend client (a new dependency or raw HTTP, option 2b, not approved). The patch is the approved option 2a and
  is removed once upstream ships the change.
- Root `resolutions` keyed by the exact version: a platform upgrade then installs the package unpatched, which the new
  unit test reports at once; the CONTRIBUTING row says the upgrade re-creates or drops the patch.
- Boot check accepts the display name (the issue allowed either accept or refuse with a clear message).
- No integration test: the change adds or edits none, and the OM test-mode capture records `from` before the transport,
  so an integration test cannot see the adapter's header; the unit test covers it.

## Commands and results

- `node --test scripts/__tests__/vereino-boot-env.test.mjs` (packages/app): pass 39, fail 0; coverage of
  `vereino-boot-env.mjs` 100/100/100.
- `npx jest --coverage=false src/modules/foundation/services/__tests__/resend-operator-sender.test.ts`: 7 passed.
- `yarn dockerfiles:check`, `yarn lessons:check`, `yarn spec-changelogs:check`: pass.
- `yarn verify`: first run failed at `format:check` (`vereino-boot-env.test.mjs` and the new test unformatted); after
  `yarn format`, `yarn verify --from format:check` passed all 21 steps (jest: 377 suites, 4321 tests passed; build pass).
  The steps before it (generate, typecheck, typecheck:packages, typecheck:qa, lint, secrets:check) passed in the first run.
- `yarn guard`: **blocking** — `package.json` `[new-dependency] @open-mercato/channel-resend@npm:0.11.0 added to
  resolutions`. This is the approved local patch itself; it needs the owner's `guard-approved` (asked in the PR).

## Open problems / next steps

- `yarn guard` blocks on the new `resolutions` entry until the owner adds `guard-approved`.

- Filing the upstream issue waits for the owner's approval (draft stays `draft`).
- Production: set `NOTIFICATIONS_EMAIL_FROM` to the value in `docs/ops/email.md` step 3 (display name `Vereino`) after this is deployed (owner action,
  `docs/ops/email.md` step 3); with the bare address, club e-mails already show the club name and operator e-mails
  show the bare address.
