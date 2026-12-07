---
title: "A Button on the club-coloured header uses the link variant with its own hover colours, and platform close buttons need a 44 px override"
modules: ["account_links", "platform"]
areas: ["backend-ui", "testing"]
topics: ["accessibility", "color-contrast", "touch-targets", "dark-mode", "dialog", "sheet"]
---

# A Button on the club-coloured header uses the link variant with its own hover colours, and platform close buttons need a 44 px override

**Context**: The phone review of E36–E39 (#1210) found two things that every earlier test missed. The first was the club
switcher's "Zmień klub" on the member header. Axe reported `color-contrast` (serious) in dark mode, but only after a
tap. The second was the "×" close button of every platform dialog (16 × 16 px) and sheet (32 × 32 px). Both are under
the 44 px rule (R05.1).

**Problem**: The platform `Button` `ghost` (and `muted`, `outline`) variant brings `hover:text-accent-foreground` and
`dark:hover:bg-accent/50`. On the light club header, the dark-mode `accent-foreground` is light text on a light
background. A trigger class that sets `hover:bg-club-accent-foreground/10` doesn't beat `dark:hover:bg-*`, and
`ds:check` (`manual-dark-override`) refuses a `dark:` class to override it. A phone browser keeps the hover state after
a tap, so the low-contrast state shows right after the popover opens. Axe scans of a freshly loaded page never see
it. The close buttons belong to the platform (`primitives/dialog`, `primitives/sheet`). `undersizedTargets` only
measures what is open, and the existing UI tests scan pages with the dialogs closed.

**Rule**: A `Button` on a club-coloured surface uses the `link` variant: it has no hover background or dark-mode
classes. Give it its own `text-club-accent-foreground hover:bg-club-accent-foreground/10 hover:no-underline`. Scan a
popover or menu trigger after clicking it, in both schemes. Size platform close buttons with the global rules in
`globals.css` (`[data-slot="dialog-close-button"]` and `[data-slot="sheet-content"] > button.absolute:last-child`),
not per dialog. When you add a dialog to a member page, open it in the test and run `undersizedTargets` on it.

**Applies to**: `packages/app/src/modules/account_links/components/club/ClubSwitcher.tsx`, the member and public headers,
`packages/app/src/app/globals.css`, and every `/club` test that opens a dialog or sheet.
