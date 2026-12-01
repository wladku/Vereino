# Run: lift notifications link to their session (#980)

- **Trigger:** cezar `vereino-issue` run `7cb8dc69-d892-4ec4-a2bc-29cd747b815a` (label `cezar` on #980), skill `om-auto-fix-issue`.
- **Issue:** #980 (owner-authored bug, epic #918). **Spec:** `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` (REQ-LF10, TEST-LF10).
- **Branch:** `fix/issue-980-lift-notifications-link-today`.

## Goal

The in-app lifts notices open the session page of their lift instead of Today; the lifts-disabled notice may stay on Today; the e-mails use the same link; an integration test checks `linkHref` per notice type.

## Steps

1. Duplicate guard: only this run for #980. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: `foundation/services/dispatch-worker.ts` `deliverInApp` built every in-app notification from the type definition without a `linkHref`, so the static `linkHref: '/club'` of `lifts/notifications.ts` applied; only the e-mail template's `link(params)` carried the occurrence id. The lesson `dispatch-in-app-link-is-per-type` recorded that limit.
3. Fix: an optional `inAppLink(params)` on foundation e-mail templates; the worker validates the dispatch params with the template schema and passes the result as `linkHref` when `inAppLinkHref` accepts it (a path inside the app); otherwise the type's link stays. `lifts` declares `inAppLink` through `noticePath(kind, occurrenceId)` (`lib/rules.ts`): `/club/occurrences/{id}#lifts-title`, `/club` for `disabled`; the e-mail `link` is `sessionLiftsPath(id)` for every kind, matching its "Open the session" button.
4. Tests: unit tests for `inAppLinkHref` and `noticePath`; fixture `liftNotices`/`liftNoticeHref`; TEST-LF10 asserts the link of every lifts notice read and opens the agreed notice as G2 in the browser ("Your lifts" heading); TEST-LF05 (declined, proposed, proposal declined, returned) and TEST-LF07 (session cancelled, session moved) assert their links.
5. Lesson `dispatch-in-app-link-is-per-type` updated; spec changelog file added.

## Decisions

- Extend the foundation template contract instead of one notification type per session: the target holds an id, which a static type cannot carry, and the owner's issue asks for it. `foundation` helpers are an internal surface (BACKWARD_COMPATIBILITY.md: lands with its consumers, no additive-only promise); the field is optional, so other modules are unchanged.
- `inAppLink` sees the params only (no recipient, locale or secrets), so a secret-token link can never reach the unencrypted notifications table; a link that is not a path inside the app is dropped.
- The anchor `#lifts-title` reuses the existing heading id of the session page's lifts section.

## Files

- `packages/app/src/modules/foundation/{lib/email-templates.ts,lib/__tests__/email-templates.test.ts,services/email-templates.ts,services/dispatch-worker.ts}`
- `packages/app/src/modules/lifts/{lib/rules.ts,lib/__tests__/rules.test.ts,emails/templates.ts,notifications.ts}`
- `packages/app/.ai/qa/tests/_fixtures/lifts.ts`, `packages/app/.ai/qa/tests/lifts/TEST-LF{05,07,10}-*.spec.ts`
- `.ai/lessons/dispatch-in-app-link-is-per-type.md`, `.ai/specs/changelog/2026-11-28-vereino-parent-lifts/2026-12-01-issue-980-notice-links.md`

## Results

- `yarn typecheck`: clean.
- Unit (jest, the two touched suites): 19 passed.
- `yarn test:integration:vereino --filter TEST-LF10`: 1 passed (1.3 min).
- `--filter TEST-LF05`: first run failed (expected `lifts.ended`; a driver ending a lift sends `lifts.returned`, all links were correct); fixed the expectation, rerun 1 passed. `--filter TEST-LF07`: 1 passed.
- `yarn verify`: first run failed at `lint` (2 errors, `restrict-template-expressions` on `linkHref` in the QA fixture and TEST-LF07); fixed with `String(...)`, `yarn verify --from lint`: all 21 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None known. Other modules may adopt `inAppLink` where their in-app notice should open a record (e.g. communication threads, payment orders).
