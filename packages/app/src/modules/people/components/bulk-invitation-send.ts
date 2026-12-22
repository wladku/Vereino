'use client'
// The client's send loop of the bulk invitation (family invitations after the import spec DD-FI03; #1846, #1847): the
// "will be invited" ids in chunks of 50, one `POST /api/people/invitations/bulk` each, with the progress after each
// chunk. A refused chunk (429, 423, any other failure) stops the loop with its message; a retry previews again, so the
// guardians already invited are never invited twice. Shared by the panel page and the coordinator's phone sheet.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { chunkIds } from '../lib/bulk-invitations'
import type { Translate } from './client-helpers'

export type BulkSendFailure = { personId: string; code: string }

type SendAnswer = {
  invited: number
  failed: BulkSendFailure[]
  skipped: { personId: string; category: string }[]
}

export type BulkSendOutcome =
  | { kind: 'done'; invited: number; failed: BulkSendFailure[]; skipped: number }
  | { kind: 'stopped'; invited: number; failed: BulkSendFailure[]; message: string }

export async function sendBulkInvitations(input: {
  selection: { groupId?: string; sectionId?: string }
  personIds: readonly string[]
  t: Translate
  onProgress: (done: number, total: number) => void
}): Promise<BulkSendOutcome> {
  const { selection, personIds, t, onProgress } = input
  let invited = 0
  let skipped = 0
  let done = 0
  const failed: BulkSendFailure[] = []
  onProgress(0, personIds.length)
  for (const chunk of chunkIds(personIds)) {
    let message: string | null = null
    try {
      const call = await apiCall<SendAnswer & { code?: string; retryAfterSeconds?: number }>(
        '/api/people/invitations/bulk',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...selection, personIds: chunk }),
        },
      )
      if (call.ok && call.result) {
        invited += call.result.invited
        failed.push(...call.result.failed)
        skipped += call.result.skipped.length
      } else if (call.status === 429) {
        const minutes = Math.max(1, Math.ceil((call.result?.retryAfterSeconds ?? 60) / 60))
        message = t('people.invitations.bulk.errors.rateLimited', { minutes })
      } else if (call.status === 423) {
        message = t('people.invitations.bulk.errors.running')
      } else {
        message = t('people.invitations.bulk.errors.send')
      }
    } catch {
      message = t('people.invitations.bulk.errors.send')
    }
    if (message) return { kind: 'stopped', invited, failed, message }
    done += chunk.length
    onProgress(done, personIds.length)
  }
  return { kind: 'done', invited, failed, skipped }
}
