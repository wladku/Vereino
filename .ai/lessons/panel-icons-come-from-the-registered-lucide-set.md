---
title: "Panel menu and page icons resolve only names in the registered Lucide set"
modules: ["platform", "web_push"]
areas: ["backend-ui"]
topics: ["icons", "injection-menu"]
---

# Panel menu and page icons resolve only names in the registered Lucide set

**Context**: The #1166 review (#1171) suggested `BellRing` for the user menu item "Push notifications", assuming the user dropdown takes any lucide component. It does not: injected menu items go through `resolveInjectedIcon` → `resolveRegisteredLucideIconNode`, the same registry (`@open-mercato/ui/src/backend/icons/lucideRegistry.generated.tsx`) as page `icon` metadata, and that registry has `bell` but no `bell-ring`.

**Problem**: An unregistered name gives no error: the menu item draws no icon (`null`), and a page draws a placeholder. Typecheck, unit tests and the integration tests all pass.

**Rule**: Before choosing an icon for an injected menu item or a page's `icon`, grep `lucideRegistry.generated.tsx` for the kebab-case name (`BellRing` → `bell-ring`); pick a registered one.

**Applies to**: `widgets/injection/*/widget.ts` `menuItems[].icon`, `backend/**/page.meta.ts` `icon`, every module.
