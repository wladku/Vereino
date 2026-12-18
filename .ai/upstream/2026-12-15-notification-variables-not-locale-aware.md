---
title: "feat(notifications): let notification variables be formatted in the reader's locale (numbers, dates, plurals)"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/13077"
found: 2026-12-15
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f056a82cd` (2026-12-15).

- `packages/shared/src/lib/i18n/translate.ts` (`format`) replaces `{name}` / `{{name}}` with `String(value)` and does nothing else: no plural selection, no number or date formatting.
- `packages/ui/src/backend/notifications/localizeNotification.ts` and `NotificationItem` render a notification as `t(titleKey, title, titleVariables)` in the reader's locale; `packages/core/src/modules/notifications/lib/notificationCopy.ts` does the same for the e-mail copy.
- `titleVariables` / `bodyVariables` are `Record<string, string>` (`notifications/data/validators.ts`, `api/openapi.js`), fixed when the notification is created.
- So a notification created for several users cannot show a count, a decimal number or a month in each reader's locale: the sender must pre-format the values in one locale, and the catalog text cannot inflect a noun by the count ("1 substitutions" in English, three plural forms in Polish).

Duplicate search (2026-12-15, `gh search issues --repo open-mercato/open-mercato --include-prs`): "plural", "notification titleVariables", "notification variables locale", "ICU MessageFormat". Related, not duplicates: open #282 ("Migrate to next-intl from custom i18n implementation", the general ICU question) and the closed per-screen plural bugs #9276, #11175, #12008 (fixed by choosing keys in code, which a stored notification cannot do).

## Vereino workaround

#1606 (`packages/app/src/modules/activities/services/coach-summary.ts`, `lib/coach-summary.ts`): the monthly coach summary groups its recipients by their own locale (`localeForPerson` through the contact resolver), sends one batch per locale with the variables pre-formatted for it (`Intl.NumberFormat`, `Intl.DateTimeFormat`), and the catalog texts label every count ("Sessions: 1") instead of inflecting a noun. A reader who switches the interface language still sees the numbers and the month as written for their profile locale.

Once upstream formats typed variables at render time (or supports plural forms), send the raw figures once and let the catalog inflect.

## Text to file

**Title:** feat(notifications): let notification variables be formatted in the reader's locale (numbers, dates, plurals)

**Problem.** A notification stores `titleVariables` / `bodyVariables` as strings, and the translator only substitutes `{name}`. A notification for many users therefore cannot show a decimal number ("6.9" vs "6,9"), a month name or a correctly inflected count in each reader's language. The sender has to guess one locale and pre-format, and catalog texts such as "{count} sessions" read "1 sessions".

**Where.** `packages/shared/src/lib/i18n/translate.ts` (`format`), `packages/ui/src/backend/notifications/localizeNotification.ts`, `packages/core/src/modules/notifications/lib/notificationCopy.ts`; the `Record<string, string>` variable schema in `notifications/data/validators.ts`.

**Proposal.** Either (a) let a variable carry a type (`{ type: 'number', value, maximumFractionDigits }`, `{ type: 'month', value: 'YYYY-MM' }`, `{ type: 'date', … }`) that the renderer formats with `Intl` in the reader's locale, or (b) support plural forms in catalog texts (ICU `{count, plural, one {…} other {…}}`, or key suffixes `.one` / `.few` / `.many` / `.other` chosen with `Intl.PluralRules` at render time). Both keep the stored notification locale-neutral.

**Workaround today.** Group recipients by locale, pre-format per locale and avoid inflected nouns in the text.
