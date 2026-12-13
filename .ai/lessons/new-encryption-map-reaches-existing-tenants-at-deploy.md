---
title: "A new or extended encryption.ts reaches existing clubs only through the pre-deploy map sync"
modules: ["foundation", "activities", "duties", "open_events", "web_push", "lifts", "pilot_register", "facilities"]
areas: ["module-data", "debugging"]
topics: ["encryption", "encryption-maps", "predeploy"]
---

# A new or extended encryption.ts reaches existing clubs only through the pre-deploy map sync

**Context**: #1433 (manual QA of #1431). The platform copies the modules' declared encryption maps into
`encryption_maps` only when a tenant is created (`setupInitialTenant`, `entities seed-encryption`). Maps added later
(`activities:absence_notice`, `duties:*`, `open_events:*`, `web_push:*`, `lifts:*`) were missing in most staging clubs,
so their free-text columns were written in plain text while the spec, the code and the unit tests said "encrypted at
rest". Only two migrations (facilities, #1244) had backfilled their maps with `buildEncryptionMapBackfillSql`; nothing
reminded the other modules, and no test created a club before the map existed.

**Problem**: Tests always create a fresh club, which gets every map, so a missing map in an older club is invisible to
unit and integration tests alike. `foundation encryption-keys verify` checks only the maps a tenant has, so it showed no
plaintext either.

A second gap (#1523, staging 2026-12-12): `sync-maps` encrypted only the values of the fields it added itself. A map
completed by anything else (a `buildEncryptionMapBackfillSql` migration, `entities seed-encryption`, the platform's map
seeding of a new organization) gives the sync nothing to add, so values written before that stay plain forever; verify
found 4 rentals and a season series of one club in plain text under complete maps.

**Rule**: Do not hand-write a map backfill migration for a new or extended `encryption.ts`: the pre-deploy step
(`scripts/vereino-predeploy.sh`) runs `yarn mercato foundation encryption-keys sync-maps --all --reencrypt`, which adds
the declared maps and fields every existing tenant lacks and encrypts every plain value a declared field holds (the
read is narrowed in SQL to values that are no ciphertext), one transaction per tenant. Keep `--reencrypt` there: the
invariant "no declared field holds plain text after a deploy" must not depend on who completed the map. Raw SQL through
`em.execute` never contains a literal `?` (a regex `"?` included): MikroORM binds it as a parameter.
`club_core restore-club` runs the sync (without `--reencrypt`: it seals every row it writes) for the restored club. Any
other code that creates a tenant outside
`setupInitialTenant` must seed the declared maps itself (`upsertSetupEncryptionMaps`, as `pilot_register
init-operator-scope` does). To check an environment by hand: `sync-maps --all --dry-run` lists what is missing.

**Applies to**: every module's `encryption.ts`, `foundation/services/encryption-map-sync.ts`,
`foundation/lib/encryption-map-sync.ts`, `scripts/vereino-predeploy.sh`, `docs/ops/deploy.md` (*Encryption map sync*),
`docs/ops/key-store.md` (*Commands*); integration tests `ISSUE-1433-encryption-map-sync`, `ISSUE-1523-rental-encryption`.
