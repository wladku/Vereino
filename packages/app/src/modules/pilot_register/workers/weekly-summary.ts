// `pilot_register:weekly-summary` (operator usage statistics spec *Proposed Solution* 7, DD-US12, REQ-US13; #1397):
// every Monday 07:00 Europe/Warsaw, one summary e-mail to the operator. The schedule belongs to the operator
// organization (`pilot_register init-operator-scope` registers it); the worker trusts the payload's scope only when the
// organization holds this job's registration (`verifyScheduledJobScope`, foundation II DD-G07) AND it is the operator
// scope from the environment. Anything else is refused and logged, never retried. It reads only register and usage
// rows of the operator scope (`services/usage-weekly.ts`).
import type { QueuedJob, WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { verifyScheduledJobScope } from '@/modules/foundation'
import { operatorScopeOf } from '../services/register'
import { WEEKLY_SUMMARY_JOB, sendWeeklySummary } from '../services/usage-weekly'

const logger = createLogger('pilot_register').child({ component: 'weekly-summary-worker' })

export const metadata: WorkerMeta = {
  queue: 'pilot_register-weekly-summary',
  id: 'pilot_register:weekly-summary',
  concurrency: 1,
}

export default async function handle(job: QueuedJob<Record<string, unknown>>): Promise<void> {
  const container = await createRequestContainer()
  const verified = await verifyScheduledJobScope(container, job.payload, WEEKLY_SUMMARY_JOB)
  if (!verified.ok) return
  const operator = await operatorScopeOf(container)
  if (
    !operator ||
    operator.tenantId !== verified.scope.tenantId ||
    operator.organizationId !== verified.scope.organizationId
  ) {
    logger.warn('Weekly summary refused: the scope is not the operator scope', {
      reason: operator ? 'not_operator_scope' : 'configuration_missing',
      ...verified.scope,
    })
    return
  }
  const result = await sendWeeklySummary(container, operator)
  logger.info('Usage weekly summary', { ...result })
}
