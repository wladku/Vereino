import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from '@jest/globals'

// Operator usage statistics spec *Security* → Data minimisation (REQ-US11, D-034; #1396): no file of `pilot_register`
// imports another Vereino module's entities. A club's numbers reach the operator only as integers returned by that
// module's own DI service.
const MODULE_ROOT = join(__dirname, '..', '..')
const FOREIGN_ENTITIES = /from\s+['"](?:\.\.\/\.\.\/|@\/modules\/)(?!pilot_register\/)[a-z_]+\/data\/entities['"]/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

describe('pilot_register imports', () => {
  it('never imports the entities of another Vereino module', () => {
    const files = sourceFiles(MODULE_ROOT)
    expect(files.length).toBeGreaterThan(10)
    const offenders = files.filter((file) => FOREIGN_ENTITIES.test(readFileSync(file, 'utf8')))
    expect(offenders.map((file) => relative(MODULE_ROOT, file))).toEqual([])
  })

  it('recognises such an import', () => {
    expect(FOREIGN_ENTITIES.test("import { Person } from '../../people/data/entities'")).toBe(true)
    expect(FOREIGN_ENTITIES.test("import { Person } from '@/modules/people/data/entities'")).toBe(true)
    expect(FOREIGN_ENTITIES.test("import { PilotRecord } from '../data/entities'")).toBe(false)
  })
})
