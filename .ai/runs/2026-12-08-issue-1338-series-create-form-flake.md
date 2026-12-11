# Run: #1338 TEST-SZ04 flake, two groupId fields on the series create form

- **Trigger**: cezar run `56dbd896-bbc6-4a9c-8547-77e5db14022e` (workflow `vereino-issue`, issue labelled `cezar`).
- **Issue**: #1338. **Branch**: `fix/issue-1338-series-create-form-flake`.
- **Goal**: find out whether the series create form really renders twice, or whether the test should scope its locator, and fix the cause.

## Steps

1. Duplicate guard: no other run for #1338 was queued or running. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the page: `activities/backend/activities/activities/create/page.tsx` wraps `ActivityCreateForm` (reads `useSearchParams`) in `<Suspense fallback={null}>`. The platform `AppShell` renders `children` only once, inside `<main id="main-content">`.
3. Diagnostic run of TEST-SZ04 (temporary code, now removed) printed the raw HTML of the `page.goto` response:
   `{"mainAt":27494,"fieldAts":[29725],"hiddenSegments":[["<div hidden id=\"S:0\">",28967]]}`. The `<main>` holds only `<!--$?--><template id="B:0"></template><!--/$-->`; the form, including `data-crud-field-id="groupId"`, comes in `<div hidden id="S:0">` after `</main>` and `</footer>`. The reveal scripts (`$RB` ×5, then `$RC(`) come about 40 kB later. React 19.2 batches and delays the reveal.
4. Conclusion: the second element is the hidden streamed copy outside `#main-content`, present only until React reveals the boundary. Nothing visible renders twice, so no UI change. Fix in the test: scope the form's locators in that section to `#main-content`. Popover options stay on `page` because they are portaled.
5. Lesson `streamed-suspense-segment-duplicates-form-outside-main` recorded.

## Decisions

- No app change. Removing the Suspense boundary would break prerendering of `useSearchParams`, and the streaming order belongs to Next.js and React, not to Vereino code.
- Only the 375 px create-form section of TEST-SZ04 is changed. Other tests that use the same pattern are covered by the lesson, not changed blindly.

## Files changed

- `packages/app/.ai/qa/tests/activities/TEST-SZ04-szsp-event-type.spec.ts`
- `.ai/lessons/streamed-suspense-segment-duplicates-form-outside-main.md`
- `.ai/runs/2026-12-08-issue-1338-series-create-form-flake.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-SZ04` (with the diagnostic): 1 passed (1.7m), and a second time with `--no-build`: 1 passed (1.6m).
- See the PR for the run after the fix and for `yarn verify`/`yarn guard`.

## Open problems / next steps

- None for this issue.
