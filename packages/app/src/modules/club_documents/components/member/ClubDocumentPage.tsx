'use client'
// `/club/documents/[id]` — read and confirm (participation declarations spec *UI* → `/club/documents/[id]`, J-PD02,
// J-PD03, J-PD05, REQ-PD03–PD05; #1697): the title (focused on load), "Version N · from <date>", the scope, a
// correction's reason, the club's text as plain-text paragraphs (16 px, wraps at 375 px), then "I confirm for:" with a
// ticked checkbox per subject the caller may confirm for, and the sticky button "I confirm I have read the text"
// (disabled while nobody is ticked). Subjects already confirmed show "Confirmed <date> by <name>" with **Download
// confirmation**. The result is announced in an `aria-live` region; a 409 `club_documents_version_changed` reloads the
// new text with a notice. The confirmation history closes the page. A document that does not apply reads as not found.
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { FIELD_GROUP_ATTRIBUTE, MemberSkeleton, Notice, StatusTag, useClubTimeZone } from '@vereino/ui'
import { DocumentsClubFrame } from './DocumentsClubFrame'
import { DocumentBody, scopeLabel } from './document-parts'
import {
  DETAIL_QUERY_KEY,
  DOCUMENTS_HREF,
  LIST_QUERY_KEY,
  PENDING_QUERY_KEY,
  PERSON_QUERY_KEY,
  confirmDocument,
  confirmationPrintHref,
  fetchMyDocument,
  formatDate,
  formatDateTime,
  kindKey,
  type MemberDocumentDetail,
  type MemberSubject,
} from './documents-client'

type PageNotice = { tone: 'success' | 'warning' | 'information' | 'error'; text: string }

function subjectName(t: (key: string) => string, subject: { displayName: string | null } | undefined): string {
  return subject?.displayName ?? t('club_documents.member.unknownPerson')
}

function ConfirmedLine({ subject }: { subject: MemberSubject }) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone()
  const confirmation = subject.confirmation
  if (!confirmation) return null
  const when = formatDateTime(confirmation.confirmedAt, locale, timeZone)
  return (
    <li
      className="bg-card flex flex-col gap-2 rounded-lg border p-3"
      data-testid="club-document-confirmed"
      data-person-id={subject.personId}
    >
      <span className="font-medium">{subjectName(t, subject)}</span>
      <span className="text-sm">
        {confirmation.confirmedByName
          ? t('club_documents.member.detail.confirmedBy', { date: when, name: confirmation.confirmedByName })
          : t('club_documents.member.detail.confirmedAt', { date: when })}
      </span>
      <Link
        href={confirmationPrintHref(confirmation.id)}
        className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
        data-testid="club-document-download"
      >
        {t('club_documents.member.detail.download')}
      </Link>
    </li>
  )
}

function ConfirmForm({
  document,
  onConfirmed,
  onVersionChanged,
}: {
  document: MemberDocumentDetail
  onConfirmed: (notice: PageNotice) => void
  onVersionChanged: () => void
}) {
  const t = useT()
  const confirmable = document.subjects.filter((subject) => subject.canConfirm)
  const [unticked, setUnticked] = React.useState<string[]>([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const ticked = confirmable.filter((subject) => !unticked.includes(subject.personId))
  const version = document.currentVersion
  if (confirmable.length === 0 || !version) return null

  const submit = async (event: React.SyntheticEvent) => {
    event.preventDefault()
    if (ticked.length === 0 || busy) return
    setBusy(true)
    setError(null)
    const outcome = await confirmDocument(
      document.id,
      version.id,
      ticked.map((subject) => subject.personId),
    )
    setBusy(false)
    if (outcome.ok) {
      const byId = new Map(document.subjects.map((subject) => [subject.personId, subject]))
      const confirmed = outcome.items.map((item) => subjectName(t, byId.get(item.subjectPersonId)))
      const skipped = outcome.skipped.map((item) => subjectName(t, byId.get(item.subjectPersonId)))
      const parts = [
        confirmed.length ? t('club_documents.member.detail.result.confirmed', { names: confirmed.join(', ') }) : null,
        skipped.length ? t('club_documents.member.detail.result.skipped', { names: skipped.join(', ') }) : null,
      ].filter((part): part is string => part !== null)
      onConfirmed({ tone: skipped.length && !confirmed.length ? 'information' : 'success', text: parts.join(' ') })
      return
    }
    if (outcome.status === 409 && outcome.code === 'club_documents_version_changed') {
      onVersionChanged()
      return
    }
    setError(
      outcome.code === 'club_documents_not_confirmer' || outcome.code === 'club_documents_wrong_status'
        ? t(`club_documents.errors.${outcome.code}`)
        : t('club_documents.member.detail.confirmError'),
    )
  }

  return (
    // The whole form is the sticky action bar: it stays above the bottom navigation while the member reads the text
    // (spec *UI architecture*), and settles in its place after the text.
    <form
      onSubmit={(event) => void submit(event)}
      className="bg-background sticky bottom-(--member-nav-height) z-30 -mx-4 flex flex-col gap-3 border-t px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0"
      data-testid="club-document-form"
    >
      <div
        {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
        id="club-document-subjects"
        role="group"
        aria-labelledby="club-document-subjects-label"
        className="flex flex-col gap-2"
      >
        <span id="club-document-subjects-label" className="font-medium">
          {t('club_documents.member.detail.confirmFor')}
        </span>
        {confirmable.map((subject) => {
          const id = `club-document-subject-${subject.personId}`
          return (
            <div key={subject.personId} className="flex min-h-11 items-center gap-3">
              <Checkbox
                id={id}
                checked={!unticked.includes(subject.personId)}
                disabled={busy}
                onCheckedChange={() => {
                  setUnticked((current) =>
                    current.includes(subject.personId)
                      ? current.filter((personId) => personId !== subject.personId)
                      : [...current, subject.personId],
                  )
                }}
                data-testid="club-document-subject"
                data-person-id={subject.personId}
              />
              <label htmlFor={id} className="text-base">
                {subjectName(t, subject)}
              </label>
            </div>
          )
        })}
      </div>
      {error ? (
        <Alert style="light" status="error" data-testid="club-document-error">
          <p>{error}</p>
        </Alert>
      ) : null}
      <div>
        <Button
          type="submit"
          className="min-h-11 w-full text-center whitespace-normal sm:w-auto"
          disabled={ticked.length === 0 || busy}
          data-testid="club-document-confirm"
        >
          {busy ? t('club_documents.member.detail.confirming') : t('club_documents.member.detail.confirm')}
        </Button>
      </div>
    </form>
  )
}

function History({ document }: { document: MemberDocumentDetail }) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone()
  if (document.history.length === 0) return null
  const byId = new Map(document.subjects.map((subject) => [subject.personId, subject]))
  return (
    <section
      aria-labelledby="club-document-history"
      className="flex flex-col gap-3"
      data-testid="club-document-history"
    >
      <h2 id="club-document-history" className="text-lg font-semibold">
        {t('club_documents.member.detail.history')}
      </h2>
      <ul className="flex flex-col gap-2">
        {document.history.map((entry) => (
          <li
            key={entry.id}
            className="flex flex-col gap-1 border-b pb-2 text-sm"
            data-testid="club-document-history-row"
          >
            <span className="font-medium">{subjectName(t, byId.get(entry.subjectPersonId))}</span>
            <span className="text-muted-foreground">
              {[
                t('club_documents.member.detail.versionShort', { number: entry.versionNumber }),
                formatDateTime(entry.confirmedAt, locale, timeZone),
                entry.confirmedByName,
                t(
                  `club_documents.member.channel.${entry.channel === 'paper' || entry.channel === 'signup' ? entry.channel : 'app'}`,
                ),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <Link
              href={confirmationPrintHref(entry.id)}
              className="text-primary inline-flex min-h-11 items-center self-start underline"
            >
              {t('club_documents.member.detail.download')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function DocumentView({
  document,
  notice,
  onNotice,
}: {
  document: MemberDocumentDetail
  notice: PageNotice | null
  onNotice: (notice: PageNotice | null) => void
}) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone()
  const queryClient = useQueryClient()
  const titleRef = React.useRef<HTMLHeadingElement>(null)
  React.useEffect(() => {
    titleRef.current?.focus()
  }, [document.id])
  const version = document.currentVersion
  const confirmed = document.subjects.filter((subject) => subject.state === 'confirmed' && subject.confirmation)
  const waiting = document.subjects.filter((subject) => subject.state === 'missing' && !subject.canConfirm)

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [DETAIL_QUERY_KEY, document.id] }),
      queryClient.invalidateQueries({ queryKey: [LIST_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: [PENDING_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: [PERSON_QUERY_KEY] }),
    ])
  }

  return (
    <article className="flex flex-col gap-5" aria-labelledby="club-document-title">
      <div className="flex flex-col gap-1">
        <h1
          id="club-document-title"
          ref={titleRef}
          tabIndex={-1}
          className="text-2xl font-semibold break-words focus:outline-none"
          data-testid="club-document-title"
        >
          {document.title}
        </h1>
        {version ? (
          <p className="text-muted-foreground text-sm" data-testid="club-document-version">
            {t('club_documents.member.detail.version', {
              number: version.number,
              date: formatDate(version.publishedAt, locale, timeZone),
            })}
          </p>
        ) : null}
        <p className="text-muted-foreground text-sm">
          {[t(kindKey(document.kind)), scopeLabel(t, document)].join(' · ')}
        </p>
        {version && version.number > 1 && !version.asksAgain && version.changeReason ? (
          <p className="text-sm" data-testid="club-document-correction">
            {t('club_documents.member.detail.correction', { reason: version.changeReason })}
          </p>
        ) : null}
      </div>
      <div aria-live="polite" role="status" data-testid="club-document-live">
        {notice ? (
          <Alert
            style={notice.tone === 'information' ? 'lighter' : 'light'}
            status={notice.tone}
            data-testid="club-document-notice"
            data-tone={notice.tone}
          >
            <p>{notice.text}</p>
          </Alert>
        ) : null}
      </div>
      {document.status === 'archived' ? (
        <Notice data-testid="club-document-archived">
          <p>{t('club_documents.member.detail.archived')}</p>
        </Notice>
      ) : !document.asking ? (
        <Notice data-testid="club-document-not-asking">
          <p>{t('club_documents.member.detail.notAsking')}</p>
        </Notice>
      ) : null}
      <DocumentBody body={document.body} testId="club-document-body" />
      {confirmed.length > 0 ? (
        <section aria-labelledby="club-document-confirmed" className="flex flex-col gap-2">
          <h2 id="club-document-confirmed" className="text-lg font-semibold">
            {t('club_documents.member.detail.confirmedHeading')}
          </h2>
          <ul className="flex flex-col gap-2">
            {confirmed.map((subject) => (
              <ConfirmedLine key={subject.personId} subject={subject} />
            ))}
          </ul>
        </section>
      ) : null}
      {waiting.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {waiting.map((subject) => (
            <li
              key={subject.personId}
              className="flex flex-wrap items-center gap-2"
              data-testid="club-document-waiting"
            >
              <span className="font-medium">{subjectName(t, subject)}</span>
              <StatusTag status="neutral">{t('club_documents.member.detail.waiting')}</StatusTag>
            </li>
          ))}
        </ul>
      ) : null}
      <ConfirmForm
        key={version?.id ?? 'none'}
        document={document}
        onConfirmed={(next) => {
          onNotice(next)
          void refresh()
        }}
        onVersionChanged={() => {
          onNotice({ tone: 'warning', text: t('club_documents.member.detail.versionChanged') })
          void refresh()
        }}
      />
      <History document={document} />
    </article>
  )
}

function DocumentDetail({ id }: { id: string }) {
  const t = useT()
  const [notice, setNotice] = React.useState<PageNotice | null>(null)
  const query = useQuery({
    queryKey: [DETAIL_QUERY_KEY, id],
    queryFn: () => fetchMyDocument(id),
    retry: false,
  })
  if (query.isLoading) return <MemberSkeleton shape="rows" label={t('club_documents.member.detail.loading')} />
  if (query.isError) {
    return (
      <ErrorMessage
        label={t('club_documents.member.detail.error')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('club_documents.member.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (!query.data) {
    return (
      <Notice data-testid="club-document-missing">
        <p className="max-w-prose">{t('club_documents.errors.club_documents_not_found')}</p>
      </Notice>
    )
  }
  return <DocumentView document={query.data} notice={notice} onNotice={setNotice} />
}

export function ClubDocumentPage({ id }: { id: string }) {
  const t = useT()
  return (
    <DocumentsClubFrame>
      {() => (
        <div className="flex flex-col gap-4">
          <Link
            href={DOCUMENTS_HREF}
            className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
          >
            {t('club_documents.member.detail.back')}
          </Link>
          <DocumentDetail id={id} />
        </div>
      )}
    </DocumentsClubFrame>
  )
}
