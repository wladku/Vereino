# Run: new app style phase 1, second PR — the warning-use inventory (#2162)

- **Trigger:** cezar run `f5b87f31-7a0e-4302-9d5f-240d5d456d9d` (workflow vereino-issue, `/om-auto-fix-issue 2162`), issue #2162 (E61-S01), epic #2161. The first phase 1 PR (#2182, run `2ac1afb3`) merged and released the claim, leaving this PR.
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md`, phase 1, DD-VS05; Q-VS03 answered by the owner on #2147 (yellow = "waits for your decision or action", also deadlines and payments due soon).
- **Branch:** `feat/issue-2162-warning-use-inventory`.
- **Duplicate guard:** no other queued or running run for #2162 at start.

## Steps

1. Claimed #2162 (assignee, `in-progress`, `🤖` claim comment naming this run).
2. `ds:check`: rule `warning-kind-outside-inventory` (a string literal `warning` in `packages/app/src` and `packages/ui/src`, counted per file against `packages/app/.ds-warning-inventory.json`; stale entries and malformed entries fail; exempt: `StatusTag`, `DecisionCard`, `Notice` and `notifications.ts`). Tests in `scripts/__tests__/ds-check.test.mjs` (TEST-VS02, inventory part).
3. Classification and moves, delegated to five subagents on disjoint module sets with one shared rubric (keep / neutral / late / info / error, decided by who looks at the screen): A activities, training, groups, lifts; B facilities, communication, account_links; C payments, club_documents; D people, pilot_register, duties, club_core; E open_events, enrolment, example and the `@vereino/ui` member files. Each returned a table; the coordinator reviewed and integrated.
4. Coordinator corrections: every "account not linked" banner is info (`Notice`) in all modules (the agents had split between warning and info); the club switcher's to-do dot stays a dot (an agent had made it a full tag, which truncates club names sooner, against DD-VS10), drawn by the new `StatusDot` beside `StatusTag` so the warning colour stays in an allowed component.
5. Removed all 35 `awaiting-token-outside-decision` baseline entries from `.ds-check-ignore`; generated the allow-list (94 warning kinds in 72 files, each with its signal); `docs/ux-concept/warning-inventory.md` (the table); `tokens.md` note; spec changelog file.

## Decisions

- Toasts (`flash(…, 'warning')`) follow the same rule; notification `severity` in `notifications.ts` does not (stored data painted by the platform panel; REQ-VS08).
- `ChargeStatusBadge` got an optional `payerView`: a part-paid charge is yellow only on the payer's own page.
- `Alert` has no neutral kind (`feature` shows a rocket), so a neutral notice became `Notice` (info).
- `packages/core` tone types are not scanned; `STAFF_STEP_VARIANT.pending` is noted in the inventory as a later candidate for neutral.

## Tests changed (colour kind only, as the issue allows)

- `packages/app/.ai/qa/tests/facilities/TEST-R12-member-day-page.spec.ts:213`: the rental legend swatch `warning` → `neutral` (a category is never yellow).
- `packages/app/.ai/qa/tests/people/ISSUE-1910-member-not-found-headings.spec.ts:26`: `data-status` `warning` → `information` (`MemberNotFound` is a notice).
- Unit: `club_core/lib/__tests__/start-checklist.test.ts` (`unknown` → neutral), `packages/ui` `member-not-found`, `medical-status` (orange → neutral) and `status-tag` (`StatusDot`).

## Validation

See the PR body for the final results of `yarn verify` and the local integration runs.
