# Run — issue #2187: new clubs offer BLIK next to the card by default

- **Trigger:** cezar `vereino-issue` run `15ced94d-b0d2-44d8-a546-b83b3b69b6bb` (label `cezar` added 2027-01-01), skill `om-auto-fix-issue`.
- **Issue:** [#2187](https://github.com/wladku/Vereino/issues/2187); owner approval of the Ask First item (money setting) recorded on the issue, 2027-01-01.
- **Branch:** `feat/issue-2187-new-clubs-blik-by-default`.
- **Design authority:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (Q-016), `.ai/specs/implemented/2026-11-14-vereino-parity-payments.md` (Q-C15).

## Goal

A club with no saved choice offers the card and BLIK; a saved choice is kept; Przelewy24 stays opt-in; settings help,
start checklist hint and treasurer guide say the same. No migration, no new route.

## Steps

1. Duplicate guard: no earlier queued/running run for #2187. Claimed the issue (assignee, `in-progress`, claim comment).
2. Found the trap: `payments_settings.online_methods` is `not null default '{card}'`, and `ensurePaymentsSettingsRow`
   creates the row with column defaults on the first save of *any* payment setting. Changing only
   `DEFAULT_ONLINE_METHODS` would have left every club that saves, say, the coach access with `{card}`.
3. `DEFAULT_ONLINE_METHODS` → `['card', 'blik']`; `ensurePaymentsSettingsRow` now writes it into the new row explicitly
   (the column default stays as migration C shipped it, so no migration and no snapshot drift).
4. Texts: `payments.settings.online.methodsHelp` and `payments.startChecklist.steps.online_payment.hint` (en, pl);
   treasurer guide (en, pl); OpenAPI description; code comments.
5. Tests: unit `online-payment.test.ts` (new default, saved card-only kept, no p24); TEST-C15 API (checkout with no
   row → card+BLIK; an unrelated save creates the row with card+BLIK; saved card-only → checkout passes only the card)
   and TEST-C15 UI (BLIK ticked before any choice; card only saved and kept).
6. Spec changelog rows for both specs.

## Decisions

- Existing rows with `{card}` are kept, even when an unrelated save created them: they cannot be told apart from a
  deliberate "card only", and the issue says a saved choice is kept. No data change.
- Entity initializer `= ['card']` left alone: nothing creates the entity through the ORM, and `defaultRaw` governs the
  schema; a comment on the property says where the default really comes from.

## Commands and results

- `yarn workspace @vereino/app jest src/modules/payments/lib/__tests__/online-payment.test.ts --coverage=false` — 8 passed.
- `yarn test:integration:vereino --filter TEST-C15` — 2 passed (API 7.8 s, UI 8.4 s).
- `yarn verify` — all 28 steps passed (lint: 0 errors, existing warnings only).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Przelewy24 by default waits for its sandbox run (out of scope).
