# Run log — issue #1986: the bank import Format select cuts its Polish value

- **Trigger:** cezar run `53457373-2956-473b-8264-aabea51bc90b` (`vereino-issue`, label `cezar` added on #1986), skill `om-auto-fix-issue`.
- **Issue:** #1986 (owner-filed, `bug`, `quality`, `priority-low`, `risk-low`).
- **Branch:** `fix/issue-1986-bank-import-format-select-cuts`.
- **Spec:** none (`direct` — a minor layout fix).

## Steps

1. Duplicate guard: no other queued or running run for #1986. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Root cause: `BankImportPanel.tsx` gave the Format `SelectTrigger` a fixed `w-48` (192 px); its value span is `line-clamp-1`, so "Rozpoznaj automatycznie" (Polish) lost its last letters.
3. Fix: `className="w-full sm:w-64"` — full width below `sm` (the form is a column there), 256 px from `sm`, enough for the longest option in both catalogs. No other field changed.
4. Regression check in `TEST-042`: in `pl` and `en`, at 1280 px and 375 px, the trigger shows the whole "auto" text and its value span neither overflows nor is clamped (`scrollWidth`/`scrollHeight` against the client box).

## Decisions

- A fixed `sm:w-64` rather than `sm:w-auto`: the select keeps a stable width when the value changes to the short `CSV`/`MT940` options.
- The check reloads the page per locale and width so the `locale` cookie takes effect; it reads the texts with `uiTextIn` (lesson `qa-ui-texts-from-catalogs`).

## Files changed

- `packages/app/src/modules/payments/components/bank/BankImportPanel.tsx`
- `packages/app/.ai/qa/tests/payments/TEST-042-bank-statement-import.spec.ts`
- `.ai/runs/2026-12-25-issue-1986-bank-import-format-select.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-042` → `1 passed (3.3m)`.
- `yarn verify` → `[verify] all 28 step(s) passed` (lint printed one pre-existing warning in the untouched `packages/core/src/club-url.ts`).
- `yarn guard` → `No blocking findings.`
- Not run: the extended test against the old `w-48` code (a second 3-minute build); the issue's screenshot already shows the clipped Polish value at that width.

## Open problems / next steps

None.
