# Run: the bank statement reader moves to @vereino/core (#1952)

- **Trigger:** cezar run `86ebb82a-5b0d-4302-a280-e4bfd04f55a5`, issue #1952 labelled `cezar` (owner-approved in chat, 2026-12-25; Ask First "additive change to a public contract" approved as specified).
- **Skill:** `om-auto-fix-issue` (refactor, direct — no spec needed).
- **Branch:** `refactor/issue-1952-bank-statement-core`.

## Goal

Move the bank statement reader (CSV/MT940) from `payments/lib/bank-statement.ts` to `@vereino/core`, unchanged, with
`transferHash`; payments imports it. Same fingerprint for the same club and entry, tests move with the code, core stays
framework-free, no dependency, no migration. Same kind of move as #1826.

## Steps

1. Duplicate guard: no other run for #1952. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Pinned two `transferHash` values from the **unchanged** code first (jest, `bank-matching.test.ts`, new test "keeps the
   fingerprints of earlier imports"): `026031d6…cf8aa` and `ca51971e…cfa93`.
3. `git mv` of `bank-statement.ts` to `packages/core/src/` (import of `isCalendarDate` now `#src/calendar-date`) and of its
   Jest test to `packages/core/src/__tests__/bank-statement.test.mjs`, converted to `node:test` (`it.each` became loops,
   `toEqual` → `assert.deepEqual`, `toMatchObject` → `assert.partialDeepStrictEqual`).
4. `transferHash(scopeKey, entry, sha256Hex)` added to the core file; core tests assert the same two fixed values.
5. `@vereino/core` index exports the issue's names plus `STATEMENT_COLUMNS`, `StatementColumn` and
   `REQUIRED_STATEMENT_COLUMNS`, which payments also uses (explicit list; the internal helpers stay unexported).
6. Payments imports from `@vereino/core`; `bank-matching.ts` keeps `transferHash(organizationId, entry)` as a one-line
   wrapper passing the `node:crypto` digest, so `planImport` and `commands/bank.ts` are unchanged. Path references in the
   payments README, `commands/bank.ts` and `docs/compliance/asvs-requirements.md` updated.

## Decisions

- **`transferHash` takes the digest as a third argument** instead of the issue's `transferHash(scopeKey, entry)`:
  `node:crypto` must stay out of `@vereino/core` (client components bundle it through `@vereino/ui`; same reason and pattern
  as `parseLicenceKey`'s `verifySignature` callback), Web Crypto is async, and a hand-written SHA-256 would be the "ad hoc
  crypto" AGENTS.md forbids. The value is byte-for-byte the old one (fixed-value tests in both packages).
- `parseStatement` keeps its real signature `(bytes, { format, columnProfile })` ("moved unchanged" wins over the
  issue's shorthand `parseStatement(text, format?, profile?)`).

## Commands and results

- `yarn workspace @vereino/core test` → 394 pass, coverage 100/100/100 (`bank-statement.ts` 100 %).
- `npx jest src/modules/payments --coverage=false` (packages/app) → 34 suites, 503 tests pass.
- `yarn verify` (first run) → failed at `typecheck:packages`: `src/bank-statement.ts(308,72): error TS2532: Object is
  possibly 'undefined'.` (and 7 more; core has `noUncheckedIndexedAccess`), then core lint refused `!` and
  `string | undefined` in templates. Fixed with casts in core's own style (`as string`, `as CsvRecord`); no behaviour change.
- `yarn verify --from typecheck:packages` → all 25 steps passed (build 209 s); `yarn typecheck` rerun → pass; `yarn guard`
  → no blocking findings.
- Lesson added: `.ai/lessons/code-moved-into-vereino-core-meets-stricter-checks.md`.
- No integration test added or edited; no route, command or page behaviour changed.

## Open problems / next steps

None known.
