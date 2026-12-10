import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from '@jest/globals'

// Operator usage statistics spec *Security* → Data minimisation (REQ-US11; #1400): no file of `pilot_register` imports
// another Vereino module's entities; the counts reach it only through the modules' DI contributors.
const MODULE_ROOT = join(__dirname, '..', '..')
const OTHER_ENTITIES = /from\s+['"](?:@\/modules\/(?!pilot_register\/)[\w-]+|(?:\.\.\/)+(?!pilot_register\/)[\w-]+)\/data\/entities['"]/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

describe('pilot_register module boundaries', () => {
  it("imports no other Vereino module's entities", () => {
    const offenders = sourceFiles(MODULE_ROOT)
      .filter((path) => OTHER_ENTITIES.test(readFileSync(path, 'utf8')))
      .map((path) => relative(MODULE_ROOT, path))
    expect(offenders).toEqual([])
  })

  it('recognises such an import', () => {
    expect(OTHER_ENTITIES.test("import { Person } from '../../people/data/entities'")).toBe(true)
    expect(OTHER_ENTITIES.test("import { Person } from '@/modules/people/data/entities'")).toBe(true)
    expect(OTHER_ENTITIES.test("import { PilotRecord } from '../data/entities'")).toBe(false)
  })
})
