# Run: issue #2037 — feature checks with `retry: false` hide widgets for good

- **Trigger:** cezar run `1cc00ec4-1e97-48e9-80ff-7cb58974e459` (label `cezar` on #2037), skill `om-auto-fix-issue`.
- **Issue:** #2037 (follow-up of #2015 / PR #2024). **Branch:** `fix/issue-2037-feature-checks-retry-widgets`.

## Goal

Apply the #2024 pattern (`grantedFromFeatureCheck`, `grantsFeature`, `retry: FEATURE_CHECK_RETRIES` from `@vereino/ui`)
to the feature checks of the duties Today tile, the group record and the payments dashboard widget, so one failed
check no longer hides them until a reload.

## Steps and decisions

1. Duplicate guard: only this run on #2037. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Checked each `retry: false` the issue names, as it asked:
   - `duties/components/TodayDutiesTile.tsx:33` — the feature check (`holdsFeature`). Qualifies.
   - `groups/components/GroupRecord.tsx:58` — the public preview read (`club_core` settings and sections), a data read:
     left as it is. The feature checks behind the group record are `useHasFeature` (`groups/components/useCanManageGroups.ts`),
     which swallowed a failure into a cached "not granted" for five minutes; fixed there.
   - `payments/components/PaymentsDashboardWidget.tsx:222` — `CashWithCoachesLine`, the check and the custody read in one
     query. Split into a feature-check query (retried) and the custody read (`enabled` on it, `retry: false`).
   - `PaymentsDashboardWidget.tsx:319` — the dashboard data read with its own "Try again": left as it is.
3. `duties-client.holdsFeature` now reads the answer through `grantedFromFeatureCheck` (a 5xx throws, a 4xx grants
   nothing). Every duties caller of `holdsFeature` (Today tile, the `/club/duties` pages, the session sections and the
   session row badge) now uses `retry: FEATURE_CHECK_RETRIES`: they share the query keys, and each already treats an
   error like "not granted" (`data !== true`), so after the retries the behaviour on a lasting failure is as before.
4. Coverage, after the pattern of TEST-LF14: a dropped or 503 feature check is retried and the element still appears
   without a reload — TEST-VD10 (Today duties tile), ISSUE-1774 (cash with coaches line), TEST-FI04 (group record's
   fixture import link). The helpers' unit tests (`granted-features.test.mjs`) already cover the reading; no new pure
   function.

## Files changed

- `packages/app/src/modules/duties/components/duties-client.ts`, `TodayDutiesTile.tsx`, `use-session-duties.ts`,
  `club/ClubDutiesPage.tsx`, `club/ClubFairnessPage.tsx`, `club/ClubOpenPage.tsx`, `club/ClubTemplatesPage.tsx`,
  `widgets/injection/session-row-badge/widget.client.tsx`
- `packages/app/src/modules/groups/components/useCanManageGroups.ts`
- `packages/app/src/modules/payments/components/PaymentsDashboardWidget.tsx`
- `packages/app/.ai/qa/tests/duties/TEST-VD10-my-duties-ui.spec.ts`,
  `payments/ISSUE-1774-cash-with-coaches-line.spec.ts`, `activities/TEST-FI04-fixture-import-phone-ui.spec.ts`

## Commands and results

- `yarn generate` then `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter TEST-VD10`: 1 passed (3.4m).
- `yarn test:integration:vereino --filter ISSUE-1774`: 1 passed (3.1m).
- `yarn test:integration:vereino --filter TEST-FI04`: 2 passed (3.3m).
- `yarn lessons:check`: valid (lesson `club-spot-widgets-hide-themselves-when-refused` updated).
- `yarn verify`: all 28 steps passed.
- `yarn guard`: no blocking findings.

## Follow-up run: merge of `main` (2026-12-27)

- Trigger: label `merge-train-conflict` after `main` advanced to `87fed0002` (Open Mercato 0.11.0, #1937).
- Merged `origin/main` into the PR head (no rewrite, no force-push). Only conflict: the lesson
  `club-spot-widgets-hide-themselves-when-refused.md`; kept main's new #1937 paragraph and this PR's #2015/#2037 paragraph.
- `yarn generate` + `yarn typecheck`: clean. `yarn lessons:check`: valid. `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter TEST-VD10`: 1 passed (3.1m); `--filter TEST-FI04`: 2 passed (3.6m);
  `--filter ISSUE-1774`: 1 passed (4.1m).
