# Run: copy a group chat text that announces the app (#2052)

- **Trigger:** cezar `vereino-issue` run `68f178b4-8b13-4fe3-9311-b082e669f695`, issue labelled `cezar` (2026-12-28).
- **Issue:** #2052 (gap analysis round 3, P33; owner decision of 2026-12-27: name the club, say to check the club's
  e-mail or ask the coach for the code, no link — D-044).
- **Branch:** `feat/issue-2052-copy-group-chat-text`. Route: `backend-ui` + `umes` (a widget on an existing spot),
  delivery `direct` (UI-only slice, no spec; Ask First: none per the issue).

## Steps

1. Duplicate guard: no other queued or running run for #2052. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the existing chat-text copies (`duties` `ShareDialog`, `communication` share) and the two targets:
   `people/components/club/CoordinatorBulkInvite.tsx` (the coordinator's bulk sheet on `/club/invitations`) and
   `groups/components/club/ClubGroupPage.tsx` (the coach's group page, spot `vereino:club:group:actions`).
3. Added `people/lib/group-chat-announcement.ts` (the text from the catalog with the club name) with unit tests that
   also check every catalog text (base + `__instruction`/`__classes` variants, en + pl) holds only `{club}` and no
   link, `@` or digit.
4. Added `people/components/club/GroupChatAnnouncement.tsx`: an outline button and a dialog with the read-only text and
   **Copy** (falls back to "select and copy yourself" without a clipboard). Club name from the member profile
   (`shortName ?? name`); renders nothing until it is known.
5. Placed it in the bulk sheet (below the families) and on the group page through a new `people` widget
   `people.injection.club-group-chat-text` on `vereino:club:group:actions`, so `groups` does not import `people`.
   The widget shows only with `people.invitations.share` from the member bar's feature check (the same gate as
   "Invite families"); no `metadata.features` and no call that can be refused (AGENTS.md `/club` spot rule).
6. Catalog keys `people.groupChat.*` in en and pl, with vocabulary variants of the text (coach → instructor/prowadzący).
7. `yarn generate`; integration test `people/ISSUE-2052-group-chat-text.spec.ts`.

## Decisions

- Kept the text short and without a feature list ("trainings, payments …"): a club may have payments or duties off.
- One component in `people` for both places instead of a copy in `groups`: the text belongs to the invitation flow.

## Commands and results

- `npx jest src/modules/people/lib/__tests__/group-chat-announcement.test.ts`: 8 passed.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint`, `yarn format:check`, `yarn i18n:check-hardcoded --strict`
  (after removing a `throw new Error('no clipboard')` it flagged), `glossary:check`, `qa-texts:check`,
  `contracts:check`, `route-isolation:check`: clean.
- First `yarn test:integration:vereino --filter ISSUE-2052` failed in the build: the unit test lacked the
  `@jest/globals` import (`TS2593: Cannot find name 'describe'`); fixed.
- `yarn test:integration:vereino --filter ISSUE-2052`: 1 passed (coordinator and coach, pl and en, 375 px, axe, clipboard).
- `yarn verify`: all 28 steps passed. ISSUE-2052 rerun on the final code: 1 passed.

## Open problems / next steps

- None known. The owner may want to tune the wording.
