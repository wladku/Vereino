// Web push spec *Risks* → "A notification type is renamed in its module" (#1123, #1124): every allow-listed type must
// still be registered in its module's `notifications.ts`, or its pushes would silently stop. Read as text, so `web_push`
// imports no other module. `lifts` builds its types from its notice kinds (`liftsTemplateId(kind)` over
// `LIFTS_NOTICE_KINDS` in `lifts/emails/templates.ts`), so a lift type is checked against that list.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { PUSH_ALLOW_LIST } from '../../lib/categories'

const MODULES = path.join(__dirname, '..', '..', '..')

function read(...parts: string[]): string {
  return fs.readFileSync(path.join(MODULES, ...parts), 'utf8')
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
      const owner = type.slice(0, type.indexOf('.'))
      if (owner === 'lifts') expect(kinds).toContain(type.slice('lifts.'.length))
      else expect(read(owner, 'notifications.ts')).toContain(`type: '${type}'`)
    }
  })

  it('name variant title keys that their module’s catalog still has (#1136)', () => {
    for (const [type, entry] of Object.entries(PUSH_ALLOW_LIST)) {
      const owner = type.slice(0, type.indexOf('.'))
      const catalog = JSON.parse(
        fs.readFileSync(path.join(__dirname, '..', '..', '..', owner, 'i18n', 'en.json'), 'utf8'),
      ) as Record<string, string>
      for (const titleKey of Object.keys(entry.variants ?? {})) expect(catalog[titleKey]).toEqual(expect.any(String))
    }
  })
})
