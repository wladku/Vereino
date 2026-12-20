---
title: "A random EC private key from getPrivateKey() is 31 bytes once in 256 runs; length-checked test keys are fixed"
modules: ["web_push", "platform"]
areas: ["testing"]
topics: ["flaky-tests", "crypto", "vapid", "unit-tests"]
---

# A random EC private key from getPrivateKey() is 31 bytes once in 256 runs; length-checked test keys are fixed

**Context**: The `gate` check of PR #1823 (a docs-only PR, 2026-12-20) failed in `web_push/lib/__tests__/config.test.ts`: `vapidKeysValid(keys)` was false and `vapidKeysFromEnv` returned null for a freshly generated pair. The private key in the log, `kxXx9PCTrxTY9K4Ygd58Ql_tQXnUjzIIY9veS_Ii1A`, is 42 base64url characters, 31 bytes.

**Problem**: `crypto.createECDH(...).generateKeys()` followed by `getPrivateKey()` returns the private scalar as a big-endian number without leading zero bytes, so about one key in 256 is 31 bytes (one in 65 536 is 30). Code that requires exactly 32 bytes (the VAPID check, as the browsers and `web-push` expect) rightly rejects it, and a test that generates its key at random fails at that rate with no change near it. The public key from `getPublicKey()` (uncompressed, 65 bytes) has a fixed length and is not affected.

**Rule**: A unit test whose subject checks a private key's length uses a fixed key (`ecdh.setPrivateKey(Buffer.alloc(32, 0x5a))`) or pads the random one to 32 bytes; never a bare `generateKeys()` + `getPrivateKey()`. Code that produces a private key for storage pads it to 32 bytes.

**Applies to**: `packages/app/src/modules/web_push/lib/__tests__/config.test.ts`; any test or tool that generates EC (P-256) private keys with `node:crypto` ECDH.
