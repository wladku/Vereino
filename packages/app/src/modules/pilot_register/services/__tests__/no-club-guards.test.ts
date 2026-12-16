import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from '@jest/globals'

// TEST-AS06 (club access state spec REQ-AS07, AS-AC-07; #1529): `pilot_register` reaches club routes, pages and intakes
// only through the command `club_core.access_state.set` and the DI service `clubCore.accessState`. No file of the module
// registers the API request guard, a command interceptor, a page middleware, a `/club` page, an injection widget on a
// club panel spot, the public intake service or the `account_links` club hook.
const MODULE_ROOT = join(__dirname, '..', '..')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

/** What a club guard registration looks like in a source file. */
const CLUB_GUARD_PATTERNS: readonly RegExp[] = [
  /\bapiRequestGuard\b/,
  /\bPUBLIC_INTAKE_SERVICE\b/,
  /['"]clubCore\.publicIntake['"]/,
  /['"]account_links\.club[A-Za-z]*['"]/,
  /\bCommandInterceptor\b/,
  /\bPageRouteMiddleware\b/,
  /['"]backend:layout:top['"]/,
  /['"]club_core:settings:after-form['"]/,
]

function offending(source: string): boolean {
  return CLUB_GUARD_PATTERNS.some((pattern) => pattern.test(source))
}

describe('pilot_register registers no club guard (TEST-AS06)', () => {
  it('has no page middleware, command interceptor file or /club page', () => {
    for (const path of [
      'backend/middleware.ts',
      'frontend/middleware.ts',
      'commands/interceptors.ts',
      'frontend/club',
    ]) {
      expect([path, existsSync(join(MODULE_ROOT, path))]).toEqual([path, false])
    }
  })

  it('registers no request guard, intake service, club hook, interceptor, middleware or club panel widget', () => {
    const files = sourceFiles(MODULE_ROOT)
    expect(files.length).toBeGreaterThan(10)
    const offenders = files.filter((file) => offending(readFileSync(file, 'utf8')))
    expect(offenders.map((file) => relative(MODULE_ROOT, file))).toEqual([])
  })

  it('recognises such a registration', () => {
    expect(offending('container.register({ apiRequestGuard: asValue(guard) })')).toBe(true)
    expect(offending('[PUBLIC_INTAKE_SERVICE]: asValue(x)')).toBe(true)
    expect(offending("const T = 'account_links.clubRule'")).toBe(true)
    expect(offending("const T = 'account_links.clubAccess'")).toBe(true)
    expect(offending('const interceptors: CommandInterceptor[] = []')).toBe(true)
    expect(offending("'backend:layout:top': [{ widgetId: 'x' }]")).toBe(true)
    expect(offending("commandBus.execute('club_core.access_state.set', input)")).toBe(false)
  })
})
