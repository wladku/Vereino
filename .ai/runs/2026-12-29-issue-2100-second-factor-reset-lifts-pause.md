# Run: the second-factor reset also lifts the wrong-code pause (#2100)

- **Trigger:** cezar `vereino-issue` run on #2100 (label `cezar`), gap analysis round 4, P47 (PR #2091); owner decision 2026-12-28 recorded in the issue: the reset clears the wrong-code counter, DD-2F05 changes in the same PR. Ask First: the security rule change is approved by that decision; no migration, no new route, no dependency.
- **Branch:** `fix/issue-2100-second-factor-reset-lifts-pause`.
- **Goal:** after the administrator's reset the person can sign in and set up a new factor at once; the audit entry says the pause was lifted; nothing else lifts it.

## Steps

1. Duplicate guard: no earlier queued or running run for #2100. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Re-checked P47's references on `main`: the reset deletes identity links and sessions only (`foundation/commands/second-factor.ts`); the wrong-code times (`failedCodesKey`) are written only in `services/second-factor/challenge.ts` (`recordFailedCode`).
3. Added `clearFailures` to `challenge.ts`: takes the per-account advisory lock on the reset's transaction (the lock `recordFailedCode` takes), reads whether the account is paused (`failureCap`), deletes the cache key; a lock or store failure throws `SecondFactorUnavailable`.
4. The reset command calls it last inside its write transaction; `SecondFactorUnavailable` becomes 503 `second_factor_unavailable` and rolls the whole reset back. The result, the route answer and the shell output carry `pauseLifted`; the audit snapshot carries `pauseLifted`, and the action label reads "Reset a second factor and lifted the sign-in pause" when a pause was lifted. The admin dialog shows a matching success text.
5. Texts (en, pl): the pause message now says the administrator can lift it by resetting the second factor; the reset dialog description says a pause is lifted; two new keys.
6. Spec: DD-2F05, DD-2F07 and the vocabulary row of `implemented/2026-11-26-vereino-staff-second-factor.md`; changelog file `2026-12-29-issue-2100-reset-lifts-pause.md`.
7. Integration test `ISSUE-2100`: ten wrong codes pause a treasurer; another treasurer (403) and another club's administrator (404) cannot reset, and the pause stays; the administrator's reset answers `pauseLifted: true`; the audit entry's label and snapshot say so; the treasurer then signs in with a fresh code. `TEST-2F03` expects `pauseLifted: false` in the reset answer.

## Decisions

- **Clear inside the transaction, last:** an admin sees all or nothing (a store failure leaves links, sessions and pause unchanged, 503) instead of a reset that silently left the pause. The only window is a failed commit after the clear, which lifts a pause without the reset; accepted as negligible.
- **Only the wrong-code counter**, not the hourly challenge cap (5 per hour): the issue and the decision name the wrong-code pause only.
- The route answer gains a field (additive, BC-safe).

## Files

- `packages/app/src/modules/foundation/services/second-factor/challenge.ts`, `commands/second-factor.ts`, `api/second-factor/reset/route.ts`, `cli.ts`, `components/SecondFactorReset.tsx`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/foundation/second-factor/ISSUE-2100-reset-lifts-pause.spec.ts`, `TEST-2F03-google-and-reset.spec.ts`
- `.ai/specs/implemented/2026-11-26-vereino-staff-second-factor.md`, `.ai/specs/changelog/2026-11-26-vereino-staff-second-factor/2026-12-29-issue-2100-reset-lifts-pause.md`, this log.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-2100`: 1 passed (7.5 m).
- `yarn test:integration:vereino --filter TEST-2F03`: 1 passed (6.9 m); `--filter TEST-2F05`: 1 passed (6.4 m).
- `yarn verify`: all 28 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
