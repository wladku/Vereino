'use client'
// `/backend/people/invitations` (family invitations after the import spec phase 1: REQ-FI01, REQ-FI02, J-FI01,
// DD-FI03, DD-FI09; #1846). The club administrator picks the whole club, a section or a group, sees who will be invited
// and who cannot be (one tab per category, names and children only), and sends the invitations in chunks of 50 with a
// progress bar. A failed chunk stops the loop with **Try again**, which previews again: the guardians already invited
// are then under "Already invited", so nobody is invited twice.
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { Progress } from '@open-mercato/ui/primitives/progress'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@open-mercato/ui/primitives/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@open-mercato/ui/primitives/tabs'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, StatusTag, TableLoadError, useClubVocabularyT, type StatusTagStatus } from '@vereino/ui'
import { chunkIds } from '../lib/bulk-invitations'
import type { TableColumns, Translate } from './client-helpers'

type Child = { firstName: string; groupName: string }
type Item = { personId: string; displayName: string; children: Child[] }
type Counts = {
  toInvite: number
  invited: number
  joined: number
  blocked: number
  noEmail: number
  noBirthDate: number
  belowAge: number
  sharedEmail: number
}
type Preview = {
  selection: 'club' | 'section' | 'group'
  counts: Counts
  items: Record<Exclude<keyof Counts, 'blocked'>, Item[]>
}
type SendAnswer = {
  invited: number
  failed: { personId: string; code: string }[]
  skipped: { personId: string; category: string }[]
}
type GroupOption = { id: string; name: string; sectionId: string | null; sectionName: string | null }

/** The tabs in order; "no birth date" also lists the guardians below the account age, with their own reason. */
const TABS = ['toInvite', 'noEmail', 'noBirthDate', 'sharedEmail', 'invited', 'joined'] as const
type Tab = (typeof TABS)[number]

const TAB_STATUS: Record<Tab, StatusTagStatus> = {
  toInvite: 'info',
  noEmail: 'error',
  noBirthDate: 'error',
  sharedEmail: 'warning',
  invited: 'warning',
  joined: 'success',
}

type Row = Item & { reason: 'noBirthDate' | 'belowAge' | null }

const PERSON_HREF = (personId: string) => `/backend/people/persons/${encodeURIComponent(personId)}`

function selectionFromParams(params: URLSearchParams | null): string {
  const groupId = params?.get('groupId')
  if (groupId) return `group:${groupId}`
  const sectionId = params?.get('sectionId')
  if (sectionId) return `section:${sectionId}`
  return 'club'
}

function selectionQuery(selection: string): { groupId?: string; sectionId?: string } {
  const [kind, id] = selection.split(':')
  if (kind === 'group' && id) return { groupId: id }
  if (kind === 'section' && id) return { sectionId: id }
  return {}
}

function tabCount(counts: Counts, tab: Tab): number {
  if (tab === 'noBirthDate') return counts.noBirthDate + counts.belowAge
  if (tab === 'joined') return counts.joined + counts.blocked
  return counts[tab]
}

function tabRows(preview: Preview, tab: Tab): Row[] {
  if (tab === 'noBirthDate') {
    return [
      ...preview.items.noBirthDate.map((item) => ({ ...item, reason: 'noBirthDate' as const })),
      ...preview.items.belowAge.map((item) => ({ ...item, reason: 'belowAge' as const })),
    ]
  }
  return preview.items[tab].map((item) => ({ ...item, reason: null }))
}

function childrenLabel(children: Child[]): string {
  return children.map((child) => `${child.firstName} (${child.groupName})`).join(', ')
}

function columnsFor(t: Translate, tab: Tab): TableColumns<Row> {
  return [
    {
      id: 'name',
      header: t('people.invitations.bulk.columns.guardian'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <Link className="font-medium underline-offset-4 hover:underline" href={PERSON_HREF(row.original.personId)}>
          {row.original.displayName}
        </Link>
      ),
    },
    {
      id: 'children',
      header: t('people.invitations.bulk.columns.children'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => <span>{childrenLabel(row.original.children)}</span>,
    },
    ...(tab === 'noBirthDate'
      ? [
          {
            id: 'reason',
            header: t('people.invitations.bulk.columns.reason'),
            enableSorting: false,
            meta: { priority: 3 },
            cell: ({ row }: { row: { original: Row } }) => (
              <span>{t(`people.invitations.bulk.reason.${row.original.reason ?? 'noBirthDate'}`)}</span>
            ),
          },
        ]
      : []),
  ]
}

type SendState =
  | { phase: 'idle' }
  | { phase: 'sending'; done: number; total: number }
  | { phase: 'done'; invited: number; failed: SendAnswer['failed']; skipped: number }
  | { phase: 'stopped'; invited: number; failed: SendAnswer['failed']; message: string }

export function BulkInvitationsPage() {
  const t = useClubVocabularyT(useT(), apiCall)
  const params = useSearchParams()
  const [selection, setSelection] = React.useState(() => selectionFromParams(params))
  const [tab, setTab] = React.useState<Tab>('toInvite')
  const [send, setSend] = React.useState<SendState>({ phase: 'idle' })
  const resultRef = React.useRef<HTMLDivElement>(null)
  // The names of the guardians of the running send: the preview read again afterwards no longer lists them.
  const [sentNames, setSentNames] = React.useState<ReadonlyMap<string, string>>(() => new Map())
  const { confirm, ConfirmDialogElement } = useConfirmDialog()

  const groups = useQuery({
    queryKey: ['people', 'bulk-invitations', 'groups'],
    queryFn: async (): Promise<GroupOption[]> => {
      const call = await apiCall<{ items?: GroupOption[] }>(
        '/api/groups/groups?isActive=true&sortField=name&sortDir=asc&pageSize=100',
      )
      return call.ok ? (call.result?.items ?? []) : []
    },
  })
  const sections = React.useMemo(() => {
    const seen = new Map<string, string>()
    for (const group of groups.data ?? []) {
      if (group.sectionId && !seen.has(group.sectionId)) seen.set(group.sectionId, group.sectionName ?? '')
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [groups.data])

  const query = selectionQuery(selection)
  const preview = useQuery({
    queryKey: ['people', 'bulk-invitations', 'preview', selection],
    queryFn: async (): Promise<Preview> => {
      const search = new URLSearchParams(query)
      const qs = search.toString()
      const call = await apiCall<Preview>(`/api/people/invitations/bulk${qs ? `?${qs}` : ''}`)
      if (!call.ok || !call.result) throw new Error(t('people.invitations.bulk.errors.load'))
      return call.result
    },
  })

  React.useEffect(() => {
    if (send.phase === 'done' || send.phase === 'stopped') resultRef.current?.focus()
  }, [send.phase])

  const busy = send.phase === 'sending'
  const data = preview.data
  const toInvite = data?.items.toInvite ?? []

  const runSend = async () => {
    if (toInvite.length === 0) return
    const confirmed = await confirm({
      title: t('people.invitations.bulk.confirm.title', { count: toInvite.length }),
      text: t('people.invitations.bulk.confirm.text', { count: toInvite.length }),
      confirmText: t('people.invitations.bulk.send', { count: toInvite.length }),
      cancelText: t('people.invitations.bulk.confirm.back'),
    })
    if (!confirmed) return
    setSentNames(new Map(toInvite.map((item) => [item.personId, item.displayName])))
    const chunks = chunkIds(toInvite.map((item) => item.personId))
    let invited = 0
    let skipped = 0
    const failed: SendAnswer['failed'] = []
    setSend({ phase: 'sending', done: 0, total: toInvite.length })
    let done = 0
    for (const chunk of chunks) {
      let message: string | null = null
      try {
        const call = await apiCall<SendAnswer & { code?: string; retryAfterSeconds?: number }>(
          '/api/people/invitations/bulk',
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...query, personIds: chunk }),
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
      if (message) {
        setSend({ phase: 'stopped', invited, failed, message })
        return
      }
      done += chunk.length
      setSend({ phase: 'sending', done, total: toInvite.length })
    }
    setSend({ phase: 'done', invited, failed, skipped })
    void preview.refetch()
  }

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="people-bulk-invitations">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t('people.invitations.bulk.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('people.invitations.bulk.intro')}</p>
      </header>

      <div className="flex max-w-md flex-col gap-1">
        <Label htmlFor="people-bulk-selection">{t('people.invitations.bulk.selection.label')}</Label>
        <Select
          value={selection}
          disabled={busy}
          onValueChange={(value: string) => {
            setSelection(value)
            setSend({ phase: 'idle' })
          }}
        >
          <SelectTrigger id="people-bulk-selection" data-testid="people-bulk-selection">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="club">{t('people.invitations.bulk.selection.club')}</SelectItem>
            {sections.length > 0 ? (
              <SelectGroup>
                <SelectLabel>{t('people.invitations.bulk.selection.sections')}</SelectLabel>
                {sections.map((section) => (
                  <SelectItem key={section.id} value={`section:${section.id}`}>
                    {section.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null}
            {(groups.data ?? []).length > 0 ? (
              <SelectGroup>
                <SelectLabel>{t('people.invitations.bulk.selection.groups')}</SelectLabel>
                {(groups.data ?? []).map((group) => (
                  <SelectItem key={group.id} value={`group:${group.id}`}>
                    {group.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null}
          </SelectContent>
        </Select>
      </div>

      <div aria-live="polite" className="flex flex-col gap-2" data-testid="people-bulk-status">
        {send.phase === 'sending' ? (
          <Progress
            value={send.done}
            max={Math.max(1, send.total)}
            label={t('people.invitations.bulk.progress', { done: send.done, total: send.total })}
            data-testid="people-bulk-progress"
          />
        ) : null}
      </div>

      {send.phase === 'done' || send.phase === 'stopped' ? (
        <div ref={resultRef} tabIndex={-1} className="outline-none" data-testid="people-bulk-result">
          <Alert style="light" status={send.phase === 'done' && send.failed.length === 0 ? 'success' : 'warning'}>
            <AlertDescription>
              <span className="flex flex-col gap-2">
                <span data-testid="people-bulk-result-summary">
                  {t('people.invitations.bulk.result', { invited: send.invited, failed: send.failed.length })}
                </span>
                {send.phase === 'stopped' ? <span>{send.message}</span> : null}
                {send.failed.length > 0 ? (
                  <ul className="list-disc pl-5" data-testid="people-bulk-failed">
                    {send.failed.map((failure) => (
                      <li key={failure.personId}>
                        <Link className="underline-offset-4 hover:underline" href={PERSON_HREF(failure.personId)}>
                          {sentNames.get(failure.personId) ?? t('people.invitations.bulk.failedPerson')}
                        </Link>
                        {': '}
                        {t(
                          `people.invitations.bulk.failure.${failure.code}`,
                          t('people.invitations.bulk.failure.other'),
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {send.phase === 'stopped' ? (
                  <span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="people-bulk-retry"
                      onClick={() => {
                        setSend({ phase: 'idle' })
                        void preview.refetch()
                      }}
                    >
                      {t('people.invitations.bulk.retry')}
                    </Button>
                  </span>
                ) : null}
              </span>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {preview.isLoading ? <LoadingMessage label={t('people.invitations.bulk.loading')} /> : null}
      {preview.error && !preview.isFetching ? (
        <TableLoadError
          message={t('people.invitations.bulk.errors.load')}
          retryLabel={t('people.invitations.bulk.retry')}
          onRetry={() => void preview.refetch()}
        />
      ) : null}
      {data ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {data.counts.toInvite === 0 ? (
              <Notice>
                <AlertDescription data-testid="people-bulk-empty">
                  {t('people.invitations.bulk.empty')}{' '}
                  <Link className="underline underline-offset-4" href="/backend">
                    {t('people.invitations.bulk.emptyLink')}
                  </Link>
                </AlertDescription>
              </Notice>
            ) : (
              <p className="text-sm" data-testid="people-bulk-will-invite">
                {t('people.invitations.bulk.willInvite', { count: data.counts.toInvite })}
              </p>
            )}
            <Button
              type="button"
              disabled={busy || data.counts.toInvite === 0 || preview.isFetching}
              data-testid="people-bulk-send"
              onClick={() => void runSend()}
            >
              {t('people.invitations.bulk.send', { count: data.counts.toInvite })}
            </Button>
          </div>
          <Tabs
            value={tab}
            onValueChange={(value: string) => {
              setTab(TABS.find((entry) => entry === value) ?? 'toInvite')
            }}
          >
            {/* The platform tabs primitives drop `data-testid`; the wrapper carries it, and tests pick a tab by role. */}
            <div className="overflow-x-auto" data-testid="people-bulk-tabs">
              <TabsList aria-label={t('people.invitations.bulk.tabs.label')}>
                {TABS.map((value) => (
                  <TabsTrigger key={value} value={value}>
                    <span className="flex items-center gap-2">
                      {t(`people.invitations.bulk.tabs.${value}`)}
                      <StatusTag status={TAB_STATUS[value]} data-testid={`people-bulk-count-${value}`}>
                        {tabCount(data.counts, value)}
                      </StatusTag>
                    </span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <TabsContent value={tab} className="flex flex-col gap-2 pt-4">
              {tab === 'joined' && data.counts.blocked > 0 ? (
                <p className="text-muted-foreground text-sm">
                  {t('people.invitations.bulk.blockedNote', { count: data.counts.blocked })}
                </p>
              ) : null}
              <DataTable<Row>
                columns={columnsFor(t, tab)}
                data={tabRows(data, tab)}
                isLoading={preview.isFetching && !data}
                emptyState={
                  <p className="text-muted-foreground p-4 text-sm">{t('people.invitations.bulk.tabEmpty')}</p>
                }
              />
            </TabsContent>
          </Tabs>
        </>
      ) : null}
      {!data && !preview.isLoading && !preview.error ? (
        <ErrorMessage label={t('people.invitations.bulk.errors.load')} />
      ) : null}
      {ConfirmDialogElement}
    </div>
  )
}
