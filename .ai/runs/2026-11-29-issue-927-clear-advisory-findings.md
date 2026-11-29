# Run: clear the advisory findings of the Open Mercato 0.10.1 upgrade (#927)

- **Trigger:** Cezar run (`om-auto-fix-issue`), issue #927 labelled `cezar` by the owner, 2026-11-29.
- **Issue:** #927, a follow-up of PR #887 ("Not done here / follow-ups" → "Advisory checks left unchanged").
- **Branch:** `chore/issue-927-clear-advisory-findings`.
- **Sources read:** PR #887 body, `.ai/runs/2026-11-26-issue-498-upgrade-open-mercato-0-10-1.md` (line 48),
  `.ai/skills/om-auto-upgrade-0.9.0-to-0.10.0/SKILL.md` (checks `search-presenter-badge-deprecated`,
  `money-exact-decimals`, `organization-create-undo-tombstone`, `cli-module-command-exit-code`), and the installed
  0.10.1 sources in `packages/app/node_modules/@open-mercato/*`.

## Items

| Item | Outcome | Why |
|---|---|---|
| Search `badge` in `people/search.ts` | **Changed** | `SearchResultPresenter.badge` is deprecated and removed in 0.11.0. The upgrade check says: delete `badge` and add `search.entityType.<module>.<entity>`, which the search UI reads (`resolveEntityTypeLabel` in `@open-mercato/search` `frontend/lib/entityTypeLabel.js`). The `people.search.person.badge` key became `search.entityType.people.person` in `en.json` and `pl.json`; no other code used the old key. |
| `amountExact` in the payments gateway | **Changed** | The 0.10.1 contract changed: `CreatePaymentSessionInput` has `amountExact?: string`, and `amount` is documented as its "Float copy; prefer the exact field". The checkout now also passes `amountExact` from the new `toGatewayAmountExact(grosz)` in `payments/lib/checkout-rules.ts` (integer string arithmetic, unit-tested), and the local `GatewayService` subset type names 0.10.1. `amount` stays because the platform still requires it. `refundPayment` only widened to `number \| string`; Vereino's call stays as it is. |
| Tombstone filter in `training/services/library-init.ts` | **No change needed** | The check targets code that *lists* active organizations from raw rows. `initLibraryTenant` lists nothing: it reads the configured library tenant and organization by id. A tombstone appears only when the `directory.organizations.create` command is undone, and the library organization is never created through that command (the init writes it directly with the ORM, so it has no undo entry), and the library tenant has no users who could undo anything. |
| Three CLI comments about `process.exitCode` | **Changed** (comments only) | 0.10.1 runs a module command through `runWithCapturedExitCode` (`@open-mercato/cli/dist/mercato.js`), which returns the `process.exitCode` the command set; `bin.js` exits with it. The comments in `foundation/cli.ts`, `club_core/cli.ts` and `people/cli.ts` said it was dropped. They now say a thrown error prints `Failed` and exits 1, and that `process.exitCode` has been passed on since 0.10. The commands keep throwing; behaviour is unchanged. The two lessons that stated the old behaviour (`mercato-module-cli-exit-code`, `module-cli-exit-code-needs-a-thrown-error`) now say it holds only before 0.10, and why the throw convention stays. |

## Decisions

- The CLI commands keep throwing instead of moving to `process.exitCode`: a refactor issue, and throwing works on every platform version and prints the `Failed` line that operators already read.
- No migration, dependency or contract change (Ask First not triggered). `amountExact` is an additive optional field of the installed contract.

## Files changed

- `packages/app/src/modules/people/search.ts`, `packages/app/src/modules/people/i18n/{en,pl}.json`
- `packages/app/src/modules/payments/lib/checkout-rules.ts`, its test, `payments/commands/checkout.ts`, `payments/services/checkout.ts`
- `packages/app/src/modules/{foundation,club_core,people}/cli.ts` (comments)
- `.ai/lessons/mercato-module-cli-exit-code.md`, `.ai/lessons/module-cli-exit-code-needs-a-thrown-error.md`

## Commands and results

- `yarn lessons:check`: valid.
- `yarn verify` (first run): failed at `lint`, verbatim: `88:100  error  Invalid type "number" of template literal expression  @typescript-eslint/restrict-template-expressions` (and `89:13`) in the new `toGatewayAmountExact`. Fixed with `String(…)`; `yarn verify --from lint` passed.
- `yarn verify` (final full run): all 24 steps passed.
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter TEST-002` (scope security, calls `/api/search/search`, so the people presenter runs): 1 passed (1.2m).
- `yarn test:integration:vereino --filter E07-S03` (online payment: `createPaymentSession` with `amountExact`): 1 passed (1.3m).
- The CLI changes are comments only; no CLI test run for them.

## Open problems / next steps

- None. The upstream reports named in the issue's "Out of scope" stay out of scope.
