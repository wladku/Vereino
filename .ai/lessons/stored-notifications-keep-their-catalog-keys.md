---
title: "A stored in-app notification renders its own title and body keys: moving or renaming a type keeps the old catalog keys"
modules: ["club_core", "pilot_register", "notifications"]
areas: ["module-data", "debugging"]
topics: ["notifications", "i18n", "title-key", "deprecation"]
---

# A stored in-app notification renders its own title and body keys: moving or renaming a type keeps the old catalog keys

**Context**: PR #1534 (#1529) moved the club administrators' pilot notices from `pilot_register` to `club_core`. It kept the old types `pilot_register.pilot_ending` and `.pilot_lapse` registered (now in `club_core`, pointing at the new `club_core.notifications.*` keys), and removed the `pilot_register.notifications.pilotEnding.*` and `pilotLapse.*` keys from the catalogs. Manual QA on a copy of real data found that the bell showed rows sent before the deploy as raw keys.

**Problem**: A notification row stores its own `title_key` and `body_key`, copied from the type when it was sent. When the bell renders a row, it uses those stored keys, not the type's current `titleKey`/`bodyKey`. Re-registering the type does not help, and no typecheck, unit test or i18n check notices a missing key.

**Rule**: When an in-app type is renamed, moved to another module or given new keys, keep the old `title`, `titleWithClub` and `body` keys in every catalog for the deprecation window. Pin them with a unit test that reads the catalogs (`pilot_register/lib/__tests__/legacy-notification-keys.test.ts`). Remove them only when no stored row can still carry them.

**Applies to**: `notifications.ts` of every Vereino module, module `i18n/*.json`, and any spec that renames a notice type.
