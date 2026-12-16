# Run — club payments close-out (#1645)

- **Goal and trigger:** cezar task `ae3184b9-f013-48a5-915c-8ea1a1b03bc0` (workflow `vereino-issue`, event `issue.labeled` `cezar`), skill `om-auto-fix-issue` with the repo override. Tick AC-012 of the club payments spec from the Stripe test-mode run the owner recorded on #594, set the spec `Implemented` and move it to `implemented/`. Docs only; approved by the owner on #1645 (2026-12-16).
- **Spec / issue / branch:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (AC-012, phase 4 step 1); #1645 (epic #565, refs #594); `docs/issue-1645-club-payments-close-out`.

## The Stripe test-mode run of #594 (summary)

No keys, account ids, webhook secrets, e-mail addresses or personal data are recorded here or on #594.

- **Setup:** a Stripe sandbox account of the fictional demo club (KS Victoria) on staging; methods Card, BLIK and Przelewy24 switched on in Stripe; webhook destination `https://app.staging.vereino.org/api/payment_gateways/webhook/stripe` for `payment_intent.succeeded`, `payment_intent.payment_failed` and `payment_intent.canceled`. The club's test keys were stored with `yarn mercato gateway_stripe configure-from-env` (`enabled=true`, `apiVersion=2025-02-24.acacia`); the club's online-payment tab showed "connected (test mode)". (The panel path for the keys came later with #1147.)
- **Part 1 (2026-12-04):** a guardian paid a charge by card (Stripe test card `4242…`): passed. The `payment_intent.succeeded` webhook was accepted (HTTP 202, queued), although the endpoint's API version (`2026-11-18.endive`) differs from the pinned `2025-02-24.acacia`.
- **Part 2 (2026-12-04):** the same `payment_intent.succeeded` event was resent from the Stripe dashboard; accepted again (HTTP 202) and the charge still shows exactly one online payment: a replayed webhook creates no second payment.
- **Owner's runs (recorded 2026-12-05):** the owner paid in test mode by card and by BLIK on the club's own Stripe test account.
- **Part 3 (2026-12-09), `payer_pays`:** club setting "online payment fee" = payer pays, 1.5 %, 0 zł fixed. The guardian's payment page showed the charges 91 zł, the online payment fee 1,37 zł on its own line and the total 92,37 zł. Card payment: checkout `completed`, `amount` 9100, `fee_amount` 137, `amount_mismatch` false, webhook accepted (HTTP 202). The fulfilment books only when Stripe's amount equals `amount + fee_amount` (`fulfilmentPlan` in `payments/lib/checkout-rules.ts`), so Stripe captured 92,37 zł. The charge (130 zł, sibling discount 39 zł, due 91 zł) is `paid` with exactly one online payment of 91,00 zł; the surcharge is not booked onto the charge. The club setting went back to "club pays" afterwards.
- **Result:** the owner closed #594 on 2026-12-09: every AC-012 check done.

## Steps

1. Duplicate guard: no other queued or running run for #1645. Claimed #1645 (assignee, `in-progress`, 🤖 claim comment).
2. Read #1645 and #594 (owner comments only); checked that `TEST-021-checkout-security` asserts 403 for someone else's charge and 403 `payments_minor` for a minor, and that `TEST-019-online-checkout` covers the guardian's checkout to "Paid".
3. Spec: AC-012 ticked with the evidence above; phase 4 readiness row and step 1 row marked done; status line `Implemented` (approval references kept); `git mv` to `.ai/specs/implemented/`; its sibling links to `implemented/` specs made bare.
4. Links fixed in `BACKWARD_COMPATIBILITY.md`, `packages/app/src/modules/payments/README.md`, the club management and engineering standards specs, `product-brief.md`, `backlog.md`, D-028, D-037, the lesson `payment-gateway-events-miss-late-captures` and four implemented specs. Run logs and spec changelog files are historical records and were left as written.
5. Changelog file `.ai/specs/changelog/2026-10-27-vereino-club-payments/2026-12-16-issue-1645-implemented.md`.

## Decisions

- Przelewy24 was listed as still open in #594 part 2 and was never run. AC-012 names no payment method and the owner closed #594 as complete, so it does not block; noted in the AC evidence and the PR. If the owner wants it proven, it becomes a separate issue.
- No new test run and no code change (out of scope per #1645).

## Commands and results

- `yarn verify`: all 27 steps passed (including `spec-changelogs:check`, `lessons:check`; lint 0 errors).
- `grep -rn 2026-10-27-vereino-club-payments` outside `.ai/runs/` and `.ai/specs/changelog/`: only `implemented/` paths, or bare sibling names inside `.ai/specs/implemented/`.

## Open problems / next steps

- None for this spec. Optional: a Przelewy24 test-mode payment (owner's call).
