'use client'
// `/club/documents/status?groupId=` — who in one group has confirmed the club documents, on the phone (participation
// declarations spec *UI* row "group page link", J-PD04, REQ-PD06, REQ-PD07, REQ-PD09; phase 2, #1698). Per document:
// the title and version, "N/M confirmed", the missing names (those with nobody who may confirm marked), the confirmed
// ones with the date and who. The coordinator (`canRemind`) also gets **Remind** (blocked until the next allowed date),
// **Record a paper one** per open row (a bottom sheet) and **Download confirmation** per confirmed row; a coach reads
// the same list without buttons. The read goes through `nullWhenForbidden`: an unknown group, one outside the
// caller's reach or a refusal shows the not-found state, never a toast.
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { DocumentsClubFrame } from './DocumentsClubFrame'
import { PaperConfirmationSheet, type PaperTarget } from './PaperConfirmationSheet'
import { confirmationPrintHref, formatDate, kindKey, pluralForm } from './documents-client'
import {
  GROUP_STATUS_QUERY_KEY,
  fetchGroupStatus,
  formatCalendarDate,
  groupHref,
  remindGroup,
  type StatusDocument,
  type StatusRow,
} from './staff-client'

function personName(t: ReturnType<typeof useT>, row: StatusRow): string {
  return row.displayName ?? t('club_documents.staff.unknownPerson')
}

function RemindButton({
  document,
  groupId,
  onAnnounce,
}: {
  document: StatusDocument
  groupId: string
  onAnnounce: (text: string) => void
}) {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const [notice, setNotice] = React.useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const reminder = document.reminder
  const blockedUntil = reminder && !reminder.available ? reminder.nextAllowedOn : null
  const nobody = reminder !== null && reminder.recipients === 0 && reminder.available
  const mutation = useMutation({
    mutationFn: () => remindGroup(document.id, groupId),
    onSuccess: async (outcome) => {
      let next: { tone: 'success' | 'error'; text: string }
      if (outcome.ok) {
        const sent = t(`club_documents.staff.remind.sent.${pluralForm(locale, outcome.recipients)}`, {
          count: outcome.recipients,
        })
        next = {
          tone: 'success',
          text: outcome.nextAllowedOn
            ? `${sent} ${t('club_documents.staff.remind.nextOn', { date: formatCalendarDate(outcome.nextAllowedOn, locale) })}`
            : sent,
        }
      } else if (outcome.status === 429 && outcome.nextAllowedOn) {
        next = {
          tone: 'error',
          text: t('club_documents.staff.remind.nextOn', { date: formatCalendarDate(outcome.nextAllowedOn, locale) }),
        }
      } else {
        next = { tone: 'error', text: t('club_documents.staff.remind.failed') }
      }
      setNotice(next)
      onAnnounce(next.text)
      await queryClient.invalidateQueries({ queryKey: [GROUP_STATUS_QUERY_KEY, groupId] })
    },
    onError: () => {
      const text = t('club_documents.staff.remind.failed')
      setNotice({ tone: 'error', text })
      onAnnounce(text)
    },
  })
  if (!document.asking || document.counts.missing === 0) return null
  const hint = blockedUntil
    ? t('club_documents.staff.remind.nextOn', { date: formatCalendarDate(blockedUntil, locale) })
    : nobody
      ? t('club_documents.staff.remind.nobody')
      : null
  const hintId = `club-documents-remind-hint-${document.id}`
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full sm:w-auto sm:self-start"
        disabled={mutation.isPending || blockedUntil !== null || nobody}
        aria-describedby={hint && !notice ? hintId : undefined}
        data-testid="club-documents-remind"
        onClick={() => {
          setNotice(null)
          mutation.mutate()
        }}
      >
        {t(mutation.isPending ? 'club_documents.staff.remind.sending' : 'club_documents.staff.remind.action')}
      </Button>
      {notice ? (
        <p
          className={notice.tone === 'success' ? 'text-sm' : 'text-destructive text-sm'}
          data-testid="club-documents-remind-result"
        >
          {notice.text}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-muted-foreground text-sm" data-testid="club-documents-remind-hint">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function OpenRow({
  row,
  document,
  canRemind,
  onPaper,
}: {
  row: StatusRow
  document: StatusDocument
  canRemind: boolean
  onPaper: (target: PaperTarget) => void
}) {
  const t = useT()
  const name = personName(t, row)
  return (
    <li
      className="flex flex-col gap-2 border-t py-3 first:border-t-0"
      data-testid="club-documents-status-missing"
      data-person-id={row.personId}
    >
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium break-words">{name}</span>
        {row.state === 'no_confirmer' ? (
          <StatusTag status="warning" data-testid="club-documents-status-no-confirmer">
            {t('club_documents.staff.status.noConfirmer')}
          </StatusTag>
        ) : null}
      </span>
      {canRemind && document.currentVersion ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full sm:w-auto sm:self-start"
          aria-label={t('club_documents.staff.paper.actionFor', { name })}
          data-testid="club-documents-paper-open"
          onClick={() => {
            onPaper({ document, row })
          }}
        >
          {t('club_documents.staff.paper.action')}
        </Button>
      ) : null}
    </li>
  )
}

function ConfirmedRow({ row, canRemind, timeZone }: { row: StatusRow; canRemind: boolean; timeZone: string }) {
  const t = useT()
  const locale = useLocale()
  const name = personName(t, row)
  const details = [
    row.confirmedAt ? formatDate(row.confirmedAt, locale, timeZone) : null,
    row.confirmedByName,
    row.channel === 'paper' ? t('club_documents.staff.status.paper') : null,
  ].filter((part): part is string => Boolean(part))
  return (
    <li
      className="flex flex-col gap-1 border-t py-3 first:border-t-0"
      data-testid="club-documents-status-confirmed"
      data-person-id={row.personId}
    >
      <span className="font-medium break-words">{name}</span>
      {details.length > 0 ? <span className="text-muted-foreground text-sm">{details.join(' · ')}</span> : null}
      {canRemind && row.confirmationId ? (
        <Link
          href={confirmationPrintHref(row.confirmationId)}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
          aria-label={t('club_documents.staff.status.downloadFor', { name })}
          data-testid="club-documents-status-download"
        >
          {t('club_documents.staff.status.download')}
        </Link>
      ) : null}
    </li>
  )
}

function DocumentCard({
  document,
  groupId,
  canRemind,
  timeZone,
  onPaper,
  onAnnounce,
}: {
  document: StatusDocument
  groupId: string
  canRemind: boolean
  timeZone: string
  onPaper: (target: PaperTarget) => void
  onAnnounce: (text: string) => void
}) {
  const t = useT()
  const open = document.rows.filter((row) => row.state !== 'confirmed')
  const confirmed = document.rows.filter((row) => row.state === 'confirmed')
  const headingId = `club-documents-status-${document.id}`
  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-documents-status-document"
      data-document-id={document.id}
    >
      <header className="flex flex-col gap-1">
        <h2 id={headingId} className="text-lg font-semibold break-words">
          {document.title}
        </h2>
        <p className="text-muted-foreground text-sm">
          {[
            t(kindKey(document.kind)),
            document.currentVersion
              ? t('club_documents.staff.status.version', { number: document.currentVersion.number })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="font-medium" data-testid="club-documents-status-count">
          {t('club_documents.staff.status.count', {
            confirmed: document.counts.confirmed,
            total: document.counts.inScope,
          })}
        </p>
      </header>
      {canRemind ? <RemindButton document={document} groupId={groupId} onAnnounce={onAnnounce} /> : null}
      {open.length === 0 ? (
        <p className="text-sm" data-testid="club-documents-status-all">
          <StatusTag status="success">{t('club_documents.staff.status.allConfirmed')}</StatusTag>
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">
            {t('club_documents.staff.status.missingHeading', { count: open.length })}
          </h3>
          <ul className="flex flex-col">
            {open.map((row) => (
              <OpenRow key={row.personId} row={row} document={document} canRemind={canRemind} onPaper={onPaper} />
            ))}
          </ul>
        </div>
      )}
      {confirmed.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
            {t('club_documents.staff.status.confirmedHeading', { count: confirmed.length })}
          </summary>
          <ul className="flex flex-col">
            {confirmed.map((row) => (
              <ConfirmedRow key={row.personId} row={row} canRemind={canRemind} timeZone={timeZone} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

function GroupStatusView({ groupId, timeZone }: { groupId: string; timeZone: string }) {
  const t = useT()
  const query = useQuery({
    queryKey: [GROUP_STATUS_QUERY_KEY, groupId],
    queryFn: () => fetchGroupStatus(groupId),
    retry: false,
  })
  const [paper, setPaper] = React.useState<PaperTarget | null>(null)
  const [announcement, setAnnouncement] = React.useState('')

  let body: React.ReactNode
  if (query.isLoading) {
    body = <MemberSkeleton shape="rows" count={3} label={t('club_documents.staff.status.loading')} />
  } else if (query.isError) {
    body = (
      <ErrorMessage
        label={t('club_documents.staff.status.error')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('club_documents.member.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!query.data) {
    body = (
      <p className="text-muted-foreground max-w-prose" data-testid="club-documents-status-not-found">
        {t('club_documents.staff.status.notFound')}
      </p>
    )
  } else if (query.data.items.length === 0) {
    body = (
      <p className="text-muted-foreground max-w-prose" data-testid="club-documents-status-empty">
        {t('club_documents.staff.status.empty')}
      </p>
    )
  } else {
    const data = query.data
    body = (
      <div className="flex flex-col gap-4">
        {data.items.map((document) => (
          <DocumentCard
            key={document.id}
            document={document}
            groupId={groupId}
            canRemind={data.canRemind}
            timeZone={timeZone}
            onPaper={setPaper}
            onAnnounce={setAnnouncement}
          />
        ))}
        {data.canRemind ? (
          <PaperConfirmationSheet
            key={paper ? `${paper.document.id}:${paper.row.personId}` : 'closed'}
            target={paper}
            groupId={groupId}
            today={data.today}
            onClose={() => {
              setPaper(null)
            }}
            onRecorded={(name) => {
              setPaper(null)
              setAnnouncement(t('club_documents.staff.paper.recorded', { name }))
            }}
          />
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="club-documents-status">
      <header className="flex flex-col gap-1">
        <Link
          href={groupHref(groupId)}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
          data-testid="club-documents-status-back"
        >
          {t('club_documents.staff.status.back')}
        </Link>
        <h1 className="text-2xl font-semibold break-words">{t('club_documents.staff.status.title')}</h1>
        {query.data ? (
          <p className="text-muted-foreground text-sm" data-testid="club-documents-status-group">
            {query.data.group.name}
          </p>
        ) : null}
      </header>
      <p className="sr-only" role="status" aria-live="polite" data-testid="club-documents-status-announcement">
        {announcement}
      </p>
      {body}
    </div>
  )
}

export function GroupDocumentsStatusPage() {
  const t = useT()
  const search = useSearchParams()
  const groupId = search.get('groupId')
  return (
    <DocumentsClubFrame>
      {(profile) =>
        groupId ? (
          <GroupStatusView groupId={groupId} timeZone={profile.club.timezone} />
        ) : (
          <p className="text-muted-foreground max-w-prose" data-testid="club-documents-status-not-found">
            {t('club_documents.staff.status.notFound')}
          </p>
        )
      }
    </DocumentsClubFrame>
  )
}
