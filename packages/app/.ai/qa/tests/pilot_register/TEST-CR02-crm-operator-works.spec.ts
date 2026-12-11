import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { signInBrowserContext } from '../_fixtures/auth'
import { call, uniqueSuffix } from '../_fixtures/club'
import { OPERATOR_EMAIL, initOperator, operatorSession } from '../_fixtures/pilot-register'

// TEST-CR02 (operator CRM spec *Integration Coverage*, REQ-CR01, REQ-CR06, REQ-CR12, CR-AC-01, CR-AC-04; DD-CR02,
// DD-CR06; #1444): after `init-operator-scope` the operator tenant has the "Vereino pilots" pipeline with its seven
// stages in order (a second run creates nothing), and the operator creates a company, a person, a deal in that pipeline
// and a planned next step, and moves the deal through every stage; each write is audited in the operator scope. The
// operator's CRM pages open in English and Polish, on a desktop and at 375 px, without a refused or failed API call.
test.describe.configure({ timeout: 600_000 })

const STAGES = ['Contact', 'Demo', 'Pilot', 'Deciding', 'Paid', 'Refused', 'Silent']

type Item = Record<string, unknown> & { id: string }

/** Collects every API answer of the page that is refused (401/403) or failed (5xx). */
function watchApi(page: Page): string[] {
  const bad: string[] = []
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (!url.pathname.startsWith('/api/')) return
    // The panel header's own person read: the operator has no club person, and it asks with `OWN_FORBIDDEN_HEADERS`
    // (no toast), on every panel page, CRM or not.
    if (url.pathname === '/api/people/me') return
    const status = response.status()
    if (status === 401 || status === 403 || status >= 500) bad.push(`${status} ${url.pathname}`)
  })
  return bad
}

test('TEST-CR02 the operator works in the CRM with the Vereino pilots pipeline', async ({ request, page }) => {
  const { init, token, password } = await operatorSession(request)

  // The pipeline and its stages, in order; a second run of the init creates nothing.
  const pipelines = await call<{ items: Item[] }>(request, 'GET', '/api/customers/pipelines', token)
  expect(pipelines.status, JSON.stringify(pipelines.body)).toBe(200)
  const pipeline = pipelines.body?.items.find((item) => item.name === 'Vereino pilots')
  expect(pipeline, JSON.stringify(pipelines.body)).toBeTruthy()
  const pipelineId = String(pipeline?.id)
  const stagesOf = async () => {
    const answer = await call<{ items: Item[] }>(
      request,
      'GET',
      `/api/customers/pipeline-stages?pipelineId=${pipelineId}`,
      token,
    )
    expect(answer.status).toBe(200)
    return answer.body?.items ?? []
  }
  const stages = await stagesOf()
  expect(stages.map((stage) => stage.label)).toEqual(STAGES)
  const again = initOperator() as ReturnType<typeof initOperator> & {
    crm?: { pipelineId: string; pipelineCreated: boolean; stagesCreated: number }
  }
  expect(again.crm).toEqual({ pipelineId, pipelineCreated: false, stagesCreated: 0 })
  expect((await stagesOf()).map((stage) => stage.label)).toEqual(STAGES)

  // A company, a person, a deal in the pipeline and a planned next step.
  const suffix = uniqueSuffix()
  const companyName = `UKS Orlik ${suffix}`
  const company = await call<{ id: string }>(request, 'POST', '/api/customers/companies', token, {
    data: { displayName: companyName },
  })
  expect(company.status, JSON.stringify(company.body)).toBe(201)
  const companyId = String(company.body?.id)
  const person = await call<{ id: string }>(request, 'POST', '/api/customers/people', token, {
    data: { firstName: 'Anna', lastName: `Koordynator ${suffix}` },
  })
  expect(person.status, JSON.stringify(person.body)).toBe(201)
  const deal = await call<{ id: string }>(request, 'POST', '/api/customers/deals', token, {
    data: {
      title: `Pilot ${companyName}`,
      pipelineId,
      pipelineStageId: stages[0].id,
      companyIds: [companyId],
      personIds: [String(person.body?.id)],
    },
  })
  expect(deal.status, JSON.stringify(deal.body)).toBe(201)
  const dealId = String(deal.body?.id)
  const nextStep = await call(request, 'POST', '/api/customers/interactions', token, {
    data: {
      entityId: companyId,
      dealId,
      interactionType: 'meeting',
      title: 'Send demo link',
      status: 'planned',
      scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
    },
  })
  expect(nextStep.status, JSON.stringify(nextStep.body)).toBe(201)

  // The deal moves through every stage.
  for (const stage of stages.slice(1)) {
    const moved = await call(request, 'PUT', '/api/customers/deals', token, {
      data: { id: dealId, pipelineStageId: stage.id },
    })
    expect(moved.status, `${String(stage.label)} ${JSON.stringify(moved.body)}`).toBe(200)
  }
  const read = await call<Record<string, unknown>>(request, 'GET', `/api/customers/deals/${dealId}`, token)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  expect(JSON.stringify(read.body)).toContain(String(stages[stages.length - 1].id))

  // Every write is audited in the operator scope (matched on unencrypted columns only).
  const audited = await withClient(async (client) => {
    const { rows } = await client.query<{ resource_kind: string; n: string }>(
      `select resource_kind, count(*) as n from action_logs
        where tenant_id = $1 and resource_id = any($2::text[]) group by resource_kind`,
      [init.tenantId, [companyId, dealId, String(person.body?.id)]],
    )
    return Object.fromEntries(rows.map((row) => [row.resource_kind, Number(row.n)]))
  })
  expect(Object.keys(audited).length, JSON.stringify(audited)).toBeGreaterThanOrEqual(3)

  // The operator's CRM pages in English and Polish, on a desktop and at 375 px.
  const bad = watchApi(page)
  await signInBrowserContext(page.request, OPERATOR_EMAIL, password)
  await page.goto('/backend')
  const origin = new URL(page.url()).origin
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 })
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: origin }])
      for (const pathname of [
        '/backend/customers/companies',
        '/backend/customers/deals',
        '/backend/customers/deals/pipeline',
      ]) {
        const response = await page.goto(pathname)
        expect(response?.status(), `${pathname} ${locale} ${width}`).toBe(200)
        await page.waitForLoadState('networkidle')
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
      }
      await page.goto('/backend/customers/companies')
      await expect(page.getByText(companyName).first()).toBeVisible({ timeout: 20_000 })
      if (width === 375) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, `no horizontal scroll at 375 px (${locale})`).toBeLessThanOrEqual(1)
      }
    }
  }
  const dealPage = await page.goto(`/backend/customers/deals/${dealId}`)
  expect(dealPage?.status()).toBe(200)
  await page.waitForLoadState('networkidle')
  expect(bad).toEqual([])
})
