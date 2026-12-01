import { describe, expect, it } from '@jest/globals'
import {
  BOY_NAMES,
  GIRL_NAMES,
  SURNAMES,
  childNames,
  guardianName,
  hashText,
  pick,
  seededRng,
} from '../pilot-seed/names'

describe('pilot seed names (pilot club seed spec PL-REQ-05)', () => {
  it('hashes and generates deterministically per seed', () => {
    expect(hashText('orly')).toBe(hashText('orly'))
    expect(hashText('orly')).not.toBe(hashText('sokoly'))
    const a = seededRng('orly')
    const b = seededRng('orly')
    const first = [a(), a(), a()]
    expect([b(), b(), b()]).toEqual(first)
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
    expect(pick(() => 0.99, ['a', 'b'])).toBe('b')
  })

  it('alternates girls and boys and never repeats a full name', () => {
    const taken = new Set<string>()
    const names = childNames(seededRng('orly'), 40, taken)
    expect(new Set(names.map((name) => `${name.firstName} ${name.lastName}`)).size).toBe(40)
    expect(taken.size).toBe(40)
    expect(names[0]?.gender).not.toBe(names[1]?.gender)
    for (const name of names) {
      expect((name.gender === 'female' ? GIRL_NAMES : BOY_NAMES).includes(name.firstName)).toBe(true)
      expect(SURNAMES.includes(name.lastName)).toBe(true)
    }
  })

  it('moves to the next first name, then to the next surname, when names are taken', () => {
    // A generator stuck at 0: girls first, always the first surname and first name.
    const stuck = () => 0
    const names = childNames(stuck, GIRL_NAMES.length * 2 + 2, new Set())
    const girls = names.filter((name) => name.gender === 'female')
    expect(girls.slice(0, GIRL_NAMES.length).every((name) => name.lastName === SURNAMES[0])).toBe(true)
    expect(girls.at(-1)?.lastName).toBe(SURNAMES[1])
    expect(girls.at(-1)?.firstName).toBe(GIRL_NAMES[0])
  })

  it('gives a guardian the child surname and an adult first name', () => {
    const child = { firstName: 'Zofia', lastName: 'Nowak', gender: 'female' as const }
    expect(guardianName(() => 0.1, child)).toMatchObject({ lastName: 'Nowak', gender: 'female' })
    expect(guardianName(() => 0.9, child)).toMatchObject({ lastName: 'Nowak', gender: 'male' })
  })
})
