# Outline review by the coordinator (E60-S03, phase 3)

- **Date:** 2026-12-27
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue through a Cezar run
- **Trigger:** label `cezar` on issue #2028 (owner-authored)
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` phase 3 (the last); #2028 (epic #2025, after #2027); branch `feat/issue-2028-outline-review-by-coordinator`
- **Status:** completed

## Goal

Build phase 3 of the spec: an outline attached to a session or recurring activity can be submitted for review; the
coordinator of its section or the club administrator approves it or returns it with a note; the author gets an in-app
notice of a return; every content change sets the status back to `draft`; the status shows on the outline, the list
(with a filter), the inspection pack and a phone review page; it never blocks a session, attendance or the 72-hour
lock and never reaches the library. Tests TEST-SP09…SP13 and SP15. AF-1 (the four `training_outlines` columns), AF-3
and AF-4 are approved on #2021. The migration was generated offline and never applied to any real or dev database.

## Steps

1. Duplicate guard (only this run for #2028), claim; branch renamed before the first commit.
2. Entity columns and `Migration20261226231206_training` (generated with an unreachable `DATABASE_URL`, snapshot diff
   kept additive by hand).
3. Pure `lib/review.ts` (schemas, `submitMove`, `reviewMove`, list statuses), 100 % unit-tested; six error codes.
4. Commands `training.outlines.submit|review` (`commands/review.ts`), events `training.outline.submitted|reviewed`,
   `resetReview` in every content-changing command (update when the content differs, images, files, loaded exercise).
5. Routes `POST /api/training/outlines/{id}/submit|review` with openApi; `view=review` and `reviewStatus` on the list;
   `review` on the outline read; `reviewStatus` on the pack rows; isolation inventory probes.
6. Notice: template and notification type `training.outline_returned`, the persistent subscriber
   `training:outline-returned-notice` and `services/review-notice.ts` (in-app only, keyed by outline and review time).
7. UI: status tag and submit panel on the outline, status tag and filter on the phone list and the panel table, pack
   badge, phone review page `/club/training/review`; en/pl catalogs.
8. Tests: TEST-SP09…SP13, SP15 (new), TEST-O05 and ISSUE-1270 extended (the two "Frozen by" tests of the Delta).
9. Docs: capability archive `.ai/specs/capabilities/training-outlines.md`, spec status Implemented and moved to
   `implemented/` (links fixed), changelog file, `BACKWARD_COMPATIBILITY.md`, training README.

## Decisions

- A submit of a `submitted` or `approved` outline answers 200 and changes nothing (repeat-safe button).
- Submit and review are allowed on a locked outline (the lock guards content, the status is not content; spec "never
  blocks").
- A review note above 1000 characters answers 422 `note_too_long` (a code the spec did not name); a submit or review
  outside the caller's scope answers 404 `outline_not_in_scope` (cross-club ids too, D-034).
- An approval note is optional; a return note is required.
- The reviewed event carries `reviewedAt`, so the notice's dispatch key differs per return and a redelivery sends
  nothing twice.
- A save without a content change keeps the status; an undo of an update does not restore an earlier status.
- The departure contributor's `hasHistory` counts reviewed outlines, so a reviewer is never deleted as a mistaken person
  with a dangling `reviewed_by_person_id`.

## Commands and results

- `yarn typecheck`, `yarn typecheck:qa`: pass.
- `yarn workspace @vereino/app jest src/modules/training/lib`: pass, `lib/review.ts` 100 %.
- First local run of TEST-SP09 failed: the notice was never delivered — the dispatch worker logged
  `"status":"failed","failureCode":"render_failed"` because the worker resolves the in-app type from the notification
  type registry, which only a module's own `registerNotificationTypes` in `di.ts` fills there (lesson
  `notification-type-registry-in-worker-runtime`, which this run should have read first). Fixed in `training/di.ts`.
- `yarn lint`: two errors in `commands/review.ts` (`consistent-type-imports`, `no-misused-spread` on the entity), fixed.
- `yarn glossary:check`: three Polish texts used the retired word "zajęcia" and one named the coach without vocabulary
  variants; reworded ("termin", "autor").
- `yarn test` (4325 passed), `yarn test:scripts`, the static `yarn verify` steps and `yarn guard` (no blocking
  findings): pass.
- Integration, one id per run, after the fix: TEST-SP09, SP10, SP12, SP13, SP15, TEST-O05, ISSUE-1270 and ISSUE-628
  passed. TEST-SP11 first failed with `{"error":"Forbidden","requiredFeatures":["activities.view"]}`: the test read the
  occurrence through the staff route as the coach; it now reads it as the administrator (the coach's own session read
  is the attendance list it already checks) and passed.

## Open problems / next steps

- None known for this phase; the epic #2025 is complete with this PR.

## Follow-up run: red `integration (shard 11/12)` on PR #2038 (2026-12-27)

- Trigger: cezar `vereino-pr` run (om-auto-fix-pr) for the failing required check on run 52043501227 (head 7149597).
- Worked on a detached HEAD at `origin/feat/issue-2028-outline-review-by-coordinator`; `main` was already contained.
- Failure (both attempts): `TEST-SP09` at its 320 px check — `page wider than 320 px by 50 px:
  button[data-testid="training-review-status-returned"][data-slot="segmented-control-item"] right=370 "Zwrócony"`.
  The three Polish status labels ("Przekazany", "Zatwierdzony", "Zwrócony") with `px-4` do not fit one row of a 320 px
  phone on the CI runner's font (DejaVu Sans, lesson `button-label-nowrap-overflows-on-ci-fonts`).
- Fix: in `ReviewPage.tsx` the status track is full width and `flex-wrap` below `sm` (items `flex-auto px-3`), so a row
  that does not fit wraps and each row fills the track; from `sm` up it keeps the inline `w-fit` row with `px-4`. The fix
  does not depend on the font, so it holds whatever the fallback width is.
- Checks: `yarn test:integration:vereino --filter TEST-SP09` passed (1 passed, 3.3 min); `yarn typecheck`, eslint on
  `ReviewPage.tsx` and `yarn guard` (no blocking findings) pass. The local fallback font is narrower than CI's, so the
  local run is evidence that the layout works, not a reproduction of the CI overflow; the wrapping track removes the
  dependence on the font width.
- CI run 52049012830 on 8ed0d095f: `integration (shard 2/12)` failed in `TEST-SP01` (from #2032, older than this PR):
  the pack row's outline now carries `reviewStatus: "draft"` (an intended addition of phase 3, listed in the spec and
  `BACKWARD_COMPATIBILITY.md`), and its `toEqual` did not expect it. The test now expects `reviewStatus: 'draft'` (no
  seeded outline is submitted); `yarn test:integration:vereino --filter TEST-SP01` passed locally (1 passed).
