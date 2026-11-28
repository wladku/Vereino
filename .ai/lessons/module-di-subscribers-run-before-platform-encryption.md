---
title: "A MikroORM subscriber registered from a module's di.ts runs before the platform's encryption subscriber"
modules: ["foundation", "platform"]
areas: ["architecture", "module-data"]
topics: ["encryption", "subscribers", "mikro-orm", "key-store", "guards"]
---

# A MikroORM subscriber registered from a module's di.ts runs before the platform's encryption subscriber

**Context**: The fail-closed write guard of the key store (#740, DD-K12, `foundation/services/encryption-guard.ts`)
must look at what a flush is about to write *after* the platform encrypted it, to refuse plaintext personal data while
Vault is unreachable.

**Problem**: MikroORM calls subscribers of an event in registration order (`EventManager.dispatchEvent`). The platform's
`createRequestContainer` runs every module DI registrar first and registers `TenantEncryptionSubscriber` last (and the
first request's `bootstrap` does the same after the registrars). A `beforeCreate`/`beforeUpdate` guard registered from
`di.ts` therefore runs **before** encryption and sees every encrypted field as plaintext.

**Rule**: A subscriber that must see the encrypted change set registers an installer from `di.ts` whose `beforeFlush`
appends the real subscriber on the first flush of that event manager (marked, so a cloned event manager that already
carries it is not given a second one). `beforeFlush` runs before any `beforeCreate` of the same flush, and by then the
encryption subscriber is registered. Read the change set (`args.changeSet.payload`), not the entity. Guards that do not
care about encryption (the append-only guard) can register directly.

**Applies to**: `foundation/services/encryption-guard.ts`, any Vereino MikroORM subscriber that depends on the order of
platform subscribers; `@open-mercato/shared/lib/di/container.ts`, `@open-mercato/shared/lib/encryption/subscriber.ts`.
