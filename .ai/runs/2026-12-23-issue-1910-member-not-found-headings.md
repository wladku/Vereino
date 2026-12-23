# Run: not-found states of member pages get a heading and one look (#1910)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) for issue #1910, labelled `cezar` by the owner: `/club` pages whose record is missing show no `h1` and three different looks.
- **Spec / issue / branch:** no spec (bug fix, `direct`); issue #1910; branch `fix/issue-1910-not-found-states-member-pages`.

## Steps

1. Duplicate guard: no other queued or running run for 1910. Claimed the issue (assignee, `in-progress`, 🤖 claim comment).
2. Added `MemberNotFound` to `@vereino/ui` (`packages/ui/src/member/member-not-found.tsx`): back link, one `h1` naming what is missing, the sentence in a warning `Alert` (`style="light"`) carrying the test id. Unit test `member-not-found.test.mjs` (100 % coverage).
3. Used it on the not-found/refused states of `ClubSessionPage` (activities), `ClubThreadPage` (communication), `ClubGroupPage` (groups), `ClubWardPage` (people), `OutlineEditorPage` and `OutlinePrintPage` (training).
4. New catalog keys (en + pl): `activities.club.session.notFoundTitle|notYoursTitle`, `communication.club.notFoundTitle|forbiddenTitle`, `groups.club.notFoundTitle|forbiddenTitle`, `people.club.ward.notFoundTitle`, `training.editor.notFoundTitle|forbiddenTitle`.
5. Integration test `people/ISSUE-1910-member-not-found-headings.spec.ts`: at 375 px a guardian (pl) opens an unknown session, conversation and ward, a coach (en) an unknown group and outline; each shows one `h1` with the title, the sentence in a warning alert and the back link.

## Decisions

- Test ids stay where the older tests look for them (on the alert, which holds only the sentence), so `TEST-A16`, `E06-S15`, `TEST-489` and `ISSUE-483` keep their `toHaveText`/count assertions.
- A refusal state (forbidden, not yours, unlinked) gets its own "… not available" heading rather than "… not found".
- The browser tab title is not changed: the issue's Expected list asks for the heading only.

## Commands and results

- `yarn workspace @vereino/ui test` — 373 tests pass, coverage 100 %.
- `yarn test:integration:vereino --filter ISSUE-1910` — 1 passed (1.8 m).
- `yarn verify` — all 21 steps pass (after `yarn format` on three files); `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter E06-S15` (asserts the `club-session-missing` text) — 1 passed (2.1 m).

## Open problems / next steps

- None.
