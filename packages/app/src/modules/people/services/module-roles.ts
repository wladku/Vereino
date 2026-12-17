// The module roles other modules declare for the `auth` role sync (#1717; rules in `lib/module-roles.ts`). A module
// registers its declaration from its `di.ts` with `registerModuleRoles` (checked at boot) or as a plain `asValue` under
// `people.moduleRoles.<module>`; `moduleRolesForPerson` gives the sync the declared roles to keep and whether a
// declaring module owns the person's account.
import type { EntityManager } from '@mikro-orm/postgresql'
import { asValue, type AwilixContainer } from 'awilix'
import {
  declaredModuleRoles,
  moduleRolesModules,
  moduleRolesProblem,
  moduleRolesToken,
  validModuleRoles,
  type ModuleRolesDeclaration as ModuleRolesDeclarationOf,
  type ModuleRolesSubject,
} from '../lib/module-roles'

/** A module's declaration (`lib/module-roles.ts`), `ownsAccount` reading with the sync's EntityManager. */
export type ModuleRolesDeclaration = ModuleRolesDeclarationOf<EntityManager>

/** Registers a declaration in a module's `di.ts`; throws on an invalid one so the mistake shows at boot. */
export function registerModuleRoles(container: AwilixContainer, declaration: ModuleRolesDeclaration): void {
  const problem = moduleRolesProblem(declaration)
  if (problem) throw new Error(`[internal] module roles ${declaration.module}: ${problem}`)
  container.register({ [moduleRolesToken(declaration.module)]: asValue(declaration) })
}

export type ModuleRolesForPerson = { declaredRoles: string[]; moduleOwnedAccount: boolean }

/**
 * The declared roles the sync keeps and whether any declaring module owns the subject's account. Without a
 * declaration (the public build): no declared role and no module-owned account, the behaviour before #1717.
 */
export async function moduleRolesForPerson(
  container: AwilixContainer,
  em: EntityManager,
  subject: ModuleRolesSubject,
): Promise<ModuleRolesForPerson> {
  const declarations = validModuleRoles<EntityManager>(
    moduleRolesModules(Object.keys(container.registrations)).map((module) => ({
      module,
      value: container.resolve<unknown>(moduleRolesToken(module)),
    })),
  )
  let moduleOwnedAccount = false
  for (const declaration of declarations) {
    if (declaration.ownsAccount && (await declaration.ownsAccount(em, subject))) {
      moduleOwnedAccount = true
      break
    }
  }
  return { declaredRoles: declaredModuleRoles(declarations), moduleOwnedAccount }
}
