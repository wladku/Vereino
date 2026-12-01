---
title: "Set a hashed field's lookup hash on insert yourself: the platform may fill it only on update"
modules: ["people", "foundation"]
areas: ["module-data", "debugging"]
topics: ["encryption", "lookup-hash", "external-id", "pesel", "job-context"]
---

# Set a hashed field's lookup hash on insert yourself: the platform may fill it only on update

**Context**: The pilot club seed (#968, TEST-PL07) adopts persons a crashed run created by their `external_id` (`pilot:<key>`), read through `personExternalId.lookup()` on `external_id_hash`. The adoption missed every person: of 37 persons created by `people.persons.create` in a job context (`jobCommandContext`), only the two that were later updated (their accounts linked) had `external_id_hash`; the encrypted columns themselves were encrypted correctly.

**Problem**: The encryption service writes the `<field>_hash` sibling when it handles an update, but an insert through the command in a job context got none. A missing hash silently disables the duplicate check (`external_id_duplicate`, `pesel_duplicate`) and the partial unique indexes for that row, and any lookup by the hashed value.

**Rule**: A create that stores a hashed encrypted field sets the hash itself with the platform's value, `hashForLookup(plain)` from `@open-mercato/shared/lib/encryption/aes` (no context argument, as the encryption service calls it), as `people.persons.create` now does for `pesel_hash` and `external_id_hash`. When a lookup by a hashed field misses, first check in SQL that the row has the hash (`count(col) = count(col_hash)`).

**Applies to**: `people/commands/persons.ts`; any entity with `encryptedField({ hash: true })` written by a job command, an import or a seed.
