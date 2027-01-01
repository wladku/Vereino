---
title: "Markup that exists only in the new look reads useStyleRefresh; a new Today element never joins the tile grid"
modules: ["ui", "activities", "people"]
areas: ["backend-ui", "testing"]
topics: ["new-app-style", "refresh-variant", "decision-card", "today-tiles"]
---

# Markup that exists only in the new look reads useStyleRefresh; a new Today element never joins the tile grid

**Context**: Phase 2 of the new app style (#2163) put the guardian's waiting declarations into `DecisionCard` and the
next session into a hero on Today. Two traps showed up before any code ran.

**Problem**: (1) The `--awaiting-*` and `--person-*` tokens are declared on `:root` and `.dark`, not only under
`html.vr`, so a `DecisionCard` rendered unconditionally paints the switch-off look yellow — production runs `off`
until phase 3 (DD-VS08), and no unit or integration test notices, because the integration app runs `all`. A `refresh:`
class cannot help here: the card is other markup (a section, an h3, a status band), not other classes. (2) ISSUE-493
counts the children of `club-today-tiles` (exactly the tiles, at most three, in order) and about twenty specs find the
session rows inside `club-tile-calendar`, so a hero rendered as a new grid item, or moved out of the calendar tile,
fails them.

**Rule**: Restyle with `refresh:` classes where the markup stays the same; where the new look needs different markup
(a `DecisionCard`, an extra element), branch on `useStyleRefresh()` from `@vereino/ui` (it reads `html.vr` through
`useSyncExternalStore`; false on the server and in the first client render), and keep every `data-testid` on the
element of the same meaning in both branches. A purely added visual (a `PersonMarker` beside a name the row already
shows) can stay CSS-only with `hidden refresh:inline-flex`. On Today, style an existing element as the hero (the first
session row's link) instead of adding a grid child.

**Applies to**: `packages/ui/src/member/style-refresh.ts`, every phase 2–4 screen of
`.ai/specs/2026-12-30-vereino-new-app-style.md`, `people/components/club/ClubTodayPage.tsx` and the widgets on
`vereino:club:today:sections`.
