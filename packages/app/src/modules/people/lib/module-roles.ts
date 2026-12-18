// Module roles of the `auth` role sync (#1717): an optional module that gives some accounts a narrow role of its own
// declares it from its `di.ts` as a `ModuleRolesDeclaration` under `moduleRolesToken(module)`
// (`people.moduleRoles.<module>`), with `registerModuleRoles` (`services/module-roles.ts`) or a plain `asValue`, so it
// never imports `people`. The role sync (`services/role-sync.ts`) then
// - keeps every declared role a user holds, even with the `vereino_` prefix (it removes every other `vereino_*` role
//   it did not grant itself), and
// - adds no derived `vereino_member` for a person whose account a declaring module owns (`ownsAccount`), so an account
//   made only for the module's role gets none of the member features.
// The declaring module grants and revokes its roles itself and seeds them in its tenant; a catalogue role
// (`vereino_member`, `vereino_coach`, …) is never a module role. Pure: no database, no container.
import { isCatalogueAuthRole } from '@vereino/core'

export const MODULE_ROLES_TOKEN_PREFIX = 'people.moduleRoles.'

/**
 * The person whose roles the sync computes, in the trusted tenant and organization; `userId` is null while `people`
 * computes the roles of an account it is about to create.
 */
export type ModuleRolesSubject = { tenantId: string; organizationId: string; personId: string; userId: string | null }

/** `Em` is the sync's EntityManager (`services/module-roles.ts` binds it); this file stays free of the ORM. */
export type ModuleRolesDeclaration<Em = unknown> = {
  /** The declaring module's id; the DI token's suffix. */
  module: string
  /** `auth` role names the module grants and revokes itself; the sync keeps them. At least one. */
  roles: readonly string[]
  /**
   * True when the person's account exists only for this module: the sync then adds no `vereino_member`. Reads with
   * `em`, the sync's transactional EntityManager, in the subject's scope only.
   */
  ownsAccount?: (em: Em, subject: ModuleRolesSubject) => Promise<boolean>
}

export function moduleRolesToken(module: string): string {
  return `${MODULE_ROLES_TOKEN_PREFIX}${module}`
}

/** The declaring module ids among DI registration names. */
export function moduleRolesModules(registrationNames: readonly string[]): string[] {
  return registrationNames
    .filter((name) => name.startsWith(MODULE_ROLES_TOKEN_PREFIX))
    .map((name) => name.slice(MODULE_ROLES_TOKEN_PREFIX.length))
}

const MODULE = /^[a-z][a-z0-9_]*$/
const ROLE = /^[a-z][a-z0-9_-]*$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Why a declaration may not be used, or null when it is valid. */
export function moduleRolesProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'declaration'
  const { module, roles, ownsAccount } = value
  if (typeof module !== 'string' || !MODULE.test(module)) return 'module'
  if (!Array.isArray(roles) || roles.length === 0) return 'roles'
  if (!roles.every((role) => typeof role === 'string' && ROLE.test(role))) return 'roles'
  if (roles.some((role) => isCatalogueAuthRole(role as string))) return 'catalogue_role'
  if (ownsAccount !== undefined && typeof ownsAccount !== 'function') return 'owns_account'
  return null
}

/**
 * The valid declarations registered under their own module id, in module order. An invalid one is left out: it keeps
 * no role and owns no account, so the sync behaves as without it.
 */
export function validModuleRoles<Em = unknown>(
  declarations: ReadonlyArray<{ module: string; value: unknown }>,
): ModuleRolesDeclaration<Em>[] {
  return declarations
    .flatMap(({ module, value }) => {
      if (moduleRolesProblem(value)) return []
      const declaration = value as ModuleRolesDeclaration<Em>
      return declaration.module === module ? [declaration] : []
    })
    .sort((a, b) => a.module.localeCompare(b.module))
}

/** Every role a declaration names, once, sorted: the sync's `declaredRoles`. */
export function declaredModuleRoles(declarations: ReadonlyArray<Pick<ModuleRolesDeclaration, 'roles'>>): string[] {
  return [...new Set(declarations.flatMap((declaration) => declaration.roles))].sort()
}
