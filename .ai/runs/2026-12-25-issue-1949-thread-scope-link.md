# Run: issue #1949 — a module thread scope may give the link of its threads

- **Trigger:** cezar run (`om-auto-fix-issue`, label `cezar` on #1949), 2026-12-25.
- **Issue:** #1949 (follow-up of #1860, D-067 PC-8). Ask First (additive change to a public contract) approved by the
  owner on the issue, 2026-12-25.
- **Branch:** `feat/issue-1949-module-thread-scope-link`.
- **Spec:** no feature spec (D-067's is private); the seam is documented in the contracts table of
  `.ai/specs/2026-11-23-vereino-enterprise-package.md`, BC §4 and the `communication` README.

## Goal

In-app and e-mail notices of a module scope's thread linked to `/club/messages/{threadId}`, which needs
`communication.view`; a participant who reads the thread on the module's own page may lack it. `ThreadScopeProvider`
gains an optional `threadHref(threadId, scopeId): string | null`.

## Steps and decisions

1. Duplicate guard: no other run of #1949. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Pure rules in `communication/lib/thread-scopes.ts`: `isSameOriginPath` (one leading `/`, never `//` or `/\`, no
   whitespace, backslash or control character, at most 500 characters), `providerThreadHref` (absent, non-function,
   `null`/`undefined` → no link and no problem; a throw → `threw`; anything else invalid, a promise included, whose
   rejection is caught so it cannot end the process → `invalid`), `messageEmailLink` and `messageInAppLink`.
3. `services/thread-scopes.ts`: the optional `threadHref` on the provider type and `threadScopeHref`, which logs a
   dropped link with the scope type and the reason only (`communication.thread_scope.href_dropped`).
   Decision: a non-function `threadHref` does not make the registration invalid (that would refuse the whole scope);
   it is ignored, as the issue asks for "absent … gives today's link".
4. The dispatch carries the link: the message templates (`communication.announcement`, `communication.reply`) gain an
   optional, validated param `link`; the e-mail link is `link ?? /club/messages/{threadId}`, the new `inAppLink` is
   `link ?? null` (null keeps the notification type's `/club/messages`, so built-in threads are unchanged). Decision:
   the link is resolved when the command enqueues (the provider is in the command's container), not in the dispatch
   worker, which has no provider of the scope and only the params.
5. `commands/threads.ts`: `create_in_scope` and a reply in a module scope's thread add `scopeLinkParam(...)`; built-in
   threads never carry `link`.
6. Tests: unit tests for every fallback (`lib/__tests__/thread-scopes.test.ts`, 100 % coverage of the file;
   `services/__tests__/thread-scopes.test.ts`). The thread scope probe gains an optional `provider.threadHref`; the new
   integration test `ISSUE-1949-module-thread-scope-link` checks the e-mail and in-app link of an announcement and a
   reply with a valid link, and the fallback for another origin and a throwing provider.
   A unit test of the templates themselves cannot run under jest (the foundation index pulls ESM `kysely`), so the link
   logic lives in `lib/` and the templates are covered by the integration test.
7. Docs: `communication/README.md`, `BACKWARD_COMPATIBILITY.md` §4, the Enterprise package spec's contracts row and
   its changelog file `2026-12-25-issue-1949-thread-scope-link.md`.

## Files changed

- `packages/app/src/modules/communication/{lib/thread-scopes.ts,services/thread-scopes.ts,emails/templates.ts,commands/threads.ts,README.md}`
- `packages/app/src/modules/communication/{lib,services}/__tests__/thread-scopes.test.ts`
- `packages/app/.ai/qa/tests/communication/{ISSUE-1949-module-thread-scope-link.spec.ts,thread-scope-probe/probe.mjs}`
- `BACKWARD_COMPATIBILITY.md`, `.ai/specs/2026-11-23-vereino-enterprise-package.md`, its changelog file, this log.

## Commands and results

- `yarn typecheck`: passed (after `yarn generate` in the fresh worktree).
- `npx jest --coverage=false src/modules/communication/lib/__tests__/thread-scopes.test.ts src/modules/communication/services/__tests__/thread-scopes.test.ts`:
  2 suites, 35 tests passed; coverage of `lib/thread-scopes.ts` 100 % lines, branches, functions.
- `yarn test:integration:vereino --filter ISSUE-1949` first run failed: `1 e-mail(s) "Scope link …" to anna-…@example.org`
  `Expected: >= 1, Received: 0` — the probe queues the dispatch in its private queue, which no worker drains. Fix: the
  probe's optional `drain: true` runs the real `foundation:dispatch-deliver` worker on that queue. Rerun: 1 passed (2.4m).
- `yarn test:integration:vereino --filter ISSUE-1860-module` (shared probe): 1 passed (3.0m).
- `yarn verify`: all 28 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None known; the first consumer is the private Enterprise module.
