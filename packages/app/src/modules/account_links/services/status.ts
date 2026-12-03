// `account_links status [--baseline]` (guardian account spec *Overview* baseline; #1139): counts only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { baselineCount, statusCounts } from '../data/queries'
import { accountLinksEnabled } from '../lib/rules'

export async function statusReport(container: AwilixContainer, baseline: boolean): Promise<Record<string, unknown>> {
  const em = container.resolve<EntityManager>('em').fork()
  const report: Record<string, unknown> = { enabled: accountLinksEnabled(process.env), ...(await statusCounts(em)) }
  if (baseline) report.sharedEmails = await baselineCount(em)
  return report
}
