import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { checkStarterFile, parseStarterFileName } from '../../lib/starter'

const FOOTBALL_PL = { discipline: 'football' as const, language: 'pl' }

// The content files themselves (phase 4 *Tests*: schema, tags in the lists, no duplicate keys, a source note on every
// row) and the licence check record naming every programme they are based on (AC-EX07).
const STARTER_DIR = path.join(__dirname, '..', 'starter')
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..', '..', '..', '..')
const LICENCE_RECORD = path.join(REPO_ROOT, '.ai', 'specs', 'research', '2026-12-18-starter-base-sources.md')

describe('the starter files', () => {
  const names = readdirSync(STARTER_DIR).filter((name) => name.endsWith('.json'))

  it('include the football set', () => {
    expect(names).toContain('football.pl.json')
  })

  it.each(names)('%s passes the check, and the licence record names each of its sources', (name) => {
    const target = parseStarterFileName(name)
    if (!target) throw new Error(`${name} is not <discipline>.<language>.json`)
    const raw = JSON.parse(readFileSync(path.join(STARTER_DIR, name), 'utf8')) as { sources: Record<string, unknown> }
    const checked = checkStarterFile(raw, target)
    if (!checked.ok) throw new Error(checked.problems.join('; '))
    for (const entry of checked.set.rows) expect(entry.sourceNote.length).toBeGreaterThan(0)
    const record = readFileSync(LICENCE_RECORD, 'utf8')
    for (const source of Object.keys(raw.sources)) expect(record).toContain(`\`${source}\``)
  })

  it('give a new football club at least 60 exercises in the planned parts (Q-EX14)', () => {
    const raw = JSON.parse(readFileSync(path.join(STARTER_DIR, 'football.pl.json'), 'utf8')) as unknown
    const checked = checkStarterFile(raw, FOOTBALL_PL)
    if (!checked.ok) throw new Error(checked.problems.join('; '))
    const rows = checked.set.rows
    expect(rows.length).toBeGreaterThanOrEqual(60)
    const fits = (part: string) => rows.filter((entry) => entry.parts.includes(part)).length
    expect(fits('warm_up')).toBeGreaterThanOrEqual(15)
    expect(fits('main')).toBeGreaterThanOrEqual(35)
    expect(fits('cool_down')).toBeGreaterThanOrEqual(10)
    for (const category of ['skrzat', 'zak', 'orlik', 'mlodzik']) {
      expect(rows.some((entry) => entry.ageCategories.includes(category))).toBe(true)
    }
  })
})
