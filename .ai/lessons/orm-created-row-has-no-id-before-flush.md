---
title: "A row created with em.create has no id before the flush when the database default generates it"
modules: ["groups", "club_documents", "platform"]
areas: ["module-data"]
topics: ["mikro-orm", "seed-defaults", "dictionaries", "scalar-ids"]
---

# A row created with em.create has no id before the flush when the database default generates it

**Context**: Issue #384 (2026-11-19) seeded the PZPN age category ranges next to the platform `DictionaryEntry` rows in `groups/services/age-categories.ts`. The first integration run failed in `yarn initialize`: `Value for AgeCategoryRange.entryId is required, 'undefined' found`.

**Problem**: `DictionaryEntry` (and every Vereino `ScopedEntityBase` entity) declares its primary key with `defaultRaw: 'gen_random_uuid()'`, so `em.create` leaves `id` undefined until the INSERT. A second row that stores the first row's id as a scalar (no ORM relation across modules) reads `undefined`; typecheck and unit tests do not see it. It came back in #1697 (2026-12-17): `club_documents.documents.publish` set `row.currentVersionId = version.id` on a fresh `ClubDocumentVersion` (`AppendOnlyEntityBase`, same `defaultRaw`), so every published document stored a NULL current version — no text for members and no way to confirm — and `club_documents.confirmations.confirm` answered `confirmationId: row.id` read before the flush (undefined). Typecheck, unit tests and the route isolation checks all passed; only the member page in a browser showed it.

**Rule**: When a write creates a row and, in the same flush, another row that names it by a scalar id, or reads the id before the flush (a pointer on another row, the command's answer, an event payload), set the row's `id` yourself (`id: randomUUID()` from `node:crypto`), as the commands already do for their own rows. Run the seed path (`yarn initialize` inside `yarn test:integration:vereino`) before trusting such a change.

**Applies to**: `seedDefaults`, CLI seeds and commands that create a platform or Vereino row together with a Vereino row keyed by its id (`packages/app/src/modules/*/services`, `commands`); every `ScopedEntityBase` and `AppendOnlyEntityBase` entity.
