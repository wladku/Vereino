# Run: issue #1043 — glob advisories in dev tooling (dismissal)

- **Goal and trigger:** Cezar run (`vereino-issue`, task `13f6179a`) started by the `cezar` label on #1043, which asked the owner to decide between a `glob` `resolutions` override and dismissing Dependabot alerts #89 and #90.
- **Issue / branch:** #1043; `chore/issue-1043-glob-advisory-dismissal`. Source audit: #1033 (PR #1046).
- **Spec:** none (dependency triage, `direct` route).

## Steps

1. Duplicate guard: no other queued or running run for #1043.
2. Read #1043 and the owner comment of 2026-12-02 (`OWNER`): recommendation confirmed — no `resolutions`; dismiss #89 and #90 as not reachable with the written reason; Renovate picks up consumer releases.
3. Read the precedent in #741 (triage of 2026-11-27): alert #64 (`glob` 10/13) was dismissed as "not used" with the same argument.
4. Checked both alerts through the API: open, `glob`, `yarn.lock`, medium (GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c). `yarn.lock` on `main` holds `glob` 10.5.0 (`^10.0.0`, `^10.4.1`) and 13.0.6 (`^13.0.1`, `^13.0.6`; PR #1046 moves it to 13.0.7).
5. Claimed #1043 (assignee, `in-progress`, `🤖` claim comment).
6. Dismissed both alerts with `dismissed_reason=not_used` and a comment naming #1043 and the reason:
   - #89 (AbortSignal bypass, glob 10.5.0): only dev/build tooling (`archiver-utils` ← `archiver` ← `testcontainers`, `test-exclude` for coverage); no caller passes an AbortSignal; fix needs glob 13, outside the consumers' ranges.
   - #90 (`ignore` without `braceExpandMax`, glob 13.x): only dev tooling (`@jest/reporters`, `react-email`, Storybook docgen); every pattern is our own config; fix needs glob 14.0.6.

## Decisions

- `not_used` (GitHub's "vulnerable code is not actually used") matches the owner's wording "not reachable" and the #64 precedent.
- No manifest, lockfile or `resolutions` change: a major override is Ask First and the owner declined it.

## Files changed

- `.ai/runs/2026-12-02-issue-1043-glob-advisory-dismissal.md` (this log).

## Commands and results

- `gh api -X PATCH repos/wladku/Vereino/dependabot/alerts/89 … dismissed_reason=not_used` → `{"number":89,"state":"dismissed","dismissed_reason":"not_used"}`
- `gh api -X PATCH repos/wladku/Vereino/dependabot/alerts/90 … dismissed_reason=not_used` → `{"number":90,"state":"dismissed","dismissed_reason":"not_used"}`
- No code changed, so no gate run is needed for behaviour; `yarn verify` is left to CI for this docs-only change.

## Open problems / next steps

- When `archiver-utils`, `test-exclude`, `@jest/reporters`, `react-email` or the Storybook docgen plugin release on a fixed `glob` line, Renovate raises the update; a reopened or new `glob` alert is triaged again.
