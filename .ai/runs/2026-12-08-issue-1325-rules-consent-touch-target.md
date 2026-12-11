# Run: issue #1325 — rules consent touch target in the public facility request dialog

- **Trigger:** cezar label automation (`cezar` label on #1325), run `408c712b-376f-4cde-8a9f-febc9365599f`, skill `om-auto-fix-issue`.
- **Issue:** #1325 (bug, accessibility, priority-low, risk-low); owner-filed, no Ask First item.
- **Branch:** `fix/issue-1325-rules-consent-touch-target`.
- **Spec gate:** `direct` (minor UI fix).

## Steps

1. Duplicate guard: no other queued/running run for #1325. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: in `facilities/components/public/PublicRequestDialog.tsx` the consent row was `flex items-start gap-2` with
   no minimum height; the 16 px `Checkbox` and its one-line `Label` gave a hit area well under 44 × 44 px (R05.1).
3. Fix, as in `open_events` `SignupForm` `CheckField` (#1311, PR #1324): the row gets `min-h-11`, the label
   `flex-1 items-start self-stretch`, so the label fills the 44 px row and a tap anywhere beside the box toggles it.
4. Test: `TEST-039-request-ui.spec.ts` measures the open dialog at 375 px in pl and en with `undersizedTargets`
   (entries of the consent only — the rest of the dialog is out of this issue's scope), checks the label is ≥ 44 px
   high, and taps the far end of the label row to tick the box.

## Decisions

- The measurement filters `undersizedTargets` to the consent: the issue scopes out text inputs, and other dialog
  controls are not part of this issue.

## Files changed

- `packages/app/src/modules/facilities/components/public/PublicRequestDialog.tsx`
- `packages/app/.ai/qa/tests/facilities/TEST-039-request-ui.spec.ts`
- this run log

## Commands and results

- `yarn test:integration:vereino --filter TEST-039`: 1 passed (1.6 min).
- Regression oracle: the same run with the old `PublicRequestDialog.tsx` failed at the consent measurement
  (`expect(received).toEqual(expected)`, the consent listed as undersized), in both attempts.
- `yarn guard`: no blocking findings.
- `yarn verify`: first run failed at `lint` because the Playwright HTML report of the local integration run
  (`packages/app/.ai/qa/test-results/`, gitignored) was linted; removed it. Then `format:check` failed on the two
  changed files; `yarn format` fixed them. Final full `yarn verify`: all 27 steps passed.

## Open problems / next steps

- None known.
