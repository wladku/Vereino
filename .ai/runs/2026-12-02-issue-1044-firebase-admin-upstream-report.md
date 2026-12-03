# Run: draft the upstream report for `firebase-admin` 14 in `channel-fcm` (#1044)

- **Trigger:** Cezar run (`om-auto-fix-issue`, run `6ba0d746`), issue #1044 labelled `cezar` by the owner, 2026-12-02.
- **Issue:** #1044 — `uuid` 9.0.1 (moderate advisory, npm 1119441) arrives through `firebase-admin` 13 from the platform package `@open-mercato/channel-fcm` 0.10.1. Filed by the December advisory audit (#1033).
- **Branch:** `docs/issue-1044-firebase-admin-upstream-report`.
- **Owner decision (issue comment, 2026-12-02):** wait for the platform (path 1); draft the upstream report for `open-mercato` as a comment on #1044; do **not** post it upstream.

## Steps

1. Duplicate guard: no other queued or running run for #1044. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Checked the installed tree: `@open-mercato/channel-fcm` 0.10.1 declares `firebase-admin: ^13.0.2` (resolved 13.10.0); `yarn why uuid` shows `uuid` 9.0.1 three times (through `google-gax` 4, `gaxios` 6, `teeny-request` 9). The `develop` tag (`0.11.1-develop.8960`) still declares `^13.0.2`.
3. Checked that `firebase-admin` 14 clears the advisory: a throw-away `npm install --package-lock-only` of `firebase-admin@^14.5.1` (in a private `mktemp` directory under `$HOME/tmp`, removed afterwards) resolves `@google-cloud/firestore` 9.4.1, `google-gax` 6.17.0, `@google-cloud/storage` 8.4.0, `gaxios` 7.3.1/8.3.3 and **no `uuid` package**. On the registry, `@google-cloud/storage` 8.1.0 still declared `gaxios ^6`; 8.4.0 (what `^8.1.0` resolves to) uses `gaxios ^7.1.4`.
4. Compatibility: `firebase-admin` 14 needs Node >= 22 (13: >= 18); Vereino runs Node >= 24. The adapter uses only `initializeApp`, `cert` and `getMessaging(app).send`.
5. Searched upstream (`gh search issues/prs --repo open-mercato/open-mercato`) for `firebase-admin` and `uuid`: no existing report.
6. Posted the draft report as a `🤖` comment on #1044 (issuecomment-7345271245). Nothing was posted upstream.

## Decisions

- No code, dependency or `resolutions` change in Vereino (owner chose path 1; a cross-major `uuid` override would be Ask First).
- The issue stays open until the platform ships the bump; the owner publishes the upstream report.

## Files changed

- `.ai/runs/2026-12-02-issue-1044-firebase-admin-upstream-report.md` (this log)

## Commands and results

- `yarn why uuid` / `yarn why firebase-admin`: as in step 2.
- `npm view firebase-admin@14 version engines` → `14.5.1`, `{ node: '>=22' }`.
- `yarn format:check`, `yarn lessons:check`, `yarn guard`: see the PR body.
- Full `yarn verify` not run: docs-only change.

## Open problems / next steps

- Owner: read the draft on #1044 and post it to `open-mercato/open-mercato`.
- When a platform release moves `channel-fcm` to `firebase-admin` 14, the Open Mercato upgrade clears the advisory; then close #1044.
