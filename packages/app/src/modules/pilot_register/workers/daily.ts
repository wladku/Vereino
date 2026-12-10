// `pilot_register:daily` (pilot register spec *Proposed Solution* 5, DD-PR05, J-PR03, REQ-PR08, REQ-PR11; #994, #995):
// for one club, the monthly snapshot, the status move and the due reminder (`services/daily.ts`). The club job sweep
// hands the handler a trusted club scope only; the register row is read in the operator scope and narrowed to that
// club, then (#1400) the club's usage counts. Without the operator scope it logs `configuration_missing` and does
// nothing; a failure of `groups` or of a usage contributor throws, so the engine records the job's problem and retries.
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
  const result = await runDaily(await createRequestContainer(), scope)
  // A usage contributor that threw (#1400): the other rows are stored; the job records the problem, the next run
  // catches the missing days up.
  if (result.status === 'ok' && result.usage.failed.length > 0) {
    throw new Error(`[internal] pilot_register usage contributors failed: ${result.usage.failed.join(', ')}`)
  }
}

export default clubJobWorker(PILOT_REGISTER_DAILY_JOB, handle)
