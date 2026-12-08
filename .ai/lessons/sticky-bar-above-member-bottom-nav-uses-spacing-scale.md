---
title: "A sticky bar on the member bottom navigation uses bottom-(--member-nav-height), never a spacing-scale guess; ds:check refuses arbitrary values and inline styles"
modules: ["activities", "ui", "people", "payments", "open_events", "enrolment", "club_core"]
areas: ["backend-ui"]
topics: ["ds-check", "tailwind", "sticky", "member-shell", "safe-area", "mobile"]
---

# A sticky bar on the member bottom navigation uses bottom-(--member-nav-height), never a spacing-scale guess; ds:check refuses arbitrary values and inline styles

**Context**: The attendance list (#99, E06-S17) needed a sticky action bar on the phone above the member shell's fixed bottom navigation (`@vereino/ui` `member-shell.tsx`). The first version, `bottom-[calc(4.5rem+env(safe-area-inset-bottom))]`, failed `yarn ds:check` with `arbitrary-tailwind`; the second, an inline `style={{ bottom: 'calc(…)' }}`, failed with `inline-style`. The bar then shipped at `bottom-24` (6 rem), and nine more bars copied it, two others `bottom-16`. #1266 (2026-12-06) found the cost: the navigation is 65 px (1 px border + `py-1` + `min-h-14` tabs) plus `env(safe-area-inset-bottom)`, so `bottom-24` floated 31 px above it on a phone and rows showed (and could be tapped) through the gap, while `bottom-16` slid under a navigation grown by an iPhone's inset.

**Problem**: No spacing-scale class equals the navigation's height, and the safe-area term cannot be added to one. A guess that "clears" the navigation leaves a visible gap or an overlap, and only a browser measurement shows it.

**Rule**: Sit a sticky (or fixed) element on the member bottom navigation with `bottom-(--member-nav-height)`: the token is `calc(4rem + 1px + env(safe-area-inset-bottom))` in `packages/app/src/app/vereino-tokens.css`, kept in step with `BottomBar` in `member-shell.tsx` (change both together). A floating card that should keep a gap adds a margin (`mb-3`), not an arbitrary `calc()`. Keep the bar under the navigation's `z-40` (`z-30`), and `sm:static` when it is only needed on a phone; the navigation shows at every width, so never `sm:bottom-0` on a bar that stays sticky. `bottom-(--x)` passes `ds:check` (only `[…]` values are refused). Do not add a `ds-check` ignore entry to get around it. Test `ISSUE-1266` asserts bar bottom = navigation top (±1 px).

**Applies to**: member (`/club/**`) pages under `packages/app/src/modules/*/components/club/`, `club_core/components/WebAppClient.tsx` (iOS install hint), `@vereino/ui` member shell, `packages/app/scripts/ds-check.mjs`.

**Addendum (#547, WCAG 2.2 SC 2.4.11)**: a sticky bar also hides the control that Tab scrolls into view under it: the browser scrolls a focused element only into the viewport, not above the bar. The list in front of the bar needs `scroll-margin-bottom` on its focusable controls of at least the bar's height plus its offset. The bar wraps and grows at 375 px, so measure it (a `ResizeObserver` writing a CSS variable with `element.style.setProperty`, since an inline `style` prop fails `ds:check`) and use `max-sm:[&_button]:scroll-mb-[calc(var(--x,0px)+var(--member-nav-height)+0.5rem)]` (see `ClubAttendancePage.tsx`, test `ISSUE-547`).
