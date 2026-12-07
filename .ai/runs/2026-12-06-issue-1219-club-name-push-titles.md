# Run: club name in front of linked people's push titles (#1219)

- **Trigger:** cezar run `e436758f-048b-4ee5-9f02-392b4defd2cd` (workflow `vereino-issue`), label `cezar` on #1219 (E38-S05, D-054 §3), skill `om-auto-fix-issue`.
- **Branch:** `feat/issue-1219-club-name-push-titles`. **Specs:** `.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md` (REQ-WP07, Proposed Solution item 3), `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (REQ-GA08, DD-GA12). Epic #1076.

## Steps

1. Duplicate guard: no other queued or running run for #1219. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Spec gate: `reuse-spec`. The web push spec's item 3 already describes the behavior ("Open for E38"); no new contract, dependency or migration.
3. `web_push/lib/push-copy.ts`: `clubForTitle(titleKey, titleVariables, { suffix, variable })` returns the cleaned club short name (max 24 characters) only for a title key ending in the suffix; `renderPushCopy` takes an optional `club` and renders `web_push.push.clubTitle` ("{club}: {title}") cut to the 60-character title limit, also over the generic fallback. `services/outbox.ts` passes foundation's `CLUB_TITLE_SUFFIX` and `CLUB_TITLE_VARIABLE` (the lib stays free of value imports from `@/modules/foundation`). New catalog key in `en.json` and `pl.json`.
4. Unit tests in `push-copy.test.ts` (club only from the `WithClub` key, cleaning, cap, prefix over template and generic copy, 60-character truncation keeps the club, `null` club leaves the copy equal).
5. TEST-GA10: both guardians subscribe a stub device in club B (quiet hours off); asserts G's decrypted push title is "<short name>: <message title>" and H's is the plain message title and body.
6. Spec item 3 rewritten to the built behavior, changelog file `2026-12-06-issue-1219-club-name-push-titles.md`, `docs/ops/web-push.md` categories row.

## Decisions

- The club cap of 24 characters keeps room for the category text inside 60 characters; the whole "{club}: {title}" line is cut at the end, so the club name always shows.
- The prefix is a catalog key (not a hard-coded "{club}: ") so a language with another word order can change it.
- The assertion went into TEST-GA10, which already builds a linked and a single-club guardian; ISSUE-1124 has no linked person.

## Files changed

- `packages/app/src/modules/web_push/lib/push-copy.ts`, `lib/__tests__/push-copy.test.ts`, `services/outbox.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/account_links/TEST-GA10-club-names-in-notifications.spec.ts`
- `.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md`, `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-06-issue-1219-club-name-push-titles.md`, `docs/ops/web-push.md`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/web_push/lib` — 67 passed; `push-copy.ts` 100 % lines, branches, functions.
- `yarn test:integration:vereino --filter TEST-GA10` — 1 passed (1.8 min).
- `yarn verify` — all 26 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.

## 2026-12-07 — re-merge of main (cezar run 69decfe4)

- Trigger: the merge train marked PR #1228 `merge-train-conflict` after #1209, #1211, #1194 and #1208 landed.
- `git merge origin/main` (detached HEAD at the PR head) merged without conflicts: #1224 had moved the web push and guardian account specs to `implemented/`, and git carried the PR's spec edit along with the rename. Links in this log now point to `implemented/`.
- Checks after the merge are listed in the PR's result comment.
