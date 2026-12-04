// Web push spec *Risks* → "A notification type is renamed in its module" (#1123): every allow-listed type must still
// be registered in its module's `notifications.ts`, or its pushes would silently stop. Read as text, so `web_push`
// imports no other module.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { PUSH_ALLOW_LIST } from '../../lib/categories'

describe('push allow-list ids', () => {
  it('are registered in their module’s notifications.ts', () => {
    for (const type of Object.keys(PUSH_ALLOW_LIST)) {
      const owner = type.slice(0, type.indexOf('.'))
      const source = fs.readFileSync(path.join(__dirname, '..', '..', '..', owner, 'notifications.ts'), 'utf8')
      expect(source).toContain(`type: '${type}'`)
    }
  })
})
