# Run: issue #976 — lifts guardian view fixes

- **Goal and trigger:** cezar run `03d609dc` (`vereino-issue`, label `cezar` on #976), `om-auto-fix-issue`. Fix four defects the owner found in the guardian's lifts view on the sandbox (2026-11-30): undeclined child name in request rows, pickup place not prefilled from the chosen offer, **Poproś tego kierowcę** still shown after every ward was asked for, no notice for a counterpart without a phone.
- **Issue / spec / branch:** #976 (epic #918); spec `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` (M-P3 row); branch `fix/issue-976-guardian-view-lifts`.

## Steps

1. Duplicate guard: only this run for #976 was queued or running. Issue by the owner, unassigned, no claim; claimed (assignee, `in-progress`, `🤖` comment).
2. Triage on `main` (`e906769e`): all four defects confirmed in `lifts/components/SessionLifts.tsx`, `SessionTransport.tsx` and the catalogs. Notifications and e-mails name no child (their headers say so and the keys carry no name), so only the request row (`lifts.section.requestFor`) and the Transport tab row (`lifts.transport.requestLine`) needed new wording.
3. Fix:
   - `lifts.section.requestFor` / `lifts.transport.requestLine`: children first, then the requester — "Ola K. · prosi Anna Kowalska" / "Ola K. · asked by Anna Kowalska"; no declined form needed.
   - `lib/rules.ts`: `defaultPickupPlace` (offer place, else the session place for "from", else empty) and `wardsCanAsk` (some ward on the roster not busy in a direction), both unit-tested at 100 %.
   - Request/offer sheet: the place starts from `defaultPickupPlace` and follows the direction and the "Send to" choice while the member has not edited it (blank or still the previous default); an edit is kept.
   - Offer card: when no ward can still be asked for in the offer's direction, "Prośba wysłana: …" (`lifts-ask-offer-done`) replaces **Poproś tego kierowcę**.
   - M-P3 card: a counterpart without a phone shows `lifts.section.noPhone` (`lifts-no-phone`) and no **Zadzwoń** (the card already hid the link; the notice is new).
   - Spec M-P3 row and changelog file `2026-11-30-issue-976-guardian-view.md`.
4. Tests: TEST-LF04 asserts `myWardsOnRoster[].busy` per direction; TEST-LF08 asserts the prefilled and editable place, the undeclined request row, the hidden ask button with the "request sent" text, and the driver's no-phone notice without **Zadzwoń** (the axe loop in en/pl, light/dark at 375 px now also scans the new text).

## Decisions

- The place follows the target only while untouched, so a guardian's own place is never overwritten by switching the offer (the issue asks for "prefill, keep editable").
- "Prośba wysłana" text instead of silently hiding the button: the guardian sees why the action is gone (issue offered either).
- No change to API payloads, data or migrations (out of scope per the issue).

## Files changed

- `packages/app/src/modules/lifts/components/SessionLifts.tsx`
- `packages/app/src/modules/lifts/lib/rules.ts`, `lib/__tests__/rules.test.ts`
- `packages/app/src/modules/lifts/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/lifts/TEST-LF04-requests.spec.ts`, `TEST-LF08-session-lifts-ui.spec.ts`, `_fixtures/lifts.ts`
- `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md`, `.ai/specs/changelog/2026-11-28-vereino-parent-lifts/2026-11-30-issue-976-guardian-view.md`

## Commands and results

- `yarn generate` then `yarn typecheck`: clean.
- `jest src/modules/lifts/lib`: 5 suites, 33 tests passed.
- `yarn test:integration:vereino --filter TEST-LF04`: 1 passed (1.2m).
- `yarn test:integration:vereino --filter TEST-LF08`: 1 passed (1.5m).
- `yarn verify`: all 25 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- PR #975 (#974) edits the same component, catalogs, TEST-LF08 and spec; whichever lands second resolves a small conflict.
