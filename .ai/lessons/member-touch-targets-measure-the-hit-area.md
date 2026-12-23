---
title: "A 44 px member target is the tappable box, not the drawn box: platform Switch, Input and Checkbox draw small hit areas inside larger frames"
modules: ["platform", "people", "facilities", "communication", "activities", "payments", "enrolment", "auth", "open_events"]
areas: ["backend-ui", "testing"]
topics: ["accessibility", "touch-targets", "member-pages", "sign-in", "checkbox", "playwright"]
---

# A 44 px member target is the tappable box, not the drawn box: platform Switch, Input and Checkbox draw small hit areas inside larger frames

**Context**: E20-S12 (#491) measured every target on `/club` at 375 px (`_fixtures/touch-targets.ts`, test `platform/E20-S12-member-touch-targets.spec.ts`). Controls that looked 44 px high were not: the platform `Input` puts `className` on a wrapper `div` (`data-slot="input-wrapper"`) and the real `<input>` is only one text line (20 px) inside it, so a tap on the wrapper's padding focuses nothing; the platform `Switch` is a 32 × 20 px button and `SwitchField` toggles only on its label text; a Radix `Checkbox` is 16 px; the toast's `Alert` dismiss is 20 px. A round (`rounded-full`) button's corners are outside its hit shape, so Playwright reports "label intercepts pointer events" when it clicks the corner of a 44 px round switch.

**Problem**: Adding `min-h-11` to such a component's `className` grows the frame, not the tappable element, and an axe scan does not check target size. `min-h-11` with `inputClassName="self-stretch"` is still short: the wrapper's 1 px borders leave the inner input 42 px. E20-S12 measured only the pages it visited, so the guardian kit order form (`/club/orders/[campaignId]`, payments) kept 20 px inputs until TEST-083 found them (#548).

A `min-h-11` row is not enough either when its `<label>` does not fill it (#1268): the public sign-up consents had a 44 px row with a 19 px label, the guardian's charge cards a label around the title only, and the sign-in page (`/login`, platform markup outside `/club`) kept a 13 px "Remember me", a 16 px eye button and a 40 px submit; E20-S12 never visited them.

The same gap came back on four screens merged after #1268 (#1311): the open event sign-up consents (a copy of the enrolment `CheckField` made before its fix), the "Delete account" erasure tick, the SZSP marks and the attendant's rental page, whose shared `RentalRecord` keeps the panel's `size="sm"` buttons in its `phone` variant and whose save button is the platform `CrudForm` footer (36 px), which takes no class.

It came back again with the match squad picker (#1927, PR #1933): each player row was `min-h-11`, but its `<label htmlFor>` was one text line high, so the 16 px Radix `Checkbox` failed `ISSUE-1210` (E36 phone review, the coach's session page) in CI only; the PR's own tests never measured targets. The fix gave the label `flex min-h-11 items-center`.

**Rule**: On member pages, give a platform `Input` `className="h-12"` and `inputClassName="self-stretch"` (the inner input then fills 46 px of the 48 px field); put a switch row in `MemberSwitchField` (`@vereino/ui`), a radio or checkbox in a `<label htmlFor>` row with `min-h-11`; a heading link gets `inline-flex min-h-11 items-center`. Prove it with `undersizedTargets(page)` (hit area = the control's box or any of its labels), not by reading class names. Click a round control near its middle edge, not at a corner. The label must fill the row (`flex-1 self-stretch items-start` on a shadcn `Label`, or the whole card as the `<label>` with the title as the control's `aria-labelledby`); a shared panel component's `phone` variant gets `min-h-11` buttons and, for the `CrudForm` footer it cannot style, a `globals.css` rule scoped to a `data-variant="phone"` attribute (an arbitrary `[&_button]:min-h-11` fails `ds:check`); a copied component copies its fix too, so grep for other copies when fixing one; platform markup (`/login`) gets scoped rules in `globals.css` with negative margins that hand the extra size back (`ISSUE-1268` test).

**Applies to**: every member page, the sign-in page and the public forms (`/p/**`), including the ones E20-S12 does not visit — when a page gets a new `Input`, measure it in that page's own test; `packages/app/src/modules/*/components/club/**`, `packages/ui/src/member/**`, integration tests of member pages.
