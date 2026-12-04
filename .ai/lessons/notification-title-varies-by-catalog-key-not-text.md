---
title: "A per-recipient notification title is a sibling catalog key, never a rendered string"
modules: ["foundation", "account_links", "web_push"]
areas: ["module-data", "umes"]
topics: ["notification-title", "title-key", "club-name", "jest-esm"]
---

# A per-recipient notification title is a sibling catalog key, never a rendered string

**Context**: Guardian account spec phase 5 (#1143) puts the club's short name in front of a linked person's in-app
titles. The platform stores `titleKey` + `titleVariables` and translates them in the browser
(`localizeNotificationCopy`: `t(titleKey, title, titleVariables)`); `createBatch` writes the same content for every
recipient.

**Problem**: A prefix rendered on the server is in one language and the browser translates the key over it anyway; a
generic wrapper key ("{club}: {title}") cannot translate the inner title. Changing a title key also breaks anything that
matches on it, such as web push's per-key variants (`entryForTitleKey`). Separately, a jest test cannot `require` a
module's `notifications.ts` to list title keys: many import email templates that pull in `@/modules/foundation` and
ESM-only `kysely`.

**Rule**: Vary a title per recipient by splitting the batch and giving the varied part a sibling catalog key
(`<titleKey>WithClub` = "{club}: <same text>") plus the value as a title variable. Create every Vereino notification
through `createClubNotificationBatch` from `@/modules/foundation`, never `notificationService.createBatch` directly. A new
notification title (`<module>.notifications.<x>.title` or `…Title`) needs its `WithClub` twin in en and pl
(`foundation/services/__tests__/club-title-catalogs.test.ts` fails otherwise). Code that matches on a title key reads it
through `baseTitleKey`. Catalog checks read the JSON catalogs, not the `notifications.ts` files.

**Applies to**: `packages/app/src/modules/*/notifications.ts`, every `createBatch` call site,
`foundation/services/club-title.ts`, `web_push/services/outbox.ts`, module i18n catalogs.
