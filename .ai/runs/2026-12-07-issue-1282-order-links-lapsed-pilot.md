# Run: order links in a club made read-only by a lapsed pilot (#1282)

- **Trigger:** Cezar `vereino-issue` run `dec9afcc-e687-4f24-b9da-b179bd8891e8`, issue #1282 labelled `cezar` (2026-12-07).
- **Issue:** #1282 — `POST /api/payments/order-links/{token}/orders` still placed an order in a club in the `read_only` or `due_for_deletion` lapse stage. Follow-up of #1233 / PR #1255 (owner review finding "Low").
- **Spec:** `.ai/specs/implemented/2026-12-01-vereino-pilot-register.md` (§8, REQ-PR12).
- **Branch:** `fix/issue-1282-order-links-lapsed-pilot`, stacked on `fix/issue-1233-lapsed-club-gdpr-rights` (PR #1255, still open): the foundation helper `assertClubTakesPublicData`, the error `club_unavailable` and the service `pilotRegisterPublicIntake` exist only there. The PR targets that branch (SDLC.md "Stacked PRs", ST-D04); the merge train retargets it to `main` once #1255 merges.

## Decisions

- **Open point (refuse as "new person's data" vs ordinary write `club_read_only`):** the owner did not answer; the `## Default applied` comment on #1282 (2026-12-07) applies the issue's proposal — `assertClubTakesPublicData` → 403 `club_unavailable`.
- **Where the check runs:** before the write transaction, in `sessionPayer` of `payments/commands/orders.ts`, for every token command (place, change, cancel). The link is only `inspect`ed there (spends nothing) on its own connection, as the other intakes check before their transaction; holding the transaction's connection while the guard reads on a fork risks the pool wait of #728. An unknown, expired or used link is left to the redemption, so its 404/410 answers are unchanged.
- **Change and cancel too:** both are writes into the read-only club through the same sessionless credential; the session's own order writes are already refused by the `pilot_register.lapse-read-only` interceptor, so refusing only the place would leave the link the one write path.
- **Page message:** the form shows a payments-specific text (`payments.orders.link.unavailable`, en + pl) for 403 `club_unavailable`, not the pilot register's "not taking sign-ups" text.
- **Test:** a new focused `payments/ISSUE-1282-order-link-lapsed-club.spec.ts` instead of growing TEST-PR09 (already 600+ lines and a 15-minute budget).

## Files changed

- `packages/app/src/modules/payments/commands/orders.ts` — `linkClubTakesData` before the transaction of a link command.
- `packages/app/src/modules/payments/components/club/orders/OrderFormSection.tsx` — 403 `club_unavailable` shows `payments.orders.link.unavailable`.
- `packages/app/src/modules/payments/components/club/orders/order-client.ts` — `sendOrderWrite` sends `OWN_FORBIDDEN_HEADERS`; without it the platform `apiFetch` threw on every 403 and the form's 403 branch never ran (pre-existing; also fixes `scope_denied` and the other 403s showing the generic save error).
- `.ai/lessons/apifetch-403-throws-before-page-branch.md` — repeat recorded.
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json` — the new text.
- `packages/app/.ai/qa/tests/payments/ISSUE-1282-order-link-lapsed-club.spec.ts` — new integration test.
- `.ai/specs/implemented/2026-12-01-vereino-pilot-register.md` §8 — the known gap replaced by the refusal; changelog file `2026-12-07-issue-1282-order-links.md`.

## Commands and results

- `yarn generate` — ok; `yarn typecheck`, `yarn typecheck:qa` — 0 errors.
- `yarn format` — 2 files reformatted.
- `yarn test:integration:vereino --filter ISSUE-1282`, run 1: the API part passed; failed in the browser on the size option (a child-only product labels it "128 — PLN 60.00"); locator fixed.
- Run 2: failed — `Expected: "This club is not taking orders…" Received: "The order could not be saved. Try again."` (the platform client threw `ForbiddenError`; see `order-client.ts` above).
- Run 3: `1 passed (1.7m)`.
- `--filter E07-S09` (the order form's client changed): `1 passed (1.7m)`. `--filter TEST-PR09` (the lapse suite on the #1255 base): `1 passed (2.1m)`.
- `yarn verify` — `all 26 step(s) passed`. `yarn guard` — no blocking findings (one warning: `AGENTS.md` changed, by #1255's commits on the base branch).

## Open problems / next steps

- The PR merges only after #1255; until then its diff against `main` includes #1255.
