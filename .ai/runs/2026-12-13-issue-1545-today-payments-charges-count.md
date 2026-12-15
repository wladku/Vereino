# Run: M-02 Today payments row counts the open charges (#1545)

- **Trigger:** cezar `vereino-issue` task 2b2fa907 (om-auto-fix-issue), issue labelled `cezar`.
- **Issue / branch:** #1545 / `feat/issue-1545-today-payments-charges-count`.

## Steps

1. Duplicate guard: no other queued or running run for #1545.
2. Claimed the issue (assignee, `in-progress`, claim comment naming this run).
3. The Today payments widget (`club-today-payments/widget.client.tsx`) now writes "due {date} · {n} charges" from `openCount`, which `GET /api/payments/my-charges/summary` already returned.
4. Plural catalog keys `payments.club.tile.chargesCount.{one,few,many,other}` in `en.json` and `pl.json` ("1 opłata", "2 opłaty", "5 opłat"), chosen with the module's `pluralFormOf` (`Intl.PluralRules`).
5. E07-S04 asserts the new `club-tile-payments-count` text for Kasia's one charge.

## Decisions

- The count is a nested span inside `club-tile-payments-due`, so the existing `toContainText` checks of the date keep working and the count has its own testid.
- The date keeps its year (#1466) instead of the mockup's short "15 Dec"; the issue only asks for the count.
- Reused `pluralFormOf` from `payments/components/client-helpers.ts` instead of adding a helper.

## Files changed

- `packages/app/src/modules/payments/widgets/injection/club-today-payments/widget.client.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/E07-S04-payer-code-and-widgets.spec.ts`
- `.ai/runs/2026-12-13-issue-1545-today-payments-charges-count.md`

## Commands and results

- `yarn test:integration:vereino --filter E07-S04`: 1 passed (2.0m).
- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None; the merge train picks the PR up once the required checks are green.
