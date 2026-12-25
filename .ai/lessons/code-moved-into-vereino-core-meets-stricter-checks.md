---
title: "Code moved from an app module into @vereino/core meets stricter tsc and lint rules, and node:crypto stays behind"
modules: ["payments", "platform"]
areas: ["architecture", "testing"]
topics: ["vereino-core", "refactor", "no-unchecked-indexed-access", "node-crypto", "client-bundle"]
---

# Code moved from an app module into @vereino/core meets stricter tsc and lint rules, and node:crypto stays behind

**Context**: #1952 moved `payments/lib/bank-statement.ts` (and `transferHash`) into `packages/core`. The app's typecheck and
jest passed. Then `yarn verify` failed at `typecheck:packages` and the core lint: `packages/core` turns on
`noUncheckedIndexedAccess`, `no-non-null-assertion`, `restrict-template-expressions` and `restrict-plus-operands`, and
the app doesn't. `transferHash` used `createHash` from `node:crypto`, which core must not import because client
components bundle it through `@vereino/ui`.

**Problem**: An indexed read (`records[0].cells`, a regex group in a template) that was fine in the app is
`T | undefined` in core. `!` is forbidden there, and `?? ''` adds a branch that core's 100 % branch coverage then needs
tested. A synchronous digest has no browser-safe built-in.

**Rule**: Before you call such a move done, run `yarn workspace @vereino/core typecheck`, `lint` and `test`, not only
the app's checks. Read a guaranteed index with a cast, as core already does (`match[1] as string`,
`records[i] as CsvRecord`). That keeps behaviour and coverage unchanged. Pass a digest or signature check in as a
callback that the server supplies from `node:crypto` (`transferHash(..., sha256Hex)`, `parseLicenceKey`'s
`verifySignature`). Don't hand-write the crypto in core. Before you change anything, pin the old output with
fixed-value tests.

**Applies to**: every move of module `lib/` code into `packages/core/src/` (#1826, #1952).
