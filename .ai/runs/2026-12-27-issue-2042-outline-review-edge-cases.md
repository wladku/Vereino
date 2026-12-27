# Run: outline review edge cases after #2038 (#2042)

- **Trigger:** cezar `vereino-issue` run (task `11dc08c7`), issue #2042 labelled `cezar` by the owner.
- **Issue:** https://github.com/wladku/Vereino/issues/2042 (follow-up of the review of PR #2038, #2028).
- **Spec:** `.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` (phase 3).
- **Branch:** `fix/issue-2042-outline-review-edge-cases`.

## Goal

Fix the three non-blocking findings of the #2038 review:

1. A submit (or review) moves `updatedAt`, so `isUneditedCopy` counts an unchanged, submitted series copy as edited; when
   its session is removed the sync detaches it and it stays `submitted`, attached to nothing, on the review list.
2. A detached outline could still be reviewed (`reviewMove` did not check the attachment).
3. "Submit for review" refetched the outline and remounted the editor, dropping unsaved edits.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #2042. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `commands/review.ts`, `lib/review.ts`, `lib/outline.ts`, the sync in `commands/outlines.ts`, the list route and
   the outline page components.
3. Fixes:
   - `training.outlines.sync_sessions`: a copy kept detached goes back to `draft` (`resetReview`).
   - `reviewMove`: 409 `outline_not_attached` for an outline attached to neither a session nor an activity (after the
     stale-read check, before the status check); `commands/review.ts` passes the attachment.
   - `GET /api/training/outlines?view=review`: only outlines attached to a session or activity (covers rows detached
     before this fix).
   - `OutlineEditorPage`: the editor reports whether its form is dirty; `OutlineReviewPanel` disables "Submit for
     review" while it is and shows `training.review.unsaved` (en, pl) as the button's description.
4. Unit test in `lib/__tests__/review.test.ts`; integration test `ISSUE-2042-outline-review-detached-and-unsaved`.
5. Spec scenario + edge case, changelog file, module README.

## Decisions

- **Finding 1, option "clear the review status of an outline the sync detaches"** rather than "ignore review-only
  changes in `isUneditedCopy`": telling a review-only change from a content change needs a separate content stamp (a
  migration, Ask First), and not moving `updatedAt` on submit/review would change the optimistic-lock contract the
  review's 409 `outline_changed` relies on. Consequence: an unchanged copy that was submitted is still kept (as its
  author's own draft outline) instead of deleted; the author can delete it.
- **Finding 2:** the review command refuses, and the review list filters, detached outlines.
- **Finding 3:** disable rather than auto-save; the panel already said "save first".

## Files changed

- `packages/app/src/modules/training/commands/outlines.ts`, `commands/review.ts`, `lib/review.ts`,
  `lib/__tests__/review.test.ts`, `api/outlines/route.ts`, `api/outlines/[id]/review/route.ts`
- `packages/app/src/modules/training/components/club/OutlineEditorPage.tsx`, `OutlineReviewPanel.tsx`
- `packages/app/src/modules/training/i18n/en.json`, `pl.json`, `README.md`
- `packages/app/.ai/qa/tests/training/ISSUE-2042-outline-review-detached-and-unsaved.spec.ts`
- `.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md`, its changelog file

## Commands and results

- `yarn workspace @vereino/app jest src/modules/training/lib/__tests__/review.test.ts` — 16 passed.
- `yarn test:integration:vereino --filter ISSUE-2042` — first two runs failed, both the test's own mistakes:
  1. `Error: {"error":"Not found"}` reading the detached copy as the coach: a copy is authored like its series outline,
     so once detached it belongs to the coordinator. Fixed by reading it as the coordinator.
  2. Still 404: the copy was submitted within a second of its creation, so `isUneditedCopy` still saw it as unedited and
     the sync deleted it. Fixed by waiting 1.5 s before the submit.
  Third run: 1 passed (3.0m).
- `yarn test:integration:vereino --filter TEST-SP09` — 1 passed; `--filter TEST-O06` — 1 passed.
- `yarn verify` — all 28 steps passed. `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
