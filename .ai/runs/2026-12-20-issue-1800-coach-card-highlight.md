# Run: issue #1800 — coach payments: highlight the child's card after cash, paid/total on a partly paid charge

- **Trigger:** cezar run `89e1b306-dee8-416f-81b5-cb44f1ad72f0` (workflow `vereino-issue`), skill `om-auto-fix-issue`.
- **Issue / branch:** #1800 (owner, labels `enhancement`, `priority-low`, `risk-low`) /
  `feat/issue-1800-highlight-child-card-paid-total`.
- **Spec gate:** `direct` — a small UX fix on M-18 (`/club/coach/payments`); no new contract, route, schema or
  dependency, so no spec change and no Ask First item.

## Steps

1. Duplicate guard: no other queued or running run for #1800. Claimed the issue (assignee, `in-progress`, comment).
2. `CoachPaymentsPage.tsx`:
   - after "Accept cash" the page remembers the child (`recent`); the child's card is highlighted for 6 s
     (`data-highlighted`, primary ring and tint), the focus moves to the card's heading (the form's buttons are gone)
     and the card scrolls into view (`block: 'nearest'`, no smooth scroll under reduced motion; scroll margins clear the
     toast on top and the bottom tab bar);
   - a page-level `role="status"` live region (`coach-cash-recorded`, always mounted) says "Cash recorded for {child}.
     Still to pay: {amount}." or "… Everything is paid." — the latter also when the "To pay" filter no longer lists
     the child;
   - a partly paid charge (`paid > 0 && remaining > 0`) shows "paid {paid} of {total} · {remaining} left"
     (`coach-charge-partly-paid`);
   - the banner `payments.coach.cash.help` now says the cash is recorded against the children (pl: "Gotówka przyjęta od
     rodziców jest już zapisana przy dzieciach; przekaż ją skarbnikowi."), so it cannot read as group-wide.
3. i18n: `payments.coach.chargePartlyPaid`, `payments.coach.cash.recordedDue`, `payments.coach.cash.recordedPaid` (en,
   pl); `payments.coach.cash.help` reworded.
4. TEST-045 extended: Adam's overdue fee partly paid (100 of 150) reads the paid/total line; "Accept cash" in the
   browser highlights and focuses his card only, the live region says everything is paid, no overflow at 375 px, the
   highlight fades and the announcement stays. Two screenshots (phone layout) for the acceptance criteria.

## Decisions

- No pure helper in `lib/`: the conditions are one-liners on the API view, kept in the component (covered by TEST-045).
- The highlight state lives in the page, not the card, so the announcement survives the card leaving the "To pay" list;
  it remembers its group, so switching groups never announces another group's child.

## Commands and results

- `yarn generate`: 0. `yarn typecheck`: 0. `yarn typecheck:qa`, `ds:check`, `i18n:check-hardcoded --strict`,
  `glossary:check`, `qa-texts:check`, `format:check`: passed.
- `yarn test:integration:vereino --filter TEST-045`: 1 passed (3.5m); after the scroll-margin tweak 1 passed (3.4m);
  after scoping the announcement to its group 1 passed (2.9m).
- `yarn verify`: all 28 step(s) passed.

## Open problems / next steps

- None known.
