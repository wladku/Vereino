// Web push spec *Risks* → "A notification type is renamed in its module" (#1123, #1124): every allow-listed type must
// still be registered in its module's `notifications.ts`, or its pushes would silently stop. Read as text, so `web_push`
// imports no other module. `lifts` builds its types from its notice kinds (`liftsTemplateId(kind)` over
// `LIFTS_NOTICE_KINDS` in `lifts/emails/templates.ts`), so a lift type is checked against that list. The reminders
// (#1125) are registered in two more shapes: `people` through `lifeCycleType('<type>', …)`, `pilot_register` through a
// template constant of its `emails/templates.ts` (`type: PILOT_ENDING_TEMPLATE`). Since #1529 the club's end reminder
// is `club_core`'s (`club_core.access_ending`), and `club_core` keeps the old type `pilot_register.pilot_ending`
// registered (`LEGACY_OWNERS`).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { PUSH_ALLOW_LIST } from '../../lib/categories'

const MODULES = path.join(__dirname, '..', '..', '..')

/** Types registered by another module than their prefix names (a moved notice keeps its old id, #1529). */
const LEGACY_OWNERS: Record<string, string> = { 'pilot_register.pilot_ending': 'club_core' }

function ownerOf(type: string): string {
  return LEGACY_OWNERS[type] ?? type.slice(0, type.indexOf('.'))
}

function read(...parts: string[]): string {
  return fs.readFileSync(path.join(MODULES, ...parts), 'utf8')
}

/**
 * Whether `notifications.ts` of `owner` registers `type`: as a literal (`type: '<type>'` or `lifeCycleType('<type>'`),
 * or as `type: <CONSTANT>` where `emails/templates.ts` exports `<CONSTANT> = '<type>'`.
 */
function registered(owner: string, type: string): boolean {
  const types = read(owner, 'notifications.ts')
  if (types.includes(`type: '${type}'`) || types.includes(`lifeCycleType('${type}'`)) return true
  const templates = path.join(MODULES, owner, 'emails', 'templates.ts')
  if (!fs.existsSync(templates)) return false
  const constant = new RegExp(`export const ([A-Z_]+) = '${type.replace(/\./g, '\\.')}'`).exec(
    fs.readFileSync(templates, 'utf8'),
  )
  return constant !== null && new RegExp(`type: ${constant[1]}[,\\s}]`).test(types)
}

/** The kinds listed in `LIFTS_NOTICE_KINDS`. */
function liftKinds(): string[] {
  const list = /export const LIFTS_NOTICE_KINDS = \[([^\]]*)\]/.exec(read('lifts', 'emails', 'templates.ts'))
  return list ? [...list[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]) : []
}

describe('push allow-list ids', () => {
  it('are registered in their module’s notifications.ts', () => {
    const kinds = liftKinds()
    expect(kinds.length).toBeGreaterThan(0)
    expect(read('lifts', 'notifications.ts')).toContain('type: liftsTemplateId(kind)')
    expect(read('lifts', 'emails', 'templates.ts')).toContain('return `lifts.${kind}`')
    for (const type of Object.keys(PUSH_ALLOW_LIST)) {
      const owner = ownerOf(type)
      if (owner === 'lifts') expect(kinds).toContain(type.slice('lifts.'.length))
      else expect([type, registered(owner, type)]).toEqual([type, true])
    }
  })

  it('recognise only a registration of that exact type', () => {
    expect(registered('club_core', 'pilot_register.pilot_ending')).toBe(true)
    expect(registered('club_core', 'club_core.access_ending')).toBe(true)
    // A module that always exists here: an Enterprise build drops the public `pilot_register` folder (#1750).
    expect(registered('people', 'pilot_register.pilot_ending')).toBe(false)
    expect(registered('people', 'people.medical_expiring')).toBe(true)
    expect(registered('club_core', 'pilot_register.pilot_ended')).toBe(false)
    expect(registered('activities', 'activities.unknown_type')).toBe(false)
  })

  it('name variant title keys that their module’s catalog still has (#1136)', () => {
    for (const [type, entry] of Object.entries(PUSH_ALLOW_LIST)) {
      const owner = ownerOf(type)
      const catalog = JSON.parse(
        fs.readFileSync(path.join(__dirname, '..', '..', '..', owner, 'i18n', 'en.json'), 'utf8'),
      ) as Record<string, string>
      for (const titleKey of Object.keys(entry.variants ?? {})) expect(catalog[titleKey]).toEqual(expect.any(String))
    }
  })
})
