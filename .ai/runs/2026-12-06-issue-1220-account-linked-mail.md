# Run: issue #1220 — "Account linked" e-mail and the export-club assertion of TEST-GA11

- **Trigger:** cezar `vereino-issue` run `705800e9-0375-47d8-9489-d415978f0b5e`, skill `om-auto-fix-issue`.
- **Issue:** #1220 (E39-S08, epic #1077, found by the close-out audit #1209), opened by the owner.
- **Spec:** `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (Events, TEST-GA01, TEST-GA11). The issue
  names `implemented/`, but the spec still sits in `.ai/specs/`; left where it is.
- **Branch:** `feat/issue-1220-account-linked-mail`.

## Steps

1. Duplicate guard: no other queued or running run for #1220. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Mail: `sendLinked` in `account_links/services/mails.ts` (best effort, like `sendMerged`), called from `redeemLink` in
   `services/redeem.ts` after the link command commits and the `.linked` events are emitted. To the joined club
   account's own address (read in the host club's scope), sent in the host club's scope, naming the joined club and the
   club the account came from. New keys `account_links.mail.linked.{subject,body,ignore}` in `en.json` and `pl.json`.
3. TEST-GA01: asserts exactly one "account linked" e-mail (either locale's subject, with B's name) naming both clubs
   and without the invitation token; none for the refused (e-mail mismatch) link, and still one after it.
4. TEST-GA11: runs `club_core export-club --slug <A>` while A, B and C are linked and asserts the archive's
   `account_links_memberships` holds only A's row (no row of B or C).
5. Spec: the Events table row now names the redeem step as the producer of the mail; changelog file added.

## Decisions

- Sent from the redeem step, not a subscriber of `.linked` (the issue asks for the redeem step, and the merge and
  unlink mails are sent the same way). The `.linked` event fires twice on a first link (the invitation row and the
  origin row); sending from the step gives exactly one mail without a dispatch key. The spent `link` code is the
  idempotency: it cannot be redeemed again.
- No new `lib/` logic, so no new unit tests; the route path is covered by TEST-GA01.

## Files changed

- `packages/app/src/modules/account_links/services/mails.ts`, `services/redeem.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/account_links/TEST-GA01-link-second-club.spec.ts`, `TEST-GA11-club-deletion-and-departure.spec.ts`
- `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md`, its changelog file

## Commands and results

- `yarn typecheck`, `yarn typecheck:qa`: exit 0. `yarn format:check`: 0 unformatted. `yarn spec-changelogs:check`: valid.
- `yarn test:integration:vereino --filter TEST-GA01`: 1 passed (2.1m).
- `yarn test:integration:vereino --filter TEST-GA11`: 1 passed (2.0m) (the trailing "server exited with code 143" is
  the platform stop at teardown; the run exits 0).
- `yarn verify`: first run failed at `lint` on my new GA11 cleanup line
  (`@typescript-eslint/require-await`, `no-confusing-void-expression` at 106:26 — `async () => fs.rmSync(...)`);
  changed it to `() => fs.promises.rm(...)`, then `yarn verify --from lint`: all 22 steps passed (generate, typecheck,
  typecheck:packages and typecheck:qa had passed in the first run; `yarn typecheck:qa` rerun after the fix: exit 0).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None. This run did not change the spec's lifecycle state (#1224 later moved it to `implemented/`).

## Follow-up run 2026-12-07 (om-auto-fix-pr on PR #1232)

- Trigger: the PR conflicted with `main` again (`merge-train-conflict`). Worked on a detached HEAD at
  `origin/feat/issue-1220-account-linked-mail`; merged `origin/main` (7a4a7c24) with a merge commit, no history rewrite.
- The merge resolved through rename detection: #1224 moved the guardian account spec to `.ai/specs/implemented/`, and
  this PR's spec edit (the *Events* row) followed it there. Fixed the two spec links above to the new path.
- Review finding fixed: in `services/redeem.ts` the reads for the "account linked" mail (address, club names) ran after
  the commit without a guard, so a failed read would answer a committed link with an error. They now sit in a
  `try`/`catch` that only logs (no address), like the send itself.
- Checks: `yarn typecheck`, `yarn typecheck:qa`: exit 0. `yarn verify`: all 26 steps passed. `yarn guard`: no
  blocking findings. `yarn test:integration:vereino --filter TEST-GA01`: 1 passed (2.0m); `--filter TEST-GA11`: 1
  passed (2.2m). A first GA01 run, started while `yarn verify` was rebuilding `.mercato/next` in the same worktree,
  failed with `ChunkLoadError` (500 on `POST /api/people/persons`); run integration tests only after `verify` ends.
