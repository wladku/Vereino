---
title: "A dispatched in-app notice links to its type's static linkHref unless its e-mail template declares inAppLink"
modules: ["foundation", "facilities", "lifts", "notifications"]
areas: ["module-data", "architecture"]
topics: ["notifications", "dispatch", "link-href", "email-template"]
---

# A dispatched in-app notice links to its type's static linkHref unless its e-mail template declares inAppLink

**Context**: #287 (2026-11-18) sent the reschedule notice through the foundation `dispatch` to coordinators (target: the place's day on M-11) and to administrators (target: B-24 "Do przeniesienia"). The spec named one notification type. #980 (2026-12-01): every lifts notice opened Today (`linkHref: '/club'`) instead of the session of its lift, although the e-mail twin already linked to `/club/occurrences/{occurrenceId}`.

**Problem**: The dispatch worker builds every in-app notification with `buildBatchNotificationFromType(type, …)`. Before #980 it passed no `linkHref`, so the in-app link was always the type's static `linkHref`, and only the e-mail template's `link(params, ctx)` carried ids. A notice about one record (a session, an order, a thread) therefore opened a generic page in the app while the e-mail opened the record. One type also cannot send two audiences to two pages.

**Rule**:
- For an in-app link that needs ids from the dispatch params, declare `inAppLink(params)` on the e-mail template (`foundation/services/email-templates.ts`). The worker validates the stored params with the template's schema and uses the result as `linkHref` when it is a path inside the app (`inAppLinkHref` in `foundation/lib/email-templates.ts`); otherwise the type's `linkHref` stays as the fallback. `inAppLink` sees the params only, never the recipient, locale or secrets: a secret token link stays e-mail only. Precedent: `lifts/emails/templates.ts` (`noticePath`).
- For two audiences that need two different pages, still declare one notification type and one e-mail template per target, reusing the same title and body keys (precedent: `facilities.maintenance_due` / `…_planner`, `facilities.reschedule_needed` / `…_rentals`).
- An integration test asserts the `linkHref` of the notices it reads (`liftNotices` in `.ai/qa/tests/_fixtures/lifts.ts`).

**Applies to**: `packages/app/src/modules/*/notifications.ts`, `*/emails/templates.ts`, `foundation/services/dispatch-worker.ts`, `foundation/services/email-templates.ts`.
