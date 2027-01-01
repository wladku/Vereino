'use client'
// "Opened by n of m" on a thread the reader may manage (#2188; foundation III DD-M13): the thread's author, the
// section's coordinator and the administrator see how many addressed people opened it since its newest message for
// everyone and, behind a toggle, who has not — each once with the children of the audience they are the guardian of.
// The panel says that e-mail reads are not tracked (an e-mail-only read counts as not opened). Shown on the staff
// thread page and on the member thread page (the coach's phone). Its loading, error and empty states are its own; a
// 403 (a feature revoked meanwhile) hides the panel instead of reaching react-query's access toast.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { OWN_FORBIDDEN_STATE } from './client-helpers'

type ReadStatusItem = { personId: string; name: string | null; wards: Array<{ name: string | null }> }

type ReadStatus = {
  since: string | null
  addressedCount: number
  openedCount: number
  items: ReadStatusItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

const PAGE_SIZE = 50

class ReadStatusLoadError extends Error {}

function useReadStatus(threadId: string, refreshKey: string, page: number) {
  return useQuery({
    queryKey: ['communication-thread-read-status', threadId, refreshKey, page],
    queryFn: async (): Promise<ReadStatus | null> => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
      const call = await apiCall<ReadStatus>(
        `/api/communication/threads/${encodeURIComponent(threadId)}/read-status?${params.toString()}`,
        OWN_FORBIDDEN_STATE,
      )
      if (call.status === 403 || call.status === 404) return null
      if (!call.ok || !call.result) throw new ReadStatusLoadError(String(call.status))
      return call.result
    },
  })
}

export function ThreadReadStatus({ threadId, refreshKey }: { threadId: string; refreshKey: string }) {
  const t = useT()
  const listId = React.useId()
  const titleId = React.useId()
  const [open, setOpen] = React.useState(false)
  const [page, setPage] = React.useState(1)
  const query = useReadStatus(threadId, refreshKey, page)
  const status = query.data
  if (status === undefined && query.isFetching) {
    return (
      <p className="text-muted-foreground text-sm" role="status" data-testid="thread-read-status-loading">
        {t('communication.readStatus.loading')}
      </p>
    )
  }
  if (status === undefined) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm" role="alert" data-testid="thread-read-status-error">
        <span>{t('communication.readStatus.error')}</span>
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void query.refetch()}>
          {t('communication.actions.retry')}
        </Button>
      </div>
    )
  }
  if (status === null || status.addressedCount === 0) return null
  return (
    <section
      className="flex min-w-0 flex-col gap-2 rounded-md border p-3"
      aria-labelledby={titleId}
      data-testid="thread-read-status"
      data-opened={status.openedCount}
      data-addressed={status.addressedCount}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="text-base font-semibold" data-testid="thread-read-status-count">
          {t('communication.readStatus.count', {
            opened: String(status.openedCount),
            addressed: String(status.addressedCount),
          })}
        </h2>
        {status.total > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-11 max-w-full whitespace-normal"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => {
              setOpen((value) => !value)
            }}
            data-testid="thread-read-status-toggle"
          >
            {open
              ? t('communication.readStatus.hide')
              : t('communication.readStatus.show', { count: String(status.total) })}
          </Button>
        ) : null}
      </div>
      <p className="text-muted-foreground text-sm" data-testid="thread-read-status-email-note">
        {t('communication.readStatus.emailNote')}
      </p>
      <div id={listId} hidden={!open} className="min-w-0">
        {open ? (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col divide-y" data-testid="thread-read-status-list">
              {status.items.map((item) => (
                <li key={item.personId} className="flex min-w-0 flex-col py-2" data-testid="thread-read-status-person">
                  <span className="break-words">{item.name ?? t('communication.readStatus.unnamed')}</span>
                  {item.wards.length > 0 ? (
                    <span className="text-muted-foreground text-sm break-words" data-testid="thread-read-status-wards">
                      {t('communication.readStatus.guardianOf', {
                        names: item.wards.map((ward) => ward.name ?? t('communication.readStatus.unnamed')).join(', '),
                      })}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            {status.totalPages > 1 ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={page <= 1}
                  onClick={() => {
                    setPage((value) => Math.max(1, value - 1))
                  }}
                >
                  {t('communication.readStatus.previous')}
                </Button>
                <span>
                  {t('communication.readStatus.page', { page: String(status.page), pages: String(status.totalPages) })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={page >= status.totalPages}
                  onClick={() => {
                    setPage((value) => value + 1)
                  }}
                >
                  {t('communication.readStatus.next')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}
