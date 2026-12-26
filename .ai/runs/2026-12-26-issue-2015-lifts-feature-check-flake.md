# Run: one failed feature check hides the session Transport section for good (#2015)

- **Trigger**: cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue**: #2015 (CI flake in TEST-LF14, PR #1966). **Branch**: `fix/issue-2015-lifts-feature-check-flake`. **Spec**: none (bug fix, `direct`).

## Root cause

`SessionTransport` and the session row badge read `canViewTransport()` (`POST /api/auth/feature-check`) through react-query with `retry: false` and rendered nothing unless the answer was `true`. A network error rejects `apiCall` (the query errors and is never retried) and a 5xx was read as "no grant", so one dropped request (`net::ERR_NETWORK_CHANGED` in CI) hid the section until the next page load, with no error state.

## Changes

- `packages/ui/src/admin/granted-features.ts`: `grantedFromFeatureCheck(answer)` — the granted list of a 2xx, nothing for a 4xx refusal, `FeatureCheckFailedError` for a failure (5xx or another non-ok status); `FEATURE_CHECK_RETRIES = 2`. Unit tests in `granted-features.test.mjs` (100 % coverage kept).
- `lifts/components/lifts-client.ts`: `canViewTransport` reads the answer through the helper.
- `lifts/components/SessionTransport.tsx`: the feature query retries twice; a check that still fails shows the existing error-with-retry state (`lifts-transport-error`), whose retry refetches the failed query. A refusal still hides the section and makes no transport read.
- `lifts/widgets/injection/session-row-badge/widget.client.tsx`: the same retry (the badge stays hidden on a failure).
- `TEST-LF14`: a #2015 step — the first transport feature check is aborted and the section still appears; every check answering 503 shows the error with retry, and the retry brings the section back.
- Lesson `club-spot-widgets-hide-themselves-when-refused`: a "Repeated (#2015)" paragraph.

## Decisions

- The helper lives in `@vereino/ui` next to `grantsFeature`, because the same `retry: false` feature check is in `duties`, `groups` and `payments` (named in the issue). Those three are left unchanged here (out of the issue's acceptance; each has its own states) and are named in the lesson and the PR as follow-ups.
- Error state rather than silent hide after the retries: the acceptance asks that a transient error no longer hides the section for good.

## Commands and results

- `yarn workspace @vereino/ui test` (in `packages/ui`): 374 tests pass, all files 100 % lines/branches/functions.
- `yarn generate`, `yarn typecheck`: exit 0.
- `yarn test:integration:vereino --filter TEST-LF14`: 1 passed (3.1 min).
- `yarn verify`: green (after `yarn format` fixed two files at `format:check`); `yarn guard`: no blocking findings.

## Open problems / next steps

- Apply `grantedFromFeatureCheck` + retry to `duties/components/TodayDutiesTile.tsx`, `groups/components/GroupRecord.tsx` and `payments/components/PaymentsDashboardWidget.tsx`.
