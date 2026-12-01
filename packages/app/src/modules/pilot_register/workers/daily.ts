// `pilot_register:daily` (pilot register spec DD-PR05, REQ-PR08, REQ-PR11; #995): the status move and the due reminder
// of one club. The club job sweep hands the handler a trusted scope only.
import type { WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, type TrustedScope } from '@/modules/foundation'
import { PILOT_REGISTER_DAILY_JOB } from '../lib/club-jobs'
import { runDaily } from '../services/daily'

export const metadata: WorkerMeta = {
  queue: 'pilot_register-daily',
  id: PILOT_REGISTER_DAILY_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  await runDaily(await createRequestContainer(), scope)
}

export default clubJobWorker(PILOT_REGISTER_DAILY_JOB, handle)
