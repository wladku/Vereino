'use client'
// The coordinator's bulk invitation on the phone (family invitations after the import spec phase 2: REQ-FI03, J-FI03,
// Q-FI01 approved by the owner on #1756, 2026-12-21; #1847): on `/club/invitations`, **Invite families (n)** opens a
// bottom sheet with the counts and the names of the guardians who will be invited — the own sections' families only,
// under IL-D03, as the server plans them (`GET /api/people/invitations/bulk`) — and **Send**, which sends them in chunks
// (`sendBulkInvitations`). Shown only after the feature check grants `people.invitations.bulk`, so a coach or a member
// never reads the plan (no 403 reaches react-query). Full-height sheet at 375 px; Send is the last focusable; Escape
// closes; the progress is announced politely and the result takes the focus. Below the counts one line names how many
// families of the selection IL-D03 leaves to the club office (a number only, hidden at zero; #1902). With nobody to
// invite, the sheet names the reason its plan and the counter rows support (every family left to the club office,
// #1934; no participants; the club office's families; joined; invited) with one next step, or says that the reason is
// not known (#1900). Below the list, "Copy text for the group chat" announces the app to the families with no link
// (#2052).
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { Progress } from '@open-mercato/ui/primitives/progress'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useClubVocabularyT, useGrantedFeatures } from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import type { FamiliesJoinedRow } from '../../lib/families-joined'
import {
  bulkEmptyReason,
  familiesInSelection,
  type BulkEmptyReason,
  type BulkPlanCounts,
} from '../../lib/invitation-empty-reasons'
import { sendBulkInvitations, type BulkSendFailure } from '../bulk-invitation-send'
import { FAMILIES_SUMMARY_QUERY_KEY } from './FamiliesJoinedCard'
import { GroupChatAnnouncement } from './GroupChatAnnouncement'

type Item = { personId: string; displayName: string; children: { firstName: string; groupName: string }[] }
type Preview = {
  counts: BulkPlanCounts
  items: { toInvite: Item[] }
  /** Guardians IL-D03 leaves to the administrator, without an account yet (#1902); absent from an older server. */
  heldForAdministrator?: number
}

const EMPTY_TEXTS = {
  held_by_office: {
    title: 'people.invitations.bulk.phone.emptyReason.heldByOffice',
    next: 'people.invitations.bulk.phone.emptyReason.heldByOfficeNext',
  },
  no_participants: {
    title: 'people.invitations.bulk.phone.emptyReason.noParticipants',
    next: 'people.invitations.bulk.phone.emptyReason.noParticipantsNext',
  },
  needs_office: {
    title: 'people.invitations.bulk.phone.emptyReason.needsOffice',
    next: 'people.invitations.bulk.phone.emptyReason.needsOfficeNext',
  },
  all_joined: {
    title: 'people.invitations.bulk.phone.emptyReason.allJoined',
    next: 'people.invitations.bulk.phone.emptyReason.allJoinedNext',
  },
  all_invited: {
    title: 'people.invitations.bulk.phone.emptyReason.allInvited',
    next: 'people.invitations.bulk.phone.emptyReason.allInvitedNext',
  },
  invited_or_joined: {
    title: 'people.invitations.bulk.phone.emptyReason.invitedOrJoined',
    next: 'people.invitations.bulk.phone.emptyReason.allInvitedNext',
  },
  unknown: {
    title: 'people.invitations.bulk.phone.emptyReason.unknown',
    next: 'people.invitations.bulk.phone.emptyReason.unknownNext',
  },
} as const satisfies Record<BulkEmptyReason, { title: string; next: string }>

type SendState =
  | { phase: 'idle' }
  | { phase: 'sending'; done: number; total: number }
  | { phase: 'done'; invited: number; failed: BulkSendFailure[] }
  | { phase: 'stopped'; invited: number; failed: BulkSendFailure[]; message: string }

const ALL = 'all'
const BULK_FEATURES = ['people.invitations.bulk'] as const

function selectionOf(groupId: string | null, sectionId: string): { groupId?: string; sectionId?: string } {
  if (groupId) return { groupId }
  return sectionId === ALL ? {} : { sectionId }
}

/** The sections of the counter rows, by name, each once. */
function sectionsOf(rows: readonly FamiliesJoinedRow[]): { id: string; name: string }[] {
  const seen = new Map<string, string>()
  for (const row of rows) if (!seen.has(row.sectionId)) seen.set(row.sectionId, row.sectionName ?? '')
  return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}

export function CoordinatorBulkInvite({
  groupId,
  rows,
}: {
  groupId: string | null
  rows: readonly FamiliesJoinedRow[] | null
}) {
  const grants = useGrantedFeatures(BULK_FEATURES, apiCall)
  if (!grants['people.invitations.bulk']) return null
  return <BulkInvite groupId={groupId} rows={rows} />
}

function BulkInvite({ groupId, rows }: { groupId: string | null; rows: readonly FamiliesJoinedRow[] | null }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const queryClient = useQueryClient()
  const [open, setOpen] = React.useState(false)
  const [sectionId, setSectionId] = React.useState(ALL)
  const [send, setSend] = React.useState<SendState>({ phase: 'idle' })
  const resultRef = React.useRef<HTMLDivElement>(null)
  const selection = selectionOf(groupId, sectionId)
  const sections = sectionsOf(rows ?? [])

  const preview = useQuery({
    queryKey: ['people-invitations-bulk-phone', selection],
    queryFn: async (): Promise<Preview> => {
      const qs = new URLSearchParams(selection).toString()
      const call = await apiCall<Preview>(`/api/people/invitations/bulk${qs ? `?${qs}` : ''}`)
      if (!call.ok || !call.result) throw new Error(t('people.invitations.bulk.errors.load'))
      return call.result
    },
    retry: false,
  })

  React.useEffect(() => {
    if (send.phase === 'done' || send.phase === 'stopped') resultRef.current?.focus()
  }, [send.phase])

  const toInvite = preview.data?.items.toInvite ?? []
  const busy = send.phase === 'sending'

  const runSend = async () => {
    if (toInvite.length === 0) return
    const outcome = await sendBulkInvitations({
      selection,
      personIds: toInvite.map((item) => item.personId),
      t,
      onProgress: (done, total) => {
        setSend({ phase: 'sending', done, total })
      },
    })
    setSend(
      outcome.kind === 'stopped'
        ? { phase: 'stopped', invited: outcome.invited, failed: outcome.failed, message: outcome.message }
        : { phase: 'done', invited: outcome.invited, failed: outcome.failed },
    )
    await Promise.all([
      preview.refetch(),
      queryClient.invalidateQueries({ queryKey: [FAMILIES_SUMMARY_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: ['people-invitations-pending'] }),
    ])
  }

  const counts = preview.data?.counts
  const held = preview.data?.heldForAdministrator ?? 0
  const emptyReason = counts ? bulkEmptyReason(counts, familiesInSelection(rows, selection), held) : null
  const countRows = counts
    ? [
        { key: 'toInvite', label: t('people.invitations.bulk.tabs.toInvite'), value: counts.toInvite },
        { key: 'invited', label: t('people.invitations.bulk.tabs.invited'), value: counts.invited },
        { key: 'joined', label: t('people.invitations.bulk.tabs.joined'), value: counts.joined + counts.blocked },
        { key: 'noEmail', label: t('people.invitations.bulk.tabs.noEmail'), value: counts.noEmail },
        {
          key: 'noBirthDate',
          label: t('people.invitations.bulk.tabs.noBirthDate'),
          value: counts.noBirthDate + counts.belowAge,
        },
        { key: 'sharedEmail', label: t('people.invitations.bulk.tabs.sharedEmail'), value: counts.sharedEmail },
      ]
    : []

  return (
    <>
      <Button
        type="button"
        className="min-h-11 w-full sm:w-auto"
        data-testid="club-invitations-bulk-open"
        disabled={preview.isLoading}
        onClick={() => {
          setSend({ phase: 'idle' })
          setOpen(true)
        }}
      >
        {t('people.invitations.bulk.phone.open', { count: toInvite.length })}
      </Button>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next)
        }}
      >
        <SheetContent
          side="bottom"
          className="max-h-dvh rounded-t-xl"
          closeLabel={t('people.invitations.bulk.phone.close')}
          data-testid="club-invitations-bulk-sheet"
        >
          <SheetHeader>
            <SheetTitle>{t('people.invitations.bulk.title')}</SheetTitle>
            <SheetDescription>{t('people.invitations.bulk.phone.description')}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2">
            {groupId ? null : (
              <div className="flex flex-col gap-1">
                <Label htmlFor="club-bulk-section">{t('people.invitations.bulk.phone.section')}</Label>
                <select
                  id="club-bulk-section"
                  className="border-input bg-background min-h-11 rounded-md border px-3 text-base"
                  value={sectionId}
                  disabled={busy}
                  data-testid="club-invitations-bulk-section"
                  onChange={(event) => {
                    setSectionId(event.target.value)
                    setSend({ phase: 'idle' })
                  }}
                >
                  <option value={ALL}>{t('people.invitations.bulk.phone.allSections')}</option>
                  {sections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {preview.isLoading ? (
              <LoadingMessage label={t('people.invitations.bulk.loading')} />
            ) : preview.isError || !counts ? (
              <ErrorMessage
                label={t('people.invitations.bulk.errors.load')}
                action={
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => void preview.refetch()}>
                    {t('people.invitations.bulk.retry')}
                  </Button>
                }
              />
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-2 text-sm" data-testid="club-invitations-bulk-counts">
                  {countRows.map((row) => (
                    <div key={row.key} className="flex justify-between gap-2 rounded-md border px-2 py-1">
                      <dt>{row.label}</dt>
                      <dd className="font-semibold tabular-nums" data-testid={`club-invitations-bulk-count-${row.key}`}>
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                {held > 0 ? (
                  <p className="text-muted-foreground text-sm" data-testid="club-invitations-bulk-held">
                    {t('people.invitations.bulk.phone.heldForAdministrator', { count: held })}
                  </p>
                ) : null}
                {emptyReason ? (
                  <div
                    className="flex flex-col gap-1 text-sm"
                    data-testid="club-invitations-bulk-empty"
                    data-reason={emptyReason}
                  >
                    <p className="font-medium">{t(EMPTY_TEXTS[emptyReason].title)}</p>
                    <p className="text-muted-foreground">{t(EMPTY_TEXTS[emptyReason].next)}</p>
                  </div>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm" data-testid="club-invitations-bulk-names">
                    {toInvite.map((item) => (
                      <li key={item.personId} className="rounded-md border px-2 py-1">
                        <span className="font-medium break-words">{item.displayName}</span>
                        <span className="text-muted-foreground block break-words">
                          {item.children
                            .map((child) =>
                              t('people.invitationLink.list.child', { name: child.firstName, group: child.groupName }),
                            )
                            .join(', ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
            <GroupChatAnnouncement className="min-h-11 w-full sm:w-auto sm:self-start" />
            <div aria-live="polite" role="status" className="flex flex-col gap-2">
              {send.phase === 'sending' ? (
                <>
                  <Progress value={send.total === 0 ? 0 : (send.done / send.total) * 100} />
                  <p className="text-sm">
                    {t('people.invitations.bulk.progress', { done: send.done, total: send.total })}
                  </p>
                </>
              ) : null}
            </div>
            {send.phase === 'done' || send.phase === 'stopped' ? (
              <div
                ref={resultRef}
                tabIndex={-1}
                className="flex flex-col gap-1 rounded-md border p-3 text-sm focus-visible:outline-none"
                data-testid="club-invitations-bulk-result"
              >
                <p className="font-medium">
                  {t('people.invitations.bulk.result', { invited: send.invited, failed: send.failed.length })}
                </p>
                {send.phase === 'stopped' ? <p className="text-destructive">{send.message}</p> : null}
              </div>
            ) : null}
          </div>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              disabled={busy}
              onClick={() => {
                setOpen(false)
              }}
            >
              {t('people.invitations.bulk.phone.close')}
            </Button>
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              data-testid="club-invitations-bulk-send"
              disabled={busy || toInvite.length === 0}
              onClick={() => void runSend()}
            >
              {t('people.invitations.bulk.send', { count: toInvite.length })}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}
