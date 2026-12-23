---
title: "bug(ui): the set-a-new-password page has no heading and a 16 px reveal toggle on a phone"
status: draft
channel: issue
upstream: ""
found: 2026-12-22
open_mercato_version: 0.10.1
---

## Upstream evidence

Found in the Vereino phone review round 3 (#1903). A guardian's first sign-in goes from the club's invitation page to
the platform page `/reset/<token>`, so this page is the first screen a new parent fills in on a phone.

On upstream `main` (commit `bbf58aaf99`, checked 2026-12-22):

- `packages/core/src/modules/auth/frontend/reset/[token]/page.tsx:147` renders the page title with `CardTitle`, which
  is a `div` (`packages/ui/src/primitives/card.tsx:31`), so the page has no heading at all: no `h1` for a screen
  reader's heading navigation, and the document outline is empty.
- `packages/ui/src/primitives/password-input.tsx:86-99`: the reveal button has no size or padding, only the `size-4`
  icon, so the tap target is 16 × 16 px (measured at 375 px in Chromium). WCAG 2.2 SC 2.5.8 asks for at least 24 × 24
  px (or spacing), and the platform's own phone buttons use 44 px.
- The submit button is 36 px high (`Button` default size) on a page meant for phones.

Reproduce: request a password reset, open the `/reset/<token>` link at 375 × 780, and run axe or count the headings
(`document.querySelectorAll('h1,h2,h3').length === 0`); measure the eye button (`getBoundingClientRect()` → 16 × 16).

Duplicate search on open-mercato/open-mercato (open issues, 2026-12-22): "reset password heading OR password-input
toggle size": no results.

## Vereino workaround

None. Vereino renders the platform page (`packages/app/src/app/(frontend)/reset/page.tsx` for the request page; the
`/reset/<token>` page comes through the frontend catch-all) and does not override it.

## Text to file

**Title:** bug(ui): the set-a-new-password page has no heading and a 16 px reveal toggle on a phone

**Description**

On `/reset/<token>` (the page a new user also reaches from an invitation), at a phone width:

1. The title "Set a new password" is a `CardTitle`, which renders a `div`: the page has no heading, so screen-reader
   users cannot jump to it and the page outline is empty. The same holds for the expired-link state (line 121).
2. The `PasswordInput` reveal button is as large as its 16 px icon: 16 × 16 px, below WCAG 2.2 SC 2.5.8 (24 × 24 px).
3. The submit button is 36 px high.

**Expected**

- The title is a heading (`<CardTitle asChild><h1>…</h1></CardTitle>` or an `h1` with the same classes), also on the
  expired-link state.
- The reveal button has a tap target of at least 24 × 24 px (for example `size-8` or `min-h-11 min-w-11` with the icon
  centred), without changing the input's height.
- Optionally a 44 px submit button on narrow screens.

**Files:** `packages/core/src/modules/auth/frontend/reset/[token]/page.tsx`, `packages/ui/src/primitives/password-input.tsx`.
