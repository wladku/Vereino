---
title: "Notification variables are not translated: a role or status word in a notice needs its own body key"
modules: ["activities", "notifications", "platform"]
areas: ["module-data"]
topics: ["notifications", "i18n", "body-key", "acting-role", "number-format", "plural"]
---

# Notification variables are not translated: a role or status word in a notice needs its own body key

**Context**: #139 (2026-11-06) had the in-app cancellation notice name who cancelled and in which role (R01). The notice is built with `buildBatchNotificationFromType`.

**Problem**: The platform renders `t(bodyKey, body, bodyVariables)` in the reader's locale, but the variables are inserted as they are. A `{role}` variable holding `coach` would show the English code to a Polish reader. `buildBatchNotificationFromType` always takes `bodyKey` from the type definition.

**Rule**:
- Keep only club text and names in the variables.
- For a word that must be translated (a role, a status), write one catalog key per value (`…occurrenceCancelled.bodyByCoach`, `…bodyByCoordinator`, `…bodyByAdmin`). Override the built notification's key: `{ ...buildBatchNotificationFromType(type, …), bodyKey, body: bodyKey }`.
- Fall back to the type's own body when the value is unknown. Notifications already stored keep their key.
- Numbers, months and dates are not formatted either, and the translator has no plural forms (#1606, monthly coach summary: "6.9 h" and "2026-10" for Polish readers, "1 substitutions" in English). Group the recipients by their own locale (`contactResolver(container).contacts` → `locale`, which is `localeForPerson`), send one batch per locale with the values pre-formatted by `Intl` for it, and write the catalog text so no count stands before a noun ("Sessions: {sessions}"), since a count-dependent key cannot be chosen per reader. Reference: `activities/lib/coach-summary.ts` (`coachSummaryVariables`, `recipientsByLocale`); upstream draft `.ai/upstream/2026-12-15-notification-variables-not-locale-aware.md`.

**Applies to**: `activities/services/cancellation-notice.ts`, `activities/services/coach-summary.ts` and every Vereino notification whose text depends on a translated value.
