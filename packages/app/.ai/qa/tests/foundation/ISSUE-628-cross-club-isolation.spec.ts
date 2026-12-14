import { expect, test } from '@playwright/test'
import { createFirstClub, createSecondClub, seedClub } from '../_fixtures/isolation/seed'
import { disposeGuest, loadInventory, runProbes, snapshotReads } from '../_fixtures/isolation/probe'
import { moduleChecksFor, moduleSeedsFor, overlaySeedsFor } from '../_fixtures/isolation/seeds'

// ISSUE-628 (E22-S02, D-034: one production instance serves many clubs): one club never sees another club's data.
// Two clubs with lookalike data share one tenant (club B is a second organization, so a route that narrows by tenant
// only fails too). Every route of every Vereino module, and of each platform module club roles reach (`translations`,
// #1061), is in the route inventory (`_fixtures/isolation/inventory`,
// kept complete by `yarn route-isolation:check`); each probe runs as each role of club A: no record, count or file of
// club B comes back, and a club B id answers like an id that exists nowhere (404 for the administrator), so its
// existence does not leak. A route keyed by an id the caller chooses answers 2xx for any id; its module's after-probe
// check proves club B's record is unchanged. `VEREINO_ISOLATION_MODULES=people,groups` narrows a local run to some modules. A read
// whose before/after pair straddles the club's midnight is not compared (its answer may depend on "today", #989); the
// report lists those reads. `VEREINO_ISOLATION_MODULES_ROOT=../enterprise/src/modules` adds the inventory and seeds of an
// overlaid package (#1568; the CI job `enterprise-overlay` runs it for the fixture package).
test.describe.configure({ timeout: 3_600_000, retries: 0 })

test('ISSUE-628 no Vereino route shows one club the data of another club', async ({ request }) => {
  const modules = process.env.VEREINO_ISOLATION_MODULES?.split(',').filter(Boolean) ?? null
  const entries = loadInventory(modules)
  expect(entries.length, 'the route inventory is empty').toBeGreaterThan(0)
  const overlay = await overlaySeedsFor(modules)
  const seeds = [...moduleSeedsFor(modules), ...overlay.seeds]
  const first = await createFirstClub(request)
  try {
    const A = await seedClub(request, first, 'A', seeds)
    const snapshot = await snapshotReads(request, entries, A)
    const B = await seedClub(request, await createSecondClub(request, first), 'B', seeds)
    const { problems, calls, acrossMidnight } = await runProbes(request, entries, { A, B }, snapshot)
    for (const check of [...moduleChecksFor(modules), ...overlay.checks])
      problems.push(...(await check({ request, clubs: { A, B } })))
    if (acrossMidnight.length > 0) {
      test.info().annotations.push({
        type: 'across-midnight',
        description: `${String(acrossMidnight.length)} read(s) not compared: the club's midnight passed between them`,
      })
    }
    await test.info().attach('isolation-report.json', {
      body: JSON.stringify({ probes: entries.length, calls, problems, acrossMidnight }, null, 2),
      contentType: 'application/json',
    })
    expect(problems, `${String(problems.length)} isolation problem(s) in ${String(calls)} calls`).toEqual([])
  } finally {
    await disposeGuest()
    await first.cleanup()
  }
})
