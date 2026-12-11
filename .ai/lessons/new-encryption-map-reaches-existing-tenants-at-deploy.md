---
title: "A new or extended encryption.ts reaches existing clubs only through the pre-deploy map sync"
modules: ["foundation", "activities", "duties", "open_events", "web_push", "lifts", "pilot_register"]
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

**Rule**: Do not hand-write a map backfill migration for a new or extended `encryption.ts`: the pre-deploy step
(`scripts/vereino-predeploy.sh`) runs `yarn mercato foundation encryption-keys sync-maps --all`, which adds the declared
maps and fields every existing tenant lacks and encrypts the values the added fields already hold, one transaction per
tenant; `club_core restore-club` runs the same sync for the restored club. Any other code that creates a tenant outside
`setupInitialTenant` must seed the declared maps itself (`upsertSetupEncryptionMaps`, as `pilot_register
init-operator-scope` does). To check an environment by hand: `sync-maps --all --dry-run` lists what is missing.

**Applies to**: every module's `encryption.ts`, `foundation/services/encryption-map-sync.ts`,
`foundation/lib/encryption-map-sync.ts`, `scripts/vereino-predeploy.sh`, `docs/ops/deploy.md` (*Encryption map sync*),
`docs/ops/key-store.md` (*Commands*); integration test `ISSUE-1433-encryption-map-sync`.
