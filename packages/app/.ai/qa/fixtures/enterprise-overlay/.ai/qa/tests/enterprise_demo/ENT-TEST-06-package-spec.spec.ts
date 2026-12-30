import { existsSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { APP_ROOT } from '../_fixtures/club'

// ENT-TEST-06 @enterprise-overlay (#2121): a stub spec the package ships under `.ai/qa/tests/<module id>/`. The overlay
// step (`scripts/enterprise-overlay.mjs`, step 4b) copies it to `packages/app/.ai/qa/tests/enterprise_demo/`, where the
// integration discovery finds it, so `yarn test:integration:vereino --filter enterprise_demo` runs it in the CI job
// `enterprise-overlay`. The relative import above is the app's shared helper, which resolves only from the copy.
test('a spec the overlaid package ships runs from the app tests and reaches its module', async ({ request }) => {
  expect(existsSync(path.join(APP_ROOT, '.ai/qa/tests/enterprise_demo/ENT-TEST-06-package-spec.spec.ts'))).toBe(true)
  const response = await request.get('/api/enterprise_demo/state')
  expect(response.status()).toBe(401)
})
