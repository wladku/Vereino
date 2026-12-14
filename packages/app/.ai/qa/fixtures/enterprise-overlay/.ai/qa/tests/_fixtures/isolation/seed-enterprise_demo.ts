// The isolation seed of the fixture module `enterprise_demo` (#1568): the cross-club isolation guard (ISSUE-628) loads
// it from this package when `VEREINO_ISOLATION_MODULES_ROOT=../enterprise/src/modules` is set (CI job
// `enterprise-overlay`). The module keeps no club records, so the seed only proves the route is mounted and refuses the
// club: a club role without `enterprise_demo.view` gets 403, and with it the runner's app, which boots without licence
// keys, answers 404 like an unknown route (every club's Enterprise feature is `off`, enterprise package spec DD-E07). A seed of a licensed module needs a server started with a TEST-signed
// key naming the club's tenant (ENT-TEST-03 shows how). The parameter type is structural so the package imports nothing
// from the app's test fixtures (`packages/app/.ai/qa/tests/_fixtures/isolation/seed.ts` → `ModuleSeed`).
type SeedContext = {
  seeded: { refs: Record<string, string> }
  api: (method: string, url: string, options?: { token?: string; status?: number | number[] }) => Promise<unknown>
  admin: string
}

export default async function seedEnterpriseDemo({ seeded, api, admin }: SeedContext): Promise<void> {
  await api('GET', '/api/enterprise_demo/state', { token: admin, status: [403, 404] })
  seeded.refs.enterpriseDemoState = 'off'
}
