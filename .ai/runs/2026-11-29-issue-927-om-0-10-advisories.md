# Run: clear the Open Mercato 0.10.1 advisory findings (#927)

- **Trigger:** cezar run of `om-auto-fix-issue` for issue #927 (owner-filed follow-up of PR #887), 2026-11-29.
- **Branch:** `refactor/issue-927-clear-om-0-10-advisories`. No spec: an isolated clean-up (`direct`).
- **Inputs read:** PR #887 "Not done here / follow-ups", its run log `2026-11-26-issue-498-upgrade-open-mercato-0-10-1.md`, the check rows of `.ai/skills/om-auto-upgrade-0.9.0-to-0.10.0/SKILL.md`, and the installed `@open-mercato/*` 0.10.1 sources.

## The four items

| Item | Outcome | Reason |
|---|---|---|
| `search-presenter-badge-deprecated` (`people/search.ts`) | **Fixed** | `SearchResultPresenter.badge` is `@deprecated` (no search UI renders it; removed in 0.11.0). The presenter no longer sets it; the catalog key `people.search.person.badge` became `search.entityType.people.person` (en "Person", pl "Osoba"), which `resolveEntityTypeLabel` of the search module renders beside every result. Before, the label fell back to "People · Person". |
| `money-exact-decimals` (payments gateway) | **No code change**; type comment updated | 0.10.1 `paymentGatewayService.createPaymentSession` still requires `amount: number`; `amountExact?: string` is optional and the service derives it with `resolveExactDecimal(input.amountExact, input.amount)`. `refundPayment` now accepts `number | string`, a superset of what the checkout passes. Vereino sends whole grosz divided by 100 (`toGatewayAmount`), at most two decimals, so the derived exact value is the same. The `GatewayService` subset type no longer says "0.9.0". |
| `organization-create-undo-tombstone` (`training/services/library-init.ts`) | **No change needed** | The check targets code that *lists* active organizations from raw rows. `initLibraryTenant` reads the configured library tenant and organization by primary key, and creates them itself (not through the undoable `directory` create command), so no tombstone of an undone organization creation can be the configured library organization. Adding `deletedAt: null` there would turn a soft-deleted configured row into a primary-key collision on create instead of a clear message. |
| `cli-module-command-exit-code` (three CLI comments) | **Fixed** | 0.10.1 `mercato` runs a module command through `runWithCapturedExitCode` and returns the `process.exitCode` it set, so "`process.exitCode` is dropped" is no longer true. The comments in `foundation/cli.ts`, `club_core/cli.ts` and `people/cli.ts` now say the commands fail by throwing as Vereino's convention. The same claim was in the `vereino/module-cli-exit-code` lint rule's comment and message (`eslint.vereino.mjs`) and its test comment, and in the two lessons `mercato-module-cli-exit-code` and `module-cli-exit-code-needs-a-thrown-error`; these were corrected too. The rule itself stays. |

## Files changed

- `packages/app/src/modules/people/search.ts`, `people/i18n/en.json`, `people/i18n/pl.json`
- `packages/app/src/modules/payments/services/checkout.ts` (comment)
- `packages/app/src/modules/foundation/cli.ts`, `club_core/cli.ts`, `people/cli.ts` (comments)
- `eslint.vereino.mjs` (comment, lint message), `packages/app/scripts/__tests__/eslint-vereino.test.mjs` (comment)
- `.ai/lessons/mercato-module-cli-exit-code.md`, `.ai/lessons/module-cli-exit-code-needs-a-thrown-error.md` (update note)

No migration, dependency or contract change. No `lib/**` function changed, so no new unit tests.

## Commands and results

- `yarn verify`: all 24 steps passed in one run.
- `yarn test:integration:vereino --filter TEST-F06` (people search by surname through the search tokens): 1 passed (1.2m). The log shows the known `entity_translations` query-index error with `translations` disabled (upstream finding of PR #887), not caused by this change.
- `yarn guard`: no blocking findings.
- The CLI, eslint, lesson and payments changes are comments and a lint message only; no other integration test was run for them.

## Open problems / next steps

- None from this issue. Out of scope per the issue: the upstream reports listed in PR #887 and #911.
