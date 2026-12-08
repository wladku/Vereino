---
title: "A day shown on a member screen goes through a locale formatter, and one state keeps one word; pin the word with a glossary term pair"
modules: ["payments", "activities", "platform"]
areas: ["backend-ui", "testing"]
topics: ["i18n", "dates", "glossary", "catalogs", "consistency"]
---

# A day shown on a member screen goes through a locale formatter, and one state keeps one word; pin the word with a glossary term pair

**Context**: #1269 (phone review, 2026-12-06). The coach's "Płatności moich grup", the treasurer's cash desk and the panel's charge record passed `charge.dueDate` straight into `payments.ledger.dueOn`, so they showed "termin 2026-12-10" while the guardian's list showed "termin 10 gru 2026". The attendance state "Expected" read "Oczekiwany" for the coach and "Spodziewany" for the guardian. No check noticed either: the date is a placeholder value, and `glossary:check` knew neither word.

**Problem**: A `YYYY-MM-DD` value interpolated into a catalog text looks fine in English review and in tests that only check the label. Two Polish synonyms for one English word drift apart because each catalog key was translated on its own.

**Rule**: Pass every calendar day a member or panel text shows through a locale formatter: in `payments`, `formatDueDate(value, locale, short?)` from `payments/lib/charge-ledger.ts`; never the raw value. When two keys with the same English word get different Polish words, choose the majority word and add a term pair to `RETIRED_TERMS` in `packages/app/scripts/check-glossary.mjs` (`en` pattern = the English word) with its unit test, so the other word fails `yarn verify`.

**Applies to**: `packages/app/src/modules/*/components/**` texts with `{date}` placeholders; `packages/app/scripts/check-glossary.mjs`; the Polish catalogs.
