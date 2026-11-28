---
title: "The platform's ciphertext of an empty string is <iv>::<tag>:v1, which isEncryptedPayloadShape rejects"
modules: ["foundation", "people", "platform"]
areas: ["module-data", "debugging"]
topics: ["encryption", "key-store", "guards", "erasure"]
---

# The platform's ciphertext of an empty string is <iv>::<tag>:v1, which isEncryptedPayloadShape rejects

**Context**: PR #916 (#740): the erasure step of `people life-cycle` clears a held name to `''`
(`clearHeldName`). In `vault` mode the fail-closed write guard (DD-K12) refused it with `key_store_unavailable`, so
TEST-L07, TEST-L24, TEST-O03 and TEST-086 saw `namesErased: 0` or a 503, although Vault answered and the platform had
encrypted the value.

**Problem**: AES-GCM of no bytes has an empty ciphertext, so `encryptWithAesGcm('')` returns `<iv>::<tag>:v1`.
`isEncryptedPayloadShape` (`@open-mercato/shared/lib/encryption/aes`, 0.10.1) demands a non-empty ciphertext segment and
answers `false`, so a check built on it alone calls a correctly sealed empty string plaintext.

**Rule**: A check that decides "is this value sealed?" accepts the four-part empty envelope too (`isSealedEmptyString` in
`foundation/lib/key-store.ts`) and treats a plain `''` as holding no personal data. Never loosen it further (any
string with `:v1`): the guard must still refuse real plaintext.

**Applies to**: `foundation/lib/key-store.ts` (`unencryptedWrites`), `foundation/services/encryption-guard.ts`,
`foundation encryption-keys verify` (`checkStoredValue`), any Vereino code that classifies stored values as ciphertext.
