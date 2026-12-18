import { describe, expect, it } from '@jest/globals'
import {
  declaredModuleRoles,
  moduleRolesModules,
  moduleRolesProblem,
  moduleRolesToken,
  validModuleRoles,
  type ModuleRolesDeclaration,
} from '../module-roles'

const owns = () => Promise.resolve(true)

function declaration(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { module: 'referees', roles: ['vereino_referee'], ...overrides }
}

describe('module roles of the role sync (#1717)', () => {
  it('builds and reads the DI tokens', () => {
    expect(moduleRolesToken('referees')).toBe('people.moduleRoles.referees')
    expect(
      moduleRolesModules(['people.moduleRoles.referees', 'people.memberDestination.x.y', 'people.moduleRoles.kiosk']),
    ).toEqual(['referees', 'kiosk'])
  })

  it('accepts a valid declaration, with or without ownsAccount', () => {
    expect(moduleRolesProblem(declaration())).toBeNull()
    expect(moduleRolesProblem(declaration({ ownsAccount: owns, roles: ['vereino_referee', 'kiosk-role'] }))).toBeNull()
  })

  it('names the problem of an invalid declaration', () => {
    expect(moduleRolesProblem(null)).toBe('declaration')
    expect(moduleRolesProblem([])).toBe('declaration')
    expect(moduleRolesProblem('referees')).toBe('declaration')
    expect(moduleRolesProblem(declaration({ module: 'Referees' }))).toBe('module')
    expect(moduleRolesProblem(declaration({ module: 7 }))).toBe('module')
    expect(moduleRolesProblem(declaration({ roles: [] }))).toBe('roles')
    expect(moduleRolesProblem(declaration({ roles: 'vereino_referee' }))).toBe('roles')
    expect(moduleRolesProblem(declaration({ roles: ['Vereino Referee'] }))).toBe('roles')
    expect(moduleRolesProblem(declaration({ roles: [3] }))).toBe('roles')
    expect(moduleRolesProblem(declaration({ roles: ['vereino_referee', 'vereino_member'] }))).toBe('catalogue_role')
    expect(moduleRolesProblem(declaration({ roles: ['vereino_club_admin'] }))).toBe('catalogue_role')
    expect(moduleRolesProblem(declaration({ ownsAccount: true }))).toBe('owns_account')
  })

  it('keeps only valid declarations registered under their own module, sorted by module', () => {
    const valid = validModuleRoles([
      { module: 'referees', value: declaration() },
      { module: 'kiosk', value: declaration({ module: 'kiosk', roles: ['vereino_kiosk'] }) },
      { module: 'other', value: declaration() },
      { module: 'broken', value: declaration({ module: 'broken', roles: ['vereino_member'] }) },
    ])
    expect(valid.map((item) => item.module)).toEqual(['kiosk', 'referees'])
  })

  it('lists every declared role once, sorted', () => {
    const declarations: ModuleRolesDeclaration[] = [
      { module: 'referees', roles: ['vereino_referee', 'vereino_kiosk'] },
      { module: 'kiosk', roles: ['vereino_kiosk'], ownsAccount: owns },
    ]
    expect(declaredModuleRoles(declarations)).toEqual(['vereino_kiosk', 'vereino_referee'])
    expect(declaredModuleRoles([])).toEqual([])
  })
})
