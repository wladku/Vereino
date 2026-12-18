import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { templateAgeCategoryValues } from '@vereino/core'
import { checkStarterFile, parseStarterFileName } from '../../lib/starter'

const FOOTBALL_PL = { discipline: 'football' as const, language: 'pl' }

// The content files themselves (phase 4 *Tests*: schema, tags in the lists, no duplicate keys, a source note on every
// row) and the licence check record naming every programme they are based on (AC-EX07).
const STARTER_DIR = path.join(__dirname, '..', 'starter')
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..', '..', '..', '..')
const LICENCE_RECORD = path.join(REPO_ROOT, '.ai', 'specs', 'research', '2026-12-18-starter-base-sources.md')

describe('the starter files', () => {
  const names = readdirSync(STARTER_DIR).filter((name) => name.endsWith('.json'))

  it('include the football, swimming and general sets', () => {
    expect(names).toEqual(expect.arrayContaining(['football.pl.json', 'swimming.pl.json', 'other.pl.json']))
  })

  it('use each key once across the files (the unique pair is starter_key and language)', () => {
    const keys = names.flatMap((name) => {
      const raw = JSON.parse(readFileSync(path.join(STARTER_DIR, name), 'utf8')) as { exercises: { key: string }[] }
      return raw.exercises.map((entry) => `${entry.key}.${name.split('.')[1]}`)
    })
    expect(new Set(keys).size).toBe(keys.length)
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

  // Phase 5 (E52-S06, #1738): about 30 swimming exercises from water familiarisation to strokes, for every swimming age
  // category, and about 20 general games for the warm-up, the main part and the cool-down.
  const rowsOf = (name: string, target: { discipline: 'swimming' | 'other'; language: string }) => {
    const checked = checkStarterFile(JSON.parse(readFileSync(path.join(STARTER_DIR, name), 'utf8')) as unknown, target)
    if (!checked.ok) throw new Error(checked.problems.join('; '))
    return checked.set.rows
  }

  it('give a new swimming section about 30 exercises across the swimming topics and age categories', () => {
    const rows = rowsOf('swimming.pl.json', { discipline: 'swimming', language: 'pl' })
    expect(rows.length).toBeGreaterThanOrEqual(30)
    for (const topic of [
      'water_familiarisation',
      'breathing',
      'kicking',
      'front_crawl',
      'backstroke',
      'breaststroke',
    ]) {
      expect(rows.some((entry) => entry.topics.includes(topic))).toBe(true)
    }
    for (const part of ['warm_up', 'main', 'cool_down']) {
      expect(rows.some((entry) => entry.parts.includes(part))).toBe(true)
    }
    for (const category of templateAgeCategoryValues('swimming')) {
      expect(rows.some((entry) => entry.ageCategories.includes(category))).toBe(true)
    }
  })

  it('give a club of another discipline about 20 general games without age categories', () => {
    const rows = rowsOf('other.pl.json', { discipline: 'other', language: 'pl' })
    expect(rows.length).toBeGreaterThanOrEqual(20)
    for (const part of ['warm_up', 'main', 'cool_down']) {
      expect(rows.filter((entry) => entry.parts.includes(part)).length).toBeGreaterThanOrEqual(5)
    }
    expect(rows.every((entry) => entry.ageCategories.length === 0)).toBe(true)
  })
})
