---
title: "The platform DataTable has no phone layout and meta.priority hides nothing; 'cards on a phone' needs its own md:hidden card list"
modules: ["facilities", "platform"]
areas: ["backend-ui", "testing"]
topics: ["data-table", "responsive", "mobile", "cards"]
---

# The platform DataTable has no phone layout and meta.priority hides nothing; 'cards on a phone' needs its own md:hidden card list

**Context**: Issue #1309 (2026-12-08): the season rentals spec asks for "cards on a phone, table from `md`" on the Series tab and the billing list, but both rendered only the platform `DataTable`. At 375 px the renter's name was all one could read; everything else sat behind a sideways scroll inside the table card. The page itself did not overflow, so TEST-SR07/SR08's `scrollWidth` checks passed.

**Problem**: `meta.priority` on a column looks like responsive hiding, but the installed `DataTable` (`responsiveClass` in `@open-mercato/ui/src/backend/DataTable.tsx`) returns `''` for every priority and relies on horizontal scrolling. It has no card mode and no custom body. A page-overflow check does not notice a table that scrolls inside its own region.

**Rule**: When a spec says "cards on a phone", render `PhoneCards` (`facilities/components/PhoneCards.tsx`, built from the table's own `columns`) or an equivalent `md:hidden` list next to the `DataTable` wrapped in `hidden md:block`, and keep loading, empty and error states shared. Cells passed to `PhoneCards` may read only `row.original`. Test it at 375 px by asserting the card testid is visible with every column's content and the table testid is hidden, not only that the page does not overflow; check at 1280 px that the table is back.

**Applies to**: staff lists under `/backend/**` built on `@open-mercato/ui/backend/DataTable` whose spec names a phone layout; integration tests that check 375 px reflow.
