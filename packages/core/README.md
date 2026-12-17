# @vereino/core

Reusable Vereino domain logic: pure TypeScript functions, types and validation schemas shared by several modules — for example sibling-discount rules, money arithmetic in minor units, date and session ranges.

- No React, Next.js, MikroORM or Open Mercato runtime imports; everything here runs in plain Node and in tests without a database.
- Public API only through `src/index.ts`.
- Module-specific logic stays in its module in `packages/app/src/modules/<id>/`.

Check: `yarn workspace @vereino/core typecheck`.

## Role sync extension point (#1717)

`desiredRoles` (`src/roles.ts`) takes two optional inputs for modules outside the role catalogue: `declaredRoles`, the `auth` role names modules declare as their own (a held one is kept, even with the `vereino_` prefix; a catalogue role never counts as declared, `isCatalogueAuthRole`), and `moduleOwnedAccount`, which skips the `hasAccount → vereino_member` rule for an account a module owns. Both absent, the result is unchanged. Modules declare them through `people` (`people.moduleRoles.<module>`, see the `people` README, *Module roles*).
